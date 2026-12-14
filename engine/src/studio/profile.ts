/**
 * The profile: who is working, and their defaults. Kept in the studio's settings (~/.ds-sync/studio.db); the CLI reads
 * the same, read-only, so a fix, an acceptance or a revert carries the same name from the app and the terminal.
 *
 *   name, role            written with approvals, acceptances, reverts and the jobs a person starts
 *   aiBudgetCall/Run      the most Check & fix's AI may spend per call and per run (USD)
 *   checkAi               Check & fix asks the AI for what its strategies could not close (off by default)
 *   aiVerdicts            after each check, the AI suggests accept / fix the code / fix the design for the new
 *                         differences (on by default; only with Claude Code, within aiBudgetRun)
 *   aiAutoAccept          the AI accepts alone the variants it judged right whose differences are all small
 *                         (src/ai/autoaccept.ts; on by default); the rest waits for a person
 *   checkRounds           fix rounds per Check & fix
 *   shareLearning         the engine report also holds what the brain learned (counts only). Off by default; nothing
 *                         is ever sent by ds-sync.
 */
import { existsSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';

import type { Store } from './store.ts';
import { studioHome } from './store.ts';

export const ROLES = [
  { id: 'designer', label: 'Designer' },
  { id: 'ds-owner', label: 'Design-system owner' },
  { id: 'developer', label: 'Developer' },
  { id: 'other', label: 'Other' },
] as const;
export type Role = (typeof ROLES)[number]['id'];

export interface Profile {
  name: string;
  role: Role | '';
  aiBudgetCall: number;
  aiBudgetRun: number;
  checkAi: boolean;
  aiVerdicts: boolean;
  aiAutoAccept: boolean;
  checkRounds: number;
  shareLearning: boolean;
}

export const DEFAULTS = { aiBudgetCall: 0.3, aiBudgetRun: 2, checkAi: false, aiVerdicts: true, aiAutoAccept: true, checkRounds: 3, shareLearning: false };

const osUser = () => { try { return userInfo().username; } catch { return ''; } };

export function profileOf(get: (key: string) => string | undefined): Profile {
  const num = (k: string, d: number) => { const v = Number(get(k)); return Number.isFinite(v) && v > 0 ? v : d; };
  const role = get('role') ?? '';
  return {
    name: get('name') || osUser() || 'you',
    role: ROLES.some((r) => r.id === role) ? (role as Role) : '',
    aiBudgetCall: num('aiBudgetCall', DEFAULTS.aiBudgetCall),
    aiBudgetRun: num('aiBudgetRun', DEFAULTS.aiBudgetRun),
    checkAi: get('checkAi') === '1',
    aiVerdicts: get('aiVerdicts') !== '0',
    aiAutoAccept: get('aiAutoAccept') !== '0',
    checkRounds: Math.min(10, Math.max(1, Math.round(num('checkRounds', DEFAULTS.checkRounds)))),
    shareLearning: get('shareLearning') === '1',
  };
}

export const readProfile = (store: Store) => profileOf((k) => store.setting(k));

/** Saves the fields given, after checking each; throws a message for the person on a bad value. */
export function saveProfile(store: Store, b: Record<string, unknown>): void {
  const out: [string, string][] = [];
  if (b.role !== undefined) {
    if (typeof b.role !== 'string' || (b.role !== '' && !ROLES.some((r) => r.id === b.role))) throw new Error(`role must be one of ${ROLES.map((r) => r.id).join(', ')}.`);
    out.push(['role', b.role]);
  }
  const money = (k: 'aiBudgetCall' | 'aiBudgetRun', max: number) => {
    if (b[k] === undefined) return;
    const v = Number(b[k]);
    if (!(v > 0 && v <= max)) throw new Error(`${k === 'aiBudgetCall' ? 'The budget per AI call' : 'The budget per run'} must be more than $0 and at most $${max}.`);
    out.push([k, String(Math.round(v * 100) / 100)]);
  };
  money('aiBudgetCall', 5);
  money('aiBudgetRun', 50);
  if (b.checkRounds !== undefined) {
    const v = Number(b.checkRounds);
    if (!Number.isInteger(v) || v < 1 || v > 10) throw new Error('Fix rounds must be a whole number from 1 to 10.');
    out.push(['checkRounds', String(v)]);
  }
  for (const k of ['checkAi', 'aiVerdicts', 'aiAutoAccept', 'shareLearning'] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== 'boolean') throw new Error(`${k} must be true or false.`);
    out.push([k, b[k] ? '1' : '0']);
  }
  const per = Number(b.aiBudgetCall ?? store.setting('aiBudgetCall') ?? DEFAULTS.aiBudgetCall);
  const run = Number(b.aiBudgetRun ?? store.setting('aiBudgetRun') ?? DEFAULTS.aiBudgetRun);
  if (per > run) throw new Error('The budget per call cannot be more than the budget per run.');
  for (const [k, v] of out) store.setSetting(k, v);
}

/**
 * The profile for the CLI: DS_SYNC_USER names the person (CI, a shared machine); otherwise the studio's settings, read
 * only; otherwise the computer's user. DS_SYNC_SHARE_LEARNING=1 turns sharing on for one run.
 */
export async function cliProfile(env: NodeJS.ProcessEnv = process.env, home = studioHome()): Promise<Profile> {
  let settings: Record<string, string> = {};
  const file = join(home, 'studio.db');
  if (existsSync(file)) {
    try {
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(file, { readOnly: true });
      try { settings = Object.fromEntries((db.prepare('select key, value from settings').all() as { key: string; value: string }[]).map((r) => [r.key, r.value])); } finally { db.close(); }
    } catch { /* no SQLite in this Node, or a database being written: defaults */ }
  }
  const p = profileOf((k) => settings[k]);
  return { ...p, ...(env.DS_SYNC_USER ? { name: env.DS_SYNC_USER } : {}), ...(env.DS_SYNC_SHARE_LEARNING === '1' ? { shareLearning: true } : {}) };
}
