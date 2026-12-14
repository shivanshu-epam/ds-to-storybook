/**
 * The studio's job runner: one job at a time, each a list of steps. A step is a command (a child process whose output
 * is streamed line by line) or a small task in this process (start Storybook, read the test results). Every event is
 * kept in a bounded buffer, so a page that reconnects sees the whole job so far.
 */
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';

export type Spawner = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

export interface CommandStep {
  title: string;
  cmd: string;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  /** A failure is reported but the job goes on (failing story tests still get a quality report). */
  allowFail?: boolean;
  /** Returns why the step is not needed, or undefined to run it. Checked when the step starts. */
  skip?: () => string | undefined;
}

export interface TaskStep {
  title: string;
  task: (log: (line: string) => void, signal: AbortSignal) => Promise<void>;
  allowFail?: boolean;
  skip?: () => string | undefined;
}

export type Step = CommandStep | TaskStep;

export type StepStatus = 'waiting' | 'running' | 'done' | 'warning' | 'failed' | 'skipped' | 'cancelled';

export interface JobSnapshot {
  id: number;
  name: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  started: number;
  ended?: number;
  steps: { title: string; status: StepStatus; started?: number; ended?: number; note?: string }[];
}

export interface StudioEvent {
  seq: number;
  type: 'log' | 'step' | 'job' | 'state';
  data: unknown;
}

// Terminal colours and cursor moves (CSI), and terminal hyperlinks and titles (OSC), which a page cannot show.
const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g;
const MAX_EVENTS = 4000;

export class Busy extends Error {}

export class JobRunner {
  private events: StudioEvent[] = [];
  private seq = 0;
  private listeners = new Set<(e: StudioEvent) => void>();
  private abort?: AbortController;
  private child?: ChildProcess;
  private nextId = 1;
  job?: JobSnapshot;

  constructor(private spawn: Spawner = nodeSpawn) {}

  emit(type: StudioEvent['type'], data: unknown): void {
    const e = { seq: ++this.seq, type, data };
    this.events.push(e);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    for (const l of this.listeners) l(e);
  }

  /** Events after seq (all kept ones for 0), and a subscription to new ones. Returns the unsubscribe function. */
  subscribe(after: number, fn: (e: StudioEvent) => void): () => void {
    for (const e of this.events) if (e.seq > after) fn(e);
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get running(): boolean {
    return this.job?.status === 'running';
  }

  /** Starts a job; resolves when it has ended. Throws Busy when one is running. */
  start(name: string, steps: Step[]): { id: number; done: Promise<JobSnapshot> } {
    if (this.running) throw new Busy(`"${this.job!.name}" is still running.`);
    const job: JobSnapshot = { id: this.nextId++, name, status: 'running', started: Date.now(), steps: steps.map((s) => ({ title: s.title, status: 'waiting' })) };
    this.job = job;
    this.abort = new AbortController();
    this.emit('job', structuredClone(job));
    return { id: job.id, done: this.runSteps(job, steps, this.abort.signal) };
  }

  stop(): boolean {
    if (!this.running) return false;
    this.abort?.abort();
    killTree(this.child);
    return true;
  }

  private log(line: string) {
    this.emit('log', line.replace(ANSI, ''));
  }

  private async runSteps(job: JobSnapshot, steps: Step[], signal: AbortSignal): Promise<JobSnapshot> {
    let failed = false;
    for (const [i, step] of steps.entries()) {
      const s = job.steps[i]!;
      if (signal.aborted || failed) {
        s.status = 'cancelled';
        this.emit('step', { index: i, ...s });
        continue;
      }
      const why = step.skip?.();
      if (why) {
        Object.assign(s, { status: 'skipped', note: why });
        this.emit('step', { index: i, ...s });
        continue;
      }
      Object.assign(s, { status: 'running', started: Date.now() });
      this.emit('step', { index: i, ...s });
      this.log(`▶ ${step.title}`);
      let error: string | undefined;
      try {
        if ('task' in step) await step.task((l) => this.log(l), signal);
        else {
          const tail: string[] = [];
          const code = await this.runCommand(step, signal, tail);
          if (code !== 0) error = failureReason(tail, code);
        }
      } catch (err) {
        error = err instanceof Error ? err.message : String(err);
        this.log(error);
      }
      s.ended = Date.now();
      if (signal.aborted) s.status = 'cancelled';
      else if (!error) s.status = 'done';
      else if (step.allowFail) Object.assign(s, { status: 'warning', note: error });
      else { Object.assign(s, { status: 'failed', note: error }); failed = true; }
      this.emit('step', { index: i, ...s });
    }
    job.ended = Date.now();
    job.status = signal.aborted ? 'stopped' : failed ? 'failed' : 'done';
    this.child = undefined;
    this.emit('job', structuredClone(job));
    return job;
  }

  private runCommand(step: CommandStep, signal: AbortSignal, tail: string[] = []): Promise<number> {
    return new Promise((resolveCode) => {
      const child = this.spawn(step.cmd, step.args, {
        cwd: step.cwd,
        env: { ...process.env, ...step.env, FORCE_COLOR: '0', NO_COLOR: '1' },
        stdio: ['ignore', 'pipe', 'pipe'],
        // npm and npx are .cmd files on Windows (and only they get a shell: other arguments are never parsed by one);
        // elsewhere a process group, so Stop ends what npx started too.
        shell: process.platform === 'win32' && /^np[mx]$/.test(step.cmd),
        detached: process.platform !== 'win32',
      });
      this.child = child;
      const keep = (l: string) => { tail.push(l.replace(ANSI, '').trim()); if (tail.length > 40) tail.shift(); };
      const lines = (stream: NodeJS.ReadableStream | null) => {
        let rest = '';
        stream?.setEncoding('utf8');
        stream?.on('data', (chunk: string) => {
          const parts = (rest + chunk).split(/\r?\n|\r/);
          rest = parts.pop() ?? '';
          for (const p of parts) if (p.trim()) { this.log(p); keep(p); }
        });
        stream?.on('end', () => { if (rest.trim()) { this.log(rest); keep(rest); } });
      };
      lines(child.stdout);
      lines(child.stderr);
      child.on('error', (err) => { this.log(`${step.cmd}: ${err.message}`); resolveCode(127); });
      child.on('close', (code, sig) => resolveCode(code ?? (sig ? 130 : 1)));
      if (signal.aborted) killTree(child);
    });
  }
}

/**
 * Why a command failed, in its own words: the last line that reads like an error (else the last line it printed),
 * then the exit code. A failed step then says more than "exit code 1".
 */
export function failureReason(tail: string[], code: number): string {
  const lines = tail.map((l) => l.trim()).filter((l) => l && !/^at\s|^\^+$|^node:internal|^[-─═=*]{3,}$/.test(l));
  const err = [...lines].reverse().find((l) => /\b(error|failed|cannot|can't|could not|not found|no such|denied|invalid|missing|refused|timed? ?out|enoent|eacces|enfile|emfile)\b|✗|✖|×/i.test(l));
  const why = (err ?? lines.at(-1) ?? '').replace(/^(error|ERR!?)[:\s]+/i, '').slice(0, 300);
  return why ? `${why} (exit code ${code})` : `exit code ${code}`;
}

/** Ends a child and, on macOS and Linux, everything it started (its process group). */
export function killTree(child: ChildProcess | undefined): void {
  if (!child?.pid || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') nodeSpawn('taskkill', ['/pid', String(child.pid), '/t', '/f']);
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    child.kill('SIGTERM');
  }
}

/** Whether a server can listen on the port at this address (an address the machine does not have counts as free). */
const canListen = (port: number, host?: string) => new Promise<boolean>((ok) => {
  const s = createServer();
  s.once('error', (err: NodeJS.ErrnoException) => ok(err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT'));
  s.listen(port, host, () => s.close(() => ok(true)));
});

/**
 * True when nothing listens on the port. Each address is checked: a server on 127.0.0.1 only (a Storybook started
 * earlier) leaves the wildcard address free, and the studio would then reach that other server at 127.0.0.1.
 */
export async function portFree(port: number): Promise<boolean> {
  for (const host of ['127.0.0.1', '::1', undefined]) if (!(await canListen(port, host))) return false;
  return true;
}

export async function freePort(from: number): Promise<number> {
  for (let p = from; p < from + 100; p++) if (await portFree(p)) return p;
  throw new Error(`No free port between ${from} and ${from + 99}.`);
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((ok) => {
  const t = setTimeout(ok, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true });
});

/**
 * The Storybook the studio runs (storybook dev, with its MCP server for agents). It outlives jobs: started by Build,
 * reused by Visual check and the agent test, ended when the studio ends.
 */
export class StorybookServer {
  private child?: ChildProcess;
  url?: string;
  dir?: string;

  constructor(private spawn: Spawner = nodeSpawn) {}

  get running(): boolean {
    // Killed by a signal (the system short of memory, say): no exit code, but a signal.
    return !!this.child && this.child.exitCode === null && !this.child.signalCode && !!this.url;
  }

  stop(): void {
    killTree(this.child);
    this.child = undefined;
    this.url = undefined;
  }

  /** A fresh Storybook for dir: one already running has not seen files generated since. Waits for the story index. */
  async start(dir: string, logFile: string, log: (l: string) => void, signal: AbortSignal, firstPort = 6006): Promise<string> {
    this.stop();
    const port = await freePort(firstPort);
    mkdirSync(dirname(logFile), { recursive: true });
    const out = createWriteStream(logFile);
    log(`Starting Storybook on port ${port} (log: ${logFile})`);
    // --exact-port: never move to another port, where the studio would not find it (and might find another Storybook).
    // npx --no: the Storybook installed in dir, never one fetched from npm (another version than the one generated for).
    // No PORT: Storybook reads it before -p, and the studio's own PORT (when it was started with one) is taken.
    const env = { ...process.env };
    delete env.PORT;
    const child = this.spawn('npx', ['--no', 'storybook', 'dev', '-p', String(port), '--exact-port', '--no-open', '--ci'], {
      cwd: dir,
      env: { ...env, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: process.platform === 'win32',
      detached: process.platform !== 'win32',
    });
    child.stdout?.pipe(out);
    child.stderr?.pipe(out);
    this.child = child;
    this.dir = dir;
    const url = `http://127.0.0.1:${port}`;
    const deadline = Date.now() + 6 * 60_000;
    while (Date.now() < deadline && !signal.aborted) {
      if (child.exitCode !== null) throw new Error(`Storybook stopped (exit code ${child.exitCode}): see ${logFile}.`);
      try {
        const r = await fetch(`${url}/index.json`);
        if (r.ok && (await r.text()).includes('"entries"')) {
          this.url = url;
          log(`Storybook is ready: ${url}`);
          return url;
        }
      } catch { /* not listening yet */ }
      await sleep(2000, signal);
    }
    this.stop();
    throw new Error(signal.aborted ? 'Stopped.' : `Storybook did not start in 6 minutes: see ${logFile}.`);
  }
}

/** "631/633 story tests pass" from a vitest JSON report, or undefined when there is none. */
export function testTally(file: string): string | undefined {
  if (!existsSync(file)) return undefined;
  try {
    const r = JSON.parse(readFileSync(file, 'utf8')) as { testResults?: { assertionResults?: { status: string }[] }[] };
    let pass = 0;
    let total = 0;
    for (const f of r.testResults ?? []) for (const a of f.assertionResults ?? []) { total++; if (a.status === 'passed') pass++; }
    return `${pass}/${total} story tests pass`;
  } catch {
    return undefined;
  }
}

/** Skip reason for npm install: the folder already has its dependencies. */
/**
 * 'already installed' when every dependency in dir's package.json is in node_modules at the version it pins, else
 * undefined (install). A node_modules folder alone proves nothing: Vite and Storybook write caches into it
 * (node_modules/.cache, .vite-temp) even when nothing was installed.
 */
export function installed(dir: string): string | undefined {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    for (const [name, want] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
      const file = join(dir, 'node_modules', name, 'package.json');
      if (!existsSync(file)) return undefined;
      // An exact pin must match; a range (or a tag) is taken as met once the package is there.
      if (/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(want) && (JSON.parse(readFileSync(file, 'utf8')) as { version?: string }).version !== want) return undefined;
    }
    return 'already installed';
  } catch {
    return undefined;
  }
}
