// Code mode, AI-proposed mappings. Name matching (code/map.ts) maps what the names say; what they cannot settle
// (Alignment + Position -> align="top-start", a Size that lives on the parent, a toggle code does not have) goes to
// the map-code skill. ds-sync gathers each component's open Figma properties and its code API into an evidence file;
// the skill proposes how each one is set in code; the engine keeps only proposals the API can express, and merges
// them into ds-sync.decisions.json for a person to accept.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ApiProp, ComponentApi } from '../code/api.ts';
import type { CodeMapEntry } from '../code/map.ts';
import { CODE_SHAPES, emptyDecisions, loadDecisions, mergeCode, validateDecisions, type CodeDecision, type CodePropDecision, type CodeValueTarget, type DecisionsFile } from '../decisions/decisions.ts';
import type { FigmaIR, IRComponentSet } from '../ir/types.ts';
import { spawnClaude, PLUGIN_DIR, type ClaudeRunner } from './interpret.ts';

export interface EvidenceProp {
  name: string;
  /** The prop's type as code declares it: 'a' | 'b', boolean, string, number, node (React content), or the type text. */
  type: string;
  optional: boolean;
  description?: string;
}

/** One component's evidence for its code map (.ds-sync/code-map/<Component>.json). */
export interface CodeMapEvidence {
  component: string;
  /** Figma set the decision belongs to (decisions are keyed by it). */
  set: string;
  setHash: string;
  /** The module and export the stories render. */
  from: string;
  export: string;
  /** Every Figma property, with how ds-sync maps it today. */
  figma: { name: string; type: string; default: string | boolean; options?: string[]; now: { prop?: string; shape: string; values?: Record<string, string>; reason: string; decided?: string } }[];
  /** Figma properties (and values) still without a code counterpart: what to decide. */
  open: { property: string; values?: string[] }[];
  /** Text in the default design (layer names and copy), for context. */
  layers: string[];
  code: {
    props: EvidenceProp[];
    /** DOM or React attributes the component also takes (disabled, readOnly, children...). */
    inherited: string[];
    acceptsChildren: boolean;
    /** Other exports of the module in the same family: names that contain this component's name or its main word
     * ("ExpandableSearch" for Search, "ActionableNotification" for InlineNotification). */
    related: string[];
  };
  /** The component this one is rendered inside, and its props (for on: "parent"). */
  parent?: { export: string; props: EvidenceProp[] };
  /** Decisions a person already made for this set (re-runs propose only what is open). */
  accepted?: Record<string, CodePropDecision>;
}

const typeText = (p: ApiProp) => (p.type.kind === 'enum' ? p.type.options.map((o) => `'${o}'`).join(' | ') : p.type.kind === 'other' ? p.type.text : p.type.kind);
const evidenceProps = (api: ComponentApi): EvidenceProp[] => api.props.map((p) => ({ name: p.name, type: typeText(p), optional: p.optional, ...(p.description ? { description: p.description.replace(/\s+/g, ' ').slice(0, 300) } : {}) }));
const INHERITED = ['children', 'disabled', 'readOnly', 'required', 'placeholder', 'checked', 'value', 'defaultValue', 'open', 'hidden', 'title', 'href', 'type'];

export interface CodeMapEvidenceInput {
  name: string;
  sets: IRComponentSet[];
  entry: CodeMapEntry;
  api: ComponentApi;
  from: string;
  exportsList: string[];
  parent?: ComponentApi;
  accepted?: Record<string, CodePropDecision>;
}

export function codeMapEvidence(x: CodeMapEvidenceInput): CodeMapEvidence {
  const main = x.sets[0]!;
  const all = x.sets.flatMap((s) => s.properties);
  const fmt = (t: unknown) => (t === null ? '—' : JSON.stringify(t));
  const open: CodeMapEvidence['open'] = [];
  for (const m of x.entry.mappings) {
    if (m.confirmed) continue;
    if (m.shape === 'none') { open.push({ property: m.figma }); continue; }
    const nulls = Object.entries(m.values ?? {}).filter(([, t]) => t === null).map(([v]) => v);
    if (nulls.length && !m.decided) open.push({ property: m.figma, values: nulls });
  }
  const dv = main.variants.find((v) => Object.entries(v.values).every(([k, val]) => String(main.properties.find((p) => p.name === k)?.default) === val)) ?? main.variants[0];
  const layers = [...new Set((dv?.parts ?? []).filter((p) => !p.hidden).map((p) => (p.text ? `${p.path}: "${p.text.slice(0, 60)}"` : p.instanceOf ? `${p.path} (instance of ${p.instanceOf})` : '')).filter(Boolean))].slice(0, 40);
  const lower = x.api.export.toLowerCase();
  // The main word: the longest word of the export's name ("Notification" in InlineNotification).
  const main2 = x.api.export.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(' ').filter((w) => w.length >= 5).sort((a, b) => b.length - a.length)[0]?.toLowerCase();
  return {
    component: x.name, set: main.name, setHash: main.hash, from: x.from, export: x.api.export,
    figma: all.map((p) => {
      const m = x.entry.mappings.find((mm) => mm.figma === p.name);
      return {
        name: p.name, type: p.type, default: p.default as string | boolean, ...(p.options ? { options: p.options } : {}),
        now: m ? { ...(m.code ? { prop: m.code } : {}), shape: m.shape, ...(m.values ? { values: Object.fromEntries(Object.entries(m.values).map(([k, t]) => [k, fmt(t)])) } : {}), reason: m.reason, ...(m.decided ? { decided: m.decided } : {}) } : { shape: 'none', reason: 'Not mapped.' },
      };
    }),
    open, layers,
    code: {
      props: evidenceProps(x.api),
      inherited: x.api.inherited.filter((n) => INHERITED.includes(n)),
      acceptsChildren: x.api.accepts.children,
      related: [...x.exportsList.filter((e) => e !== x.api.export && e.toLowerCase().includes(lower)), ...x.exportsList.filter((e) => e !== x.api.export && !e.toLowerCase().includes(lower) && main2 && e.toLowerCase().includes(main2) && /^[A-Z]/.test(e))].slice(0, 24),
    },
    ...(x.parent?.found ? { parent: { export: x.parent.export, props: evidenceProps(x.parent) } } : {}),
    ...(x.accepted ? { accepted: x.accepted } : {}),
  };
}

/** One value in the skill's answer: exactly one of value, prop + propValue, component, css, or none. */
export interface ProposedValue {
  figma: string;
  value?: string;
  prop?: string;
  propValue?: string | number | boolean;
  component?: string;
  /** The component takes this component's props (a variant of it, such as ExpandableSearch), not a placeholder. */
  withProps?: boolean;
  css?: string;
  none?: boolean;
}

/** The skill's answer (schemas/code-map.schema.json). */
export interface CodeMapProposal {
  confidence: number;
  mappings: { figma: string; shape: CodePropDecision['shape']; prop?: string; on?: 'parent'; values?: ProposedValue[]; reason: string; evidence?: string[] }[];
  questions?: string[];
}

/** Keeps the proposed mappings the code can express: real Figma properties and values, props the component (or its
 * parent) has, enum values among the prop's options, components the module exports. What is dropped is reported. */
export function toCodeDecision(ev: CodeMapEvidence, p: CodeMapProposal, by: string): { code: CodeDecision; dropped: string[] } {
  const dropped: string[] = [];
  const props: Record<string, CodePropDecision> = {};
  const own = new Map(ev.code.props.map((x) => [x.name, x]));
  const parent = new Map((ev.parent?.props ?? []).map((x) => [x.name, x]));
  const variantNames = new Set(ev.figma.filter((f) => f.type === 'VARIANT').map((f) => f.name));
  for (const m of p.mappings ?? []) {
    const f = ev.figma.find((x) => x.name === m.figma);
    const where = `"${m.figma}"`;
    const has = (name: string) => (m.on === 'parent' ? parent.has(name) : own.has(name) || ev.code.inherited.includes(name) || (name === 'children' && ev.code.acceptsChildren));
    const bad = (why: string) => dropped.push(`${where}: ${why}`);
    if (!f) { bad('not a Figma property of this component'); continue; }
    if (ev.accepted?.[m.figma]) { bad('already decided by a person'); continue; }
    if (!(CODE_SHAPES as readonly string[]).includes(m.shape)) { bad(`shape "${m.shape}" is not one of ${CODE_SHAPES.join(', ')}`); continue; }
    if (!m.reason?.trim()) { bad('gives no reason'); continue; }
    if (m.on === 'parent' && !ev.parent) { bad('names the parent, and this component has none'); continue; }
    if (!['state', 'none'].includes(m.shape) && !m.prop) { bad(`shape "${m.shape}" needs a prop`); continue; }
    if (m.prop && !has(m.prop)) { bad(`${m.on === 'parent' ? ev.parent!.export : ev.export} has no prop "${m.prop}"`); continue; }
    const enumType = m.prop ? (m.on === 'parent' ? parent : own).get(m.prop)?.type : undefined;
    const options = enumType && /^'/.test(enumType) ? [...enumType.matchAll(/'([^']*)'/g)].map((x) => x[1]!) : undefined;
    const values: Record<string, CodeValueTarget | null> = {};
    let ok = true;
    for (const v of m.values ?? []) {
      if (!(f.options ?? []).includes(v.figma)) { bad(`"${v.figma}" is not a value of Figma ${m.figma}`); ok = false; break; }
      const kinds = [v.value !== undefined, v.prop !== undefined, v.component !== undefined, v.css !== undefined, v.none === true].filter(Boolean).length;
      if (kinds !== 1) { bad(`value "${v.figma}" must give exactly one of value, prop, component, css or none`); ok = false; break; }
      if (v.none) { values[v.figma] = null; continue; }
      if (v.component !== undefined) {
        if (!ev.code.related.includes(v.component) && v.component !== ev.export) { bad(`value "${v.figma}": "${v.component}" is not an export related to ${ev.export}`); ok = false; break; }
        values[v.figma] = { component: v.component, ...(v.withProps ? { withArgs: true } : {}) };
        continue;
      }
      if (v.css !== undefined) { values[v.figma] = { css: v.css }; continue; }
      if (v.prop !== undefined) {
        if (!has(v.prop)) { bad(`value "${v.figma}": no prop "${v.prop}"`); ok = false; break; }
        values[v.figma] = { prop: v.prop, value: v.propValue ?? true };
        continue;
      }
      const refs = [...v.value!.matchAll(/\{([^}]+)\}/g)].map((x) => x[1]!);
      if (refs.some((r) => !variantNames.has(r))) { bad(`value "${v.figma}": "{${refs.find((r) => !variantNames.has(r))}}" is not a variant property`); ok = false; break; }
      if (!refs.length && options && m.shape === 'enum' && v.value !== 'base' && !options.includes(v.value!)) { bad(`value "${v.figma}": "${v.value}" is not a value of ${m.prop} (${options.join(', ')})`); ok = false; break; }
      values[v.figma] = { value: v.value! };
    }
    if (!ok) continue;
    if (['enum', 'state'].includes(m.shape) && !Object.keys(values).length) { bad(`shape "${m.shape}" needs values`); continue; }
    props[m.figma] = { shape: m.shape, ...(m.prop ? { prop: m.prop } : {}), ...(m.on ? { on: m.on } : {}), ...(Object.keys(values).length ? { values } : {}), reason: m.reason.replace(/\s+/g, ' ').trim(), ...(m.evidence?.length ? { evidence: m.evidence } : {}) };
  }
  return { code: { status: 'proposed', by, confidence: p.confidence, setHash: ev.setHash, props, ...(p.questions?.length ? { questions: p.questions } : {}) }, dropped };
}

export const CODE_MAP_SCHEMA = join(PLUGIN_DIR, '..', 'schemas', 'code-map.schema.json');

export function codeMapArgs(file: string, o: { model?: string; budget?: number; extraArgs?: string[] }): string[] {
  const { $schema: _s, $id: _i, ...schema } = JSON.parse(readFileSync(CODE_MAP_SCHEMA, 'utf8')) as Record<string, unknown>;
  return [
    '-p', `/ds-sync:map-code ${file}`,
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    // The evidence file is all the skill reads: no shell, no edits, no network.
    '--allowedTools', 'Read',
    '--permission-mode', 'dontAsk',
    '--max-turns', '6',
    ...(o.model ? ['--model', o.model] : []),
    ...(o.budget ? ['--max-budget-usd', String(o.budget)] : []),
    ...(o.extraArgs ?? []),
  ];
}

export interface CodeMapRunOptions {
  dir: string;
  decisionsPath: string;
  ir?: FigmaIR;
  only?: string[];
  /** Also redo components whose code map is already proposed. */
  all?: boolean;
  concurrency?: number;
  model?: string;
  budget?: number;
  extraArgs?: string[];
  cwd: string;
  log: (m: string) => void;
  runner?: ClaudeRunner;
}

const sorted = (file: DecisionsFile) => ({ ...file, sets: Object.fromEntries(Object.entries(file.sets).sort(([a], [b]) => a.localeCompare(b))) });

/** Records one checked answer; returns what happened, or throws when the result would not be a valid file. */
export function recordCodeMap(file: DecisionsFile, ev: CodeMapEvidence, p: CodeMapProposal, by: string, ir: FigmaIR | undefined, log: (m: string) => void): string {
  const { code, dropped } = toCodeDecision(ev, p, by);
  for (const d of dropped) log(`Code map: ${ev.component}: dropped ${d}`);
  if (!Object.keys(code.props).length) return 'nothing usable';
  const merged = mergeCode(file, ev.set, code);
  const problems = validateDecisions(file, ir).filter((x) => x.severity === 'error' && x.set === ev.set && /^code/.test(x.message));
  if (problems.length) {
    for (const pr of problems) log(`Code map: ${ev.component}: ${pr.message}`);
    if (file.sets[ev.set]?.code?.status === 'proposed') delete file.sets[ev.set]!.code;
    return 'invalid, not recorded';
  }
  return `${merged} (${Object.keys(code.props).length} propert${Object.keys(code.props).length === 1 ? 'y' : 'ies'})`;
}

export async function writeCodeMap(o: CodeMapRunOptions): Promise<{ done: string[]; failed: { component: string; reason: string }[]; costUsd: number }> {
  if (!existsSync(o.dir)) throw new Error(`No code map evidence in ${o.dir}: run "ds-sync generate" with generate.code first.`);
  const file: DecisionsFile = loadDecisions(o.decisionsPath) ?? emptyDecisions();
  const items = readdirSync(o.dir).filter((f) => f.endsWith('.json')).map((f) => ({ path: join(o.dir, f), ev: JSON.parse(readFileSync(join(o.dir, f), 'utf8')) as CodeMapEvidence }));
  const todo = items.filter(({ ev }) => (o.only ? o.only.includes(ev.component) : ev.open.length > 0 && (o.all || !file.sets[ev.set]?.code)));
  const run = o.runner ?? spawnClaude;
  const by = `ai:${o.model ?? 'claude'}`;
  const done: string[] = [];
  const failed: { component: string; reason: string }[] = [];
  let costUsd = 0;
  o.log(`Code map: ${todo.length} component(s) with open Figma properties, ${o.concurrency ?? 4} at a time`);
  const queue = [...todo];
  const worker = async () => {
    for (let x = queue.shift(); x; x = queue.shift()) {
      const res = await run(codeMapArgs(x.path, o), o.cwd);
      let out: { structured_output?: CodeMapProposal; total_cost_usd?: number; result?: string } | undefined;
      try { out = JSON.parse(res.stdout) as typeof out; } catch { /* reported below */ }
      costUsd += out?.total_cost_usd ?? 0;
      if (res.code !== 0 || !out?.structured_output) {
        failed.push({ component: x.ev.component, reason: (out?.result ?? res.stderr ?? `exit ${res.code}`).slice(0, 300) });
        o.log(`Code map: ${x.ev.component}: failed (${failed.at(-1)!.reason.split('\n')[0]})`);
        continue;
      }
      o.log(`Code map: ${x.ev.component}: ${recordCodeMap(file, x.ev, out.structured_output, by, o.ir, o.log)}`);
      done.push(x.ev.component);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 4) }, worker));
  if (done.length) writeFileSync(o.decisionsPath, JSON.stringify(sorted(file), null, 2) + '\n');
  return { done, failed, costUsd };
}

export { sorted as sortedDecisions };
