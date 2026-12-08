import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { EXPORT_FORMAT } from '../src/figma/export.ts';
import { buildConfig } from '../src/init.ts';
import { freePort, portFree } from '../src/studio/jobs.ts';
import { startStudio, type Studio } from '../src/studio/server.ts';
import { setEnvValue } from '../src/util/core.ts';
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

async function studio(setup?: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'ds-studio-'));
  setup?.(dir);
  const s = await startStudio({ cwd: dir, port: 0, log: () => {}, token: 'test-token', claude: async () => false, cli: { cmd: process.execPath, args: ['-e', FAKE] } });
  open.push(s);
  return { s, dir };
}

interface Res { status: number; body: string; json: () => Record<string, unknown> }
function call(s: Studio, path: string, o: { method?: string; headers?: Record<string, string>; body?: string | Buffer; token?: boolean } = {}): Promise<Res> {
  return new Promise((ok, fail) => {
    const req = request({ host: '127.0.0.1', port: s.port, path, method: o.method ?? 'GET', headers: { host: `127.0.0.1:${s.port}`, ...(o.token === false ? {} : { 'x-ds-sync-token': s.token }), ...o.headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => { const body = Buffer.concat(chunks).toString('utf8'); ok({ status: res.statusCode!, body, json: () => JSON.parse(body) as Record<string, unknown> }); });
    });
    req.on('error', fail);
    req.end(o.body);
  });
}
const post = (s: Studio, path: string, body: unknown) => call(s, path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });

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
    expect((await call(s, '/', { token: false })).body).toContain('ds-sync <span>studio</span>');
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
