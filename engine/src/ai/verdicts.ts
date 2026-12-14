// The AI's suggestion for each variant a person has to decide on: accept it as it is, fix the code, or fix the design.
// Runs the judge-difference skill headless (claude -p), one variant per call, on the variants whose open differences
// it has not judged yet, and stops before the run's spending cap. A suggestion only: the person still accepts.
//
//   .ds-sync/check/verdicts/<variant>.json   the evidence for one variant (its differences and its three pictures)
//   .ds-sync/check/verdicts.json             every verdict, by variant, with the differences it was given
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Accuracy, Finding } from '../check/findings.ts';
import { aiArgs, PLUGIN_DIR, spawnClaude, type ClaudeRunner } from './interpret.ts';

const SCHEMA = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'schemas', 'verdict.schema.json');

export type VerdictPick = 'accept' | 'fix-code' | 'fix-figma';
export interface Verdict {
  verdict: VerdictPick;
  confidence: number;
  reason: string;
  /** The open differences it judged: a verdict holds only while these are still what is open. */
  findings: string[];
  by: string;
  date: string;
}
export interface VerdictsFile { version: 1; verdicts: Record<string, Verdict> }

/** A variant to judge: its key (component|nodeId, as the app groups findings), and its open differences. */
export interface VerdictGroup { key: string; component: string; variant?: string; nodeId?: string; values?: Record<string, string>; findings: Finding[] }

export const verdictsFile = (checkDir: string) => join(checkDir, 'verdicts.json');
export const groupKey = (f: Pick<Finding, 'component' | 'nodeId' | 'variant'>) => `${f.component}|${f.nodeId ?? f.variant ?? ''}`;

export function readVerdicts(checkDir: string): VerdictsFile {
  try { return JSON.parse(readFileSync(verdictsFile(checkDir), 'utf8')) as VerdictsFile; } catch { return { version: 1, verdicts: {} }; }
}

/** The verdicts that still hold: the variant's open differences are the ones judged (none fixed, none new). */
export function currentVerdicts(file: VerdictsFile, acc: Accuracy | undefined): Record<string, Verdict> {
  const open = new Map<string, Set<string>>();
  for (const f of acc?.findings ?? []) if (f.status === 'open') { const k = groupKey(f); (open.get(k) ?? open.set(k, new Set()).get(k)!).add(f.id); }
  return Object.fromEntries(Object.entries(file.verdicts).filter(([k, v]) => { const o = open.get(k); return o && o.size === v.findings.length && v.findings.every((id) => o.has(id)); }));
}

/** The variants with open differences that have no current verdict: pictures first (a better verdict), then the most open. */
export function toJudge(acc: Accuracy, file: VerdictsFile, hasPictures: (nodeId: string, component: string) => boolean, o: { all?: boolean; only?: string[] } = {}): VerdictGroup[] {
  const cur = o.all ? {} : currentVerdicts(file, acc);
  const m = new Map<string, VerdictGroup>();
  for (const f of acc.findings) {
    if (f.status !== 'open' || (o.only && !o.only.includes(f.component))) continue;
    const key = groupKey(f);
    if (cur[key]) continue;
    let g = m.get(key);
    if (!g) m.set(key, (g = { key, component: f.component, ...(f.variant ? { variant: f.variant } : {}), ...(f.nodeId ? { nodeId: f.nodeId } : {}), ...(f.values ? { values: f.values } : {}), findings: [] }));
    g.findings.push(f);
  }
  const pics = (g: VerdictGroup) => (g.nodeId && hasPictures(g.nodeId, g.component) ? 1 : 0);
  return [...m.values()].sort((a, b) => pics(b) - pics(a) || b.findings.length - a.findings.length || a.key.localeCompare(b.key));
}

/** The pictures of a variant, as the visual check names them. */
export function variantPictures(visualDir: string, component: string, nodeId: string): { figma?: string; code?: string; diff?: string } {
  const base = join(visualDir, component, nodeId.replace(/[^\w-]/g, '_'));
  const at = (k: string) => (existsSync(`${base}-${k}.png`) ? { [k]: `${base}-${k}.png` } : {});
  return { ...at('figma'), ...at('code'), ...at('diff') };
}

export function evidenceOf(g: VerdictGroup, images: Record<string, string>, pixels?: { diff: number; cause?: string }) {
  return {
    component: g.component, variant: g.variant ?? null, values: g.values ?? {},
    pixels: pixels ? { percentDifferent: pixels.diff, ...(pixels.cause ? { cause: pixels.cause } : {}) } : null,
    images,
    // The first 40 is plenty to judge: the pictures show the rest.
    differences: g.findings.slice(0, 40).map((f) => ({ dimension: f.dimension, property: f.property, ...(f.layer ? { layer: f.layer } : {}), expected: f.expected ?? null, actual: f.actual ?? null, reason: f.reason })),
    ...(g.findings.length > 40 ? { moreDifferences: g.findings.length - 40 } : {}),
  };
}

export function judgeArgs(file: string, o: { model?: string; budget?: number; extraArgs?: string[] }): string[] {
  const { $schema: _s, $id: _i, ...schema } = JSON.parse(readFileSync(SCHEMA, 'utf8')) as Record<string, unknown>;
  return [
    '-p', `/ds-sync:judge-difference ${file}`,
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    // Reading the evidence and its pictures is all it needs: no shell, no edits, no network.
    '--allowedTools', 'Read',
    '--permission-mode', 'dontAsk',
    '--max-turns', '6',
    ...aiArgs(o.model),
    ...(o.budget ? ['--max-budget-usd', String(o.budget)] : []),
    ...(o.extraArgs ?? []),
  ];
}

export interface JudgeOptions {
  checkDir: string;
  visualDir: string;
  accuracy: Accuracy;
  /** Per call and for the whole run, in USD: no call starts once the run could pass its cap. */
  budget: number;
  budgetTotal: number;
  only?: string[];
  all?: boolean;
  concurrency?: number;
  model?: string;
  extraArgs?: string[];
  cwd: string;
  log: (m: string) => void;
  runner?: ClaudeRunner;
  now?: () => string;
}

/**
 * An error every later call would hit too (signed out, a wrong key, no credit, a usage limit): the run stops at the first
 * one instead of failing every variant the same way. Returns what a person can do about it, or undefined.
 */
export function stopsTheRun(message: string): string | undefined {
  if (/authenticat|oauth|not logged in|log ?in|invalid (x-)?api[- ]key|api key/i.test(message)) {
    return 'Claude could not sign in. Sign in to Claude Code again (run "claude" in a terminal, then type /login), or check the project\'s Anthropic key in its Settings, then ask again.';
  }
  if (/credit balance|billing/i.test(message)) return 'The Anthropic account has no credit left. Add credit, or use Claude Code instead, then ask again.';
  if (/usage limit|rate limit|overloaded/i.test(message)) return 'Claude is at its usage limit for now. Ask again later.';
  return undefined;
}

export async function judge(o: JudgeOptions): Promise<{ judged: number; failed: number; left: number; costUsd: number; stopped?: string }> {
  const file = readVerdicts(o.checkDir);
  // Drop what no longer holds, so the file says only what is true now.
  file.verdicts = currentVerdicts(file, o.accuracy);
  const pixels = new Map<string, { diff: number; cause?: string }>();
  try {
    const s = JSON.parse(readFileSync(join(o.visualDir, 'summary.json'), 'utf8')) as { results?: { nodeId?: string; diff: number; cause?: string }[] };
    for (const r of s.results ?? []) if (r.nodeId) pixels.set(r.nodeId, { diff: r.diff, ...(r.cause ? { cause: r.cause } : {}) });
  } catch { /* no visual check: judged from the measurements */ }
  const groups = toJudge(o.accuracy, file, (id, c) => Object.keys(variantPictures(o.visualDir, c, id)).length > 0, { ...(o.all ? { all: true } : {}), ...(o.only ? { only: o.only } : {}) });
  const dir = join(o.checkDir, 'verdicts');
  mkdirSync(dir, { recursive: true });
  const run = o.runner ?? spawnClaude;
  const by = `ai:${o.model ?? 'claude'}`;
  const save = () => writeFileSync(verdictsFile(o.checkDir), `${JSON.stringify(file, null, 2)}\n`);
  let costUsd = 0, judged = 0, failed = 0, started = 0;
  let stopped: string | undefined;
  o.log(`Verdicts: ${groups.length} variant(s) to judge, at most $${o.budget.toFixed(2)} each and $${o.budgetTotal.toFixed(2)} in all`);
  const queue = [...groups];
  // Calls in flight are counted at their cap: the run never passes its total.
  let inFlight = 0;
  const worker = async () => {
    for (let g = queue.shift(); g && !stopped; g = queue.shift()) {
      if (costUsd + (inFlight + 1) * o.budget > o.budgetTotal + 1e-9) { queue.unshift(g); return; }
      started++; inFlight++;
      const images = g.nodeId ? variantPictures(o.visualDir, g.component, g.nodeId) : {};
      const evFile = join(dir, `${g.key.replace(/[^\w-]/g, '_')}.json`);
      writeFileSync(evFile, `${JSON.stringify(evidenceOf(g, images, g.nodeId ? pixels.get(g.nodeId) : undefined), null, 2)}\n`);
      const res = await run(judgeArgs(evFile, o), o.cwd);
      inFlight--;
      let out: { structured_output?: { verdict: VerdictPick; confidence: number; reason: string }; total_cost_usd?: number; result?: string; subtype?: string } | undefined;
      try { out = JSON.parse(res.stdout) as typeof out; } catch { /* reported below */ }
      costUsd += out?.total_cost_usd ?? 0;
      const v = out?.structured_output;
      if (res.code !== 0 || !v || !['accept', 'fix-code', 'fix-figma'].includes(v.verdict)) {
        failed++;
        // Stopped at its cap before it answered: paid for, with nothing back. When the first call does, every other would
        // too, so the run stops there instead of spending its whole budget on calls that cannot answer.
        const capped = out?.subtype === 'error_max_budget_usd';
        const why = capped ? `stopped at its cap of $${o.budget.toFixed(2)} a call before it answered` : (out?.result || res.stderr || `exit ${res.code}`).split('\n')[0]!.slice(0, 200);
        const stop = stopsTheRun(why) ?? (capped && judged === 0 ? `A call to Claude needed more than the cap of $${o.budget.toFixed(2)} a call and stopped before it answered. Raise the AI budget per call in Settings, then ask again.` : undefined);
        if (stop) {
          // Said once, by the first call that hits it; the calls already in flight end quietly.
          if (!stopped) { stopped = stop; o.log(`Verdicts: stopped: ${why}`); }
          continue;
        }
        o.log(`Verdicts: ${g.key}: failed (${why})`);
        continue;
      }
      file.verdicts[g.key] = { verdict: v.verdict, confidence: Math.max(0, Math.min(1, v.confidence)), reason: v.reason.trim().slice(0, 500), findings: g.findings.map((f) => f.id).sort(), by, date: (o.now ?? (() => new Date().toISOString()))() };
      judged++;
      save();
      o.log(`Verdicts: ${g.component}${g.variant ? ` › ${g.variant}` : ''}: ${v.verdict} (${Math.round(v.confidence * 100)}%)`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 3) }, worker));
  save();
  const left = groups.length - started;
  if (stopped) {
    o.log(`Verdicts: ${judged} judged, ${left} not asked, about $${costUsd.toFixed(2)}`);
    o.log(stopped);
    return { judged, failed, left, costUsd, stopped };
  }
  o.log(`Verdicts: ${judged} judged, ${failed} failed${left ? `, ${left} left for the next run (the cap of $${o.budgetTotal.toFixed(2)} is reached)` : ''}, about $${costUsd.toFixed(2)}`);
  return { judged, failed, left, costUsd };
}
