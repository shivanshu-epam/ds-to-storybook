/**
 * `ds-sync studio`: the ds-sync app, on this machine. Projects, their components, Figma change sets reviewed per
 * component, jobs with live progress, quality and AI review, in a Material 3 page (engine/app, built into
 * studio/app/). The Figma plugin pairs with it to send changes a designer approved.
 *
 * The page runs the same CLI commands a person would type (each step is a child process of this ds-sync), so the app
 * and the terminal always agree. Files and keys stay in each project's folder; the app's own records (projects,
 * change sets, approvals, activity, job and quality history) are in ~/.ds-sync/studio.db.
 *
 * Safety: the server listens on 127.0.0.1 only, accepts only Host 127.0.0.1/localhost (no DNS rebinding) and no
 * foreign Origin, and every /api call needs the random token in the URL the studio opened. Keys are written to .env
 * (owner-only, git-ignored) and never sent back to the page. /plugin/* is the one exception for the Figma plugin's
 * null-origin iframe: CORS "*", and a bearer token from pairing (see plugin-api.ts).
 */
import { readProfile, ROLES, saveProfile } from './profile.ts';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn as nodeSpawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { userInfo } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { claudeAvailable } from '../ai/interpret.ts';
import { VERSION } from '../version.ts';
import { analyse, decide, exportFor, finishApply, ingest, prepareApply, recoverApplying } from './changesets.ts';
import { body, HttpError, send, str } from './http.ts';
import { Busy, JobRunner, StorybookServer, type JobSnapshot, type Spawner, type Step } from './jobs.ts';
import { CORS, pluginRoute } from './plugin-api.ts';
import { CONFIG, ProjectContext, type Shared } from './project.ts';
import { launcherExists, launcherFile, writeLauncher } from './launcher.ts';
import { listFolders, pickFolder } from './folders.ts';
import { coverOf, renderOf } from './renders.ts';
import { Store, studioHome } from './store.ts';

export { pluginManifest, reactDir } from './project.ts';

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
  /** The app's own folder (studio.db); default $DS_SYNC_HOME or ~/.ds-sync. */
  home?: string;
  /** Where "Create on Desktop" writes the launcher (tests); default ~/Desktop. */
  desktop?: string;
  /** List the folder it started in as a project: always (tests, the default), or only when it already has a
   *  ds-sync.config.json and was not removed from the list (the app: a first run starts on the Welcome page). */
  registerCwd?: 'always' | 'if-configured';
}

export interface Studio {
  url: string;
  port: number;
  token: string;
  runner: JobRunner;
  store: Store;
  /** The project of the folder the studio was started in, when it is listed. */
  projectId: string | null;
  close: () => Promise<void>;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.log': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.webp': 'image/webp',
};

/** The built app (engine/app → studio/app); the earlier one-page studio when the app is not built. */
const appDir = () => fileURLToPath(new URL('../../studio/app/', import.meta.url));
const classicPage = () => fileURLToPath(new URL('../../studio/index.html', import.meta.url));
/** The app build this server started with (its main script's hashed name). The server reads the app's files on every
 * request, so a rebuild reaches a running server's pages while the server code stays as it started: the app compares
 * this with its own build and asks for a restart when they differ. */
const appBuildAtStart = (() => { try { return /\/assets\/(index-[\w-]+\.js)/.exec(readFileSync(join(appDir(), 'index.html'), 'utf8'))?.[1] ?? null; } catch { return null; } })();

/** This ds-sync, run again as a child: the same node, flags (tsx in development) and script. */
const selfCli = () => ({ cmd: process.execPath, args: [...process.execArgv, process.argv[1]!] });

const sameToken = (a: string | undefined, b: string) => !!a && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
/** The type of an image, from its first bytes (never from what the client says). */
function imageType(b: Buffer): string | undefined {
  if (b.length > 8 && b[0] === 0x89 && b.toString('latin1', 1, 4) === 'PNG') return 'image/png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length > 6 && b.toString('latin1', 0, 4) === 'GIF8') return 'image/gif';
  return undefined;
}
const cookie = (req: IncomingMessage, name: string) => (req.headers.cookie ?? '').split(';').map((x) => x.trim().split('=')).find(([k]) => k === name)?.[1];
const LEGACY = new Set(['/api/state', '/api/export', '/api/keys', '/api/setup', '/api/proposal', '/api/run', '/api/storybook/stop']);
const DECISIONS = new Set(['approved', 'rejected', 'pending']);

export async function startStudio(o: StudioOptions): Promise<Studio> {
  const cwd = resolve(o.cwd);
  const desktop = o.desktop ?? join(userInfo().homedir, 'Desktop');
  const token = o.token ?? randomBytes(24).toString('base64url');
  const spawn = o.spawn ?? nodeSpawn;
  const runner = new JobRunner(spawn);
  const storybook = new StorybookServer(spawn);
  const store = await Store.open(join(o.home ?? studioHome(), 'studio.db'));
  // Each project's picture (chosen in the app), kept beside studio.db: covers/<project id>.
  const covers = join(o.home ?? studioHome(), 'covers');
  const coverFile = (id: string) => join(covers, id.replace(/[^\w-]/g, ''));

  let claude: boolean | undefined;
  const checkClaude = async () => {
    claude = await (o.claude ?? (() => claudeAvailable()))().catch(() => false);
    return claude;
  };
  void checkClaude();

  const shared: Shared = { runner, storybook, store, cli: o.cli ?? selfCli(), claude: () => claude };
  const contexts = new Map<string, ProjectContext>();
  const project = (id: string): ProjectContext => {
    const p = store.projectById(id);
    if (!p) throw new HttpError(404, 'No such project.');
    let c = contexts.get(id);
    if (!c) { c = new ProjectContext(p.id, p.dir, shared); contexts.set(id, c); }
    return c;
  };
  // Folders taken off the list stay off when the app starts again (until added again by hand).
  const hidden = (): string[] => { try { return JSON.parse(store.setting('hidden-dirs') ?? '[]') as string[]; } catch { return []; } };
  const setHidden = (dirs: string[]) => store.setSetting('hidden-dirs', JSON.stringify([...new Set(dirs)]));
  const listCwd = (o.registerCwd ?? 'always') === 'always'
    || (existsSync(join(cwd, CONFIG)) && !hidden().includes(cwd))
    || store.projects().some((p) => p.dir === cwd);
  let def: ProjectContext | null = listCwd ? project(store.addProject(cwd, basename(cwd)).id) : null;
  // Nothing runs yet: repair change sets left "applying" by a run that was cut off.
  for (const p of store.projects()) {
    try { if (existsSync(p.dir)) recoverApplying(store, { id: p.id, dir: p.dir }); } catch { /* shown as before; the next apply reports it */ }
  }
  const me = () => store.setting('name') || userInfo().username || 'you';

  // ---- jobs: one at a time; the analysis of a change set waits for a running job --------------------------------

  let jobProject: string | null = null;
  const queue: { name: string; steps: Step[]; projectId: string; after?: (job: JobSnapshot) => void }[] = [];
  const startJob = (name: string, steps: Step[], projectId: string, after?: (job: JobSnapshot) => void): number => {
    const { id, done } = runner.start(name, steps);
    jobProject = projectId;
    store.touchProject(projectId);
    void done.then((job) => {
      try { after?.(job); } catch (err) { o.log(`studio: ${err instanceof Error ? err.message : String(err)}`); }
      store.addJob(projectId, { name: job.name, status: job.status, started: job.started, ended: job.ended, steps: job.steps });
      runner.emit('state', { projectId });
      const next = queue.shift();
      if (next) startJob(next.name, next.steps, next.projectId, next.after);
    });
    return id;
  };
  const enqueue = (name: string, steps: Step[], projectId: string, after?: (job: JobSnapshot) => void) => {
    if (runner.running) { queue.push({ name, steps, projectId, ...(after ? { after } : {}) }); runner.emit('state', { projectId }); }
    else startJob(name, steps, projectId, after);
  };
  const analyseLater = (c: ProjectContext, changeSetId: string) => enqueue('analyse', [{
    title: 'Compare the Figma export with the last sync (what changed, per component)',
    task: async (log) => { await analyse(store, c.ref, changeSetId, log); },
  }], c.id);

  // ---- routes -------------------------------------------------------------------------------------------------------

  function serveFile(res: ServerResponse, file: string, root: string, headers: Record<string, string> = {}) {
    const abs = resolve(root, file);
    if (abs !== root && !abs.startsWith(root.endsWith(sep) ? root : root + sep)) throw new HttpError(404, 'Not found.');
    if (!existsSync(abs) || !statSync(abs).isFile()) throw new HttpError(404, 'Not found.');
    res.writeHead(200, {
      'content-type': TYPES[extname(abs).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...headers,
    });
    createReadStream(abs).pipe(res);
  }
  // Reports are shown as they are; they may not call the studio's API.
  const REPORT_CSP = { 'content-security-policy': "default-src 'self' data: 'unsafe-inline'; connect-src 'none'; frame-ancestors 'self'" };
  const APP_HEADERS = {
    'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  };

  async function projectRoute(c: ProjectContext, sub: string, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const m = req.method;
    if (m === 'GET' && sub === '/state') {
      if (url.searchParams.get('refresh') === 'claude') await checkClaude();
      // A cookie for the report links (opened in new tabs, so they cannot send the header).
      res.setHeader('set-cookie', `ds_sync_studio=${token}; HttpOnly; SameSite=Strict; Path=/`);
      return send(res, 200, { ...c.state(), queued: queue.length, jobProject, picture: existsSync(coverFile(c.id)) });
    }
    if (m === 'GET' && sub === '/summary') return send(res, 200, c.summary());
    if (m === 'GET' && sub === '/registry') return send(res, 200, c.registry());
    if (m === 'GET' && sub.startsWith('/registry/')) return send(res, 200, c.component(decodeURIComponent(sub.slice('/registry/'.length))));
    if (m === 'GET' && sub === '/sync') return send(res, 200, c.sync());
    if (m === 'GET' && sub === '/activity') return send(res, 200, store.events(c.id, 100));
    if (m === 'GET' && sub === '/jobs') return send(res, 200, store.jobs(c.id, 50));
    if (m === 'GET' && sub === '/quality/history') return send(res, 200, store.quality(c.id, 50));
    if (m === 'GET' && sub === '/pairing') return send(res, 200, { connections: store.pluginConnections(c.id) });
    if (m === 'GET' && sub === '/findings') return send(res, 200, c.findings());
    if (m === 'GET' && sub === '/brain') return send(res, 200, c.brain());
    if (m === 'GET' && sub === '/visual') return send(res, 200, c.visualReport());
    if (m === 'GET' && sub === '/drupal') return send(res, 200, c.drupal());
    if (m === 'GET' && sub === '/agents') return send(res, 200, c.agents());
    if (m === 'GET' && sub === '/changesets') {
      return send(res, 200, store.changeSets(c.id, 50).map((x) => {
        const items = store.items(x.id);
        return { ...x, counts: { total: items.length, pending: items.filter((i) => i.status === 'pending').length, approved: items.filter((i) => i.status === 'approved' || i.status === 'applied').length, rejected: items.filter((i) => i.status === 'rejected').length } };
      }));
    }
    const csm = /^\/changesets\/([^/]+)(\/[a-z]+)?$/.exec(sub);
    if (m === 'GET' && csm && !csm[2]) {
      const cs = store.changeSetById(csm[1]!);
      if (!cs || cs.projectId !== c.id) throw new HttpError(404, 'No such change set.');
      return send(res, 200, { changeSet: cs, items: store.items(cs.id), approvals: store.approvals(cs.id) });
    }
    if (m === 'POST' && sub === '/export') {
      if (runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
      const { tmp, reader } = await c.receiveExport(req);
      try {
        const r = c.installExport(tmp, reader, Object.fromEntries(url.searchParams));
        store.event(c.id, me(), 'project.export', `Figma export "${r.fileName}" installed.`);
        return send(res, 200, r);
      } finally { rmSync(tmp, { force: true }); }
    }
    if (m === 'POST' && sub === '/cover') {
      // The project's picture: a PNG, JPEG, WebP or GIF, at most 4 MB. An empty body removes it.
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const ch of req) { size += (ch as Buffer).length; if (size > 4e6) throw new HttpError(413, 'The picture is larger than 4 MB.'); chunks.push(ch as Buffer); }
      const img = Buffer.concat(chunks);
      if (!img.length) { rmSync(coverFile(c.id), { force: true }); return send(res, 200, { ok: true, cover: false }); }
      if (!imageType(img)) throw new HttpError(400, 'Choose a PNG, JPEG, WebP or GIF picture.');
      mkdirSync(covers, { recursive: true });
      writeFileSync(coverFile(c.id), img);
      return send(res, 200, { ok: true, cover: true });
    }
    if (m === 'POST' && sub === '/screen-source') {
      if (runner.running) throw new HttpError(409, 'Wait for the running job to finish.');
      const { tmp, reader } = await c.receiveExport(req);
      try { return send(res, 200, c.keepScreenSource(tmp, reader)); } finally { rmSync(tmp, { force: true }); }
    }
    if (m === 'POST' && sub === '/changesets') {
      if (!c.config()) throw new HttpError(409, 'Set the project up first (upload its first export).');
      const { tmp } = await c.receiveExport(req);
      try {
        const { changeSet } = ingest(store, c.ref, tmp, 'app', me());
        analyseLater(c, changeSet.id);
        return send(res, 202, { changeSet: changeSet.id });
      } finally { rmSync(tmp, { force: true }); }
    }
    if (m !== 'POST') throw new HttpError(405, 'Method not allowed.');
    const b = await body(req);
    if (csm && csm[2]) {
      const cs = store.changeSetById(csm[1]!);
      if (!cs || cs.projectId !== c.id) throw new HttpError(404, 'No such change set.');
      switch (csm[2]) {
        case '/decide': {
          const decision = String(b.decision);
          if (!DECISIONS.has(decision)) throw new HttpError(400, 'decision must be approved, rejected or pending.');
          const ids = b.items === 'pending' ? store.items(cs.id).filter((i) => i.status === 'pending').map((i) => i.id) : Array.isArray(b.items) ? b.items.map(String) : [];
          if (!ids.length) throw new HttpError(400, 'Choose at least one item.');
          let r;
          try { r = decide(store, c.ref, cs.id, ids, decision as 'approved', me(), str(b.note, 'note', 500)); } catch (err) { throw new HttpError(409, err instanceof Error ? err.message : String(err)); }
          runner.emit('state', { projectId: c.id }); // counts in the rail, the dashboard and the switcher
          return send(res, 200, r);
        }
        case '/apply': {
          if (cs.status !== 'open') throw new HttpError(409, `This change set is ${cs.status}.`);
          if (!store.items(cs.id).some((i) => i.status === 'approved')) throw new HttpError(409, 'Approve at least one change first.');
          const steps: Step[] = [
            { title: 'Compose the approved changes over the last sync', task: async (log) => { prepareApply(store, c.ref, cs.id, log); } },
            c.ds('Figma → Storybook (generate)', ['generate']),
            ...(b.checks === true ? c.checks() : []),
          ];
          try {
            const id = startJob('apply', steps, c.id, (job) => finishApply(store, c.ref, cs.id, job.steps[0]?.status === 'done' && job.steps[1]?.status === 'done', me(), job.steps.find((x) => x.status === 'failed')?.note));
            return send(res, 202, { id });
          } catch (err) {
            if (err instanceof Busy) throw new HttpError(409, err.message);
            throw err;
          }
        }
        case '/analyse': {
          if (cs.status !== 'failed') throw new HttpError(409, 'Only a change set whose analysis failed is analysed again.');
          store.setChangeSetStatus(cs.id, 'analysing', null);
          analyseLater(c, cs.id);
          return send(res, 202, { changeSet: cs.id });
        }
        case '/discard': {
          if (cs.status !== 'open' && cs.status !== 'failed') throw new HttpError(409, `This change set is ${cs.status}.`);
          store.setChangeSetStatus(cs.id, 'discarded', `Discarded by ${me()}.`);
          store.event(c.id, me(), 'changeset.discarded', `${me()} discarded a change set.`, cs.id);
          runner.emit('state', { projectId: c.id });
          return send(res, 200, { ok: true });
        }
        default: throw new HttpError(404, 'Not found.');
      }
    }
    switch (sub) {
      case '/keys': return send(res, 200, c.keys(b));
      case '/ai/test': {
        const r = await c.testAi(me());
        if (r.ok) await checkClaude();
        return send(res, 200, r);
      }
      case '/setup': {
        const r = await c.setup(b);
        store.event(c.id, me(), 'project.setup', `Project set up from the Figma file "${r.fileName}".`);
        return send(res, 200, r);
      }
      case '/proposal': return send(res, 200, c.editProposal(b));
      case '/run': {
        const name = str(b.job, 'job', 40) ?? '';
        const opts = (b.options as Record<string, unknown> | undefined) ?? {};
        const steps = c.plan(name, opts);
        // A screen or website read from the Screens section goes on to Run everything once the project is set up.
        const then = (name === 'from-screen' || name === 'from-website') && opts.everything === true
          ? (job: JobSnapshot) => { if (job.status === 'done') enqueue('check', c.plan('check', {}), c.id); }
          : undefined;
        try {
          return send(res, 202, { id: startJob(name, steps, c.id, then) });
        } catch (err) {
          if (err instanceof Busy) throw new HttpError(409, err.message);
          throw err;
        }
      }
      case '/storybook/stop': storybook.stop(); return send(res, 200, { ok: true });
      // A person's decisions on the accuracy account: kept in the decisions file, with their name.
      case '/findings/accept': {
        const r = c.acceptFinding(b, me());
        store.event(c.id, me(), 'check.accepted', r.accepted === 1 ? `${me()} accepted a difference from Figma as it is.` : `${me()} accepted ${r.accepted} differences from Figma as they are.`);
        runner.emit('state', { projectId: c.id });
        return send(res, 200, r);
      }
      case '/findings/reopen': {
        const r = c.reopenFinding(b);
        store.event(c.id, me(), 'check.reopened', `${me()} reopened an accepted difference.`);
        runner.emit('state', { projectId: c.id });
        return send(res, 200, r);
      }
      case '/fixes/revert': {
        const r = c.revertFix(b, me());
        store.event(c.id, me(), 'check.reverted', `${me()} reverted a style fix; its differences go to review.`);
        // The fix leaves the CSS when the Storybook is generated again; the account is recounted after it.
        try {
          return send(res, 202, { ...r, job: startJob('generate', [...c.plan('generate', {}), ...c.plan('quality', {})], c.id) });
        } catch (err) {
          if (err instanceof Busy) return send(res, 200, { ...r, job: null });
          throw err;
        }
      }
      case '/pairing': {
        const r = store.pairingCode(c.id);
        store.event(c.id, me(), 'plugin.code', 'A pairing code for the Figma plugin was created.');
        return send(res, 200, r);
      }
      case '/targets/web-components': {
        const r = c.addWebComponents();
        store.event(c.id, me(), 'project.targets', `Web Components added to the outputs (${r.outDir}/).`);
        runner.emit('state', { projectId: c.id });
        return send(res, 200, r);
      }
      case '/pairing/revoke': store.revokeTokens(c.id); store.event(c.id, me(), 'plugin.unpaired', 'Figma plugin connections removed.'); return send(res, 200, { ok: true });
      case '/rename': {
        const name = str(b.name, 'name', 120);
        if (!name?.trim()) throw new HttpError(400, 'Give the project a name.');
        store.renameProject(c.id, name.trim());
        return send(res, 200, { ok: true });
      }
      case '/remove': {
        // Only off the list: the folder and its files stay.
        store.removeProject(c.id);
        rmSync(coverFile(c.id), { force: true });
        contexts.delete(c.id);
        setHidden([...hidden(), c.dir]);
        if (def?.id === c.id) def = null;
        return send(res, 200, { ok: true });
      }
      default: throw new HttpError(404, 'Not found.');
    }
  }

  function addProject(b: Record<string, unknown>) {
    const raw = str(b.dir, 'dir', 1000);
    if (!raw) throw new HttpError(400, 'Give the folder of the project (a full path).');
    const dir = resolve(raw.replace(/^~(?=$|\/)/, userInfo().homedir));
    if (!isAbsolute(raw) && !raw.startsWith('~')) throw new HttpError(400, 'Give a full path, like /Users/you/design-system.');
    if (!existsSync(dir)) {
      if (b.create !== true) throw new HttpError(404, 'This folder does not exist. Tick "Create the folder" to make it.');
      if (!dir.startsWith(userInfo().homedir + sep)) throw new HttpError(400, 'New folders are created inside your home folder only.');
      mkdirSync(dir, { recursive: true });
    } else if (!statSync(dir).isDirectory()) throw new HttpError(400, 'This is a file, not a folder.');
    setHidden(hidden().filter((d) => d !== dir));
    const p = store.addProject(dir, str(b.name, 'name', 120)?.trim() || basename(dir));
    store.event(p.id, me(), 'project.added', `Project "${p.name}" added (${dir}).`);
    return project(p.id).summary();
  }

  let port = 0;
  const hostOk = (h: string | undefined) => h === `127.0.0.1:${port}` || h === `localhost:${port}`;

  const server = createServer(async (req, res) => {
    let path = '';
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      path = url.pathname;
      if (!hostOk(req.headers.host)) throw new HttpError(403, 'Open the studio at 127.0.0.1 or localhost.');
      const origin = req.headers.origin;
      if (path.startsWith('/plugin/')) {
        // The plugin's iframe sends Origin: null; another website is refused even with a token.
        if (origin && origin !== 'null' && !hostOk(origin.replace(/^http:\/\//, ''))) throw new HttpError(403, 'Requests from other sites are not allowed.');
        return await pluginRoute(req, res, path, url, { store, project, analyse: analyseLater });
      }
      if (origin && !hostOk(origin.replace(/^http:\/\//, ''))) throw new HttpError(403, 'Requests from other sites are not allowed.');

      if (req.method === 'GET' && (path === '/' || path === '/index.html')) {
        const app = join(appDir(), 'index.html');
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(existsSync(app) ? APP_HEADERS : { 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }) });
        createReadStream(existsSync(app) ? app : classicPage()).pipe(res);
        return;
      }
      if (req.method === 'GET' && path.startsWith('/assets/')) return serveFile(res, decodeURIComponent(path.slice(1)), resolve(appDir()));
      if (req.method === 'GET' && path.startsWith('/files/')) {
        if (!sameToken(cookie(req, 'ds_sync_studio') ?? url.searchParams.get('t') ?? undefined, token)) throw new HttpError(401, 'Open the studio from the link ds-sync printed.');
        const pm = /^\/files\/p\/([^/]+)\/(.+)$/.exec(path);
        if (pm) return serveFile(res, decodeURIComponent(pm[2]!), project(pm[1]!).out, REPORT_CSP);
        if (!def) throw new HttpError(404, 'Not found.');
        return serveFile(res, decodeURIComponent(path.slice('/files/'.length)), def.out, REPORT_CSP);
      }
      // Figma's renders of a component, for <img> tags (which send the cookie, not the header).
      if (req.method === 'GET' && path.startsWith('/render/')) {
        if (!sameToken(cookie(req, 'ds_sync_studio') ?? url.searchParams.get('t') ?? undefined, token)) throw new HttpError(401, 'Open the studio from the link ds-sync printed.');
        // A project's picture: the one chosen in the app, else the design's largest render.
        const cm = /^\/render\/p\/([^/]+)\/cover$/.exec(path);
        if (cm) {
          const c = project(cm[1]!);
          const own = existsSync(coverFile(c.id)) ? readFileSync(coverFile(c.id)) : undefined;
          const file = own ? undefined : exportFor(store, c.ref, 'current');
          const img = own ?? (file && existsSync(file) ? coverOf(file) : undefined);
          if (!img) throw new HttpError(404, 'No picture for this project.');
          const etag = `"${createHash('sha1').update(img).digest('base64url')}"`;
          const headers = { etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' };
          if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
          res.writeHead(200, { ...headers, 'content-type': imageType(img) ?? 'image/png', 'content-length': String(img.length) });
          res.end(img);
          return;
        }
        const rm = /^\/render\/p\/([^/]+)$/.exec(path);
        const set = url.searchParams.get('set');
        if (!rm || !set) throw new HttpError(404, 'Not found.');
        const c = project(rm[1]!);
        const file = exportFor(store, c.ref, url.searchParams.get('from') ?? 'current');
        const png = file ? renderOf(file, set, url.searchParams.get('variant') ?? undefined) : undefined;
        if (!png) throw new HttpError(404, 'No render of this component in the export.');
        // Revalidated every time: "current" and "baseline" change when a change set is applied.
        const etag = `"${createHash('sha1').update(png).digest('base64url')}"`;
        const headers = { etag, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' };
        if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return; }
        res.writeHead(200, { ...headers, 'content-type': 'image/png', 'content-length': String(png.length) });
        res.end(png);
        return;
      }
      if (!path.startsWith('/api/')) throw new HttpError(404, 'Not found.');
      // EventSource cannot send headers: the event stream takes the token in the query.
      const given = (req.headers['x-ds-sync-token'] as string | undefined) ?? (path === '/api/events' ? url.searchParams.get('t') ?? undefined : undefined);
      if (!sameToken(given, token)) throw new HttpError(401, 'Open the studio from the link ds-sync printed.');
      // The cookie lets <img> and report links (which cannot send the header) through; set it on the first call.
      if (cookie(req, 'ds_sync_studio') !== token) res.setHeader('set-cookie', `ds_sync_studio=${token}; HttpOnly; SameSite=Strict; Path=/`);

      if (req.method === 'GET' && path === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        const after = Number(req.headers['last-event-id'] ?? url.searchParams.get('after') ?? 0) || 0;
        const off = runner.subscribe(after, (e) => res.write(`id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`));
        const ping = setInterval(() => res.write(': ping\n\n'), 15_000);
        req.on('close', () => { off(); clearInterval(ping); });
        return;
      }
      const pm = /^\/api\/projects\/([^/]+)(\/.*)$/.exec(path);
      if (pm) return await projectRoute(project(pm[1]!), pm[2]!, req, res, url);
      if (LEGACY.has(path)) {
        if (!def) throw new HttpError(404, 'No project for the folder the app was started in. Use /api/projects/<id>/….');
        return await projectRoute(def, path.slice('/api'.length), req, res, url);
      }

      if (req.method === 'GET' && path === '/api/projects') return send(res, 200, { home: def?.id ?? null, projects: store.projects().map((p) => project(p.id).summary()) });
      if (req.method === 'GET' && path === '/api/activity') {
        const names = new Map(store.projects().map((p) => [p.id, project(p.id).name()]));
        return send(res, 200, store.events(undefined, 60).map((e) => ({ ...e, project: e.projectId ? names.get(e.projectId) ?? null : null })));
      }
      if (req.method === 'GET' && path === '/api/jobs') return send(res, 200, { current: runner.job ?? null, jobProject, queued: queue.length, history: store.jobs(undefined, 50) });
      // Choosing a folder: the system's dialog (Finder on a Mac), or the folders inside one for the app's own browser.
      if (req.method === 'POST' && path === '/api/pick-folder') {
        const b = await body(req);
        return send(res, 200, await pickFolder({ start: str(b.start, 'start', 1000), prompt: str(b.prompt, 'prompt', 120) }));
      }
      if (req.method === 'GET' && path === '/api/folders') return send(res, 200, listFolders(url.searchParams.get('dir') ?? undefined));
      if (req.method === 'GET' && path === '/api/settings') return send(res, 200, { ...readProfile(store), name: me(), roles: ROLES, seed: googleSeed(store), theme: store.setting('theme') ?? 'system', version: VERSION, app: appBuildAtStart });
      if (req.method === 'GET' && path === '/api/launcher') return send(res, 200, { file: launcherFile(desktop), exists: launcherExists(desktop), os: process.platform, folder: cwd });
      if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed.');
      const b = await body(req);
      switch (path) {
        case '/api/projects': return send(res, 200, addProject(b));
        // A file to double-click that opens this app (this folder), so nobody has to type in a terminal again.
        case '/api/launcher': {
          const file = writeLauncher({ dir: desktop, folder: cwd, cli: shared.cli });
          store.event(null, me(), 'app.launcher', `A launcher to open ds-sync was saved: ${file}`);
          return send(res, 200, { file });
        }
        case '/api/launcher/reveal': {
          const file = launcherFile(desktop);
          if (!existsSync(file)) throw new HttpError(404, 'Create the launcher first.');
          reveal(file);
          return send(res, 200, { ok: true });
        }
        case '/api/stop': return send(res, 200, { stopped: runner.stop() });
        case '/api/settings': {
          const name = str(b.name, 'name', 80);
          const seed = str(b.seed, 'seed', 7);
          const theme = str(b.theme, 'theme', 10);
          if (seed && !/^#[0-9a-fA-F]{6}$/.test(seed)) throw new HttpError(400, 'The theme colour is a hex colour like #174EA6.');
          if (theme && !['light', 'dark', 'system'].includes(theme)) throw new HttpError(400, 'theme must be light, dark or system.');
          try { saveProfile(store, b); } catch (err) { throw new HttpError(400, err instanceof Error ? err.message : String(err)); }
          if (name !== undefined) store.setSetting('name', name.trim());
          if (seed) store.setSetting('seed', seed);
          if (theme) store.setSetting('theme', theme);
          return send(res, 200, { ok: true });
        }
        default: throw new HttpError(404, 'Not found.');
      }
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) o.log(`studio: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
      if (!res.headersSent) send(res, status, { error: err instanceof Error ? err.message : String(err) }, path.startsWith('/plugin/') ? CORS : {});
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

  let closed = false;
  return {
    url, port, token, runner, store, projectId: def?.id ?? null,
    close: async () => {
      if (closed) return; // a second close (tests, Ctrl-C twice) does nothing
      closed = true;
      runner.stop();
      storybook.stop();
      server.closeAllConnections();
      await new Promise<void>((ok) => server.close(() => ok()));
      store.close();
    },
  };
}

/** Shows a file in Finder (or Explorer, or the file manager). */
function reveal(file: string) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', ['-R', file]] : process.platform === 'win32' ? ['explorer', [`/select,${file}`]] : ['xdg-open', [dirname(file)]];
  try { nodeSpawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* nothing to show */ }
}

export function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    nodeSpawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch { /* the URL is printed too */ }
}

/** Google blue is the default since 10 Dec: a seed still at the old default (indigo) moves to it once. */
function googleSeed(store: Store): string {
  if (store.setting('seedGoogle') !== '2') {
    if (['#5A6596', '#0B57D0'].includes((store.setting('seed') ?? '').toUpperCase())) store.setSetting('seed', '#174EA6');
    store.setSetting('seedGoogle', '2');
  }
  return store.setting('seed') ?? '#174EA6';
}
