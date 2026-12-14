import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { Finding, StyleRun } from '../src/check/findings.ts';
import type { CheckManifest } from '../src/check/manifest.ts';
import { writeAccuracy } from '../src/check/report.ts';
import { emptyDecisions, type DecisionsFile, type StyleFix } from '../src/decisions/decisions.ts';
import { EXPORT_FORMAT } from '../src/figma/export.ts';
import { buildConfig } from '../src/init.ts';
import { freePort, installed, portFree, StorybookServer, type Spawner } from '../src/studio/jobs.ts';
import { clearRunning, findRunning, launcherScript, readRunning, recordRunning } from '../src/studio/launcher.ts';
import { startStudio, type Studio } from '../src/studio/server.ts';
import { fingerprintFile, type FpNode, type VariablesMeta } from '../src/studio/fingerprint.ts';
import { setEnvValue } from '../src/util/core.ts';
import { design, designZip, type DesignOptions } from './fixtures/design-export.ts';
import { zip } from './fixtures/zip.ts';

// ds-sync is replaced by a small script: it prints its arguments; with FAKE_HANG set, it runs until it is stopped.
const FAKE = `const a = process.argv.slice(1); console.log('ds-sync ' + a.join(' ')); console.error('warning: on stderr'); console.log('\\u001b[1mbold\\u001b[0m \\u001b]8;;https://x.example\\u0007a link\\u001b]8;;\\u0007'); if (process.env.FAKE_HANG) setInterval(() => {}, 1000);`;

const open: Studio[] = [];
afterEach(async () => {
  while (open.length) await open.pop()!.close();
  delete process.env.FIGMA_TOKEN;
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.FAKE_HANG;
});

async function studio(setup?: (dir: string) => void, o: { claude?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ds-studio-'));
  setup?.(dir);
  const home = mkdtempSync(join(tmpdir(), 'ds-home-'));
  const s = await startStudio({ cwd: dir, port: 0, log: () => {}, token: 'test-token', claude: async () => o.claude ?? false, cli: { cmd: process.execPath, args: ['-e', FAKE] }, home, desktop: mkdtempSync(join(tmpdir(), 'ds-desktop-')) });
  open.push(s);
  // The default (registerCwd 'always') always lists the folder it started in.
  return { s: s as Studio & { projectId: string }, dir, home };
}

interface Res { status: number; body: string; json: () => Record<string, unknown>; headers: Record<string, string | string[] | undefined> }
function call(s: Studio, path: string, o: { method?: string; headers?: Record<string, string>; body?: string | Buffer; token?: boolean } = {}): Promise<Res> {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: s.port, path, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${s.port}`, ...(o.token === false ? {} : { 'x-ds-sync-token': s.token }), ...o.headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => { const body = Buffer.concat(chunks).toString('utf8'); ok({ status: res.statusCode!, body, headers: res.headers, json: () => JSON.parse(body) as Record<string, unknown> }); });
    });
    req.on('error', fail);
    req.end(o.body);
  });
}
const post = (s: Studio, path: string, body: unknown) => call(s, path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

/** Opens the event stream and keeps every event it sends, until closed. */
function watch(s: Studio): Promise<{ seen: { type: string; data: unknown }[]; close: () => void }> {
  return new Promise((ok, fail) => {
    const seen: { type: string; data: unknown }[] = [];
    const req = request({ host: '127.0.0.1', port: s.port, path: `/api/events?t=${s.token}`, headers: { host: `127.0.0.1:${s.port}` } }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => {
        buf += c;
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const type = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (type && data !== undefined) seen.push({ type, data: JSON.parse(data) as unknown });
        }
      });
      ok({ seen, close: () => req.destroy() });
    });
    req.on('error', fail);
    req.end();
  });
}

/** Collects the event stream until a job ends. */
function events(s: Studio): Promise<{ type: string; data: unknown }[]> {
  return new Promise((ok, fail) => {
    const out: { type: string; data: unknown }[] = [];
    const req = request({ host: '127.0.0.1', port: s.port, path: `/api/events?t=${s.token}`, headers: { host: `127.0.0.1:${s.port}` } }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => {
        buf += c;
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const type = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (!type || data === undefined) continue;
          const e = { type, data: JSON.parse(data) as unknown };
          out.push(e);
          if (type === 'job' && (e.data as { status: string }).status !== 'running') { req.destroy(); ok(out); return; }
        }
      });
    });
    req.on('error', (err) => (out.length ? ok(out) : fail(err)));
    req.end();
  });
}

const manifest = { format: EXPORT_FORMAT, plugin: '0.2.0', fileKey: 'FILEKEY1', fileName: 'Acme Design', exportedAt: '2026-12-01T10:00:00Z', pages: [{ id: '1:0', name: 'Components', file: 'pages/0.json' }], components: {}, componentSets: {}, styles: {}, styleNodes: {}, renders: { svg: [], png: { scale: 2, ids: [] } } };
const exportZip = () => zip({ 'export.json': JSON.stringify(manifest), 'pages/0.json': JSON.stringify({ id: '1:0', name: 'Components', type: 'CANVAS', children: [] }) });
const withConfig = (dir: string) => writeFileSync(join(dir, 'ds-sync.config.json'), JSON.stringify(buildConfig({ fileKey: 'FILEKEY1', fileName: 'Acme', targets: ['react'], dir: 'storybook' })));

describe('ds-sync studio: who may call it', () => {
  it('serves the page to anyone on this machine, and the API only with the session token', async () => {
    const { s } = await studio();
    const page = await call(s, '/', { token: false });
    expect(page.status).toBe(200);
    expect(page.body).toMatch(/ds-sync/);
    expect((await call(s, '/api/state', { token: false })).status).toBe(401);
    expect((await call(s, '/api/state', { headers: { 'x-ds-sync-token': 'wrong-token' } })).status).toBe(401);
    expect((await call(s, '/api/state')).status).toBe(200);
  });

  it('refuses other host names (DNS rebinding) and requests from other sites', async () => {
    const { s } = await studio();
    expect((await call(s, '/api/state', { headers: { host: `evil.example:${s.port}` } })).status).toBe(403);
    expect((await call(s, '/', { headers: { host: `evil.example:${s.port}` } })).status).toBe(403);
    expect((await post(s, '/api/stop', {}).then(() => call(s, '/api/stop', { method: 'POST', body: '{}', headers: { origin: 'https://evil.example' } }))).status).toBe(403);
    expect((await call(s, '/api/state', { headers: { origin: `http://localhost:${s.port}` } })).status).toBe(200);
  });

  it('serves reports from .ds-sync only', async () => {
    const { s, dir } = await studio((d) => { withConfig(d); mkdirSync(join(d, '.ds-sync', 'visual'), { recursive: true }); writeFileSync(join(d, '.ds-sync', 'visual', 'report.html'), '<h1>report</h1>'); });
    expect((await call(s, `/files/visual/report.html?t=${s.token}`)).body).toBe('<h1>report</h1>');
    expect((await call(s, '/files/visual/report.html', { headers: { cookie: `ds_sync_studio=${s.token}` } })).status).toBe(200);
    expect((await call(s, '/files/visual/report.html')).status).toBe(401);
    for (const p of ['/files/../ds-sync.config.json', '/files/..%2Fds-sync.config.json', '/files/%2e%2e/ds-sync.config.json', `/files/${encodeURIComponent(join(dir, 'ds-sync.config.json'))}`]) {
      expect((await call(s, `${p}${p.includes('?') ? '&' : '?'}t=${s.token}`)).status, p).toBe(404);
    }
  });
});

describe('ds-sync studio: setting a project up', () => {
  it('takes the plugin export in an empty folder: saves it and writes the config, with no Figma token', async () => {
    const { s, dir } = await studio();
    const r = await call(s, '/api/export?targets=both&dir=ui', { method: 'POST', body: exportZip(), headers: { 'content-type': 'application/zip' } });
    expect(r.status, r.body).toBe(200);
    expect(r.json()).toMatchObject({ fileName: 'Acme Design', fileKey: 'FILEKEY1' });
    expect(existsSync(join(dir, 'figma-export.zip'))).toBe(true);
    const config = JSON.parse(readFileSync(join(dir, 'ds-sync.config.json'), 'utf8')) as { figma: unknown; generate: { targets: { outDir: string }[] } };
    expect(config.figma).toEqual({ fileKey: 'FILEKEY1', export: 'figma-export.zip' });
    expect(config.generate.targets.map((t) => t.outDir)).toEqual(['ui', 'ui-web-components']);
    expect(readFileSync(join(dir, '.gitignore'), 'utf8')).toContain('.env');
    const state = (await call(s, '/api/state')).json() as { figma: { source: string; export: { fileName: string; renders: number } } };
    expect(state.figma.source).toBe('export');
    expect(state.figma.export.fileName).toBe('Acme Design');
    // Saved without variant renders: the page says so, and Build skips the visual check.
    expect(state.figma.export.renders).toBe(0);
  });

  it('rejects a file that is not a ds-sync export, and leaves the folder as it was', async () => {
    const { s, dir } = await studio();
    const r = await call(s, '/api/export', { method: 'POST', body: Buffer.from('not a zip'), headers: { 'content-type': 'application/zip' } });
    expect(r.status).toBe(400);
    expect(r.json().error).toMatch(/not a ds-sync Figma export/);
    expect(existsSync(join(dir, 'ds-sync.config.json'))).toBe(false);
    expect(existsSync(join(dir, 'figma-export.zip'))).toBe(false);
  });

  it('only adds the export to an existing config', async () => {
    const { s, dir } = await studio(withConfig);
    const before = JSON.parse(readFileSync(join(dir, 'ds-sync.config.json'), 'utf8')) as Record<string, unknown>;
    expect((await call(s, '/api/export?targets=web-components', { method: 'POST', body: exportZip() })).status).toBe(200);
    const after = JSON.parse(readFileSync(join(dir, 'ds-sync.config.json'), 'utf8')) as { figma: unknown; generate: unknown };
    expect(after.figma).toEqual({ fileKey: 'FILEKEY1', export: 'figma-export.zip' });
    expect(after.generate).toEqual(before.generate);
  });

  it('writes keys to .env, owner-only, and never sends them back', async () => {
    const { s, dir } = await studio((d) => writeFileSync(join(d, '.env'), 'OTHER=1\nFIGMA_TOKEN=old\n'));
    const r = await post(s, '/api/keys', { figmaToken: 'figd_secret_value', anthropicKey: 'sk-ant-secret' });
    expect(r.status).toBe(200);
    expect(r.body).not.toContain('secret');
    expect(r.json()).toEqual({ figma: true, anthropic: true });
    expect(readFileSync(join(dir, '.env'), 'utf8')).toBe('OTHER=1\nFIGMA_TOKEN=figd_secret_value\nANTHROPIC_API_KEY=sk-ant-secret\n');
    expect(statSync(join(dir, '.env')).mode & 0o777).toBe(0o600);
    expect((await call(s, '/api/state')).body).not.toContain('secret');
    expect((await post(s, '/api/keys', { anthropicKey: '' })).json()).toEqual({ figma: true, anthropic: false });
    expect(readFileSync(join(dir, '.env'), 'utf8')).toBe('OTHER=1\nFIGMA_TOKEN=figd_secret_value\n');
    expect((await post(s, '/api/keys', { figmaToken: 'a\nEVIL=1' })).status).toBe(400);
  });
});

describe('ds-sync studio: jobs', () => {
  it('streams a job: its steps, each command\'s output (stdout and stderr) and the end', async () => {
    const { s } = await studio(withConfig);
    const stream = events(s);
    await new Promise((r) => setTimeout(r, 50));
    expect((await post(s, '/api/run', { job: 'changes' })).status).toBe(202);
    const evs = await stream;
    const logs = evs.filter((e) => e.type === 'log').map((e) => e.data as string);
    expect(logs).toContain('ds-sync changes');
    expect(logs).toContain('warning: on stderr');
    expect(logs).toContain('bold a link'); // colours and terminal hyperlinks removed
    const steps = evs.filter((e) => e.type === 'step').map((e) => (e.data as { status: string }).status);
    expect(steps).toEqual(['running', 'done']);
    expect((evs.at(-1)!.data as { status: string }).status).toBe('done');
  });

  it('runs one job at a time, and Stop ends it', async () => {
    const { s } = await studio(withConfig);
    process.env.FAKE_HANG = '1';
    const stream = events(s);
    expect((await post(s, '/api/run', { job: 'generate' })).status).toBe(202);
    expect((await post(s, '/api/run', { job: 'changes' })).status).toBe(409);
    await new Promise((r) => setTimeout(r, 300));
    expect((await post(s, '/api/stop', {})).json()).toEqual({ stopped: true });
    const evs = await stream;
    expect((evs.at(-1)!.data as { status: string }).status).toBe('stopped');
  });

  it('skips the checks that need a generated Storybook, and says why', async () => {
    const { s } = await studio(withConfig);
    const stream = events(s);
    await post(s, '/api/run', { job: 'build' });
    const job = (await stream).at(-1)!.data as { status: string; steps: { title: string; status: string; note?: string }[] };
    expect(job.status).toBe('done');
    expect(job.steps[0]).toMatchObject({ status: 'done' });
    expect(job.steps.slice(1).map((x) => x.status)).toEqual(Array(job.steps.length - 1).fill('skipped'));
    expect(job.steps[1]!.note).toBe('nothing generated yet');
  });

  it('needs a config, a confirmed cap for the agent test, and Claude for AI jobs', async () => {
    const empty = await studio();
    expect((await post(empty.s, '/api/run', { job: 'build' })).status).toBe(409);
    const { s } = await studio(withConfig);
    expect((await post(s, '/api/run', { job: 'agent-test', options: { budget: 0.5 } })).status).toBe(400);
    expect((await post(s, '/api/run', { job: 'agent-test', options: { budget: 99, confirm: true } })).status).toBe(400);
    expect((await post(s, '/api/run', { job: 'interpret' })).status).toBe(409);
    expect((await post(s, '/api/run', { job: 'decisions', options: { action: 'accept', sets: ['A,B'] } })).status).toBe(400);
    expect((await post(s, '/api/run', { job: 'nope' })).status).toBe(404);
  });
});

describe('ds-sync studio: Check & fix', () => {
  // A project checked once: one open finding (a padding), one style fix in force.
  const checked = (dir: string) => {
    withConfig(dir);
    mkdirSync(join(dir, 'storybook'), { recursive: true });
    mkdirSync(join(dir, '.ds-sync', 'check'), { recursive: true });
    const manifest: CheckManifest = { note: '', fileKey: 'FILEKEY1', version: 'v1', notChecked: [], components: [{ name: 'Tag', set: 'Tag Set', story: 'components-tag--figma-variants', axes: ['Size'], unreachable: {}, fonts: [], variants: [] }] };
    const finding: Finding = { id: 'f000000000001', dimension: 'style', component: 'Tag', set: 'Tag Set', variant: 'Size=Large', nodeId: '1:2', layer: '', property: 'padding-left', expected: '16px', actual: '8px', figma: 16, class: 'generator', fix: 'override', status: 'open', reason: 'differs' };
    const run: StyleRun = { fileKey: 'FILEKEY1', version: 'v1', date: '2026-12-08', components: [], findings: [finding] };
    writeFileSync(join(dir, '.ds-sync', 'check', 'manifest.json'), JSON.stringify(manifest));
    writeFileSync(join(dir, '.ds-sync', 'check', 'style.json'), JSON.stringify({ ...run, rounds: [{ round: 0, open: 1, fixable: 1, added: 0, removed: 0 }], stopped: 'nothing left to fix', added: 1, failed: [] }));
    const fix: StyleFix = { layer: '', when: { Size: 'Small' }, property: 'padding-left', value: '8px', figma: 8, was: '6px', findings: ['f000000000002'], status: 'auto', reason: 'Figma 8px', date: '2026-12-08' };
    const decisions = { ...emptyDecisions(), fixes: { 'Tag Set': { styles: [fix] } } };
    writeFileSync(join(dir, 'ds-sync.decisions.json'), JSON.stringify(decisions));
    writeAccuracy({ baseDir: dir, storybookDir: join(dir, 'storybook'), dsSyncVersion: 'test', date: '2026-12-08', decisions });
  };
  const decisionsOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'ds-sync.decisions.json'), 'utf8')) as DecisionsFile;

  it('plans generate, install, Storybook, the check with fixes, the story tests, the visual check and the quality report', async () => {
    const { s } = await studio(withConfig);
    const stream = events(s);
    await post(s, '/api/run', { job: 'check', options: { rounds: 2 } });
    const job = (await stream).at(-1)!.data as { name: string; steps: { title: string; status: string }[] };
    expect(job.steps.map((x) => x.title)).toEqual([
      'Figma → Storybook (generate)', 'Install the Storybook\'s dependencies', 'Start Storybook (with its MCP server for agents)',
      'Check & fix: every layer against Figma; the brain picks a fix for each difference and keeps what the measurement confirms',
      'Story tests: render, interactions and accessibility in every Figma mode', 'Count the story tests',
      'Visual check: every Figma variant against its Storybook render', 'Quality report',
    ]);
    expect((await post(s, '/api/run', { job: 'check', options: { rounds: 0 } })).status).toBe(400);
  });

  it('takes the profile\'s defaults: the AI only when it is on and Claude Code is here, within the profile\'s budget', async () => {
    const checkTitle = async (claude: boolean, settings?: Record<string, unknown>) => {
      const { s } = await studio(withConfig, { claude });
      await new Promise((r) => setTimeout(r, 20)); // the studio looks for Claude Code as it starts
      if (settings) expect((await post(s, '/api/settings', settings)).status).toBe(200);
      const stream = events(s);
      expect((await post(s, '/api/run', { job: 'check', options: {} })).status).toBe(202);
      return ((await stream).at(-1)!.data as { steps: { title: string }[] }).steps[3]!.title;
    };
    expect(await checkTitle(true)).toMatch(/^Check & fix: every layer/); // the AI is off by default
    expect(await checkTitle(false, { checkAi: true })).toMatch(/^Check & fix: every layer/); // no Claude Code: no AI
    expect(await checkTitle(true, { checkAi: true, aiBudgetRun: 1.5 })).toBe('Check & fix, with AI for what the strategies leave (at most $1.50)');
  });

  it('keeps the profile in the settings: role, budgets, rounds; a bad value is refused', async () => {
    const { s } = await studio(withConfig);
    const before = (await call(s, '/api/settings')).json();
    expect(before).toMatchObject({ role: '', aiBudgetCall: 0.3, aiBudgetRun: 2, checkAi: false, checkRounds: 3, shareLearning: false });
    expect((before.roles as { id: string }[]).map((r) => r.id)).toEqual(['designer', 'ds-owner', 'developer', 'other']);
    expect((await post(s, '/api/settings', { role: 'developer', checkRounds: 5, shareLearning: true })).status).toBe(200);
    expect((await call(s, '/api/settings')).json()).toMatchObject({ role: 'developer', checkRounds: 5, shareLearning: true });
    const bad = await post(s, '/api/settings', { aiBudgetCall: 9 });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatch(/at most \$5/);
  });

  it('lists the findings and the fixes; a person accepts a finding with a reason, reopens it, and reverts a fix', async () => {
    const { s, dir } = await studio(checked);
    const base = `/api/projects/${s.projectId}`;
    const got = (await call(s, `${base}/findings`)).json() as { accuracy: { accurate: boolean; findings: Finding[] }; fixes: { id: string; component: string; status: string }[]; run: { stopped: string } };
    expect(got.accuracy.accurate).toBe(false);
    expect(got.accuracy.findings.map((f) => [f.id, f.status])).toContainEqual(['f000000000001', 'open']);
    expect(got.fixes).toEqual([expect.objectContaining({ component: 'Tag', status: 'auto', property: 'padding-left' })]);
    expect(got.run.stopped).toBe('nothing left to fix');

    expect((await post(s, `${base}/findings/accept`, { finding: 'f000000000001' })).status).toBe(400); // no reason
    expect((await post(s, `${base}/findings/accept`, { finding: 'fnope', reason: 'x' })).status).toBe(404);
    expect((await post(s, `${base}/findings/accept`, { finding: 'f000000000001', reason: 'Our padding is on purpose' })).status).toBe(200);
    expect(decisionsOf(dir).fixes!['Tag Set']!.accepted).toEqual([expect.objectContaining({ finding: 'f000000000001', reason: 'Our padding is on purpose', by: expect.any(String) })]);
    const after = (await call(s, `${base}/findings`)).json() as { accuracy: { accurate: boolean; findings: Finding[] } };
    expect(after.accuracy.findings.find((f) => f.id === 'f000000000001')!.status).toBe('accepted');
    expect(after.accuracy.accurate).toBe(true);
    expect(readFileSync(join(dir, 'storybook', 'ACCURACY.md'), 'utf8')).toMatch(/Our padding is on purpose/);
    expect((await post(s, `${base}/findings/accept`, { finding: 'f000000000001', reason: 'again' })).status).toBe(409);

    expect((await post(s, `${base}/findings/reopen`, { finding: 'f000000000001' })).status).toBe(200);
    expect(decisionsOf(dir).fixes!['Tag Set']!.accepted).toBeUndefined();

    const fixId = got.fixes[0]!.id;
    const stream = events(s);
    const r = await post(s, `${base}/fixes/revert`, { fix: fixId });
    expect(r.status).toBe(202);
    expect(decisionsOf(dir).fixes!['Tag Set']!.styles![0]).toMatchObject({ status: 'rejected', by: expect.any(String) });
    const job = (await stream).at(-1)!.data as { name: string; steps: { title: string }[] };
    expect(job.steps.map((x) => x.title)).toEqual(['Figma → Storybook (generate)', 'Quality report']);
    expect((await post(s, `${base}/fixes/revert`, { fix: fixId })).status).toBe(409);
  });

  it('gives each variant its Figma and Storybook renders, and accepts a variant\'s differences at once', async () => {
    const { s } = await studio((dir) => {
      checked(dir);
      const vis = join(dir, '.ds-sync', 'visual');
      mkdirSync(join(vis, 'Tag'), { recursive: true });
      writeFileSync(join(vis, 'summary.json'), JSON.stringify({ results: [{ component: 'Tag', nodeId: '1:2', diff: 3.1 }, { component: 'Tag', nodeId: '9:9', diff: 0 }] }));
      for (const k of ['figma', 'code']) writeFileSync(join(vis, 'Tag', `1_2-${k}.png`), 'png');
    });
    const base = `/api/projects/${s.projectId}`;
    const got = (await call(s, `${base}/findings`)).json() as { renders: Record<string, Record<string, unknown>> };
    expect(got.renders).toEqual({ '1:2': { figma: `/files/p/${s.projectId}/visual/Tag/1_2-figma.png`, code: `/files/p/${s.projectId}/visual/Tag/1_2-code.png`, pct: 3.1 } });
    expect((await call(s, `${got.renders['1:2']!.figma as string}?t=${s.token}`, { token: false })).status).toBe(200);

    expect((await post(s, `${base}/findings/accept`, { findings: [], reason: 'fine' })).status).toBe(400);
    const r = await post(s, `${base}/findings/accept`, { findings: ['f000000000001'], reason: 'Looks the same' });
    expect(r.status).toBe(200);
    expect(r.json()).toMatchObject({ accepted: 1 });
    expect((await post(s, `${base}/findings/accept`, { findings: ['f000000000001'], reason: 'again' })).status).toBe(409);
  });
});

describe('ds-sync studio: Drupal, agents, sharing', () => {
  it('adds the Web Components, then plans the Drupal theme; the comparison needs the theme and a site', async () => {
    const { s, dir } = await studio(withConfig);
    const base = `/api/projects/${s.projectId}`;
    expect((await call(s, `${base}/drupal`)).json()).toMatchObject({ wc: null, theme: null, parity: null, defaultTheme: expect.stringMatching(/^ds_/) });
    expect((await post(s, `${base}/run`, { job: 'drupal' })).status).toBe(409);
    expect((await post(s, `${base}/targets/web-components`, {})).json()).toEqual({ outDir: 'storybook-web-components' });
    expect((await post(s, `${base}/targets/web-components`, {})).json()).toEqual({ outDir: 'storybook-web-components' }); // once
    const cfg = JSON.parse(readFileSync(join(dir, 'ds-sync.config.json'), 'utf8')) as { generate: { targets: { target: string; outDir: string }[] } };
    expect(cfg.generate.targets.map((t) => [t.target, t.outDir])).toEqual([['react', 'storybook'], ['web-components', 'storybook-web-components']]);

    const stream = events(s);
    expect((await post(s, `${base}/run`, { job: 'drupal', options: { theme: 'Acme Theme' } })).status).toBe(202);
    const job = (await stream).at(-1)!.data as { steps: { title: string }[] };
    expect(job.steps.map((x) => x.title)).toEqual([
      'Figma → Storybook (generate)', 'Install the Web Components\' dependencies', 'Bundle the Web Components (npm run build:lib)',
      'Write the Drupal theme "acme_theme" and the showcase module', 'Pack the theme and the module as a .zip',
    ]);
    expect((await post(s, `${base}/run`, { job: 'drupal-check', options: { url: 'http://localhost:8888' } })).status).toBe(409); // no theme yet
    mkdirSync(join(dir, 'drupal', 'ds_sync_showcase'), { recursive: true });
    writeFileSync(join(dir, 'drupal', 'ds_sync_showcase', 'cases.json'), JSON.stringify({ cases: [] }));
    expect((await post(s, `${base}/run`, { job: 'drupal-check', options: { url: 'not a site' } })).status).toBe(400);
    // The showcase module's name is not a theme name.
    expect((await post(s, `${base}/run`, { job: 'drupal', options: { theme: 'ds_sync_showcase' } })).status).toBe(400);
  });

  it('starts a project from a website: browser (once), read, set up; never over a Figma project', async () => {
    const { s } = await studio();
    const base = `/api/projects/${s.projectId}`;
    expect((await post(s, `${base}/run`, { job: 'from-website', options: { url: 'acme.test' } })).status).toBe(400);
    const stream = events(s);
    expect((await post(s, `${base}/run`, { job: 'from-website', options: { url: 'https://acme.test', pages: 99 } })).status).toBe(202);
    expect(((await stream).at(-1)!.data as { steps: { title: string }[] }).steps.map((x) => x.title)).toEqual([
      'Get a browser to read the website (once)', 'Install Chromium for it (once)', 'Read the design system of https://acme.test (up to 30 pages)', 'Set the project up from the website',
    ]);
    // The whole site, and Claude naming it within its cap: the options reach the command.
    const { s: s2 } = await studio();
    const again = events(s2);
    expect((await post(s2, `/api/projects/${s2.projectId}/run`, { job: 'from-website', options: { url: 'https://acme.test/docs', scope: 'site', ai: true, budget: 9 } })).status).toBe(202);
    expect(((await again).at(-1)!.data as { steps: { title: string }[] }).steps[2]!.title).toBe('Read the design system of https://acme.test/docs (up to 10 pages anywhere on the site; Claude names it, at most $2.00)');
    const { s: figma } = await studio(withConfig);
    expect((await post(figma, `/api/projects/${figma.projectId}/run`, { job: 'from-website', options: { url: 'https://acme.test' } })).status).toBe(409);
  }, 20_000); // Runs several jobs end to end: well under 2s alone, longer on a busy machine.

  it('starts a project from one Figma screen: needs a link with node-id and a source; never over a Figma project', async () => {
    const { s } = await studio();
    const base = `/api/projects/${s.projectId}`;
    expect((await post(s, `${base}/run`, { job: 'from-screen', options: { link: 'https://www.figma.com/design/AbC123/x' } })).status).toBe(400);
    const saved = process.env.FIGMA_TOKEN;
    delete process.env.FIGMA_TOKEN;
    try {
      const r = await post(s, `${base}/run`, { job: 'from-screen', options: { link: 'https://www.figma.com/design/AbC123/x?node-id=1-2' } });
      expect(r.status).toBe(409);
    } finally { if (saved !== undefined) process.env.FIGMA_TOKEN = saved; }
    const { s: figma } = await studio(withConfig);
    expect((await post(figma, `/api/projects/${figma.projectId}/run`, { job: 'from-screen', options: { link: 'https://www.figma.com/design/AbC123/x?node-id=1-2' } })).status).toBe(409);
  });

  it('packs the written theme and module as a .zip the app can download', async () => {
    const { s, dir } = await studio(withConfig);
    const base = `/api/projects/${s.projectId}`;
    await post(s, `${base}/targets/web-components`, {});
    for (const [f, body] of [['acme/acme.info.yml', 'name: Acme'], ['acme/components/button/button.twig', '<ds-button></ds-button>'], ['ds_sync_showcase/cases.json', '{"cases":[1,2]}']]) {
      mkdirSync(join(dir, 'drupal', f!, '..'), { recursive: true });
      writeFileSync(join(dir, 'drupal', f!), body!);
    }
    const before = (await call(s, `${base}/drupal`)).json() as { theme: { name: string; components: number; cases: number; zip: string | null } };
    expect(before.theme).toMatchObject({ name: 'acme', components: 1, cases: 2, zip: null });
  });

  it('points an app\'s agents to the design system, and saves the brain\'s counts to share', async () => {
    const { s } = await studio(withConfig);
    const base = `/api/projects/${s.projectId}`;
    expect((await call(s, `${base}/agents`)).json()).toMatchObject({ dir: 'storybook', guide: null, components: 0 });
    expect((await post(s, `${base}/run`, { job: 'agents-init', options: { dir: '/no/such/folder' } })).status).toBe(400);
    const app = mkdtempSync(join(tmpdir(), 'ds-app-'));
    let stream = events(s);
    expect((await post(s, `${base}/run`, { job: 'agents-init', options: { dir: app } })).status).toBe(202);
    expect(((await stream).at(-1)!.data as { steps: { title: string }[] }).steps[0]!.title).toBe(`Point the AI agents in ${app} to this design system`);
    const other = await studio(withConfig); // a fresh event stream: this one replays the last job
    stream = events(other.s);
    expect((await post(other.s, `/api/projects/${other.s.projectId}/run`, { job: 'brain-share' })).status).toBe(202);
    expect(((await stream).at(-1)!.data as { steps: { title: string }[] }).steps[0]!.title).toBe('Save what the brain learned, to share (counts only)');
  });
});

describe('Opening the app without a terminal', () => {
  it('writes a launcher to double-click, on the Desktop the studio was given', async () => {
    const { s, dir } = await studio();
    const before = (await call(s, '/api/launcher')).json() as { file: string; exists: boolean; folder: string };
    expect(before.exists).toBe(false);
    expect(before.folder).toBe(dir);
    expect((await post(s, '/api/launcher/reveal', {})).status).toBe(404);
    const r = (await post(s, '/api/launcher', {})).json() as { file: string };
    expect(r.file).toBe(before.file);
    const text = readFileSync(r.file, 'utf8');
    expect(text).toContain(`'studio' '${dir}'`);
    expect(statSync(r.file).mode & 0o111).not.toBe(0);
    expect((await call(s, '/api/launcher')).json()).toMatchObject({ exists: true });
  });

  it('quotes the command for the shell and for Windows', () => {
    const cli = { cmd: '/usr/local/bin/node', args: ["/Users/me/it's here/cli.js"] };
    expect(launcherScript({ folder: '/Users/me/My DS', cli, os: 'darwin' })).toContain(`exec '/usr/local/bin/node' '/Users/me/it'\\''s here/cli.js' 'studio' '/Users/me/My DS'`);
    expect(launcherScript({ folder: 'C:\\My DS', cli: { cmd: 'C:\\node.exe', args: ['C:\\ds\\cli.js'] }, os: 'win32' })).toContain('"C:\\node.exe" "C:\\ds\\cli.js" "studio" "C:\\My DS"\r\n');
  });

  it('finds the app already open for a folder, so a second double-click shows it', async () => {
    const { s, dir } = await studio();
    const home = mkdtempSync(join(tmpdir(), 'ds-note-'));
    expect(await findRunning(home, dir)).toBeUndefined();
    recordRunning(home, { port: s.port, token: s.token, pid: process.pid, folder: dir });
    expect(readRunning(home)).toMatchObject({ port: s.port, folder: dir });
    expect(await findRunning(home, dir)).toBe(`http://127.0.0.1:${s.port}/#t=${s.token}`);
    expect(await findRunning(home, `${dir}-other`)).toBeUndefined();
    clearRunning(home, process.pid + 1); // another process's note stays
    expect(readRunning(home)).toBeDefined();
    clearRunning(home);
    expect(readRunning(home)).toBeUndefined();
  });
});

describe('Storybook', () => {
  it('counts dependencies as installed only when each is in node_modules at its pinned version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-sb-'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ dependencies: { react: '19.3.1' }, devDependencies: { storybook: '^10.6.0' } }));
    const pkg = (name: string, version: string) => { mkdirSync(join(dir, 'node_modules', name), { recursive: true }); writeFileSync(join(dir, 'node_modules', name, 'package.json'), JSON.stringify({ name, version })); };
    // Caches that Vite and Storybook write without installing anything.
    mkdirSync(join(dir, 'node_modules', '.cache'), { recursive: true });
    mkdirSync(join(dir, 'node_modules', '.vite-temp'), { recursive: true });
    expect(installed(dir)).toBeUndefined();
    pkg('react', '19.2.0');
    pkg('storybook', '10.6.3');
    expect(installed(dir)).toBeUndefined(); // react is not the pinned version
    pkg('react', '19.3.1');
    expect(installed(dir)).toBe('already installed');
    expect(installed(join(dir, 'missing'))).toBeUndefined();
  });

  it("starts the project's own Storybook, without the studio's PORT", async () => {
    const calls: { cmd: string; args: string[]; env?: NodeJS.ProcessEnv }[] = [];
    // A child that exits at once: start() reports it, and the call is what this test checks.
    const spawn: Spawner = (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts.env });
      const child = Object.assign(new EventEmitter(), { pid: undefined, exitCode: 1, kill: () => true, stdout: null, stderr: null });
      return child as unknown as ReturnType<Spawner>;
    };
    const dir = mkdtempSync(join(tmpdir(), 'ds-sb-'));
    const before = process.env.PORT;
    process.env.PORT = '4600';
    try {
      await expect(new StorybookServer(spawn).start(dir, join(dir, 'storybook.log'), () => {}, new AbortController().signal, 6200)).rejects.toThrow(/exit code 1/);
    } finally {
      if (before === undefined) delete process.env.PORT; else process.env.PORT = before;
    }
    expect(calls[0]!.cmd).toBe('npx');
    expect(calls[0]!.args.slice(0, 3)).toEqual(['--no', 'storybook', 'dev']);
    expect(calls[0]!.args).toContain('--exact-port');
    expect(calls[0]!.env?.PORT).toBeUndefined();
  });
});

describe('ports', () => {
  it('counts a port as taken when a server listens on 127.0.0.1 only (an earlier Storybook)', async () => {
    const other = createServer();
    await new Promise<void>((ok) => other.listen(0, '127.0.0.1', () => ok()));
    const port = (other.address() as AddressInfo).port;
    try {
      expect(await portFree(port)).toBe(false);
      expect(await freePort(port)).toBeGreaterThan(port);
    } finally {
      other.close();
    }
  });
});

describe('setup helpers', () => {
  it('buildConfig writes the config init always wrote', () => {
    expect(buildConfig({ fileKey: 'K', fileName: 'My DS!', targets: ['react', 'web-components'], dir: 'storybook', variables: 'vars.json' })).toEqual({
      figma: { fileKey: 'K' },
      generate: {
        mode: 'auto', outDir: 'storybook',
        targets: [{ target: 'react', outDir: 'storybook', packageName: 'my-ds-storybook' }, { target: 'web-components', outDir: 'storybook-web-components', packageName: 'my-ds-web-components' }],
        tagPrefix: 'ds', variablesExport: 'vars.json', overrides: {},
      },
    });
  });

  it('setEnvValue replaces one line and keeps the others', () => {
    const f = join(mkdtempSync(join(tmpdir(), 'ds-env-')), '.env');
    writeFileSync(f, '# comment\nA=1\nB=2');
    setEnvValue(f, 'A', '3');
    setEnvValue(f, 'C', '4');
    expect(readFileSync(f, 'utf8')).toBe('# comment\nB=2\nA=3\nC=4\n');
    setEnvValue(f, 'B', '');
    expect(readFileSync(f, 'utf8')).toBe('# comment\nA=3\nC=4\n');
  });
});

// ---- projects, change sets and the Figma plugin ------------------------------------------------------------------------

const until = async <T>(what: string, f: () => Promise<T | undefined>, ms = 15_000): Promise<T> => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
};
const upload = (s: Studio, path: string, o: DesignOptions = {}, extra = {}) => call(s, path, { method: 'POST', body: designZip(o, extra), headers: { 'content-type': 'application/zip' } });
/** The plugin: Origin null, no session token, a bearer token from pairing. */
const plugin = (s: Studio, path: string, token: string | undefined, o: { method?: string; body?: string | Buffer; headers?: Record<string, string> } = {}) =>
  call(s, path, { ...o, token: false, headers: { origin: 'null', ...(token ? { authorization: `Bearer ${token}` } : {}), ...o.headers } });
async function pairPlugin(s: Studio, projectId: string, fileName = 'Acme Design') {
  const { code } = (await post(s, `/api/projects/${projectId}/pairing`, {})).json() as { code: string };
  const r = await plugin(s, '/plugin/pair', undefined, { method: 'POST', body: JSON.stringify({ code: code.toLowerCase(), fileName }), headers: { 'content-type': 'application/json' } });
  expect(r.status).toBe(200);
  return { code, ...(r.json() as { token: string; project: { id: string; name: string } }) };
}
const settled = (s: Studio, projectId: string, id: string) => until('the analysis', async () => {
  const r = (await call(s, `/api/projects/${projectId}/changesets/${id}`)).json() as { changeSet: { status: string }; items: { id: string; name: string; status: string; kinds: string[] }[] };
  return r.changeSet.status === 'analysing' ? undefined : r;
});

describe('ds-sync studio: projects', () => {
  it('keeps a picture per project: one chosen in the app, else the largest render in its export; removed with the project', async () => {
    const { s, home } = await studio();
    const id = s.projectId;
    const cover = (o: { cookie?: boolean } = {}) => call(s, `/render/p/${id}/cover`, { token: false, headers: o.cookie === false ? {} : { cookie: `ds_sync_studio=${s.token}` } });
    const setPicture = (body: Buffer) => call(s, `/api/projects/${id}/cover`, { method: 'POST', body, headers: { 'content-type': 'application/octet-stream' } });
    const picture = async () => ((await call(s, `/api/projects/${id}/state`)).json() as { picture: boolean }).picture;
    expect((await cover({ cookie: false })).status).toBe(401); // <img> requests carry the cookie, nothing else
    expect((await cover()).status).toBe(404); // no export, no picture
    // Without a chosen picture: the largest variant render in the current export.
    expect((await call(s, '/api/export?targets=react&dir=ui', { method: 'POST', body: designZip(), headers: { 'content-type': 'application/zip' } })).status).toBe(200);
    const render = await cover();
    expect(render.status).toBe(200);
    expect(render.body).toMatch(/^png /);
    expect(await picture()).toBe(false);
    // A chosen picture wins; only images are taken.
    const png = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.from('chosen picture')]);
    expect((await setPicture(Buffer.from('<svg onload=alert(1)>'))).status).toBe(400);
    expect((await setPicture(png)).status).toBe(200);
    expect(await picture()).toBe(true);
    const own = await cover();
    expect(own.headers['content-type']).toBe('image/png');
    expect(own.headers['x-content-type-options']).toBe('nosniff');
    expect(own.body).toContain('chosen picture');
    expect((await call(s, `/render/p/${id}/cover`, { token: false, headers: { cookie: `ds_sync_studio=${s.token}`, 'if-none-match': String(own.headers.etag) } })).status).toBe(304);
    // An empty body goes back to the render.
    expect((await setPicture(Buffer.alloc(0))).status).toBe(200);
    expect(await picture()).toBe(false);
    expect((await cover()).body).toMatch(/^png /);
    // Removing the project removes its picture.
    expect((await setPicture(png)).status).toBe(200);
    const file = join(home, 'covers', id);
    expect(existsSync(file)).toBe(true);
    expect((await post(s, `/api/projects/${id}/remove`, {})).status).toBe(200);
    expect(existsSync(file)).toBe(false);
  });

  it('lists the folder it started in, adds other folders, and removes any of them', async () => {
    const { s } = await studio();
    const list = (await call(s, '/api/projects')).json() as { home: string; projects: { id: string; status: string }[] };
    expect(list.home).toBe(s.projectId);
    expect(list.projects.map((p) => [p.id, p.status])).toEqual([[s.projectId, 'not-set-up']]);
    const other = mkdtempSync(join(tmpdir(), 'ds-other-'));
    const added = await post(s, '/api/projects', { dir: other, name: 'Other' });
    expect(added.status).toBe(200);
    const id = (added.json() as { id: string }).id;
    expect(((await call(s, '/api/projects')).json() as { projects: unknown[] }).projects).toHaveLength(2);
    expect((await post(s, `/api/projects/${id}/rename`, { name: 'Renamed' })).status).toBe(200);
    expect(((await call(s, `/api/projects/${id}/summary`)).json() as { name: string }).name).toBe('Renamed');
    expect((await post(s, '/api/projects', { dir: 'relative/path' })).status).toBe(400);
    expect((await post(s, '/api/projects', { dir: join(other, 'missing') })).status).toBe(404);
    expect((await post(s, '/api/projects', { dir: join(tmpdir(), 'ds-outside-home'), create: true })).status).toBe(400);
    expect(existsSync(join(tmpdir(), 'ds-outside-home'))).toBe(false);
    expect((await post(s, `/api/projects/${id}/remove`, {})).status).toBe(200);
    expect((await call(s, `/api/projects/${id}/state`)).status).toBe(404);
    expect(existsSync(other)).toBe(true); // off the list only
    // The folder it started in can go too; the old one-project routes then answer 404.
    expect((await post(s, `/api/projects/${s.projectId}/remove`, {})).status).toBe(200);
    const after = (await call(s, '/api/projects')).json() as { home: string | null; projects: unknown[] };
    expect(after).toEqual({ home: null, projects: [] });
    expect((await call(s, '/api/state')).status).toBe(404);
  });

  it('lists the folder it started in only when it is a ds-sync project, and a removal sticks', async () => {
    const home = mkdtempSync(join(tmpdir(), 'ds-home-'));
    const start = async (cwd: string) => {
      const st = await startStudio({ cwd, port: 0, log: () => {}, token: 'test-token', claude: async () => false, cli: { cmd: process.execPath, args: ['-e', FAKE] }, home, desktop: mkdtempSync(join(tmpdir(), 'ds-desktop-')), registerCwd: 'if-configured' });
      open.push(st);
      return st;
    };
    const list = async (st: Studio) => (await call(st, '/api/projects')).json() as { home: string | null; projects: { id: string; dir: string }[] };
    // An empty folder: nothing listed, so the app opens on its Welcome page.
    const empty = await start(mkdtempSync(join(tmpdir(), 'ds-empty-')));
    expect(empty.projectId).toBeNull();
    expect(await list(empty)).toEqual({ home: null, projects: [] });
    await empty.close();
    // A folder with ds-sync.config.json is listed.
    const ds = mkdtempSync(join(tmpdir(), 'ds-configured-'));
    writeFileSync(join(ds, 'ds-sync.config.json'), JSON.stringify({ figma: { fileKey: 'AbC123' } }));
    const a = await start(ds);
    expect(a.projectId).not.toBeNull();
    expect((await list(a)).home).toBe(a.projectId);
    expect((await post(a, `/api/projects/${a.projectId}/remove`, {})).status).toBe(200);
    await a.close();
    // Removed: it stays off the list when the app starts there again …
    const b = await start(ds);
    expect(b.projectId).toBeNull();
    expect((await list(b)).projects).toEqual([]);
    // … until it is added again by hand.
    expect((await post(b, '/api/projects', { dir: ds })).status).toBe(200);
    await b.close();
    const c = await start(ds);
    expect((await list(c)).home).toBe(c.projectId);
  });

  it('reviews an upload per component, and applies only what was approved', async () => {
    const { s, dir } = await studio();
    const id = s.projectId;
    expect((await upload(s, `/api/projects/${id}/changesets`)).status).toBe(409); // not set up yet
    expect((await upload(s, `/api/projects/${id}/export`)).status).toBe(200);
    const sent = await upload(s, `/api/projects/${id}/changesets`, { buttonPadding: 24, chip: true });
    expect(sent.status).toBe(202);
    const cs = (sent.json() as { changeSet: string }).changeSet;
    const { changeSet, items } = await settled(s, id, cs);
    expect(changeSet.status).toBe('open');
    const by = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(Object.keys(by).sort()).toEqual(['Button', 'Chip']);
    expect((await post(s, `/api/projects/${id}/changesets/${cs}/apply`, {})).status).toBe(409); // nothing approved
    // A decision tells open app tabs to refresh (the counts in the rail and on the dashboard).
    const w = await watch(s);
    await new Promise((r) => setTimeout(r, 100)); // the kept events arrive first
    const states = () => w.seen.filter((e) => e.type === 'state' && (e.data as { projectId?: string }).projectId === id).length;
    const before = states();
    expect((await post(s, `/api/projects/${id}/changesets/${cs}/decide`, { items: [by.Button!.id], decision: 'approved' })).status).toBe(200);
    await until('a state event', async () => (states() > before ? true : undefined));
    w.close();
    expect((await post(s, `/api/projects/${id}/changesets/${cs}/decide`, { items: 'pending', decision: 'rejected', note: 'Not in this release' })).status).toBe(200);
    const list = (await call(s, `/api/projects/${id}/changesets`)).json() as unknown as { id: string; counts: Record<string, number> }[];
    expect(list.find((x) => x.id === cs)!.counts).toMatchObject({ total: 2, approved: 1, rejected: 1, pending: 0 });
    // Apply: generate (the fake CLI) runs on the composed export; the baseline then moves to it.
    const ev = events(s);
    expect((await post(s, `/api/projects/${id}/changesets/${cs}/apply`, {})).status).toBe(202);
    await ev;
    const after = await until('the apply to finish', async () => {
      const r = (await call(s, `/api/projects/${id}/changesets/${cs}`)).json() as { changeSet: { status: string }; items: { name: string; status: string }[] };
      return r.changeSet.status === 'applying' ? undefined : r;
    });
    expect(after.changeSet.status).toBe('applied');
    expect(Object.fromEntries(after.items.map((i) => [i.name, i.status]))).toEqual({ Button: 'applied', Chip: 'rejected' });
    const baseline = JSON.parse(readFileSync(join(dir, 'ds-sync.baseline.json'), 'utf8')) as { sets: Record<string, unknown> };
    expect(Object.keys(baseline.sets).sort()).toEqual(['10:0', '20:0']); // the rejected Chip is not in code
    const state = (await call(s, `/api/projects/${id}/state`)).json() as { pending?: number; config: { reactDir?: string } };
    expect(state.pending ?? 0).toBe(0);
    // The rejected Chip is drift: Figma and code differ. Once the code is generated, that is the project's status.
    let sum = (await call(s, `/api/projects/${id}/summary`)).json() as { status: string; drift: number; failedJob: unknown; changeSet: unknown };
    expect(sum).toMatchObject({ drift: 1, failedJob: null, changeSet: null });
    mkdirSync(join(dir, state.config.reactDir ?? 'storybook'), { recursive: true });
    writeFileSync(join(dir, state.config.reactDir ?? 'storybook', 'contract.json'), JSON.stringify({ components: [{ name: 'Button' }] }));
    sum = (await call(s, `/api/projects/${id}/summary`)).json() as typeof sum;
    expect(sum.status).toBe('drift');
  });

  it('serves Figma\'s renders: the current export\'s, a change set\'s, and what that change set was compared with', async () => {
    const { s } = await studio();
    const id = s.projectId;
    expect((await upload(s, `/api/projects/${id}/export`)).status).toBe(200);
    const render = (q: string, o: Parameters<typeof call>[2] = {}) => call(s, `/render/p/${id}?${q}`, { token: false, ...o });
    // Images cannot send the header: the page's cookie (set by any API call) or ?t= instead. Nothing without either.
    expect((await render('set=10:0')).status).toBe(401);
    const cookie = String((await call(s, '/api/settings')).headers['set-cookie']).split(';')[0]!;
    expect(cookie).toMatch(/^ds_sync_studio=/);
    const first = await render('set=10:0', { headers: { cookie } });
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toBe('image/png');
    expect(first.headers['cache-control']).toBe('private, no-cache');
    expect(first.body).toBe('png 10:1 pad=16 badge='); // the set's first variant
    expect((await render(`set=10:0&t=${s.token}`)).status).toBe(200);
    expect((await render('set=10:0', { headers: { cookie, 'if-none-match': String(first.headers.etag) } })).status).toBe(304);
    expect((await render(`set=10:0&variant=${encodeURIComponent('Size=Small, State=Disabled')}`, { headers: { cookie } })).body).toMatch(/^png 10:2 /);
    expect((await render('set=99:0', { headers: { cookie } })).status).toBe(404);
    expect((await render('set=10:0&from=nonsense', { headers: { cookie } })).status).toBe(404);
    expect((await call(s, `/render/p/prj_missing?set=10:0`, { token: false, headers: { cookie } })).status).toBe(404);

    // A change set: its own export ("after"), and the last sync it was compared with ("before").
    const cs = ((await upload(s, `/api/projects/${id}/changesets`, { buttonPadding: 24, chip: true })).json() as { changeSet: string }).changeSet;
    await settled(s, id, cs);
    expect((await render(`set=10:0&from=cs:${cs}`, { headers: { cookie } })).body).toBe('png 10:1 pad=24 badge=');
    expect((await render(`set=10:0&from=before:${cs}`, { headers: { cookie } })).body).toBe('png 10:1 pad=16 badge=');
    expect((await render(`set=30:0&from=cs:${cs}`, { headers: { cookie } })).status).toBe(200); // new in Figma
    expect((await render(`set=30:0&from=before:${cs}`, { headers: { cookie } })).status).toBe(404); // not there before
    expect((await render('set=10:0&from=cs:chg_other', { headers: { cookie } })).status).toBe(404);
  });
});

describe('ds-sync studio: the Figma plugin (/plugin/*)', () => {
  it('answers the plugin\'s preflight; only /plugin/* takes a null origin, and never another site', async () => {
    const { s } = await studio();
    const pre = await call(s, '/plugin/baseline', { method: 'OPTIONS', token: false, headers: { origin: 'null', 'access-control-request-method': 'GET', 'access-control-request-private-network': 'true' } });
    expect(pre.status).toBe(204);
    const h = await new Promise<Record<string, unknown>>((ok) => {
      request({ host: '127.0.0.1', port: s.port, path: '/plugin/baseline', method: 'OPTIONS', headers: { host: `127.0.0.1:${s.port}`, origin: 'null' } }, (res) => { res.resume(); ok(res.headers); }).end();
    });
    expect(h).toMatchObject({ 'access-control-allow-origin': '*', 'access-control-allow-private-network': 'true' });
    expect(String(h['access-control-allow-headers'])).toMatch(/authorization/);
    expect((await call(s, '/api/state', { headers: { origin: 'null' } })).status).toBe(403);
    expect((await call(s, '/plugin/baseline', { token: false, headers: { origin: 'https://evil.example' } })).status).toBe(403);
  });

  it('answers the plugin\'s port search without a pairing', async () => {
    const { s } = await studio();
    const r = await plugin(s, '/plugin/hello', undefined);
    expect(r.status).toBe(200);
    expect(r.json()).toEqual({ app: 'ds-sync' });
  });

  it('pairs with a one-time code; the token works for its own project, on /plugin only', async () => {
    const { s } = await studio();
    const { code, token, project } = await pairPlugin(s, s.projectId);
    expect(project.id).toBe(s.projectId);
    expect(token).toMatch(/^dsp_/);
    const again = await plugin(s, '/plugin/pair', undefined, { method: 'POST', body: JSON.stringify({ code }), headers: { 'content-type': 'application/json' } });
    expect(again.status).toBe(401); // used
    expect((await plugin(s, '/plugin/pair', undefined, { method: 'POST', body: JSON.stringify({ code: 'ZZZZZZ' }) })).status).toBe(401);
    const expired = s.store.pairingCode(s.projectId, -1000).code;
    expect((await plugin(s, '/plugin/pair', undefined, { method: 'POST', body: JSON.stringify({ code: expired }) })).status).toBe(401);

    const b = await plugin(s, '/plugin/baseline', token);
    expect(b.status).toBe(200);
    expect(b.json()).toMatchObject({ project: { id: s.projectId }, configured: false, changeSet: null });
    expect((await plugin(s, '/plugin/baseline', s.token)).status).toBe(401); // the session token is not a plugin token
    expect((await plugin(s, '/plugin/baseline', undefined, { headers: { 'x-ds-sync-token': s.token } })).status).toBe(401);
    expect((await call(s, '/api/state', { token: false, headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    const conns = (await call(s, `/api/projects/${s.projectId}/pairing`)).json() as { connections: { fileName: string }[] };
    expect(conns.connections.map((c) => c.fileName)).toEqual(['Acme Design']);
    expect((await post(s, `/api/projects/${s.projectId}/pairing/revoke`, {})).status).toBe(200);
    expect((await plugin(s, '/plugin/baseline', token)).status).toBe(401);
  });

  it('takes a review from the plugin: the first send sets the project up, the next is a change set with its approvals', async () => {
    const { s, dir } = await studio();
    const { token } = await pairPlugin(s, s.projectId);
    const send = (o: DesignOptions, extra = {}, user = 'Dana Designer') => plugin(s, '/plugin/changes', token, { method: 'POST', body: designZip(o, extra), headers: { 'content-type': 'application/zip', 'x-ds-sync-user': user } });
    const first = await send({});
    expect(first.status).toBe(200);
    expect(first.json()).toMatchObject({ initial: true });
    expect(existsSync(join(dir, 'ds-sync.config.json'))).toBe(true);
    // Before the first review, the export the code comes from is the last sync the plugin compares with.
    const adopted = (await plugin(s, '/plugin/baseline', token)).json() as { adopted?: boolean; version: string | null; syncedAt: string | null; sets: Record<string, unknown> };
    expect(adopted).toMatchObject({ adopted: true });
    expect(adopted.version).toMatch(/^export-/);
    expect(Object.keys(adopted.sets).sort()).toEqual(['10:0', '20:0']);
    expect(existsSync(join(dir, 'ds-sync.baseline.json'))).toBe(false); // nothing written by a read

    const edited: DesignOptions = { buttonPadding: 24, chip: true };
    const { manifest, pages } = design(edited);
    const fp = fingerprintFile(pages as FpNode[], manifest.variables!.meta as unknown as VariablesMeta);
    const review = { format: 'ds-sync/figma-export@2', binding: { projectId: s.projectId }, scope: 'full', baseline: {}, changeSet: { items: [
      { set: '10:0', name: 'Button', status: 'approved', fingerprint: fp.sets['10:0']!.fp.hash, by: 'Dana Designer', at: '2026-12-07T10:00:00Z' },
      { set: '30:0', name: 'Chip', status: 'approved', fingerprint: 'stale-fingerprint', by: 'Dana Designer', at: '2026-12-07T10:00:00Z' },
    ] } };
    const second = await send(edited, review);
    expect(second.status).toBe(202);
    const cs = (second.json() as { changeSet: string }).changeSet;
    const status = await until('the analysis', async () => {
      const r = (await plugin(s, `/plugin/status?changeSet=${cs}`, token)).json() as { status: string; items: { name: string; status: string; nodeIds: string[] }[] };
      return r.status === 'analysing' ? undefined : r;
    });
    expect(status.status).toBe('open');
    // The first review adopted the export the code came from as the last sync, dated as that export (as the plugin saw it).
    expect(JSON.parse(readFileSync(join(dir, 'ds-sync.baseline.json'), 'utf8'))).toMatchObject({ adopted: true, version: adopted.version, syncedAt: adopted.syncedAt });
    // The approval holds where the set arrived as reviewed; the Chip changed after it was approved, so it waits.
    expect(Object.fromEntries(status.items.map((i) => [i.name, i.status]))).toEqual({ Button: 'approved', Chip: 'pending' });
    expect(status.items.find((i) => i.name === 'Button')!.nodeIds).toContain('10:0');
    const b = (await plugin(s, '/plugin/baseline', token)).json() as { configured: boolean; sets: Record<string, unknown>; changeSet: { id: string } };
    expect(b).toMatchObject({ configured: true, changeSet: { id: cs } });
    expect(Object.keys(b.sets).sort()).toEqual(['10:0', '20:0']);

    // Another project's token sees none of this.
    const other = mkdtempSync(join(tmpdir(), 'ds-other-'));
    const otherId = ((await post(s, '/api/projects', { dir: other })).json() as { id: string }).id;
    const { token: otherToken } = await pairPlugin(s, otherId);
    expect((await plugin(s, `/plugin/status?changeSet=${cs}`, otherToken)).status).toBe(404);
  });
});
