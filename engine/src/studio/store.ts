/**
 * The app's operational state (ADR-003/004): projects, change sets and their items and approvals, the activity log,
 * job history, quality history, plugin pairing. SQLite through node:sqlite (no dependency), one file in
 * ~/.ds-sync/studio.db ($DS_SYNC_HOME overrides the folder). Approved state stays in git, in the project folder.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export const studioHome = () => resolve(process.env.DS_SYNC_HOME ?? join(homedir(), '.ds-sync'));

export interface ProjectRow { id: string; name: string; dir: string; created: number; updated: number }

export type ChangeSetStatus = 'analysing' | 'open' | 'applying' | 'applied' | 'failed' | 'superseded' | 'discarded';
export interface ChangeSetRow {
  id: string;
  projectId: string;
  source: 'app' | 'plugin';
  status: ChangeSetStatus;
  /** The uploaded export, relative to the project's .ds-sync folder. */
  exportFile: string;
  exportVersion: string;
  baselineVersion: string | null;
  fileName: string;
  createdBy: string | null;
  created: number;
  applied: number | null;
  note: string | null;
}

export type ItemStatus = 'pending' | 'approved' | 'rejected' | 'applied';
export interface ItemRow {
  id: string;
  changeSetId: string;
  projectId: string;
  kind: 'component' | 'collection';
  name: string;
  kinds: string[];
  lines: string[];
  /** Figma node ids the item covers: its component sets and documentation frames (a collection: its id). */
  nodeIds: string[];
  /** Fingerprints of the item's sets (or collection) in the baseline and in the new export. */
  fingerprints: Record<string, { before?: string; after?: string }>;
  status: ItemStatus;
  note: string | null;
  decidedBy: string | null;
  decidedAt: number | null;
  source: string | null;
}

export interface ApprovalRow { id: number; itemId: string; changeSetId: string; decision: string; by: string; source: string; at: number; note: string | null; fingerprints: Record<string, string> }
export interface EventRow { id: number; projectId: string | null; at: number; actor: string; type: string; message: string; ref: string | null }
export interface JobRow { id: number; projectId: string | null; name: string; status: string; started: number; ended: number | null; steps: unknown[] }
export interface QualityRow { id: number; projectId: string; at: number; version: string | null; gates: { id: string; title: string; status: string; value: string }[] }

const SCHEMA = `
create table if not exists meta(key text primary key, value text);
create table if not exists projects(id text primary key, name text not null, dir text not null unique, created integer not null, updated integer not null);
create table if not exists changesets(id text primary key, project_id text not null, source text not null, status text not null, export_file text not null,
  export_version text not null, baseline_version text, file_name text not null, created_by text, created integer not null, applied integer, note text);
create index if not exists changesets_project on changesets(project_id, created);
create table if not exists items(id text primary key, changeset_id text not null, project_id text not null, kind text not null, name text not null,
  kinds text not null, lines text not null, node_ids text not null, fingerprints text not null, status text not null, note text,
  decided_by text, decided_at integer, source text);
create index if not exists items_changeset on items(changeset_id);
create table if not exists approvals(id integer primary key autoincrement, item_id text not null, changeset_id text not null, decision text not null,
  by text not null, source text not null, at integer not null, note text, fingerprints text not null);
create table if not exists events(id integer primary key autoincrement, project_id text, at integer not null, actor text not null, type text not null,
  message text not null, ref text);
create index if not exists events_project on events(project_id, at);
create table if not exists jobs(id integer primary key autoincrement, project_id text, name text not null, status text not null, started integer not null,
  ended integer, steps text not null);
create table if not exists quality(id integer primary key autoincrement, project_id text not null, at integer not null, version text, gates text not null);
create table if not exists pairing_codes(code text primary key, project_id text not null, expires integer not null, used integer not null default 0);
create table if not exists plugin_tokens(hash text primary key, project_id text not null, file_name text, created integer not null, last_seen integer, revoked integer not null default 0);
create table if not exists settings(key text primary key, value text not null);
`;

const j = <T,>(s: unknown, fallback: T): T => { try { return s == null ? fallback : (JSON.parse(String(s)) as T); } catch { return fallback; } };
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const newId = (prefix: string) => `${prefix}_${randomBytes(6).toString('hex')}`;
/** Pairing codes: no 0/O/1/I, easy to read and type. */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type Row = Record<string, unknown>;

export class Store {
  private constructor(private db: DatabaseSync) {}

  static async open(file = join(studioHome(), 'studio.db')): Promise<Store> {
    let sqlite: typeof import('node:sqlite');
    try {
      sqlite = await import('node:sqlite');
    } catch {
      throw new Error(`ds-sync studio needs Node.js 22.13 or later (for its built-in SQLite); this is ${process.version}.`);
    }
    if (file !== ':memory:') mkdirSync(resolve(file, '..'), { recursive: true });
    const db = new sqlite.DatabaseSync(file);
    db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
    db.exec(SCHEMA);
    db.prepare("insert or ignore into meta(key, value) values ('schema', '1')").run();
    return new Store(db);
  }

  close(): void { this.db.close(); }

  private all(sql: string, ...p: (string | number | null)[]): Row[] { return this.db.prepare(sql).all(...p) as Row[]; }
  private get(sql: string, ...p: (string | number | null)[]): Row | undefined { return this.db.prepare(sql).get(...p) as Row | undefined; }
  private run(sql: string, ...p: (string | number | null)[]): void { this.db.prepare(sql).run(...p); }

  // ---- projects -----------------------------------------------------------------------------------------------

  private project(r: Row): ProjectRow { return { id: String(r.id), name: String(r.name), dir: String(r.dir), created: Number(r.created), updated: Number(r.updated) }; }
  projects(): ProjectRow[] { return this.all('select * from projects order by updated desc').map((r) => this.project(r)); }
  projectById(id: string): ProjectRow | undefined { const r = this.get('select * from projects where id = ?', id); return r && this.project(r); }
  projectByDir(dir: string): ProjectRow | undefined { const r = this.get('select * from projects where dir = ?', dir); return r && this.project(r); }
  addProject(dir: string, name: string): ProjectRow {
    const existing = this.projectByDir(dir);
    if (existing) return existing;
    const now = Date.now();
    const id = newId('prj');
    this.run('insert into projects(id, name, dir, created, updated) values (?, ?, ?, ?, ?)', id, name, dir, now, now);
    return this.projectById(id)!;
  }
  renameProject(id: string, name: string): void { this.run('update projects set name = ?, updated = ? where id = ?', name, Date.now(), id); }
  touchProject(id: string): void { this.run('update projects set updated = ? where id = ?', Date.now(), id); }
  removeProject(id: string): void { this.run('delete from projects where id = ?', id); }

  // ---- change sets ----------------------------------------------------------------------------------------------

  private changeSet(r: Row): ChangeSetRow {
    return {
      id: String(r.id), projectId: String(r.project_id), source: r.source as ChangeSetRow['source'], status: r.status as ChangeSetStatus,
      exportFile: String(r.export_file), exportVersion: String(r.export_version), baselineVersion: (r.baseline_version as string | null) ?? null,
      fileName: String(r.file_name), createdBy: (r.created_by as string | null) ?? null, created: Number(r.created), applied: (r.applied as number | null) ?? null, note: (r.note as string | null) ?? null,
    };
  }
  addChangeSet(c: Omit<ChangeSetRow, 'id' | 'created' | 'applied' | 'note'> & { id?: string }): ChangeSetRow {
    const id = c.id ?? newId('chg');
    this.run('insert into changesets(id, project_id, source, status, export_file, export_version, baseline_version, file_name, created_by, created) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, c.projectId, c.source, c.status, c.exportFile, c.exportVersion, c.baselineVersion, c.fileName, c.createdBy, Date.now());
    return this.changeSetById(id)!;
  }
  changeSetById(id: string): ChangeSetRow | undefined { const r = this.get('select * from changesets where id = ?', id); return r && this.changeSet(r); }
  changeSets(projectId: string, limit = 100): ChangeSetRow[] { return this.all('select * from changesets where project_id = ? order by created desc limit ?', projectId, limit).map((r) => this.changeSet(r)); }
  setChangeSetStatus(id: string, status: ChangeSetStatus, note?: string | null): void {
    this.run('update changesets set status = ?, note = coalesce(?, note), applied = case when ? = \'applied\' then ? else applied end where id = ?', status, note ?? null, status, Date.now(), id);
  }
  setBaselineVersion(id: string, version: string | null): void { this.run('update changesets set baseline_version = ? where id = ?', version, id); }

  // ---- items ----------------------------------------------------------------------------------------------------

  private item(r: Row): ItemRow {
    return {
      id: String(r.id), changeSetId: String(r.changeset_id), projectId: String(r.project_id), kind: r.kind as ItemRow['kind'], name: String(r.name),
      kinds: j<string[]>(r.kinds, []), lines: j<string[]>(r.lines, []), nodeIds: j<string[]>(r.node_ids, []), fingerprints: j(r.fingerprints, {}),
      status: r.status as ItemStatus, note: (r.note as string | null) ?? null, decidedBy: (r.decided_by as string | null) ?? null,
      decidedAt: (r.decided_at as number | null) ?? null, source: (r.source as string | null) ?? null,
    };
  }
  addItem(i: Omit<ItemRow, 'id' | 'decidedBy' | 'decidedAt' | 'source' | 'note'> & { note?: string | null }): ItemRow {
    const id = newId('itm');
    this.run('insert into items(id, changeset_id, project_id, kind, name, kinds, lines, node_ids, fingerprints, status, note) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, i.changeSetId, i.projectId, i.kind, i.name, JSON.stringify(i.kinds), JSON.stringify(i.lines), JSON.stringify(i.nodeIds), JSON.stringify(i.fingerprints), i.status, i.note ?? null);
    return this.itemById(id)!;
  }
  itemById(id: string): ItemRow | undefined { const r = this.get('select * from items where id = ?', id); return r && this.item(r); }
  items(changeSetId: string): ItemRow[] { return this.all('select * from items where changeset_id = ? order by kind desc, name', changeSetId).map((r) => this.item(r)); }
  setItemStatus(id: string, status: ItemStatus, by: string | null, source: string | null, note?: string | null): void {
    this.run('update items set status = ?, decided_by = ?, decided_at = ?, source = ?, note = ? where id = ?', status, by, by ? Date.now() : null, source, note ?? null, id);
  }
  /** A component's (or collection's) items across change sets, newest first. */
  itemsByName(projectId: string, name: string, limit = 30): (ItemRow & { changeSet: { id: string; created: number; status: string } })[] {
    return this.all('select i.*, c.created as cs_created, c.status as cs_status from items i join changesets c on c.id = i.changeset_id where i.project_id = ? and i.name = ? order by c.created desc limit ?', projectId, name, limit)
      .map((r) => ({ ...this.item(r), changeSet: { id: String(r.changeset_id), created: Number(r.cs_created), status: String(r.cs_status) } }));
  }
  /** Items still waiting for a decision, per project. */
  pendingCount(projectId: string): number {
    const r = this.get("select count(*) as n from items i join changesets c on c.id = i.changeset_id where i.project_id = ? and i.status = 'pending' and c.status = 'open'", projectId);
    return Number(r?.n ?? 0);
  }

  addApproval(a: Omit<ApprovalRow, 'id' | 'at'>): void {
    this.run('insert into approvals(item_id, changeset_id, decision, by, source, at, note, fingerprints) values (?, ?, ?, ?, ?, ?, ?, ?)',
      a.itemId, a.changeSetId, a.decision, a.by, a.source, Date.now(), a.note, JSON.stringify(a.fingerprints));
  }
  approvals(changeSetId: string): ApprovalRow[] {
    return this.all('select * from approvals where changeset_id = ? order by at', changeSetId).map((r) => ({
      id: Number(r.id), itemId: String(r.item_id), changeSetId: String(r.changeset_id), decision: String(r.decision), by: String(r.by), source: String(r.source),
      at: Number(r.at), note: (r.note as string | null) ?? null, fingerprints: j(r.fingerprints, {}),
    }));
  }

  // ---- activity -------------------------------------------------------------------------------------------------

  event(projectId: string | null, actor: string, type: string, message: string, ref?: string): void {
    this.run('insert into events(project_id, at, actor, type, message, ref) values (?, ?, ?, ?, ?, ?)', projectId, Date.now(), actor, type, message, ref ?? null);
  }
  events(projectId?: string, limit = 50): EventRow[] {
    const rows = projectId ? this.all('select * from events where project_id = ? order by id desc limit ?', projectId, limit) : this.all('select * from events order by id desc limit ?', limit);
    return rows.map((r) => ({ id: Number(r.id), projectId: (r.project_id as string | null) ?? null, at: Number(r.at), actor: String(r.actor), type: String(r.type), message: String(r.message), ref: (r.ref as string | null) ?? null }));
  }

  // ---- jobs and quality history -----------------------------------------------------------------------------------

  addJob(projectId: string | null, job: { name: string; status: string; started: number; ended?: number; steps: unknown[] }): number {
    this.run('insert into jobs(project_id, name, status, started, ended, steps) values (?, ?, ?, ?, ?, ?)', projectId, job.name, job.status, job.started, job.ended ?? null, JSON.stringify(job.steps));
    return Number(this.get('select last_insert_rowid() as id')?.id ?? 0);
  }
  jobs(projectId?: string, limit = 50): JobRow[] {
    const rows = projectId ? this.all('select * from jobs where project_id = ? order by id desc limit ?', projectId, limit) : this.all('select * from jobs order by id desc limit ?', limit);
    return rows.map((r) => ({ id: Number(r.id), projectId: (r.project_id as string | null) ?? null, name: String(r.name), status: String(r.status), started: Number(r.started), ended: (r.ended as number | null) ?? null, steps: j(r.steps, []) }));
  }

  /** Records the project's quality gates when they differ from the last record. Returns whether it added one. */
  addQuality(projectId: string, version: string | null, gates: QualityRow['gates'], at = Date.now()): boolean {
    const last = this.quality(projectId, 1)[0];
    if (last && JSON.stringify(last.gates) === JSON.stringify(gates) && last.version === version) return false;
    this.run('insert into quality(project_id, at, version, gates) values (?, ?, ?, ?)', projectId, at, version, JSON.stringify(gates));
    return true;
  }
  quality(projectId: string, limit = 30): QualityRow[] {
    return this.all('select * from quality where project_id = ? order by id desc limit ?', projectId, limit)
      .map((r) => ({ id: Number(r.id), projectId: String(r.project_id), at: Number(r.at), version: (r.version as string | null) ?? null, gates: j(r.gates, []) }));
  }

  // ---- plugin pairing -------------------------------------------------------------------------------------------

  /** A 6-character code, valid 10 minutes, used once. */
  pairingCode(projectId: string, ttlMs = 10 * 60_000): { code: string; expires: number } {
    const bytes = randomBytes(6);
    const code = [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    const expires = Date.now() + ttlMs;
    this.run('delete from pairing_codes where expires < ?', Date.now());
    this.run('insert into pairing_codes(code, project_id, expires) values (?, ?, ?)', code, projectId, expires);
    return { code, expires };
  }
  /** Exchanges a pairing code for a plugin token (shown once, stored hashed). */
  redeemCode(code: string, fileName: string | null): { token: string; projectId: string } | undefined {
    const r = this.get('select * from pairing_codes where code = ?', code.trim().toUpperCase());
    if (!r || Number(r.used) || Number(r.expires) < Date.now()) return undefined;
    this.run('update pairing_codes set used = 1 where code = ?', String(r.code));
    const token = `dsp_${randomBytes(24).toString('base64url')}`;
    this.run('insert into plugin_tokens(hash, project_id, file_name, created) values (?, ?, ?, ?)', sha(token), String(r.project_id), fileName, Date.now());
    return { token, projectId: String(r.project_id) };
  }
  /** The project a plugin token belongs to, or undefined (unknown, revoked, or its project removed). */
  tokenProject(token: string): string | undefined {
    const r = this.get('select project_id from plugin_tokens where hash = ? and revoked = 0', sha(token));
    if (!r) return undefined;
    this.run('update plugin_tokens set last_seen = ? where hash = ?', Date.now(), sha(token));
    const id = String(r.project_id);
    return this.projectById(id) ? id : undefined;
  }
  pluginConnections(projectId: string): { fileName: string | null; created: number; lastSeen: number | null }[] {
    return this.all('select * from plugin_tokens where project_id = ? and revoked = 0 order by created desc', projectId)
      .map((r) => ({ fileName: (r.file_name as string | null) ?? null, created: Number(r.created), lastSeen: (r.last_seen as number | null) ?? null }));
  }
  revokeTokens(projectId: string): void { this.run('update plugin_tokens set revoked = 1 where project_id = ?', projectId); }

  // ---- settings -------------------------------------------------------------------------------------------------

  setting(key: string): string | undefined { const r = this.get('select value from settings where key = ?', key); return r ? String(r.value) : undefined; }
  setSetting(key: string, value: string): void { this.run('insert into settings(key, value) values (?, ?) on conflict(key) do update set value = excluded.value', key, value); }
}
