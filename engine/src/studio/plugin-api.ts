/**
 * The routes the Figma plugin calls (/plugin/*). The plugin's UI is an iframe with a null origin and no cookies
 * (developers.figma.com: "Plugin iframes have a null origin"), so these routes, and only these, answer CORS "*" and
 * take a bearer token. The token comes from pairing: the app shows a short code, the designer types it in the plugin,
 * and the plugin gets a token for that one project. The studio's own session token is never accepted here, and a
 * plugin token never works on /api.
 */
import { rmSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { exportFor, ingest, pluginBaseline, readBaseline } from './changesets.ts';
import { ExportReader } from '../figma/export.ts';
import { summarizeSet } from './fingerprint.ts';
import { body, HttpError, send, str } from './http.ts';
import type { ProjectContext } from './project.ts';
import type { Store } from './store.ts';

export const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, x-ds-sync-user',
  // Chrome's Private Network Access: a page on figma.com calling this machine asks first.
  'access-control-allow-private-network': 'true',
  'access-control-max-age': '600',
};

export interface PluginDeps {
  store: Store;
  project: (id: string) => ProjectContext;
  /** Starts the analysis of a new change set (queued when a job is running). */
  analyse: (ctx: ProjectContext, changeSetId: string) => void;
}

const bearer = (req: IncomingMessage) => /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ''))?.[1];

/** Failed pairing attempts in the last 10 minutes (a code is 6 of 32 characters; this keeps guessing slow). */
let failures: number[] = [];

export async function pluginRoute(req: IncomingMessage, res: ServerResponse, path: string, url: URL, d: PluginDeps): Promise<void> {
  const out = (status: number, data: unknown) => send(res, status, data, CORS);
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }

  // How the plugin finds the app: it asks each port from 4600 to 4609 (the app takes the first free one).
  if (req.method === 'GET' && path === '/plugin/hello') return out(200, { app: 'ds-sync' });

  if (req.method === 'POST' && path === '/plugin/pair') {
    failures = failures.filter((t) => t > Date.now() - 10 * 60_000);
    if (failures.length >= 20) throw new HttpError(429, 'Too many wrong codes. Wait a few minutes, then create a new code in the app.');
    const b = await body(req, 16 * 1024);
    const code = str(b.code, 'code', 20);
    if (!code) throw new HttpError(400, 'Type the pairing code the ds-sync app shows.');
    const fileName = str(b.fileName, 'fileName', 300) ?? null;
    const r = d.store.redeemCode(code, fileName);
    if (!r) { failures.push(Date.now()); throw new HttpError(401, 'This code is wrong, used or expired. Create a new one in the app (Project → Connect Figma).'); }
    const ctx = d.project(r.projectId);
    d.store.event(r.projectId, fileName ? `Figma file "${fileName}"` : 'Figma plugin', 'plugin.paired', `The Figma plugin was paired${fileName ? ` from "${fileName}"` : ''}.`);
    return out(200, { token: r.token, project: { id: ctx.id, name: ctx.name() } });
  }

  const token = bearer(req);
  const projectId = token ? d.store.tokenProject(token) : undefined;
  if (!projectId) throw new HttpError(401, 'Not paired, or the pairing was removed in the app. Pair again.');
  const ctx = d.project(projectId);

  if (req.method === 'GET' && path === '/plugin/baseline') {
    const open = d.store.changeSets(projectId, 3).find((c) => c.status === 'open' || c.status === 'analysing' || c.status === 'applying');
    return out(200, { project: { id: ctx.id, name: ctx.name() }, configured: !!ctx.config(), ...pluginBaseline(ctx.ref), changeSet: open ? { id: open.id, status: open.status } : null });
  }

  // A set as it was at the last sync, as readable values: the plugin compares it with what it scanned ("before → now").
  if (req.method === 'GET' && path === '/plugin/summary') {
    const ids = (url.searchParams.get('sets') ?? '').split(',').filter(Boolean).slice(0, 50);
    const file = exportFor(d.store, ctx.ref, 'baseline');
    if (!file) return out(200, { sets: {} });
    const reader = readerFor(file);
    const res = await reader.nodes('', ids);
    const sets: Record<string, Record<string, string> | null> = {};
    for (const id of ids) { const n = res.nodes[id]?.document; sets[id] = n ? summarizeSet(n as never) : null; }
    return out(200, { sets });
  }

  if (req.method === 'GET' && path === '/plugin/status') {
    const id = url.searchParams.get('changeSet') ?? '';
    const cs = d.store.changeSetById(id);
    if (!cs || cs.projectId !== projectId) throw new HttpError(404, 'No such change set.');
    const items = d.store.items(cs.id).map((i) => ({ name: i.name, kind: i.kind, status: i.status, nodeIds: i.nodeIds, note: i.note }));
    return out(200, { id: cs.id, status: cs.status, note: cs.note, items, baseline: readBaseline(ctx.ref)?.version ?? null });
  }

  if (req.method === 'POST' && path === '/plugin/changes') {
    const { tmp, reader } = await ctx.receiveExport(req);
    try {
      const by = str(req.headers['x-ds-sync-user'], 'user', 120) ?? reader.manifest.changeSet?.items.find((i) => i.by)?.by ?? null;
      if (!ctx.config()) {
        // The first export of a project sets it up; reviews start with the next one.
        const r = ctx.installExport(tmp, reader, {});
        d.store.event(projectId, by ?? 'Figma plugin', 'project.setup', `Project set up from "${r.fileName}" (sent from the plugin).`);
        return out(200, { initial: true, message: 'Project set up from this file. Run Build & verify in the app; later changes come here for review.' });
      }
      const { changeSet } = ingest(d.store, ctx.ref, tmp, 'plugin', by);
      d.analyse(ctx, changeSet.id);
      return out(202, { changeSet: changeSet.id, status: changeSet.status });
    } finally {
      rmSync(tmp, { force: true });
    }
  }

  throw new HttpError(404, 'Not found.');
}

/** The baseline export, read once per version of the file (large exports take a moment to open). */
let cached: { file: string; mtime: number; reader: ExportReader } | undefined;
function readerFor(file: string): ExportReader {
  const mtime = statSync(file).mtimeMs;
  if (!cached || cached.file !== file || cached.mtime !== mtime) cached = { file, mtime, reader: new ExportReader(file) };
  return cached.reader;
}
