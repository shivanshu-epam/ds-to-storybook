/**
 * One project in the studio: a folder with (or about to get) a ds-sync.config.json. What the app shows about it and
 * the jobs it can run. Each job step is a CLI command a person could type, run in the project's folder.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

import { brainSummary } from '../brain/cli.ts';
import { fixId } from '../check/fixes.ts';
import type { Accuracy } from '../check/findings.ts';
import type { CheckManifest } from '../check/manifest.ts';
import { checkDir, readAccuracy, writeAccuracy } from '../check/report.ts';
import { figmaFiles, parseFigmaFileKey, type Config } from '../config.ts';
import { DECISIONS_FILE, emptyDecisions, hasProposals, type DecisionsFile } from '../decisions/decisions.ts';
import { FigmaClient } from '../figma/client.ts';
import { ExportReader } from '../figma/export.ts';
import { machineName } from '../generate/drupal/index.ts';
import { TEST_REPORTER } from '../generate/project.ts';
import { buildConfig, ensureIgnored } from '../init.ts';
import { parseScreenLink } from '../fromscreen/screen.ts';
import { setEnvValue, writeJson } from '../util/core.ts';
import { zip } from '../util/zip.ts';
import { VERSION } from '../version.ts';
import { readBaseline, type ProjectRef } from './changesets.ts';
import { HttpError, receiveFile, str } from './http.ts';
import { isWebsiteKey } from '../website/build.ts';
import { installed, testTally, type JobRunner, type Step, type StorybookServer } from './jobs.ts';
import { HAND_EDITS_FILE, type HandEdit, type HandEditsFile } from '../generate/handedits.ts';
import { readProfile } from './profile.ts';
import { currentVerdicts, readVerdicts } from '../ai/verdicts.ts';
import { testClaude } from '../ai/connect.ts';
import { studioHome, type Store } from './store.ts';

export const CONFIG = 'ds-sync.config.json';
const OUT = '.ds-sync';
const NO_RENDERS = 'the Figma export has no variant renders: in the ds-sync plugin, tick "Include variant renders" and export again';
const NO_CLAUDE = 'Claude Code (the "claude" command) is not installed: npm install -g @anthropic-ai/claude-code';
export const KEYS = { figmaToken: 'FIGMA_TOKEN', anthropicKey: 'ANTHROPIC_API_KEY' } as const;

export const readJson = <T,>(file: string): T | undefined => {
  try { return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined; } catch { return undefined; }
};

/** KEY=VALUE lines of a .env file (values are never sent to the page). */
export function readDotEnv(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trimStart().startsWith('#')) out[m[1]!] = m[2]!.replace(/^['"]|['"]$/g, '');
  }
  return out;
}

/** The React Storybook the checks run against: the code-mode one when configured, else the generated one (as demo.sh). */
export function reactDir(config: Config): string | undefined {
  const g = config.generate;
  if (!g) return undefined;
  const t = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir }];
  return (t.find((x) => x.target === 'react-code') ?? t.find((x) => x.target === 'react'))?.outDir;
}

/** The Web Components Storybook (the web-components target), which Drupal is built from. */
export function wcDir(config: Config): string | undefined {
  const g = config.generate;
  if (!g) return undefined;
  const t = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir }];
  return t.find((x) => x.target === 'web-components')?.outDir;
}

/** A generated package, as Home shows it: its name and version, whether npm would publish it ("private" left at
 * true stops that), whether it is built, and the last release (changelog.json): its date and what it changed. */
export interface PackageInfo {
  target: string; name: string; version: string; private: boolean; built: boolean;
  release: { version: string; date: string; changes: { kind: string; text: string; breaking?: boolean }[] } | null;
}

export function packagesOf(config: Config, baseDir: string): PackageInfo[] {
  const g = config.generate;
  if (!g) return [];
  const targets = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir }];
  return targets.flatMap((t) => {
    if (!t.outDir) return [];
    const dir = join(baseDir, t.outDir);
    const pkg = readJson<{ name?: string; version?: string; private?: boolean; main?: string }>(join(dir, 'package.json'));
    if (!pkg?.name) return [];
    const last = readJson<{ releases?: { version: string; date: string; changes?: { kind: string; text: string; breaking?: boolean }[] }[] }>(join(dir, 'changelog.json'))?.releases?.[0];
    return [{
      target: t.target ?? 'react', name: pkg.name, version: pkg.version ?? '0.0.0', private: pkg.private === true,
      // Built once its entry exists (npm run build; npm pack and npm publish build it first).
      built: !!pkg.main && !/^\.?\/?src\//.test(pkg.main) && existsSync(join(dir, pkg.main)),
      release: last ? { version: last.version, date: last.date, changes: (last.changes ?? []).slice(0, 5) } : null,
    }];
  });
}

/** The hand edits each target's last build kept (handedits.ts), for the app's list. */
export function handEditsOf(config: Config, baseDir: string): { target: string; outDir: string; date: string; edits: HandEdit[] }[] {
  const g = config.generate;
  if (!g) return [];
  const targets = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir }];
  return targets.flatMap((t) => {
    if (!t.outDir) return [];
    const f = readJson<HandEditsFile>(join(baseDir, t.outDir, HAND_EDITS_FILE));
    return f?.edits.length ? [{ target: t.target ?? 'react', outDir: t.outDir, date: f.date, edits: f.edits }] : [];
  });
}

/** Every file under dir, as paths relative to it (for the Drupal theme's .zip). */
function filesUnder(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name), base) : e.isFile() ? [relative(base, join(dir, e.name))] : []));
}

/** A folder for "Add to my app": an existing folder in the home folder. */
function appFolder(v: unknown): string {
  const raw = str(v, 'dir', 1000)?.trim();
  if (!raw) throw new HttpError(400, 'Give the folder of your app (a full path).');
  const dir = resolve(raw.replace(/^~(?=$|\/)/, homedir()));
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new HttpError(400, `No folder at ${dir}.`);
  return dir;
}

/** Where the Figma plugin is: shipped in the npm package (figma-plugin/), or plugin/ in the ds-sync repository. */
export function pluginManifest(): string | undefined {
  for (const rel of ['../../figma-plugin/manifest.json', '../../../plugin/manifest.json']) {
    const f = fileURLToPath(new URL(rel, import.meta.url));
    if (existsSync(f)) return f;
  }
  return undefined;
}

const budgetOf = (v: unknown, fallback: number): number => {
  const n = v === undefined || v === '' ? fallback : Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > 20) throw new HttpError(400, 'The budget must be more than $0 and at most $20 per call.');
  return n;
};

export const targetsOf = (v: unknown): ('react' | 'web-components')[] => {
  const t = v === 'both' ? ['react', 'web-components'] : v === 'web-components' ? ['web-components'] : v === undefined || v === 'react' ? ['react'] : undefined;
  if (!t) throw new HttpError(400, 'targets must be react, web-components or both.');
  return t as ('react' | 'web-components')[];
};

export const dirOf = (v: unknown): string => {
  const d = str(v, 'dir', 100) ?? 'storybook';
  if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(d) || d.split('/').some((x) => x === '..' || x === '.')) throw new HttpError(400, 'The folder must be a simple relative path, like "storybook".');
  return d;
};

export interface Shared {
  runner: JobRunner;
  storybook: StorybookServer;
  store: Store;
  cli: { cmd: string; args: string[] };
  claude: () => boolean | undefined;
}

interface Contract { designSystem?: { name?: string }; components?: ContractComponent[] }
export interface ContractComponent {
  name: string; title?: string; import?: string; buildingBlock?: boolean; description?: string; complete?: boolean;
  props?: { name: string; figma?: string; type?: string; default?: unknown; description?: string }[];
  usage?: { status?: string; whenToUse?: string[]; whenNotToUse?: string[] };
  figma?: { fileKey?: string; nodeIds?: string[] };
  knownIssues?: string[];
}
interface Gate { id: string; title: string; status: string; value: string; details?: string[]; open?: string[] }
interface Quality { figma?: { version?: string; fileName?: string }; gates?: Gate[] }

export class ProjectContext {
  readonly configPath: string;
  readonly out: string;
  private exportCache?: { key: string; info: Record<string, unknown> };

  constructor(readonly id: string, readonly dir: string, private s: Shared) {
    this.configPath = join(dir, CONFIG);
    this.out = join(dir, OUT);
  }

  get ref(): ProjectRef { return { id: this.id, dir: this.dir }; }

  config(): Config | undefined { return readJson<Config>(this.configPath); }
  env(): Record<string, string> { return readDotEnv(join(this.dir, '.env')); }
  keySet(k: string): boolean { return !!(this.env()[k] || process.env[k]); }

  /** What the page shows about the plugin export. Read again only when the file changes (Carbon's takes 0.5 s). */
  exportDetails(c = this.config()): Record<string, unknown> | undefined {
    const file = c?.figma.export ? resolve(this.dir, c.figma.export) : undefined;
    if (!file || !existsSync(file)) return undefined;
    const st = statSync(file);
    const key = `${file}:${st.size}:${st.mtimeMs}`;
    if (this.exportCache?.key === key) return this.exportCache.info;
    let info: Record<string, unknown>;
    try {
      const r = new ExportReader(file);
      info = { file: relative(this.dir, file), fileName: r.manifest.fileName, fileKey: r.manifest.fileKey, exportedAt: r.manifest.exportedAt, plugin: r.manifest.plugin, version: r.version, size: st.size, variables: !!r.manifest.variables, renders: r.manifest.renders.png.ids.length, composed: (r.manifest as { composed?: unknown }).composed ?? null, website: r.manifest.website ?? null, screen: r.manifest.screen ?? null };
    } catch (err) {
      info = { file: relative(this.dir, file), error: err instanceof Error ? err.message : String(err) };
    }
    this.exportCache = { key, info };
    return info;
  }

  /** A display name: the design system's, the Figma file's, or the folder's. */
  name(): string {
    // A name given in the app wins; the default (the folder's name) gives way to the design system's or the file's.
    const own = this.s.store.projectById(this.id)?.name;
    if (own && own !== basename(this.dir)) return own;
    const c = this.config();
    const rel = c ? reactDir(c) : undefined;
    const contract = rel ? readJson<Contract>(join(this.dir, rel, 'contract.json')) : undefined;
    return contract?.designSystem?.name ?? (this.exportDetails(c)?.fileName as string | undefined) ?? basename(this.dir);
  }

  private sbDir(c = this.config()): string | undefined {
    const rel = c ? reactDir(c) : undefined;
    return rel ? join(this.dir, rel) : undefined;
  }

  contract(): Contract | undefined { const sb = this.sbDir(); return sb ? readJson<Contract>(join(sb, 'contract.json')) : undefined; }
  quality(): Quality | undefined { const sb = this.sbDir(); return sb ? readJson<Quality>(join(sb, 'quality.json')) : undefined; }

  /** The project's quality gates, recorded in the history whenever they change. */
  recordQuality(): void {
    const q = this.quality();
    if (!q?.gates?.length) return;
    const sb = this.sbDir()!;
    const at = statSync(join(sb, 'quality.json')).mtimeMs;
    this.s.store.addQuality(this.id, q.figma?.version ?? null, q.gates.map((g) => ({ id: g.id, title: g.title, status: g.status, value: g.value })), Math.round(at));
  }

  // ---- state ------------------------------------------------------------------------------------------------------

  state() {
    const c = this.config();
    const rel = c ? reactDir(c) : undefined;
    const sb = rel ? join(this.dir, rel) : undefined;
    const exportInfo = this.exportDetails(c);
    const report = sb && existsSync(join(sb, 'GENERATION-REPORT.md')) ? readFileSync(join(sb, 'GENERATION-REPORT.md'), 'utf8') : '';
    const contract = this.contract();
    const decisions = readJson<DecisionsFile>(this.decisionsPath(c));
    const changes = readJson<{ from: string; to: string; components: { component: string; kinds: string[]; lines: string[] }[] }>(join(this.out, 'changes.json'));
    const job = this.s.runner.job;
    const baseline = readBaseline(this.ref);
    this.recordQuality();
    const open = this.s.store.changeSets(this.id, 5).find((x) => x.status === 'open' || x.status === 'analysing' || x.status === 'applying');
    return {
      version: VERSION,
      cwd: this.dir,
      project: { id: this.id, name: this.name(), dir: this.dir },
      config: c ? {
        fileKey: c.figma.fileKey, export: c.figma.export, targets: (c.generate?.targets ?? []).map((t) => ({ target: t.target, outDir: t.outDir })), reactDir: rel,
        // Several Figma files (figma.files): each, whether its export is here, and what the last generate read.
        ...(c.figma.files?.length ? { files: figmaFiles(c).map((f) => ({ ...f, exportFound: f.export ? existsSync(join(this.dir, f.export)) : false })), project: readJson(join(this.out, 'project.json')) ?? null } : {}),
      } : null,
      figma: { source: exportInfo && !exportInfo.error ? 'export' : c ? 'api' : 'none', export: exportInfo ?? null },
      keys: { figma: this.keySet('FIGMA_TOKEN'), anthropic: this.keySet('ANTHROPIC_API_KEY') },
      claude: this.s.claude() ?? null,
      // Why the last AI run stopped (signed out, no credit), so an AI button can ask to connect Claude first.
      ...(() => { const v = this.lastVerdictRun(); return { aiProblem: v.problem ?? null, aiReady: !!v.ok && !v.problem }; })(),
      generated: contract ? { name: contract.designSystem?.name, components: contract.components?.length ?? 0, version: /version (\d+)/.exec(report)?.[1] ?? /version (export-[0-9a-f]+)/.exec(report)?.[1] } : null,
      quality: sb ? readJson(join(sb, 'quality.json')) ?? null : null,
      packages: c ? packagesOf(c, this.dir) : [],
      handEdits: c ? handEditsOf(c, this.dir) : [],
      tests: sb ? testTally(join(sb, 'test-results.json')) ?? null : null,
      visual: existsSync(join(this.out, 'visual', 'report.html')),
      changes: changes ? { from: changes.from, to: changes.to, components: changes.components.slice(0, 200).map((x) => ({ component: x.component, kinds: x.kinds, lines: x.lines.slice(0, 20) })) } : null,
      triage: readJson(join(this.out, 'triage.json')) ?? null,
      agents: readJson(join(this.out, 'agent-test', 'summary.json')) ?? null,
      agentReport: existsSync(join(this.out, 'agent-test', 'report.md')),
      proposals: Object.entries(decisions?.sets ?? {}).filter(([, d]) => hasProposals(d)).map(([set, d]) => ({
        set, status: d.status, by: d.by, confidence: d.confidence, description: d.description, questions: d.questions ?? [],
        props: Object.entries(d.props ?? {}).map(([figma, p]) => ({ figma, name: p.revision?.name ?? p.name, description: p.revision?.description ?? p.description, revision: !!p.revision, ai: p.ai, status: p.status, confidence: p.revision?.confidence ?? p.confidence })),
        usage: d.usage?.status === 'proposed', code: d.code?.status === 'proposed',
      })),
      lessons: decisions?.lessons?.length ?? 0,
      storybook: this.s.storybook.running && this.s.storybook.dir === sb ? this.s.storybook.url : null,
      job: job ?? null,
      plugin: pluginManifest() ?? null,
      baseline: baseline ? { version: baseline.version, syncedAt: baseline.syncedAt, adopted: !!baseline.adopted, changeSet: baseline.changeSet ?? null, sets: Object.keys(baseline.sets).length } : null,
      // "Waiting" means one thing everywhere: undecided items of a change set that is open for review (store.pendingCount).
      changeSet: open ? { id: open.id, status: open.status, items: this.s.store.items(open.id).length, pending: open.status === 'open' ? this.s.store.items(open.id).filter((i) => i.status === 'pending').length : 0 } : null,
      pending: this.s.store.pendingCount(this.id),
      pluginConnections: this.s.store.pluginConnections(this.id),
    };
  }

  /** A short summary for the dashboard (no engine work, only files and the database). */
  summary() {
    const c = this.config();
    const q = this.quality();
    const contract = this.contract();
    const open = this.s.store.changeSets(this.id, 5).find((x) => x.status === 'open' || x.status === 'analysing' || x.status === 'applying');
    const pending = this.s.store.pendingCount(this.id);
    const jobs = this.s.store.jobs(this.id, 20);
    const lastJob = jobs[0];
    // Only a job that builds or checks the code says whether the project is failing (not Storybook or AI).
    const lastCodeJob = jobs.find((j) => CODE_JOBS.has(j.name));
    const failing = q?.gates?.filter((g) => g.status === 'fail').map((g) => g.title) ?? [];
    const reviewed = this.reviewSet();
    const drift = reviewed?.status === 'applied' ? this.s.store.items(reviewed.id).filter((i) => i.status === 'rejected').length : 0;
    const status = !c ? 'not-set-up' : open?.status === 'applying' || open?.status === 'analysing' ? 'working' : pending ? 'changes-pending'
      : lastCodeJob?.status === 'failed' ? 'failing' : !contract ? 'not-generated' : drift ? 'drift' : 'in-sync';
    return {
      id: this.id, name: this.name(), dir: this.dir, status,
      fileName: (this.exportDetails(c)?.fileName as string | undefined) ?? null,
      website: !!this.exportDetails(c)?.website,
      screen: !!this.exportDetails(c)?.screen,
      components: contract?.components?.length ?? 0,
      gates: q?.gates?.map((g) => ({ id: g.id, title: g.title, status: g.status, value: g.value })) ?? [],
      failing, pending, drift,
      changeSet: open ? { id: open.id, status: open.status, ...this.counts(open.id) } : null,
      lastJob: lastJob ? { name: lastJob.name, status: lastJob.status, ended: lastJob.ended } : null,
      failedJob: lastCodeJob?.status === 'failed' ? { id: lastCodeJob.id, name: lastCodeJob.name, ended: lastCodeJob.ended } : null,
      baseline: readBaseline(this.ref)?.syncedAt ?? null,
      plugin: this.s.store.pluginConnections(this.id).length,
    };
  }

  // ---- registry ---------------------------------------------------------------------------------------------------

  /** The change set that says where each component stands: the newest one open, being applied, or applied. */
  private counts(cs: string) {
    const items = this.s.store.items(cs);
    const n = (...st: string[]) => items.filter((i) => st.includes(i.status)).length;
    return { total: items.length, pending: n('pending'), approved: n('approved', 'applied'), rejected: n('rejected') };
  }

  private reviewSet() {
    return this.s.store.changeSets(this.id, 10).find((x) => x.status === 'open' || x.status === 'applying' || x.status === 'applied');
  }

  /** Every generated component with its Figma source, Storybook location, status and open quality items. */
  registry() {
    const contract = this.contract();
    const q = this.quality();
    const open = q?.gates?.flatMap((g) => (g.open ?? []).map((o) => ({ gate: g.title, text: o }))) ?? [];
    const ir = readJson<{ components: { nodeId: string; name: string; page: string; variants: unknown[]; properties: unknown[] }[] }>(join(this.out, 'figma-ir.auto.json'));
    const sets = new Map((ir?.components ?? []).map((s) => [s.nodeId, s]));
    const latest = this.reviewSet();
    const items = latest ? this.s.store.items(latest.id) : [];
    const sb = this.s.storybook.running ? this.s.storybook.url : null;
    return (contract?.components ?? []).map((c) => {
      const ids = c.figma?.nodeIds ?? [];
      const item = items.find((i) => i.name === c.name);
      const issues = open.filter((o) => o.text.startsWith(`${c.name} ›`) || o.text.startsWith(`${c.name}:`));
      return {
        name: c.name, title: c.title ?? null, buildingBlock: !!c.buildingBlock, description: c.description ?? '',
        props: c.props?.length ?? 0, variants: ids.reduce((n, id) => n + (sets.get(id)?.variants.length ?? 0), 0),
        figma: ids.map((id) => ({ id, name: sets.get(id)?.name ?? null, page: sets.get(id)?.page ?? null })),
        complete: c.complete ?? null, knownIssues: c.knownIssues?.length ?? 0,
        // An undecided item waits only while its change set is open; once applied it stayed as it was.
        status: item ? (item.status === 'applied' ? 'synced' : item.status === 'pending' ? (latest?.status === 'open' ? 'change-pending' : 'synced') : item.status === 'rejected' ? 'drift' : 'approved') : 'synced',
        open: issues.length,
        storybook: sb && c.title ? `${sb}/?path=/docs/${storyId(c.title)}--docs` : null,
      };
    });
  }

  component(name: string) {
    const c = this.contract()?.components?.find((x) => x.name === name);
    if (!c) throw new HttpError(404, `No component "${name}".`);
    const ir = readJson<{ components: { nodeId: string; name: string; page: string; variants: { name: string }[]; properties: { name: string; type: string }[] }[] }>(join(this.out, 'figma-ir.auto.json'));
    const sets = (ir?.components ?? []).filter((s) => (c.figma?.nodeIds ?? []).includes(s.nodeId));
    const q = this.quality();
    const open = q?.gates?.flatMap((g) => (g.open ?? []).filter((o) => o.startsWith(`${c.name} ›`) || o.startsWith(`${c.name}:`)).map((o) => ({ gate: g.title, text: o }))) ?? [];
    const sb = this.s.storybook.running ? this.s.storybook.url : null;
    return {
      ...c,
      sets: sets.map((s) => ({ id: s.nodeId, name: s.name, page: s.page, variants: s.variants.map((v) => v.name), properties: s.properties.map((p) => ({ name: p.name, type: p.type })) })),
      open,
      history: this.s.store.itemsByName(this.id, c.name),
      storybook: sb && c.title ? `${sb}/?path=/docs/${storyId(c.title)}--docs` : null,
      figmaUrl: c.figma?.fileKey && c.figma.nodeIds?.[0] ? `https://www.figma.com/design/${c.figma.fileKey}/?node-id=${c.figma.nodeIds[0].replace(':', '-')}` : null,
    };
  }

  // ---- jobs -------------------------------------------------------------------------------------------------------

  ds(title: string, args: string[], extra: { env?: Record<string, string>; allowFail?: boolean; skip?: () => string | undefined } = {}): Step {
    const profile = readProfile(this.s.store);
    return {
      ...extra,
      title, cmd: this.s.cli.cmd, args: [...this.s.cli.args, ...args], cwd: this.dir,
      // Who started it: the CLI writes it on what it records (DS_SYNC_USER), and the profile's sharing choice.
      env: { NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--max-old-space-size=8192', DS_SYNC_USER: profile.name, ...(profile.shareLearning ? { DS_SYNC_SHARE_LEARNING: '1' } : {}), ...extra.env },
    };
  }

  // An API key: Claude Code uses it and nothing else (as in CI). Without one, the person's own claude login.
  private aiEnv(): Record<string, string> { return this.keySet('ANTHROPIC_API_KEY') ? { DS_SYNC_CLAUDE_ARGS: '--bare' } : {}; }

  /** The Build & verify checks after generate (also run after applying a change set). */
  checks(): Step[] {
    return this.plan('build', {}).slice(1);
  }

  plan(name: string, opts: Record<string, unknown>): Step[] {
    if (name === 'from-website') return this.websitePlan(opts);
    if (name === 'from-screen') return this.screenPlan(opts);
    const c = this.config();
    if (!c) throw new HttpError(409, 'Connect a Figma file first (upload the plugin export, or a Figma link with a token).');
    const rel = reactDir(c);
    const sb = rel ? join(this.dir, rel) : undefined;
    // A website's design system: the steps say what they compare with.
    const site = isWebsiteKey(c.figma.fileKey);
    const gen = site ? 'Website → Storybook (generate)' : 'Figma → Storybook (generate)';
    const storybook = this.s.storybook;
    const claude = this.s.claude();
    const needSb = () => { if (!sb) throw new HttpError(409, 'The config has no React output (react or react-code): the checks run on a React Storybook.'); return sb; };
    const generated = () => (sb && existsSync(join(sb, 'contract.json')) ? undefined : 'nothing generated yet');
    const install = (): Step => ({ title: 'Install the Storybook\'s dependencies', cmd: 'npm', args: ['install', '--no-audit', '--no-fund'], cwd: needSb(), skip: () => (existsSync(needSb()) ? installed(needSb()) : 'nothing generated yet') });
    const tests = (): Step[] => [
      { title: `Story tests: render, interactions and accessibility in every ${site ? '' : 'Figma '}mode`,
        cmd: 'npx', args: ['vitest', 'run', '--reporter=default', `--reporter=${existsSync(join(needSb(), TEST_REPORTER)) ? `./${TEST_REPORTER}` : 'json'}`, '--outputFile.json=test-results.json'], cwd: needSb(), env: { CI: '1', NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--max-old-space-size=8192' }, allowFail: true, skip: generated },
      { title: 'Count the story tests', task: async (log) => log(testTally(join(needSb(), 'test-results.json')) ?? 'No test results.'), skip: generated },
    ];
    const startSb = (fresh: boolean): Step => ({
      title: 'Start Storybook (with its MCP server for agents)',
      task: async (log, signal) => { await storybook.start(needSb(), join(this.out, 'storybook.log'), log, signal); },
      skip: () => generated() ?? (!fresh && storybook.running && storybook.dir === needSb() ? `running at ${storybook.url}` : undefined),
    });
    const visual = (): Step => this.ds(site ? 'Visual check: every look on the website against its Storybook render' : 'Visual check: every Figma variant against its Storybook render', ['visual', '--dir', rel!, '--url', 'URL'], {
      allowFail: true,
      skip: () => generated()
        ?? (existsSync(join(needSb(), 'visual-manifest.json')) ? undefined : 'no Figma variant renders to compare (code mode)')
        // An export saved without renders: every variant would "differ", which says nothing about the code.
        ?? (this.exportDetails()?.renders === 0 ? NO_RENDERS : undefined),
    });
    // The URL is known only once Storybook runs: filled in when the step starts.
    const withUrl = (s: Step): Step => ('args' in s ? { ...s, get args() { return (s as { args: string[] }).args.map((a) => (a === 'URL' ? storybook.url ?? 'http://127.0.0.1:6006' : a)); } } as Step : s);
    const quality = (): Step => this.ds('Quality report', ['quality', ...(rel ? ['--dir', rel] : [])], { skip: generated });
    // After each check: the AI suggests what to do with the differences it has not seen yet (the profile's switch, only
    // with Claude Code, within the run's cap). A suggestion: a person still accepts.
    const profileNow = readProfile(this.s.store);
    // With the profile's aiAutoAccept, the AI also accepts alone what it judged right whose differences are all small
    // (src/ai/autoaccept.ts), and the scores are counted again after it.
    const verdicts = (force = false): Step[] => (force || (profileNow.aiVerdicts && claude === true) ? [this.ds(
      profileNow.aiAutoAccept ? `AI check: accepts small differences, the rest for you (at most $${profileNow.aiBudgetRun.toFixed(2)})` : `AI verdicts on the new differences (at most $${profileNow.aiBudgetRun.toFixed(2)})`,
      ['judge', '--budget', String(Math.min(0.15, profileNow.aiBudgetCall)), '--budget-total', String(profileNow.aiBudgetRun), ...(profileNow.aiAutoAccept ? ['--auto-accept'] : [])],
      { allowFail: true, skip: () => (existsSync(join(checkDir(this.dir), 'findings.json')) ? undefined : 'nothing checked yet'), env: this.aiEnv() },
    ), ...(profileNow.aiAutoAccept ? [quality()] : [])] : []);

    switch (name) {
      case 'build':
        return [this.ds(gen, ['generate']), install(), ...tests(), startSb(true), withUrl(visual()), quality(), ...verdicts()];
      case 'generate':
        return [this.ds(gen, ['generate'])];
      case 'tests':
        return [install(), ...tests(), quality()];
      case 'visual':
        return [install(), startSb(false), withUrl(visual()), quality(), ...verdicts()];
      case 'quality':
        return [quality()];
      case 'check': {
        // The validation and fix loop, then the other checks, so the accuracy account has every dimension.
        const profile = readProfile(this.s.store);
        const rounds = opts.rounds === undefined ? profile.checkRounds : Number(opts.rounds);
        if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) throw new HttpError(400, 'rounds must be a whole number from 1 to 10.');
        // The AI arm, when the profile (or this run) turns it on: within the profile's budgets, and only with Claude Code.
        const ai = (opts.ai === undefined ? profile.checkAi : opts.ai === true) && claude === true;
        const aiArgs = ai ? ['--ai', '--budget', String(profile.aiBudgetCall), '--budget-total', String(profile.aiBudgetRun)] : [];
        return [
          this.ds(gen, ['generate']), install(), startSb(true),
          withUrl(this.ds(ai ? `Check & fix, with AI for what the strategies leave (at most $${profile.aiBudgetRun.toFixed(2)})` : `Check & fix: every layer against ${site ? 'the website' : 'Figma'}; the brain picks a fix for each difference and keeps what the measurement confirms`, ['check', '--fix', '--dir', rel!, '--url', 'URL', '--rounds', String(rounds), ...aiArgs], { allowFail: true, skip: generated, ...(ai ? { env: this.aiEnv() } : {}) })),
          ...tests(), withUrl(visual()), quality(), ...verdicts(),
        ];
      }
      case 'storybook':
        return [install(), startSb(true)];
      case 'drupal': {
        // The Web Components → their library bundle → a Drupal theme (Single-Directory Components) and the showcase
        // module → a .zip to hand to the Drupal developer.
        const wc = wcDir(c);
        if (!wc) throw new HttpError(409, 'Drupal is built from the Web Components: add them first (Drupal page → Add Web Components).');
        const wcAbs = join(this.dir, wc);
        const theme = this.drupalTheme(opts.theme);
        return [
          // Generated already, by a ds-sync that writes the library bundle's script: no need to generate again.
          this.ds(gen, ['generate'], { skip: () => (existsSync(join(wcAbs, 'custom-elements.json')) && readJson<{ scripts?: Record<string, string> }>(join(wcAbs, 'package.json'))?.scripts?.['build:lib'] ? 'the Web Components are generated' : undefined) }),
          { title: 'Install the Web Components\' dependencies', cmd: 'npm', args: ['install', '--no-audit', '--no-fund'], cwd: wcAbs, skip: () => installed(wcAbs) },
          { title: 'Bundle the Web Components (npm run build:lib)', cmd: 'npm', args: ['run', 'build:lib'], cwd: wcAbs },
          this.ds(`Write the Drupal theme "${theme}" and the showcase module`, ['drupal', '--from', wc, '--dir', 'drupal', '--theme', theme]),
          { title: 'Pack the theme and the module as a .zip', task: async (log) => { log(`Saved ${relative(this.dir, this.packDrupal(theme))}`); } },
        ];
      }
      case 'drupal-check': {
        // Drupal against Storybook, state by state: needs the Drupal site (with the theme and module installed) and
        // starts the Web Components Storybook (in place of the React one).
        const wc = wcDir(c);
        if (!wc) throw new HttpError(409, 'Add the Web Components and build the Drupal theme first.');
        if (!existsSync(join(this.dir, 'drupal', 'ds_sync_showcase', 'cases.json'))) throw new HttpError(409, 'Build the Drupal theme first.');
        const site = str(opts.url, 'url', 300)?.trim();
        if (!site || !/^https?:\/\/[^\s]+$/.test(site)) throw new HttpError(400, 'Give the Drupal site\'s address, like http://localhost:8888.');
        const wcAbs = join(this.dir, wc);
        return [
          { title: 'Check that the Drupal site answers', task: async (log) => { log(await drupalReachable(site)); } },
          { title: 'Install the Web Components\' dependencies', cmd: 'npm', args: ['install', '--no-audit', '--no-fund'], cwd: wcAbs, skip: () => installed(wcAbs) },
          { title: 'Start the Web Components Storybook', task: async (log, signal) => { await storybook.start(wcAbs, join(this.out, 'storybook.log'), log, signal); } },
          withUrl(this.ds(`Compare Drupal (${site}) with Storybook, state by state`, ['drupal', 'check', '--url', site, '--storybook', 'URL', '--from', wc, '--dir', 'drupal'])),
        ];
      }
      case 'agents-init': {
        const dir = appFolder(opts.dir);
        const from = rel ?? wcDir(c);
        if (!from) throw new HttpError(409, 'Generate the Storybook first.');
        return [this.ds(`Point the AI agents in ${dir} to this design system`, ['agents', 'init', '--dir', dir, '--from', join(this.dir, from)], { skip: generated })];
      }
      case 'brain-share':
        return [this.ds('Save what the brain learned, to share (counts only)', ['brain', 'share'])];
      case 'changes':
        return [this.ds('Check Figma for changes', ['changes'])];
      case 'review':
        return [this.ds('Write the review files', ['review'])];
      case 'judge':
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        return verdicts(true);
      case 'usage': {
        // Usage docs: Claude drafts each component's usage guidance from its evidence, as proposals a person accepts.
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        const budget = budgetOf(opts.budget, 0.5);
        const only = str(opts.only, 'only', 2000);
        return [this.ds(`Draft usage guidance with Claude (at most $${budget.toFixed(2)} per component)`, ['usage', '--budget', String(budget), ...(only ? ['--only', only] : [])], { skip: generated, env: this.aiEnv() })];
      }
      case 'interpret': {
        const budget = budgetOf(opts.budget, 0.5);
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        const only = str(opts.only, 'only', 2000);
        return [this.ds('Write the review files', ['review']), this.ds(`Propose names and descriptions with Claude (at most $${budget.toFixed(2)} per component)`, ['interpret', '--budget', String(budget), ...(only ? ['--only', only] : [])], { env: this.aiEnv() })];
      }
      case 'decisions': {
        const action = opts.action === 'accept' || opts.action === 'reject' ? opts.action : undefined;
        if (!action) throw new HttpError(400, 'action must be accept or reject.');
        const sets = Array.isArray(opts.sets) ? opts.sets : [];
        if (!sets.length || sets.some((x) => typeof x !== 'string' || !x.trim() || x.includes(',') || x.length > 200)) throw new HttpError(400, 'sets must be a list of component set names.');
        const by = str(opts.by, 'by', 80);
        return [this.ds(`${action === 'accept' ? 'Accept' : 'Reject'} ${sets.join(', ')}`, ['decisions', action, '--only', sets.join(','), ...(by ? ['--by', by] : [])])];
      }
      case 'agent-test-plan':
        return [this.ds('Agent test: plan (no Claude calls, no cost)', ['agent-test', '--dry-run', ...(opts.budget !== undefined ? ['--budget', String(budgetOf(opts.budget, 0.5))] : [])], { skip: generated })];
      case 'agent-test': {
        if (opts.confirm !== true) throw new HttpError(400, 'The agent test costs money: plan it first, then confirm the cap.');
        const budget = budgetOf(opts.budget, 0.5);
        if (claude === false) throw new HttpError(409, NO_CLAUDE);
        return [startSb(false), withUrl(this.ds(`Agent test (at most $${budget.toFixed(2)} per screen)`, ['agent-test', '--url', 'URL', '--budget', String(budget), ...(opts.baseline === true ? ['--baseline'] : [])], { env: this.aiEnv() })), quality()];
      }
      default:
        throw new HttpError(404, `Unknown job "${name}".`);
    }
  }

  // ---- setup ------------------------------------------------------------------------------------------------------

  decisionsPath(c = this.config()): string {
    return join(this.dir, c?.generate?.decisions?.file ?? DECISIONS_FILE);
  }

  /** A config for a project with none yet; for an existing one, only figma.export changes. */
  writeConfig(update: { fileKey: string; fileName: string; exportPath?: string }, opts: Record<string, unknown>): void {
    const c = this.config();
    if (c) {
      const raw = JSON.parse(readFileSync(this.configPath, 'utf8')) as Config;
      if (update.exportPath) raw.figma = { ...raw.figma, export: update.exportPath };
      writeJson(this.configPath, raw);
      return;
    }
    writeJson(this.configPath, buildConfig({ fileKey: update.fileKey, fileName: update.fileName, targets: targetsOf(opts.targets), dir: dirOf(opts.dir), ...(update.exportPath ? { exportPath: update.exportPath } : {}) }));
    ensureIgnored(this.dir, ['.env', '.ds-sync/']);
  }

  /** Receives an upload into .ds-sync/uploads and checks it is a ds-sync export. The caller removes the file. */
  async receiveExport(req: IncomingMessage): Promise<{ tmp: string; reader: ExportReader }> {
    const tmp = await receiveFile(req, join(this.out, 'uploads'), 'export');
    try {
      return { tmp, reader: new ExportReader(tmp) };
    } catch (err) {
      rmSync(tmp, { force: true });
      throw new HttpError(400, `This is not a ds-sync Figma export: ${(err instanceof Error ? err.message : String(err)).replace(tmp, 'the file')}`);
    }
  }

  /** Makes an export the project's figma.export (first setup, or replacing it without review). */
  installExport(tmp: string, reader: ExportReader, opts: Record<string, unknown>) {
    const { fileKey, fileName } = reader.manifest;
    const c = this.config();
    const target = c?.figma.export ? resolve(this.dir, c.figma.export) : join(this.dir, 'figma-export.zip');
    if (relative(this.dir, target).startsWith('..')) throw new HttpError(400, 'figma.export in the config points outside the project.');
    mkdirSync(dirname(target), { recursive: true });
    renameSync(tmp, target);
    this.writeConfig({ fileKey, fileName, exportPath: relative(this.dir, target).split(sep).join('/') }, opts);
    return { ok: true, fileName, fileKey, note: c && c.figma.fileKey !== fileKey ? `The export is of Figma file ${fileKey}; the config names ${c.figma.fileKey}. ds-sync reads the export.` : undefined };
  }

  async setup(b: Record<string, unknown>) {
    if (this.config()) throw new HttpError(409, 'This folder already has ds-sync.config.json.');
    const link = str(b.figmaLink, 'figmaLink', 500);
    const fileKey = link ? parseFigmaFileKey(link) : undefined;
    if (!fileKey) throw new HttpError(400, 'Paste the link of the Figma design system file (figma.com/design/…).');
    const token = this.env().FIGMA_TOKEN || process.env.FIGMA_TOKEN;
    if (!token) throw new HttpError(409, 'Add a Figma token first, or upload the plugin export instead.');
    let fileName = fileKey;
    try {
      fileName = (await new FigmaClient({ token, cacheDir: join(this.out, 'cache'), refresh: true }).file(fileKey, 1)).name;
    } catch (err) {
      throw new HttpError(400, `Figma did not open the file with this token: ${err instanceof Error ? err.message : String(err)}`);
    }
    this.writeConfig({ fileKey, fileName }, b);
    return { ok: true, fileName, fileKey };
  }

  /** One short call to Claude, as the AI steps make it: is it installed and signed in? A pass is recorded ("ai.connected"),
   * so AI problems from before it count as solved. */
  async testAi(by: string) {
    const r = await testClaude({ cwd: this.dir, apiKey: this.env().ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || undefined });
    if (r.ok) this.s.store.event(this.id, by, 'ai.connected', `Claude is connected: ${r.message}`);
    return r;
  }

  keys(b: Record<string, unknown>) {
    for (const [field, key] of Object.entries(KEYS)) {
      if (!(field in b)) continue;
      const value = (str(b[field], field, 400) ?? '').trim();
      if (/\s/.test(value)) throw new HttpError(400, `${field} cannot contain spaces.`);
      setEnvValue(join(this.dir, '.env'), key, value);
    }
    ensureIgnored(this.dir, ['.env', '.ds-sync/']);
    return { figma: this.keySet('FIGMA_TOKEN'), anthropic: this.keySet('ANTHROPIC_API_KEY') };
  }

  /** A person's edit of a proposed name or description before accepting it: where it differs from the AI, a lesson. */
  editProposal(b: Record<string, unknown>) {
    if (this.s.runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    const set = str(b.set, 'set')!;
    const prop = str(b.prop, 'prop')!;
    const file = this.decisionsPath();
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

  // ---- From a website ------------------------------------------------------------------------------------------------

  /** A website instead of a Figma file: read its components in a browser, write figma-export.zip, set the project up. */
  websitePlan(opts: Record<string, unknown>): Step[] {
    const url = str(opts.url, 'url', 500)?.trim();
    if (!url || !/^https?:\/\/[^\s]+$/.test(url)) throw new HttpError(400, 'Give the website\'s address, like https://example.com.');
    const pages = Math.max(1, Math.min(30, Math.round(Number(opts.pages ?? 10)) || 10));
    const scope = opts.scope === 'site' ? 'site' : 'section';
    // Claude names and describes what the browser measured: one call, capped, reused for the same reading.
    const ai = opts.ai === true;
    const budget = Math.max(0.05, Math.min(2, Number(opts.budget ?? 0.5) || 0.5));
    const c = this.config();
    if (c && !isWebsiteKey(c.figma.fileKey)) throw new HttpError(409, 'This project is set up from a Figma file. Add a new project (another folder) for the website.');
    const browser = join(studioHome(), 'browser');
    const target = c?.figma.export ? resolve(this.dir, c.figma.export) : join(this.dir, 'figma-export.zip');
    return [
      { title: 'Get a browser to read the website (once)', cmd: 'npm', args: ['install', '--no-audit', '--no-fund', 'playwright@1.64.1'], cwd: browser,
        skip: () => { mkdirSync(browser, { recursive: true }); if (!existsSync(join(browser, 'package.json'))) writeFileSync(join(browser, 'package.json'), '{ "name": "ds-sync-browser", "private": true }\n'); return existsSync(join(browser, 'node_modules', 'playwright')) ? 'already there' : undefined; } },
      { title: 'Install Chromium for it (once)', cmd: 'npx', args: ['playwright', 'install', 'chromium'], cwd: browser },
      this.ds(`Read the design system of ${url} (up to ${pages} pages${scope === 'site' ? ' anywhere on the site' : ''}${ai ? `; Claude names it, at most $${budget.toFixed(2)}` : ''})`,
        ['from-website', url, '--pages', String(pages), '--scope', scope, '--export', relative(this.dir, target), ...(ai ? ['--ai', '--budget', String(budget)] : [])],
        ai ? { env: this.aiEnv() } : {}),
      { title: 'Set the project up from the website', task: async (log) => {
        const reader = new ExportReader(target);
        this.writeConfig({ fileKey: reader.manifest.fileKey, fileName: reader.manifest.fileName, exportPath: relative(this.dir, target).split(sep).join('/') }, opts);
        log(`ds-sync.config.json: ${reader.manifest.fileName}. Next: Run everything.`);
      } },
      ...(opts.build ? [this.ds('Website → Storybook (generate)', ['generate'])] : []),
    ];
  }

  /** Where a screen's file is read from: an uploaded plugin export, the project's own export of that file, else the API. */
  screenSource(fileKey: string): { from?: string; how: string } {
    const up = join(this.out, 'screen', 'source.zip');
    if (existsSync(up) && new ExportReader(up).manifest.fileKey === fileKey) return { from: up, how: 'the plugin export you uploaded' };
    const c = this.config();
    const own = c?.figma.export ? resolve(this.dir, c.figma.export) : undefined;
    if (own && existsSync(own) && !/screen-export\.zip$/.test(own) && new ExportReader(own).manifest.fileKey === fileKey) return { from: own, how: 'the project\'s Figma export' };
    if (this.env().FIGMA_TOKEN || process.env.FIGMA_TOKEN) return { how: 'the Figma API (your token)' };
    throw new HttpError(409, 'ds-sync needs the Figma file to read the screen from: upload the plugin\'s export of that file (plugin → Export), or add a Figma token.');
  }

  /** One Figma screen: the components it uses (and the parts it repeats) as screen-export.zip, then the project set up from it. */
  screenPlan(opts: Record<string, unknown>): Step[] {
    const link = str(opts.link, 'link', 1000)?.trim() ?? '';
    const at = parseScreenLink(link);
    if (!at) throw new HttpError(400, 'Paste the screen\'s Figma link: select the frame in Figma, then Copy link (it has ?node-id=…).');
    const c = this.config();
    if (c && !/screen-export\.zip$/.test(c.figma.export ?? '')) throw new HttpError(409, 'This project is set up from a whole Figma file or a website. Add a new project (another folder) for the screen.');
    const src = this.screenSource(at.fileKey);
    const ai = opts.ai === true;
    const budget = Math.max(0.05, Math.min(2, Number(opts.budget ?? 0.5) || 0.5));
    const target = join(this.dir, 'screen-export.zip');
    return [
      this.ds(`Find the screen's components (reading ${src.how}${ai ? `; Claude names new parts, at most $${budget.toFixed(2)}` : ''})`, [
        'from-screen', link, ...(src.from ? ['--from', relative(this.dir, src.from)] : []), '--export', 'screen-export.zip', ...(ai ? ['--ai', '--budget', String(budget)] : []),
      ]),
      { title: 'Set the project up from the screen', task: async (log) => {
        const reader = new ExportReader(target);
        this.writeConfig({ fileKey: reader.manifest.fileKey, fileName: reader.manifest.fileName, exportPath: 'screen-export.zip' }, opts);
        log(`ds-sync.config.json: ${reader.manifest.fileName}. Next: Run everything.`);
      } },
      ...(opts.build ? [this.ds('Screen → Storybook (generate)', ['generate'])] : []),
    ];
  }

  /** Keeps an uploaded plugin export as the file screens are read from. */
  keepScreenSource(tmp: string, reader: ExportReader) {
    const out = join(this.out, 'screen', 'source.zip');
    mkdirSync(dirname(out), { recursive: true });
    renameSync(tmp, out);
    return { ok: true, fileKey: reader.manifest.fileKey, fileName: reader.manifest.fileName, pages: reader.manifest.pages.length };
  }

  // ---- Drupal -----------------------------------------------------------------------------------------------------

  /** The theme's machine name: the one given, else ds_<package> (as the CLI names it). */
  drupalTheme(v?: unknown): string {
    const given = str(v, 'theme', 60)?.trim();
    if (given) {
      const name = machineName(given);
      if (RESERVED_DRUPAL.has(name)) throw new HttpError(400, `"${name}" is taken: ds-sync's showcase module (or Drupal itself) uses that name. Pick another, like ds_carbon.`);
      return name;
    }
    const c = this.config();
    const wc = c ? wcDir(c) : undefined;
    const contract = wc ? readJson<{ designSystem?: { package?: string } }>(join(this.dir, wc, 'contract.json')) : undefined;
    return machineName(`ds_${(contract?.designSystem?.package ?? this.name()).replace(/^@[^/]+\//, '')}`);
  }

  /** drupal/<theme> and drupal/ds_sync_showcase as one .zip in .ds-sync/drupal/, for the app to download. */
  packDrupal(theme: string): string {
    const root = join(this.dir, 'drupal');
    const entries: Record<string, Buffer> = {};
    for (const dir of [theme, 'ds_sync_showcase']) {
      if (!existsSync(join(root, dir))) throw new Error(`drupal/${dir} was not written.`);
      for (const f of filesUnder(join(root, dir))) entries[`${dir}/${f.split(sep).join('/')}`] = readFileSync(join(root, dir, f));
    }
    const out = join(this.out, 'drupal', `${theme}.zip`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, zip(entries));
    return out;
  }

  /** What the Drupal page shows: the Web Components, the theme written, its .zip, and the last parity check. */
  drupal() {
    const c = this.config();
    const wc = c ? wcDir(c) : undefined;
    const wcAbs = wc ? join(this.dir, wc) : undefined;
    const theme = this.drupalTheme();
    const root = join(this.dir, 'drupal');
    const themes = existsSync(root) ? readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== 'ds_sync_showcase' && existsSync(join(root, e.name, `${e.name}.info.yml`))).map((e) => e.name) : [];
    const built = themes.includes(theme) ? theme : themes[0];
    const components = built && existsSync(join(root, built, 'components')) ? readdirSync(join(root, built, 'components')).length : 0;
    const cases = readJson<{ cases?: unknown[] }>(join(root, 'ds_sync_showcase', 'cases.json'))?.cases?.length ?? 0;
    // Building blocks (parts other components place inside themselves) are not Drupal components of their own.
    const blocks = wcAbs ? readJson<{ components?: { buildingBlock?: boolean }[] }>(join(wcAbs, 'contract.json'))?.components?.filter((x) => x.buildingBlock).length ?? 0 : 0;
    const zipFile = built ? join(this.out, 'drupal', `${built}.zip`) : undefined;
    const parity = readJson<{ results?: { verdict?: string }[] }>(join(this.out, 'drupal', 'drupal-parity.json'));
    const verdicts: Record<string, number> = {};
    for (const r of parity?.results ?? []) verdicts[r.verdict ?? 'unknown'] = (verdicts[r.verdict ?? 'unknown'] ?? 0) + 1;
    return {
      wc: wc ?? null,
      generated: !!wcAbs && existsSync(join(wcAbs, 'contract.json')),
      bundled: !!wcAbs && existsSync(join(wcAbs, 'dist', 'components.js')),
      defaultTheme: theme,
      theme: built ? { name: built, components, cases, blocks, dir: join(root, built), zip: zipFile && existsSync(zipFile) ? `/files/p/${encodeURIComponent(this.id)}/drupal/${built}.zip` : null } : null,
      parity: parity ? { verdicts, total: parity.results?.length ?? 0, compared: (parity.results?.length ?? 0) - (verdicts.error ?? 0), report: existsSync(join(this.out, 'drupal', 'DRUPAL-PARITY.md')) ? `/files/p/${encodeURIComponent(this.id)}/drupal/DRUPAL-PARITY.md` : null } : null,
    };
  }

  /** Adds the Web Components to the outputs (Drupal and other frameworks use them). The next generate writes them. */
  addWebComponents(): { outDir: string } {
    const c = this.config();
    if (!c) throw new HttpError(409, 'Connect a Figma file first.');
    const existing = wcDir(c);
    if (existing) return { outDir: existing };
    const raw = JSON.parse(readFileSync(this.configPath, 'utf8')) as Config;
    const g = (raw.generate ??= {} as NonNullable<Config['generate']>);
    const targets = g.targets?.length ? g.targets : [{ target: g.target ?? 'react', outDir: g.outDir ?? 'storybook' }];
    const outDir = targets.some((t) => t.outDir === 'storybook-web-components') ? 'web-components' : 'storybook-web-components';
    g.targets = [...targets, { target: 'web-components', outDir }] as typeof g.targets;
    writeJson(this.configPath, raw);
    return { outDir };
  }

  // ---- AI agents ---------------------------------------------------------------------------------------------------

  /** The generated guide for agents (AGENTS.md) and what the contract holds. */
  agents() {
    const c = this.config();
    const rel = c ? reactDir(c) ?? wcDir(c) : undefined;
    const dir = rel ? join(this.dir, rel) : undefined;
    const contract = dir ? readJson<{ components?: { name: string; accuracy?: { accurate?: boolean } }[] }>(join(dir, 'contract.json')) : undefined;
    const guide = dir && existsSync(join(dir, 'AGENTS.md')) ? readFileSync(join(dir, 'AGENTS.md'), 'utf8') : null;
    return {
      dir: rel ?? null,
      guide,
      components: contract?.components?.length ?? 0,
      accurate: contract?.components?.filter((x) => x.accuracy?.accurate).length ?? 0,
      storybook: this.s.storybook.running ? this.s.storybook.url ?? null : null,
      // The apps this design system was added to ("Add to my app"), from the jobs that did it.
      apps: [...new Set(this.s.store.jobs(this.id, 200).filter((j) => j.name === 'agents-init' && j.status === 'done')
        .flatMap((j) => (j.steps as { title: string }[]).map((st) => /^Point the AI agents in (.+) to this design system$/.exec(st.title)?.[1]).filter((x): x is string => !!x)))],
    };
  }

  // ---- accuracy (ds-sync check) --------------------------------------------------------------------------------

  /** The last accuracy account, the fixes in the decisions file (with their ids), and the last check run. */
  /** What went wrong the last time the AI was asked for verdicts (signed out, no credit…), shown where a person asks again. */
  /** How Claude did last: a connection test that passed, or the latest AI step (ok when it finished, its problem when not). */
  private lastVerdictRun(): { problem?: string; ok?: boolean } {
    const tested = this.s.store.events(this.id, 200).find((e) => e.type === 'ai.connected')?.at ?? 0;
    for (const j of this.s.store.jobs(this.id, 30)) {
      // A connection test that passed since then: that problem is solved.
      if (tested && (j.ended ?? j.started) < tested) return { ok: true };
      const st = (j.steps as { title: string; status: string; note?: string }[]).find((x) => /^AI (verdicts|check)\b/.test(x.title));
      if (!st) continue;
      if (st.status === 'done') return { ok: true };
      if (st.status !== 'warning' && st.status !== 'failed') continue;
      return { problem: (st.note ?? 'The last run failed: see Activity.').replace(/^[·\s]+/, '').replace(/\s*\(exit code \d+\)$/, '') };
    }
    return { ok: tested > 0 };
  }

  findings() {
    const c = this.config();
    const a = readAccuracy(this.dir);
    const d = readJson<DecisionsFile>(this.decisionsPath(c));
    const nameOf = this.componentOfSet();
    const fixes = Object.entries(d?.fixes ?? {}).flatMap(([set, sf]) => (sf.styles ?? []).map((f) => ({ id: fixId(set, f), set, component: nameOf.get(set) ?? set, ...f })));
    const accepted = Object.entries(d?.fixes ?? {}).flatMap(([set, sf]) => (sf.accepted ?? []).map((x) => ({ set, component: nameOf.get(set) ?? set, ...x })));
    const style = readJson<{ date?: string; rounds?: { round: number; open: number; fixable: number; added: number; removed: number }[]; stopped?: string; added?: number; failed?: unknown[]; components?: { fontsMissing?: string[] }[] }>(join(checkDir(this.dir), 'style.json'));
    return {
      accuracy: a ?? null,
      // Font families the browser did not have in the last layer check: their text is set aside, not counted as wrong.
      fonts: [...new Set((style?.components ?? []).flatMap((x) => x.fontsMissing ?? []))].sort(),
      renders: this.findingRenders(a),
      // The AI's suggestion per variant (component|nodeId), only those whose differences are still the ones it judged.
      verdicts: a ? currentVerdicts(readVerdicts(checkDir(this.dir)), a) : {},
      ai: { verdicts: readProfile(this.s.store).aiVerdicts, claude: this.s.claude(), ...this.lastVerdictRun() },
      fixes, accepted,
      run: style ? { date: style.date ?? null, rounds: style.rounds ?? [], stopped: style.stopped ?? null, added: style.added ?? 0, removed: style.failed?.length ?? 0 } : null,
      report: existsSync(join(checkDir(this.dir), 'engine-report.json')),
    };
  }

  /**
   * Per Figma variant with a finding: the visual check's renders (Figma's, Storybook's, and the difference), so a person
   * sees a difference instead of reading it. Paths are served under /files/p/<id>/.
   */
  private findingRenders(a: Accuracy | undefined): Record<string, { figma?: string; code?: string; diff?: string; pct?: number }> {
    const dir = join(this.out, 'visual');
    const summary = readJson<{ results?: { component: string; nodeId?: string; diff?: number }[] }>(join(dir, 'summary.json'));
    const want = new Set((a?.findings ?? []).map((f) => f.nodeId).filter(Boolean));
    const out: Record<string, { figma?: string; code?: string; diff?: string; pct?: number }> = {};
    for (const r of summary?.results ?? []) {
      if (!r.nodeId || !want.has(r.nodeId) || out[r.nodeId]) continue;
      const file = r.nodeId.replace(/[^\w-]/g, '_'); // as the visual check names them
      const url = (kind: string) => (existsSync(join(dir, r.component, `${file}-${kind}.png`)) ? `/files/p/${encodeURIComponent(this.id)}/visual/${encodeURIComponent(r.component)}/${file}-${kind}.png` : undefined);
      out[r.nodeId] = { figma: url('figma'), code: url('code'), diff: url('diff'), ...(typeof r.diff === 'number' ? { pct: r.diff } : {}) };
    }
    return out;
  }

  /**
   * The visual check, every variant: the design, Storybook and the difference picture, its result and cause, and
   * whether it counts as matching (matched, explained by the renderers, or accepted by a person). For Quality's
   * Visual report tab. Paths are served under /files/p/<id>/.
   */
  visualReport() {
    const dir = join(this.out, 'visual');
    const s = readJson<{ fileKey?: string; version?: string; results?: { component: string; nodeId?: string; name: string; diff: number; cause?: string; detail?: string; verdict?: string; explained?: boolean; error?: string; figmaSize?: [number, number]; codeSize?: [number, number] }[] }>(join(dir, 'summary.json'));
    const a = readAccuracy(this.dir);
    const accepted = new Set((a?.findings ?? []).filter((f) => f.dimension === 'visual' && f.status === 'accepted' && f.nodeId).map((f) => f.nodeId!));
    const base = `/files/p/${encodeURIComponent(this.id)}/visual`;
    const results = (s?.results ?? []).map((r) => {
      const file = r.nodeId?.replace(/[^\w-]/g, '_');
      const url = (kind: string) => (file && existsSync(join(dir, r.component, `${file}-${kind}.png`)) ? `${base}/${encodeURIComponent(r.component)}/${file}-${kind}.png` : undefined);
      const isAccepted = !!r.nodeId && accepted.has(r.nodeId);
      const ok = !r.error && (r.verdict === 'match' || r.explained === true || isAccepted);
      return {
        component: r.component, nodeId: r.nodeId ?? null, name: r.name, diff: r.diff, cause: r.cause ?? null, detail: r.detail ?? null,
        result: r.error ? 'error' : r.verdict === 'match' ? 'match' : isAccepted ? 'accepted' : r.explained ? 'explained' : 'differs',
        ok, error: r.error ?? null, figmaSize: r.figmaSize ?? null, codeSize: r.codeSize ?? null,
        figma: url('figma') ?? null, code: url('code') ?? null, diffImage: url('diff') ?? null,
      };
    });
    const current = a?.figma.version;
    return {
      version: s?.version ?? null, outOfDate: !!(s?.version && current && s.version !== current), results,
      report: existsSync(join(dir, 'report.html')) ? `${base}/report.html` : null,
    };
  }

  /** What the fix loop's brain learned (.ds-sync/brain), and the last run's rounds. */
  brain() {
    const style = readJson<{ rounds?: unknown[]; asked?: number }>(join(checkDir(this.dir), 'style.json'));
    const share = join(this.out, 'brain', 'share.json');
    return { ...brainSummary(this.dir), rounds: style?.rounds ?? [], asked: style?.asked ?? null, share: existsSync(share) ? `/files/p/${encodeURIComponent(this.id)}/brain/share.json` : null };
  }

  /** Figma component set name → generated component name, from the check manifest. */
  private componentOfSet(): Map<string, string> {
    const m = readJson<CheckManifest>(join(checkDir(this.dir), 'manifest.json'));
    return new Map((m?.components ?? []).map((x) => [x.set, x.name]));
  }

  /** Recounts the accuracy account after a person's decision (ACCURACY.md and findings.json). */
  private recount(d: DecisionsFile): Accuracy | undefined {
    const sb = this.sbDir();
    if (!sb) return undefined;
    return writeAccuracy({ baseDir: this.dir, storybookDir: sb, dsSyncVersion: VERSION, date: new Date().toISOString().slice(0, 10), decisions: d });
  }

  /** A person accepts an open finding as it is, with a reason: it counts as explained. */
  acceptFinding(b: Record<string, unknown>, by: string) {
    if (this.s.runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    // One finding, or several (every open difference of one variant, accepted with one reason).
    const ids = Array.isArray(b.findings) ? b.findings : [b.finding];
    if (!ids.length || ids.length > 500 || ids.some((x) => typeof x !== 'string' || !x || x.length > 40)) throw new HttpError(400, 'finding (or findings, at most 500) must be finding ids.');
    const reason = str(b.reason, 'reason', 500)?.trim();
    if (!reason) throw new HttpError(400, 'Say why this difference is acceptable (it is kept with the decision).');
    const all = new Map((readAccuracy(this.dir)?.findings ?? []).map((x) => [x.id, x]));
    const found = (ids as string[]).map((id) => all.get(id));
    if (found.some((f) => !f)) throw new HttpError(404, 'No such finding in the last check.');
    const open = found.filter((f) => f!.status === 'open');
    if (!open.length) throw new HttpError(409, ids.length === 1 ? `This finding is ${found[0]!.status}, not open.` : 'None of these findings is open.');
    const file = this.decisionsPath();
    const d = readJson<DecisionsFile>(file) ?? emptyDecisions();
    const sets = this.componentOfSet();
    // A pixels or test finding can be for a component the layer check does not measure (so not in its manifest): its
    // Figma set then comes from the component registry.
    let registry: ReturnType<ProjectContext['registry']> | undefined;
    const setOf = (f: { set?: string; component: string }) => f.set ?? [...sets].find(([, name]) => name === f.component)?.[0]
      ?? (registry ??= this.registry()).find((r) => r.name === f.component)?.figma.find((x) => x.name)?.name ?? undefined;
    for (const f of open as NonNullable<(typeof found)[number]>[]) {
      const set = setOf(f);
      if (!set) throw new HttpError(409, `The component "${f.component}" is not in the check manifest: run everything again.`);
      const sf = ((d.fixes ??= {})[set] ??= {});
      (sf.accepted ??= []).push({ finding: f.id, reason, summary: `${f.component}${f.variant ? ` › ${f.variant}` : ''}${f.layer ? ` › ${f.layer}` : ''}: ${f.property}${f.expected ? ` ${f.expected}` : ''}${f.actual ? ` → ${f.actual}` : ''}`, by, date: new Date().toISOString().slice(0, 10) });
    }
    writeJson(file, d);
    this.recount(d);
    return { ok: true, accepted: open.length };
  }

  /** Takes back an acceptance: the finding is open again. */
  reopenFinding(b: Record<string, unknown>) {
    if (this.s.runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    const id = str(b.finding, 'finding', 40);
    const file = this.decisionsPath();
    const d = readJson<DecisionsFile>(file);
    let found = false;
    for (const [set, sf] of Object.entries(d?.fixes ?? {})) {
      const before = sf.accepted?.length ?? 0;
      sf.accepted = (sf.accepted ?? []).filter((x) => x.finding !== id);
      if (sf.accepted.length !== before) found = true;
      if (!sf.accepted.length) delete sf.accepted;
      if (!Object.keys(sf).length) delete d!.fixes![set];
    }
    if (!d || !found) throw new HttpError(404, 'This finding was not accepted.');
    if (d.fixes && !Object.keys(d.fixes).length) delete d.fixes;
    writeJson(file, d);
    this.recount(d);
    return { ok: true };
  }

  /** A person reverts a style fix: it is marked rejected (never made again) and its findings go to the review list. */
  revertFix(b: Record<string, unknown>, by: string) {
    if (this.s.runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
    const id = str(b.fix, 'fix', 40);
    const file = this.decisionsPath();
    const d = readJson<DecisionsFile>(file);
    const hit = Object.entries(d?.fixes ?? {}).flatMap(([set, sf]) => (sf.styles ?? []).filter((f) => fixId(set, f) === id))[0];
    if (!d || !hit) throw new HttpError(404, 'No such style fix.');
    if (hit.status === 'rejected') throw new HttpError(409, 'This fix is already reverted.');
    hit.status = 'rejected';
    hit.by = by;
    hit.date = new Date().toISOString().slice(0, 10);
    writeJson(file, d);
    return { ok: true };
  }

  /** Versions across the pipeline, for the sync dashboard. */
  sync() {
    const c = this.config();
    const ex = this.exportDetails(c);
    const b = readBaseline(this.ref);
    const sb = this.sbDir(c);
    const report = sb && existsSync(join(sb, 'GENERATION-REPORT.md')) ? readFileSync(join(sb, 'GENERATION-REPORT.md'), 'utf8') : '';
    const generatedAt = sb && existsSync(join(sb, 'GENERATION-REPORT.md')) ? statSync(join(sb, 'GENERATION-REPORT.md')).mtimeMs : null;
    const sets = this.s.store.changeSets(this.id, 20);
    return {
      export: ex ? { fileName: ex.fileName ?? null, version: ex.version ?? null, exportedAt: ex.exportedAt ?? null, composed: ex.composed ?? null } : null,
      baseline: b ? { version: b.version, syncedAt: b.syncedAt, adopted: !!b.adopted, changeSet: b.changeSet ?? null } : null,
      generated: report ? { version: /version (\S+?)[).,\s]/.exec(report)?.[1] ?? null, at: generatedAt } : null,
      changeSets: sets.map((x) => ({ ...x, items: this.s.store.items(x.id).map((i) => ({ name: i.name, status: i.status, kinds: i.kinds })) })),
      jobs: this.s.store.jobs(this.id, 10),
      quality: this.s.store.quality(this.id, 20),
    };
  }
}

/** Jobs that build or check the code: their failure is the project's. */
const CODE_JOBS = new Set(['build', 'generate', 'apply', 'tests', 'visual', 'quality', 'analyse']);

/** Storybook's id for a title: "Components/Button/Button" → "components-button-button". */
export const storyId = (title: string) => title.toLowerCase().replace(/[^a-z0-9/]+/g, '-').replace(/\//g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

const RESERVED_DRUPAL = new Set(['ds_sync_showcase', 'system', 'node', 'user', 'block', 'olivero', 'claro', 'stark', 'standard', 'minimal', 'drupal', 'core']);

/** The Drupal site is up and has the showcase module, or a clear message why not. */
export async function drupalReachable(site: string): Promise<string> {
  const base = site.replace(/\/+$/, '');
  let res: Response;
  try { res = await fetch(`${base}/ds-sync/showcase`, { signal: AbortSignal.timeout(8000), redirect: 'follow' }); } catch {
    throw new Error(`Nothing answers at ${base}. Start the Drupal site first (for example: vendor/bin/drush runserver 127.0.0.1:8888 in the Drupal folder), then Compare again.`);
  }
  if (res.status === 404) throw new Error(`${base} answers, but /ds-sync/showcase is not there. Install the theme and enable the ds_sync_showcase module (Drupal page → How to install it in Drupal), then drush cr.`);
  if (!res.ok) throw new Error(`${base}/ds-sync/showcase answered ${res.status}. Log in is not needed for the showcase; check the Drupal site's log.`);
  return `${base}/ds-sync/showcase answers: comparing.`;
}
