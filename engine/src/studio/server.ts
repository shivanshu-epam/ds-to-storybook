/**
 * `ds-sync studio`: the whole tool in a browser page, on this machine. Upload the Figma plugin export, add keys, run
 * Build & verify with live progress, read the results, review AI proposals and plan the agent test.
 *
 * The page runs the same CLI commands a person would type (each step is a child process of this ds-sync), so the
 * studio and the terminal always agree. Files and keys stay in the project folder.
 *
 * Safety: the server listens on 127.0.0.1 only, accepts only Host 127.0.0.1/localhost (no DNS rebinding) and no
 * foreign Origin, and every /api call needs the random token in the URL the studio opened. Keys are written to .env
 * (owner-only, git-ignored) and never sent back to the page.
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn as nodeSpawn } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { claudeAvailable } from '../ai/interpret.ts';
import { parseFigmaFileKey, type Config } from '../config.ts';
import { DECISIONS_FILE, hasProposals, type DecisionsFile } from '../decisions/decisions.ts';
import { FigmaClient } from '../figma/client.ts';
import { ExportReader } from '../figma/export.ts';
import { buildConfig, ensureIgnored } from '../init.ts';
import { loadDotEnv, setEnvValue, writeJson } from '../util/core.ts';
import { VERSION } from '../version.ts';
import { Busy, installed, JobRunner, StorybookServer, testTally, type Spawner, type Step } from './jobs.ts';

export interface StudioOptions {
  cwd: string;
  port: number;
  /** Open the page in the default browser. */
  open?: boolean;
  log: (m: string) => void;
  /** How to run ds-sync itself (default: this process's node, flags and script). */
  cli?: { cmd: string; args: string[] };
  spawn?: Spawner;
  /** Tests: fixed token and no Claude check. */
  token?: string;
  claude?: () => Promise<boolean>;
}

export interface Studio {
  url: string;
  port: number;
  token: string;
  runner: JobRunner;
  close: () => Promise<void>;
}

const CONFIG = 'ds-sync.config.json';
const OUT = '.ds-sync';
const UPLOAD_LIMIT = 1024 ** 3;
const JSON_LIMIT = 1024 ** 2;
const NO_RENDERS = 'the Figma export has no variant renders: in the ds-sync plugin, tick "Include variant renders" and export again';
const NO_CLAUDE ='Claude Code (the "claude" command) is not installed: npm install -g @anthropic-ai/claude-code';
const KEYS = { figmaToken: 'FIGMA_TOKEN', anthropicKey: 'ANTHROPIC_API_KEY' } as const;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.log': 'text/plain; charset=utf-8',
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const readJson = <T,>(file: string): T | undefined => {
  try { return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined; } catch { return undefined; }
};

/** The React Storybook the checks run against: the code-mode one when configured, else the generated one (as demo.sh). */
export function reactDir(config: Config): string | undefined {
  const g = config.generate;
  if (!g) return undefined;
  const t = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir }];
  return (t.find((x) => x.target === 'react-code') ?? t.find((x) => x.target === 'react'))?.outDir;
}

/** Where the Figma plugin is: shipped in the npm package (figma-plugin/), or plugin/ in the ds-sync repository. */
export function pluginManifest(): string | undefined {
  for (const rel of ['../../figma-plugin/manifest.json', '../../../plugin/manifest.json']) {
    const f = fileURLToPath(new URL(rel, import.meta.url));
    if (existsSync(f)) return f;
  }
  return undefined;
}

const pageFile = () => fileURLToPath(new URL('../../studio/index.html', import.meta.url));

/** This ds-sync, run again as a child: the same node, flags (tsx in development) and script. */
const selfCli = () => ({ cmd: process.execPath, args: [...process.execArgv, process.argv[1]!] });

const sameToken = (a: string | undefined, b: string) => !!a && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const cookie = (req: IncomingMessage, name: string) => (req.headers.cookie ?? '').split(';').map((x) => x.trim().split('=')).find(([k]) => k === name)?.[1];

async function body(req: IncomingMessage, limit = JSON_LIMIT): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Request too large.');
    chunks.push(c as Buffer);
  }
  if (!size) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'The request body is not a JSON object.');
  }
}

const str = (v: unknown, name: string, max = 200): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `${name} must be text (at most ${max} characters).`);
  return v;
};

const budgetOf = (v: unknown, fallback: number): number => {
  const n = v === undefined || v === '' ? fallback : Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 20) throw new HttpError(400, 'The budget must be more than $0 and at most $20 per call.');
  return n;
};

const targetsOf = (v: unknown): ('react' | 'web-components')[] => {
  const t = v === 'both' ? ['react', 'web-components'] : v === 'web-components' ? ['web-components'] : v === undefined || v === 'react' ? ['react'] : undefined;
  if (!t) throw new HttpError(400, 'targets must be react, web-components or both.');
  return t as ('react' | 'web-components')[];
};

const dirOf = (v: unknown): string => {
  const d = str(v, 'dir', 100) ?? 'storybook';
  if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(d) || d.split('/').some((x) => x === '..' || x === '.')) throw new HttpError(400, 'The folder must be a simple relative path, like "storybook".');
  return d;
};

export async function startStudio(o: StudioOptions): Promise<Studio> {
  const cwd = resolve(o.cwd);
  const token = o.token ?? randomBytes(24).toString('base64url');
  const spawn = o.spawn ?? nodeSpawn;
  const cli = o.cli ?? selfCli();
  const runner = new JobRunner(spawn);
  const storybook = new StorybookServer(spawn);
  const configPath = join(cwd, CONFIG);
  const out = join(cwd, OUT);
  loadDotEnv(join(cwd, '.env'));

  let claude: boolean | undefined;
  const checkClaude = async () => {
    claude = await (o.claude ?? (() => claudeAvailable()))().catch(() => false);
    return claude;
  };
  void checkClaude();

  const config = (): Config | undefined => readJson<Config>(configPath);
  // What the page shows about the plugin export. Reading a large export takes a while (Carbon's: half a second), so it
  // is read again only when the file changes.
  let exportCache: { key: string; info: Record<string, unknown> } | undefined;
  const exportDetails = (c: Config | undefined): Record<string, unknown> | undefined => {
    const file = c?.figma.export ? resolve(cwd, c.figma.export) : undefined;
    if (!file || !existsSync(file)) return undefined;
    const st = statSync(file);
    const key = `${file}:${st.size}:${st.mtimeMs}`;
    if (exportCache?.key === key) return exportCache.info;
    let info: Record<string, unknown>;
    try {
      const r = new ExportReader(file);
      info = { file: relative(cwd, file), fileName: r.manifest.fileName, fileKey: r.manifest.fileKey, exportedAt: r.manifest.exportedAt, plugin: r.manifest.plugin, version: r.version, size: st.size, variables: !!r.manifest.variables, renders: r.manifest.renders.png.ids.length };
    } catch (err) {
      info = { file: relative(cwd, file), error: err instanceof Error ? err.message : String(err) };
    }
    exportCache = { key, info };
    return info;
  };
  /** PNG variant renders in the configured plugin export; undefined when Figma is read through the API. */
  const exportRenders = (): number | undefined => exportDetails(config())?.renders as number | undefined;
  const keySet = (k: string) => !!process.env[k];

  // ---- jobs ---------------------------------------------------------------------------------------------------

  const ds = (title: string, args: string[], extra: { env?: Record<string, string>; allowFail?: boolean; skip?: () => string | undefined } = {}): Step => ({
    ...extra,
    title, cmd: cli.cmd, args: [...cli.args, ...args], cwd,
    env: { NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--max-old-space-size=8192', ...extra.env },
  });
  // An API key in .env: Claude Code uses it and nothing else (as in CI). Without one, the person's own claude login.
  const aiEnv = (): Record<string, string> => (keySet('ANTHROPIC_API_KEY') ? { DS_SYNC_CLAUDE_ARGS: '--bare' } : {});

  function plan(name: string, opts: Record<string, unknown>): Step[] {
    const c = config();
    if (!c) throw new HttpError(409, 'Connect a Figma file first (upload the plugin export, or a Figma link with a token).');
    const rel = reactDir(c);
    const sb = rel ? join(cwd, rel) : undefined;
    const needSb = () => { if (!sb) throw new HttpError(409, 'The config has no React output (react or react-code): the checks run on a React Storybook.'); return sb; };
    const generated = () => (sb && existsSync(join(sb, 'contract.json')) ? undefined : 'nothing generated yet');
    const install = (): Step => ({ title: 'Install the Storybook\'s dependencies', cmd: 'npm', args: ['install', '--no-audit', '--no-fund'], cwd: needSb(), skip: () => (existsSync(needSb()) ? installed(needSb()) : 'nothing generated yet') });
    const tests = (): Step[] => [
      // The default reporter shows each test file as it finishes (a large design system takes many minutes);
      // the JSON one is what the quality report reads.
      { title: 'Story tests: render, interactions and accessibility in every Figma mode',
      cmd: 'npx', args: ['vitest', 'run', '--reporter=default', '--reporter=json', '--outputFile.json=test-results.json'], cwd: needSb(), env: { CI: '1' }, allowFail: true, skip: generated },
      { title: 'Count the story tests', task: async (log) => log(testTally(join(needSb(), 'test-results.json')) ?? 'No test results.'), skip: generated },
    ];
    const startSb = (fresh: boolean): Step => ({
      title: 'Start Storybook (with its MCP server for agents)',
      task: async (log, signal) => { await storybook.start(needSb(), join(out, 'storybook.log'), log, signal); },
      skip: () => generated() ?? (!fresh && storybook.running && storybook.dir === needSb() ? `running at ${storybook.url}` : undefined),
    });
    const visual = (): Step => ds('Visual check: every Figma variant against its Storybook render', ['visual', '--dir', rel!, '--url', 'URL'], {
      allowFail: true,
      skip: () => generated()
        ?? (existsSync(join(needSb(), 'visual-manifest.json')) ? undefined : 'no Figma variant renders to compare (code mode)')
        // An export saved without renders: every variant would "differ", which says nothing about the code.
        ?? (exportRenders() === 0 ? NO_RENDERS : undefined),
    });
    // The URL is known only once Storybook runs: filled in when the step starts.
    const withUrl = (s: Step): Step => ('args' in s ? { ...s, get args() { return (s as { args: string[] }).args.map((a) => (a === 'URL' ? storybook.url ?? 'http://127.0.0.1:6006' : a)); } } as Step : s);
    const quality = (): Step => ds('Quality report', ['quality', ...(rel ? ['--dir', rel] : [])], { skip: generated });

    switch (name) {
      case 'build':
        return [ds('Figma → Storybook (generate)', ['generate']), install(), ...tests(), startSb(true), withUrl(visual()), quality()];
      case 'generate':
        return [ds('Figma → Storybook (generate)', ['generate'])];
      case 'tests':
        return [install(), ...tests(), quality()];
      case 'visual':
        return [startSb(false), withUrl(visual()), quality()];
      case 'quality':
        return [quality()];
      case 'storybook':
        return [startSb(true)];
      case 'changes':
        return [ds('What changed in Figma', ['changes'])];
      case 'review':
        return [ds('Write the review files', ['review'])];
      case 'interpret': {
        const budget = budgetOf(opts.budget, 0.5);
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        const only = str(opts.only, 'only', 2000);
        return [ds('Write the review files', ['review']), ds(`Propose names and descriptions with Claude (at most $${budget.toFixed(2)} per component)`, ['interpret', '--budget', String(budget), ...(only ? ['--only', only] : [])], { env: aiEnv() })];
      }
      case 'decisions': {
        const action = opts.action === 'accept' || opts.action === 'reject' ? opts.action : undefined;
        if (!action) throw new HttpError(400, 'action must be accept or reject.');
        const sets = Array.isArray(opts.sets) ? opts.sets : [];
        if (!sets.length || sets.some((x) => typeof x !== 'string' || !x.trim() || x.includes(',') || x.length > 200)) throw new HttpError(400, 'sets must be a list of component set names.');
        const by = str(opts.by, 'by', 80);
        return [ds(`${action === 'accept' ? 'Accept' : 'Reject'} ${sets.join(', ')}`, ['decisions', action, '--only', sets.join(','), ...(by ? ['--by', by] : [])])];
      }
      case 'agent-test-plan':
        return [ds('Agent test: plan (no Claude calls, no cost)', ['agent-test', '--dry-run', ...(opts.budget !== undefined ? ['--budget', String(budgetOf(opts.budget, 0.5))] : [])], { skip: generated })];
      case 'agent-test': {
        if (opts.confirm !== true) throw new HttpError(400, 'The agent test costs money: plan it first, then confirm the cap.');
        const budget = budgetOf(opts.budget, 0.5);
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        return [startSb(false), withUrl(ds(`Agent test (at most $${budget.toFixed(2)} per screen)`, ['agent-test', '--url', 'URL', '--budget', String(budget), ...(opts.baseline === true ? ['--baseline'] : [])], { env: aiEnv() })), quality()];
      }
      default:
        throw new HttpError(404, `Unknown job "${name}".`);
    }
  }

  // ---- state --------------------------------------------------------------------------------------------------

  function decisionsPath(c: Config | undefined) {
    return join(cwd, c?.generate?.decisions?.file ?? DECISIONS_FILE);
  }

  function state() {
    const c = config();
    const rel = c ? reactDir(c) : undefined;
    const sb = rel ? join(cwd, rel) : undefined;
    const exportInfo = exportDetails(c);
    const report = sb && existsSync(join(sb, 'GENERATION-REPORT.md')) ? readFileSync(join(sb, 'GENERATION-REPORT.md'), 'utf8') : '';
    const contract = sb ? readJson<{ designSystem?: { name?: string }; components?: unknown[] }>(join(sb, 'contract.json')) : undefined;
    const decisions = readJson<DecisionsFile>(decisionsPath(c));
    const changes = readJson<{ from: string; to: string; components: { component: string; kinds: string[]; lines: string[] }[] }>(join(out, 'changes.json'));
    return {
      version: VERSION,
      cwd,
      config: c ? { fileKey: c.figma.fileKey, export: c.figma.export, targets: (c.generate?.targets ?? []).map((t) => ({ target: t.target, outDir: t.outDir })), reactDir: rel } : null,
      figma: { source: exportInfo && !exportInfo.error ? 'export' : c ? 'api' : 'none', export: exportInfo ?? null },
      keys: { figma: keySet('FIGMA_TOKEN'), anthropic: keySet('ANTHROPIC_API_KEY') },
      claude: claude ?? null,
      generated: contract ? { name: contract.designSystem?.name, components: contract.components?.length ?? 0, version: /version (\d+)/.exec(report)?.[1] } : null,
      quality: sb ? readJson(join(sb, 'quality.json')) ?? null : null,
      tests: sb ? testTally(join(sb, 'test-results.json')) ?? null : null,
      visual: existsSync(join(out, 'visual', 'report.html')),
      changes: changes ? { from: changes.from, to: changes.to, components: changes.components.slice(0, 200).map((x) => ({ component: x.component, kinds: x.kinds, lines: x.lines.slice(0, 20) })) } : null,
      triage: readJson(join(out, 'triage.json')) ?? null,
      agents: readJson(join(out, 'agent-test', 'summary.json')) ?? null,
      agentReport: existsSync(join(out, 'agent-test', 'report.md')),
      proposals: Object.entries(decisions?.sets ?? {}).filter(([, d]) => hasProposals(d)).map(([set, d]) => ({
        set, status: d.status, by: d.by, confidence: d.confidence, description: d.description, questions: d.questions ?? [],
        props: Object.entries(d.props ?? {}).map(([figma, p]) => ({ figma, name: p.revision?.name ?? p.name, description: p.revision?.description ?? p.description, revision: !!p.revision, ai: p.ai, status: p.status, confidence: p.revision?.confidence ?? p.confidence })),
        usage: d.usage?.status === 'proposed', code: d.code?.status === 'proposed',
      })),
      lessons: decisions?.lessons?.length ?? 0,
      storybook: storybook.running ? storybook.url : null,
      job: runner.job ?? null,
      plugin: pluginManifest() ?? null,
    };
  }

  // ---- actions ------------------------------------------------------------------------------------------------

  /** A config for a project with none yet; for an existing one, only figma.export changes. */
  function writeConfig(update: { fileKey: string; fileName: string; exportPath?: string }, opts: Record<string, unknown>) {
    const c = config();
    if (c) {
      const raw = JSON.parse(readFileSync(configPath, 'utf8')) as Config;
      if (update.exportPath) raw.figma = { ...raw.figma, export: update.exportPath };
      writeJson(configPath, raw);
      return;
    }
    writeJson(configPath, buildConfig({ fileKey: update.fileKey, fileName: update.fileName, targets: targetsOf(opts.targets), dir: dirOf(opts.dir), ...(update.exportPath ? { exportPath: update.exportPath } : {}) }));
    ensureIgnored(cwd, ['.env', '.ds-sync/']);
  }

  async function upload(req: IncomingMessage, url: URL) {
    if (runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > UPLOAD_LIMIT) throw new HttpError(413, 'The export is larger than 1 GB.');
    mkdirSync(join(out, 'uploads'), { recursive: true });
    const tmp = join(out, 'uploads', `export-${randomBytes(6).toString('hex')}.zip`);
    try {
      await new Promise<void>((ok, fail) => {
        let size = 0;
        const file = createWriteStream(tmp);
        req.on('data', (c: Buffer) => {
          size += c.length;
          if (size > UPLOAD_LIMIT) { req.destroy(); file.destroy(); fail(new HttpError(413, 'The export is larger than 1 GB.')); }
        });
        req.pipe(file);
        file.on('finish', ok);
        file.on('error', fail);
        req.on('error', fail);
      });
      let reader: ExportReader;
      try {
        reader = new ExportReader(tmp);
      } catch (err) {
        throw new HttpError(400, `This is not a ds-sync Figma export: ${(err instanceof Error ? err.message : String(err)).replace(tmp, 'the file')}`);
      }
      const { fileKey, fileName } = reader.manifest;
      const c = config();
      const target = c?.figma.export ? resolve(cwd, c.figma.export) : join(cwd, 'figma-export.zip');
      if (relative(cwd, target).startsWith('..')) throw new HttpError(400, 'figma.export in the config points outside the project.');
      mkdirSync(dirname(target), { recursive: true });
      renameSync(tmp, target);
      writeConfig({ fileKey, fileName, exportPath: relative(cwd, target).split(sep).join('/') }, Object.fromEntries(url.searchParams));
      return { ok: true, fileName, fileKey, note: c && c.figma.fileKey !== fileKey ? `The export is of Figma file ${fileKey}; the config names ${c.figma.fileKey}. ds-sync reads the export.` : undefined };
    } finally {
      rmSync(tmp, { force: true });
    }
  }

  async function setup(b: Record<string, unknown>) {
    if (config()) throw new HttpError(409, 'This folder already has ds-sync.config.json.');
    const link = str(b.figmaLink, 'figmaLink', 500);
    const fileKey = link ? parseFigmaFileKey(link) : undefined;
    if (!fileKey) throw new HttpError(400, 'Paste the link of the Figma design system file (figma.com/design/…).');
    if (!process.env.FIGMA_TOKEN) throw new HttpError(409, 'Add a Figma token first, or upload the plugin export instead.');
    let fileName = fileKey;
    try {
      fileName = (await new FigmaClient({ token: process.env.FIGMA_TOKEN, cacheDir: join(out, 'cache'), refresh: true }).file(fileKey, 1)).name;
    } catch (err) {
      throw new HttpError(400, `Figma did not open the file with this token: ${err instanceof Error ? err.message : String(err)}`);
    }
    writeConfig({ fileKey, fileName }, b);
    return { ok: true, fileName, fileKey };
  }

  function keys(b: Record<string, unknown>) {
    for (const [field, key] of Object.entries(KEYS)) {
      if (!(field in b)) continue;
      const value = (str(b[field], field, 400) ?? '').trim();
      if (/\s/.test(value)) throw new HttpError(400, `${field} cannot contain spaces.`);
      setEnvValue(join(cwd, '.env'), key, value);
      if (value) process.env[key] = value;
      else delete process.env[key];
    }
    ensureIgnored(cwd, ['.env', '.ds-sync/']);
    return { figma: keySet('FIGMA_TOKEN'), anthropic: keySet('ANTHROPIC_API_KEY') };
  }

  /** A person's edit of a proposed name or description before accepting it: where it differs from the AI, a lesson. */
  function editProposal(b: Record<string, unknown>) {
    if (runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    const set = str(b.set, 'set')!;
    const prop = str(b.prop, 'prop')!;
    const file = decisionsPath(config());
    const d = readJson<DecisionsFile>(file);
    const p = d?.sets[set ?? '']?.props?.[prop ?? ''];
    if (!d || !p) throw new HttpError(404, 'No such proposal.');
    const name = str(b.name, 'name', 80);
    const description = str(b.description, 'description', 1000);
    if (name !== undefined && !/^[a-z][A-Za-z0-9]*$/.test(name)) throw new HttpError(400, 'A prop name is camelCase: letters and digits, starting with a lowercase letter.');
    const target = p.revision ?? p;
    if (name !== undefined) target.name = name;
    if (description !== undefined) target.description = description;
    writeJson(file, d);
    return { ok: true };
  }

  // ---- http ---------------------------------------------------------------------------------------------------

  const send = (res: ServerResponse, status: number, data: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  };

  function serveFile(res: ServerResponse, file: string, root: string) {
    const abs = resolve(root, file);
    if (abs !== root && !abs.startsWith(root + sep)) throw new HttpError(404, 'Not found.');
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new HttpError(404, 'Not found.');
    res.writeHead(200, {
      'content-type': TYPES[extname(abs).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      // Reports are shown as they are; they may not call the studio's API.
      'content-security-policy': "default-src 'self' data: 'unsafe-inline'; connect-src 'none'; frame-ancestors 'self'",
    });
    createReadStream(abs).pipe(res);
  }

  let port = 0;
  const hostOk = (h: string | undefined) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (!hostOk(req.headers.host)) throw new HttpError(403, 'Open the studio at 127.0.0.1 or localhost.');
      const origin = req.headers.origin;
      if (origin && !hostOk(origin.replace(/^http:\/\//, ''))) throw new HttpError(403, 'Requests from other sites are not allowed.');
      const path = url.pathname;

      if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' });
        createReadStream(pageFile()).pipe(res);
        return;
      }
      if (req.method === 'GET' && path.startsWith('/files/')) {
        if (!sameToken(cookie(req, 'ds_sync_studio') ?? url.searchParams.get('t') ?? undefined, token)) throw new HttpError(401, 'Open the studio from the link ds-sync printed.');
        serveFile(res, decodeURIComponent(path.slice('/files/'.length)), out);
        return;
      }
      if (!path.startsWith('/api/')) throw new HttpError(404, 'Not found.');
      // EventSource cannot send headers: the event stream takes the token in the query.
      const given = (req.headers['x-ds-sync-token'] as string | undefined) ?? (path === '/api/events' ? url.searchParams.get('t') ?? undefined : undefined);
      if (!sameToken(given, token)) throw new HttpError(401, 'Open the studio from the link ds-sync printed.');

      if (req.method === 'GET' && path === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        const after = Number(req.headers['last-event-id'] ?? url.searchParams.get('after') ?? 0) || 0;
        const off = runner.subscribe(after, (e) => res.write(`id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`));
        const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
        req.on('close', () => { off(); clearInterval(ping); });
        return;
      }
      if (req.method === 'GET' && path === '/api/state') {
        if (url.searchParams.get('refresh') === 'claude') await checkClaude();
        // A cookie for the report links (opened in new tabs, so they cannot send the header).
        res.setHeader('set-cookie', `ds_sync_studio=${token}; HttpOnly; SameSite=Strict; Path=/`);
        return send(res, 200, state());
      }
      if (req.method === 'POST' && path === '/api/export') return send(res, 200, await upload(req, url));
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
      const b = await body(req);
      switch (path) {
        case '/api/keys': return send(res, 200, keys(b));
        case '/api/setup': return send(res, 200, await setup(b));
        case '/api/proposal': return send(res, 200, editProposal(b));
        case '/api/run': {
          const name = str(b.job, 'job', 40) ?? '';
          const steps = plan(name, (b.options as Record<string, unknown> | undefined) ?? {});
          try {
            const { id, done } = runner.start(name, steps);
            void done.then(() => runner.emit('state', {}));
            return send(res, 202, { id });
          } catch (err) {
            if (err instanceof Busy) throw new HttpError(409, err.message);
            throw err;
          }
        }
        case '/api/stop': return send(res, 200, { stopped: runner.stop() });
        case '/api/storybook/stop': storybook.stop(); return send(res, 200, { ok: true });
        default: throw new HttpError(404, 'Not found.');
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) o.log(`studio: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      if (!res.headersSent) send(res, status, { error: err instanceof Error ? err.message : String(err) });
      else res.end();
    }
  });

  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(o.port, '127.0.0.1', () => ok());
  });
  port = (server.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${port}/#t=${token}`;
  if (o.open) openBrowser(url);

  return {
    url, port, token, runner,
    close: async () => {
      runner.stop();
      storybook.stop();
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
    },
  };
}

function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    nodeSpawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch { /* the URL is printed too */ }
}
