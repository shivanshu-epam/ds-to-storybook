/**
 * The AI arm: for findings the deterministic arms could not close, one capped Claude call per component proposes style
 * fixes (the fix-finding skill). Its input is the evidence (Figma's values, the measured ones, the generated CSS) and
 * the project's past attempts on the same kinds of finding, wins and losses: in-context learning from the brain's
 * memory. Its fixes are written like any other and kept only when the next measurement confirms them (ADR-019).
 *
 * Spend: --budget per call (claude --max-budget-usd) and --budget-total for the run. The run stops before a call that
 * could pass the total.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { aiArgs, PLUGIN_DIR, spawnClaude, type ClaudeRunner } from '../ai/interpret.ts';
import type { Finding } from '../check/findings.ts';
import type { ComponentCheck, ExpectedLayer } from '../check/manifest.ts';
import { AI_PROPERTIES, FIX_PROPERTIES, type FixProperty, type StyleFix } from '../decisions/decisions.ts';
import type { ArmId } from './arms.ts';
import type { Brain } from './memory.ts';
import { signatureOf, sizingOf } from './signature.ts';

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const FIX_SCHEMA = join(ENGINE, 'schemas', 'fix-proposal.schema.json');
/** Findings sent in one call, at most. */
export const PER_CALL = 25;

export interface AiOptions {
  /** Per call, in USD. */
  budget: number;
  /** For the whole run, in USD. */
  total: number;
  model?: string;
  /** Where the evidence files go (.ds-sync/brain/ai). */
  dir: string;
  cwd: string;
  /** The generated CSS of a component, for the evidence. */
  cssOf?: (component: string) => string | undefined;
  extraArgs?: string[];
  runner?: ClaudeRunner;
}

export interface FixProposal {
  findings: { finding: string; verdict: 'fix' | 'design' | 'unsure'; fixes?: { layer?: string; property: string; value: string }[]; reason: string; evidence?: string[] }[];
}

const schemaArg = () => {
  const { $schema: _s, $id: _i, ...schema } = JSON.parse(readFileSync(FIX_SCHEMA, 'utf8')) as Record<string, unknown>;
  return JSON.stringify(schema);
};

export function fixArgs(file: string, o: Pick<AiOptions, 'model' | 'budget' | 'extraArgs'>): string[] {
  return [
    '-p', `/ds-sync:fix-finding ${file}`,
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'json',
    '--json-schema', schemaArg(),
    '--allowedTools', 'Read',
    '--permission-mode', 'dontAsk',
    '--max-turns', '6',
    ...aiArgs(o.model),
    '--max-budget-usd', String(o.budget),
    ...(o.extraArgs ?? []),
  ];
}

const layerFacts = (l: ExpectedLayer | undefined) => (l ? { box: l.box, sizing: l.sizing, parentLayout: l.parentLayout || 'none', ...(l.nested ? { nested: true } : {}), ...(l.free ? { free: true } : {}), styles: l.styles } : undefined);

/** The evidence file for one component's open findings. */
export function aiEvidence(comp: ComponentCheck & { name: string }, findings: Finding[], o: { tried: Map<string, Set<ArmId>>; layerOf: (f: Finding) => ExpectedLayer | undefined; brain: Brain; css?: string }): object {
  const first = comp.variants[0];
  const signatures = new Map(findings.map((f) => [f.id, signatureOf(f, o.layerOf(f))]));
  const examples: Record<string, object[]> = {};
  for (const sig of new Set(signatures.values())) {
    const ex = o.brain.examples(sig, 5).map((e) => ({ arm: e.arm, outcome: e.outcome, component: e.component, layer: e.layer, property: e.property, ...(e.expected ? { expected: e.expected } : {}), ...(e.actual ? { actual: e.actual } : {}) }));
    if (ex.length) examples[sig] = ex;
  }
  return {
    component: comp.name,
    set: comp.set,
    axes: comp.axes,
    allowedProperties: [...FIX_PROPERTIES, ...AI_PROPERTIES],
    findings: findings.map((f) => ({
      id: f.id, variant: f.variant, values: f.values, layer: f.layer ?? '', ...(f.copy ? { copy: f.copy } : {}), role: f.role, type: f.type,
      property: f.property, expected: f.expected, actual: f.actual, kind: signatures.get(f.id), tried: [...(o.tried.get(f.id) ?? [])], figma: layerFacts(o.layerOf(f)),
    })),
    layers: (first?.layers ?? []).filter((l) => l.copy === 0).map((l) => ({ layer: l.layer || '(root)', role: l.role, type: l.type, parent: l.parent, sizing: l.sizing, parentLayout: l.parentLayout || 'none', box: l.box, ...(l.hidden ? { hidden: true } : {}), ...(l.nested ? { nested: true } : {}) })),
    ...(o.css ? { css: o.css.length > 16000 ? `${o.css.slice(0, 16000)}\n/* … cut */` : o.css } : {}),
    examples,
  };
}

const PLAIN = /^[^;{}<>!]{1,60}$/;

/** The proposal as style fixes (arm "ai"): allowed properties, plain values, layers of the component. */
export function toAiFixes(comp: ComponentCheck & { name: string }, proposal: FixProposal, sent: Finding[], o: { layerOf: (f: Finding) => ExpectedLayer | undefined; date: string; by: string }): { fixes: StyleFix[]; design: { finding: Finding; reason: string }[]; dropped: string[] } {
  const allowed = new Set<string>([...FIX_PROPERTIES, ...AI_PROPERTIES]);
  const layers = new Map(comp.variants.flatMap((v) => v.layers.map((l) => [l.layer, l] as const)));
  const groups = new Map<string, { layer: string; type?: string; copy: number; property: FixProperty; value: string; fs: Finding[]; reason: string }>();
  const design: { finding: Finding; reason: string }[] = [];
  const dropped: string[] = [];
  for (const p of proposal.findings ?? []) {
    const f = sent.find((x) => x.id === p.finding);
    if (!f) { dropped.push(`finding ${p.finding} was not sent`); continue; }
    if (p.verdict === 'design') { design.push({ finding: f, reason: p.reason }); continue; }
    if (p.verdict !== 'fix') continue;
    for (const x of p.fixes ?? []) {
      const layer = x.layer === '(root)' ? '' : x.layer ?? f.layer ?? '';
      if (!allowed.has(x.property)) { dropped.push(`${f.id}: "${x.property}" is not allowed`); continue; }
      if (!PLAIN.test(x.value)) { dropped.push(`${f.id}: "${x.value}" is not a plain value`); continue; }
      if (layer !== '' && !layers.has(layer)) { dropped.push(`${f.id}: no layer "${layer}"`); continue; }
      // A size Figma works out (from the content, or the space it fills) is not pinned: see pinsSize.
      const target = layer === '' ? comp.variants[0]?.layers[0] : layers.get(layer);
      const axis = x.property === 'width' ? 0 : x.property === 'height' ? 1 : undefined;
      if (axis !== undefined && target && /^-?[\d.]+px$/.test(x.value.trim()) && ['HUG', 'FILL'].includes(sizingOf(target, axis))) {
        dropped.push(`${f.id}: ${x.property} ${x.value} would pin a size Figma works out (${sizingOf(target, axis).toLowerCase()})`);
        continue;
      }
      const own = layer === (f.layer ?? '');
      const copy = own ? f.copy ?? 0 : 0;
      const type = own ? f.type : layers.get(layer)?.type;
      const k = [layer, copy, x.property, x.value].join('\u0000');
      const g = groups.get(k) ?? { layer, ...(type && layer ? { type } : {}), copy, property: x.property as FixProperty, value: x.value.trim(), fs: [], reason: p.reason };
      g.fs.push(f);
      groups.set(k, g);
    }
  }
  const fixes: StyleFix[] = [];
  for (const g of groups.values()) {
    // The variants it reaches: what the findings' variants share (every variant when they share nothing).
    const when: Record<string, string> = {};
    for (const axis of comp.axes) {
      const vals = new Set(g.fs.map((f) => f.values?.[axis]));
      if (vals.size === 1 && [...vals][0] !== undefined) when[axis] = [...vals][0]!;
    }
    const f0 = g.fs[0]!;
    fixes.push({
      layer: g.layer, ...(g.type ? { type: g.type } : {}), when, property: g.property, value: g.value, figma: f0.expected ?? g.value,
      ...(f0.actual ? { was: f0.actual } : {}), findings: [...new Set(g.fs.map((f) => f.id))], arm: 'ai', ...(g.copy ? { copy: g.copy } : {}),
      signature: signatureOf(f0, o.layerOf(f0)), status: 'auto', reason: `AI: ${g.reason}`.slice(0, 500), by: o.by, date: o.date,
    });
  }
  return { fixes, design, dropped };
}

export interface AiCall { component: string; findings: number; fixes: number; design: number; cost: number; error?: string }

/**
 * One AI pass: a call per component (most open findings first) until the total budget would be passed. Returns the
 * fixes to write; the loop applies and judges them like any other.
 */
export async function aiPass(todo: { comp: ComponentCheck & { name: string }; findings: Finding[] }[], o: AiOptions & { spent: number; tried: Map<string, Set<ArmId>>; layerOf: (f: Finding) => ExpectedLayer | undefined; brain: Brain; date: string; log: (m: string) => void }): Promise<{ fixes: { set: string; component: string; fix: StyleFix }[]; calls: AiCall[]; spent: number; design: { finding: Finding; reason: string }[] }> {
  const run = o.runner ?? spawnClaude;
  const by = `ai:${o.model ?? 'claude'}`;
  const out: { set: string; component: string; fix: StyleFix }[] = [];
  const calls: AiCall[] = [];
  const design: { finding: Finding; reason: string }[] = [];
  let spent = o.spent;
  mkdirSync(o.dir, { recursive: true });
  for (const { comp, findings } of [...todo].sort((a, b) => b.findings.length - a.findings.length)) {
    if (spent + o.budget > o.total + 1e-9) { o.log(`AI: stopped at $${spent.toFixed(2)} of $${o.total.toFixed(2)}: another call could pass the total`); break; }
    const sent = findings.slice(0, PER_CALL);
    for (const f of sent) o.tried.set(f.id, new Set([...(o.tried.get(f.id) ?? []), 'ai']));
    const file = join(o.dir, `${comp.name}.json`);
    const css = o.cssOf?.(comp.name);
    writeFileSync(file, `${JSON.stringify(aiEvidence(comp, sent, { tried: o.tried, layerOf: o.layerOf, brain: o.brain, ...(css ? { css } : {}) }), null, 2)}\n`);
    const res = await run(fixArgs(file, o), o.cwd);
    let parsed: { structured_output?: FixProposal; total_cost_usd?: number; result?: string } | undefined;
    try { parsed = JSON.parse(res.stdout) as typeof parsed; } catch { /* reported below */ }
    const cost = parsed?.total_cost_usd ?? 0;
    spent += cost;
    if (res.code !== 0 || !parsed?.structured_output) {
      const error = (parsed?.result ?? res.stderr ?? `exit ${res.code}`).split('\n')[0]!.slice(0, 200);
      calls.push({ component: comp.name, findings: sent.length, fixes: 0, design: 0, cost, error });
      o.log(`AI: ${comp.name}: no answer (${error}) · $${cost.toFixed(3)}`);
      continue;
    }
    const r = toAiFixes(comp, parsed.structured_output, sent, { layerOf: o.layerOf, date: o.date, by });
    for (const d of r.dropped) o.log(`AI: ${comp.name}: dropped ${d}`);
    for (const fix of r.fixes) out.push({ set: comp.set, component: comp.name, fix });
    design.push(...r.design);
    calls.push({ component: comp.name, findings: sent.length, fixes: r.fixes.length, design: r.design.length, cost });
    o.log(`AI: ${comp.name}: ${r.fixes.length} fix${r.fixes.length === 1 ? '' : 'es'} for ${sent.length} finding${sent.length === 1 ? '' : 's'}${r.design.length ? `, ${r.design.length} the design's` : ''} · $${cost.toFixed(3)} (total $${spent.toFixed(2)})`);
  }
  return { fixes: out, calls, spent, design };
}
