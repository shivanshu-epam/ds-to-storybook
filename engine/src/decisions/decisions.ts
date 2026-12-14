// Interpretation decisions: the judgement calls Figma data leaves open (what a property is called in code,
// what it means), written down with their evidence, who made them and whether a person accepted them.
// The generator applies them; it never guesses them. AI may propose entries; only a person accepts them.
import { existsSync, readFileSync } from 'node:fs';

import { FIX_ARMS, isArm, type ArmId } from '../brain/arms.ts';

import type { FigmaIR, IRComponentSet } from '../ir/types.ts';
import { JS_RESERVED } from '../util/reserved.ts';

export type DecisionStatus = 'proposed' | 'accepted' | 'rejected';

export interface PropDecision {
  /** Code name (camelCase). Omitted: the name generated from Figma stays. */
  name?: string;
  /** What the property does, in plain words, for the docs and the props table. */
  description?: string;
  /** "internal": a Figma construction property (a layout helper, a hand-off toggle), not part of the component's API.
   * It keeps its Figma default, and is left out of the controls and the props table. */
  role?: 'api' | 'internal';
  /** Code names for a variant property's values: Figma value -> code value ("Danger primary" -> "danger"). */
  values?: Record<string, string>;
  /** Figma values that are their own component in code: Figma value -> component name ("Skeleton" -> "ButtonSkeleton").
   * The value leaves the prop's type; the component renders that design. */
  components?: Record<string, string>;
  /** Overrides the set's status for this property. */
  status?: DecisionStatus;
  /** A change an AI proposed after this property was accepted. The accepted fields stay in force until a person
   * accepts the revision. */
  revision?: { name?: string; description?: string; confidence?: number; evidence?: string[] };
  confidence?: number;
  /** What in the source supports the decision (Figma names, layers, docs text). */
  evidence?: string[];
  /** What the AI proposed. Kept until a person decides, so an edit or a rejection becomes a lesson (see Lesson). */
  ai?: { name?: string; description?: string };
}

/**
 * A correction a person made to an AI proposal: they accepted a different name or description, or rejected it.
 * Later proposals follow these (ds-sync review puts the relevant ones in each review file), so the AI learns the
 * team's conventions from its reviews, with no extra AI calls.
 */
export interface Lesson {
  set: string;
  figma: string;
  field: 'name' | 'description';
  /** What the AI proposed. */
  ai: string;
  /** What the person accepted instead; absent when they rejected it. */
  person?: string;
  verdict: 'edited' | 'rejected';
  by?: string;
  /** YYYY-MM-DD. */
  date: string;
}

/** Lessons kept in the file: the most recent. */
export const MAX_LESSONS = 200;

/** One sentence of usage guidance and the evidence it rests on (ids into UsageDecision.sources). */
export interface UsageSentence {
  text: string;
  sources: string[];
}

/** Usage guidance for a component (the write-usage skill drafts it; a person accepts it). Every sentence cites
 * sources; the cited text is kept here so the pull request shows what each sentence rests on. */
export interface UsageDecision {
  status: DecisionStatus;
  by?: string;
  confidence?: number;
  /** Hash of the Figma set the guidance was written for. */
  setHash?: string;
  whenToUse?: UsageSentence[];
  whenNotToUse?: UsageSentence[];
  /** Guidance for values of the main variant property ("Use Ghost for ..."). */
  variants?: (UsageSentence & { property: string; value: string })[];
  /** Guidance on labels and copy. */
  content?: UsageSentence[];
  sources: Record<string, { kind: string; text: string }>;
  questions?: string[];
}

export const USAGE_SECTIONS = ['whenToUse', 'whenNotToUse', 'variants', 'content'] as const;

/** Where one Figma value goes in code (code mode). A value may name another Figma property in braces, resolved to
 * that property's code value in the same design: Alignment=Start -> "{Position}-start" -> "top-start". */
export type CodeValueTarget =
  | { value: string }
  | { prop: string; value: string | boolean | number }
  | { component: string; withArgs?: boolean }
  | { css: string };

export const CODE_SHAPES = ['enum', 'boolean', 'inverted', 'text', 'children', 'slot', 'state', 'none'] as const;

/** How one Figma property is set on the component in code: a reviewed decision, checked against the code's API on
 * every run. shape "none": confirmed that code has no counterpart (reviewed, so not a coverage gap). */
export interface CodePropDecision {
  shape: (typeof CODE_SHAPES)[number];
  /** The code prop (omitted for "state" and "none"). */
  prop?: string;
  /** "parent": the prop belongs to the component this one is rendered inside (AccordionItem Size -> Accordion size). */
  on?: 'parent';
  /** Figma value -> code. null: confirmed that code has no counterpart for this value. */
  values?: Record<string, CodeValueTarget | null>;
  /** Why, in plain words: what in the code's types or docs supports it. */
  reason: string;
  /** Quotes from the evidence (prop descriptions, Figma names). */
  evidence?: string[];
}

/** The Figma-to-code map for a set, where name matching cannot settle it (the map-code skill drafts it; a person
 * accepts it). Its own status, like usage guidance. */
export interface CodeDecision {
  status: DecisionStatus;
  by?: string;
  confidence?: number;
  setHash?: string;
  props: Record<string, CodePropDecision>;
  questions?: string[];
}

/** Behaviour templates a decision can choose for a component set (when structure and names cannot tell). */
export const ARCHETYPES = ['generic', 'button', 'link', 'checkbox', 'switch', 'disclosure', 'combobox'] as const;
export type Archetype = (typeof ARCHETYPES)[number];

export interface SetDecision {
  /** Behaviour: which archetype template builds this set. Omitted: the one discovery chose. */
  archetype?: Archetype;
  /** Used when the Figma component set has no description of its own. */
  description?: string;
  /** Keyed by the Figma property name (as in Figma's property panel, without the #id suffix). */
  props?: Record<string, PropDecision>;
  status: DecisionStatus;
  /** "ai:<model>" or the reviewer's name. */
  by?: string;
  confidence?: number;
  evidence?: string[];
  /** Open questions for a person: what the evidence could not settle. */
  questions?: string[];
  /** Hash of the Figma set the decision was made for: a different hash means Figma changed since. */
  setHash?: string;
  /** Usage guidance (when to use, when not, per variant, content), with its own review status. */
  usage?: UsageDecision;
  /** Code mode: how Figma properties are set on the component in code, with its own review status. */
  code?: CodeDecision;
}

/** CSS properties a style fix may set: each one is a value Figma states for a layer. */
export const FIX_PROPERTIES = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'column-gap', 'row-gap', 'border-radius', 'opacity', 'background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'display', 'width', 'height', 'box-shadow'] as const;
/** More properties an AI fix (arm "ai") may set: layout the generated CSS decides and Figma states only through its
 * auto-layout. Kept only when the next measurement confirms them, like every fix. */
export const AI_PROPERTIES = ['min-width', 'min-height', 'max-width', 'max-height', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-self', 'align-items', 'justify-content', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'white-space', 'text-align', 'box-sizing', 'border-width', 'border-style', 'border-color', 'overflow'] as const;
export type FixProperty = (typeof FIX_PROPERTIES)[number] | (typeof AI_PROPERTIES)[number];

/**
 * A style fix from "ds-sync check": the generated CSS gave a layer another value than Figma's, so the fix restates
 * Figma's value for the variants it applies to. Written by the check (status "auto"), listed for review, and
 * reverted by a person (status "rejected": the check never makes it again). Emitted last in the component's CSS.
 */
export interface StyleFix {
  /** Figma layer path ("" = the component's root). */
  layer: string;
  /** Node type, for a layer that is a text in some variants and an instance in others. */
  type?: string;
  /** Figma variant values it applies to; {} = every variant. */
  when: Record<string, string>;
  property: FixProperty;
  /** The CSS value. */
  value: string;
  /** Figma's value when the fix was made (number: px, or a colour): once Figma has another, the fix is dropped. */
  figma: string | number;
  /** What the generated Storybook had instead. */
  was?: string;
  /** The findings it fixes (ids from .ds-sync/check/findings.json). */
  findings: string[];
  /** How it fixes them (src/brain/arms.ts): "restate" when absent. */
  arm?: ArmId;
  /** Only this copy of a repeated layer (data-copy), when not the first. */
  copy?: number;
  /** The kind of finding it was made for (src/brain/signature.ts): what the brain learns from its outcome. */
  signature?: string;
  status: 'auto' | 'accepted' | 'rejected';
  reason: string;
  by?: string;
  /** YYYY-MM-DD. */
  date: string;
}

/** A finding a person accepted as it is (a design choice, or a difference not worth fixing): it counts as explained. */
export interface AcceptedFinding {
  finding: string;
  reason: string;
  /** What the finding said, for the record (component, layer, property). */
  summary?: string;
  by?: string;
  date: string;
}

export interface SetFixes {
  styles?: StyleFix[];
  accepted?: AcceptedFinding[];
}

export interface DecisionsFile {
  $schema?: string;
  version: 1;
  /** Keyed by the Figma component set name. */
  sets: Record<string, SetDecision>;
  /** Corrections people made to AI proposals, oldest first (see Lesson). */
  lessons?: Lesson[];
  /** Results of "ds-sync check", by Figma component set name: style fixes and accepted findings. Kept apart from the
   * interpretation decisions: they restate Figma's values, so they have no review status of the set's own. */
  fixes?: Record<string, SetFixes>;
}

export type ApplyLevel = 'accepted' | 'proposed' | 'none';

export const DECISIONS_FILE = 'ds-sync.decisions.json';
const IDENT = /^[a-z][A-Za-z0-9]*$/;
// DOM, React and Lit names, and JavaScript reserved words (a prop named "function" is not valid code).
const RESERVED = new Set(['children', 'className', 'style', 'key', 'ref', 'id', 'disabled', 'class', 'slot', 'part', ...JS_RESERVED]);

export function emptyDecisions(): DecisionsFile {
  return { $schema: './node_modules/ds-sync/schemas/decisions.schema.json', version: 1, sets: {} };
}

export function loadDecisions(file: string): DecisionsFile | undefined {
  if (!existsSync(file)) return undefined;
  return JSON.parse(readFileSync(file, 'utf8')) as DecisionsFile;
}

export interface DecisionProblem {
  set: string;
  prop?: string;
  severity: 'error' | 'warning';
  message: string;
}

/** Shape and cross-checks against the IR: unknown sets or properties, invalid or clashing names, stale entries. */
export function validateDecisions(file: unknown, ir?: FigmaIR): DecisionProblem[] {
  const out: DecisionProblem[] = [];
  const err = (set: string, message: string, prop?: string) => out.push({ set, ...(prop ? { prop } : {}), severity: 'error', message });
  const warn = (set: string, message: string, prop?: string) => out.push({ set, ...(prop ? { prop } : {}), severity: 'warning', message });
  const f = file as Partial<DecisionsFile> | null;
  if (!f || typeof f !== 'object') return [{ set: '', severity: 'error', message: 'Not a JSON object.' }];
  if (f.version !== 1) err('', 'version must be 1.');
  if (!f.sets || typeof f.sets !== 'object') return [...out, { set: '', severity: 'error', message: '"sets" must be an object keyed by Figma component set name.' }];
  if (f.lessons !== undefined && !Array.isArray(f.lessons)) err('', '"lessons" must be an array.');
  for (const [i, l] of (Array.isArray(f.lessons) ? f.lessons : []).entries()) {
    if (!l || typeof l !== 'object' || !l.set || !l.figma || !['name', 'description'].includes(l.field) || typeof l.ai !== 'string' || !['edited', 'rejected'].includes(l.verdict)) err('', `lessons[${i}]: needs set, figma, field (name or description), ai and verdict (edited or rejected).`);
  }
  const byName = new Map<string, IRComponentSet[]>();
  for (const s of ir?.components ?? []) byName.set(s.name, [...(byName.get(s.name) ?? []), s]);
  for (const [setName, d] of Object.entries(f.sets)) {
    if (!d || typeof d !== 'object') { err(setName, 'Entry must be an object.'); continue; }
    if (!['proposed', 'accepted', 'rejected'].includes(d.status)) err(setName, 'status must be proposed, accepted or rejected.');
    if (d.confidence !== undefined && !(d.confidence >= 0 && d.confidence <= 1)) err(setName, 'confidence must be between 0 and 1.');
    if (d.archetype !== undefined && !(ARCHETYPES as readonly string[]).includes(d.archetype)) err(setName, `archetype must be one of ${ARCHETYPES.join(', ')}.`);
    const sets = byName.get(setName);
    if (ir && !sets) { err(setName, 'No Figma component set has this name (renamed or removed in Figma?).'); continue; }
    if (sets && sets.length > 1) warn(setName, `${sets.length} Figma sets share this name; the decision applies to all of them.`);
    if (sets && d.setHash && !sets.some((s) => s.hash === d.setHash)) warn(setName, 'Figma changed this set since the decision was made: check it is still right.');
    const figmaProps = new Set(sets?.flatMap((s) => s.properties.map((p) => p.name)) ?? []);
    if (d.usage) {
      const u = d.usage;
      if (!['proposed', 'accepted', 'rejected'].includes(u.status)) err(setName, 'usage.status must be proposed, accepted or rejected.');
      for (const key of USAGE_SECTIONS) {
        for (const [i, x] of ((u[key] ?? []) as UsageSentence[]).entries()) {
          const where = `usage.${key}[${i}]`;
          if (!x.text?.trim()) err(setName, `${where}: empty sentence.`);
          if (!x.sources?.length) err(setName, `${where}: cites no source.`);
          for (const id of x.sources ?? []) if (!u.sources?.[id]) err(setName, `${where}: cites "${id}", which is not in usage.sources.`);
          if (key === 'variants') {
            const v = x as UsageSentence & { property: string; value: string };
            const fp = sets?.flatMap((st) => st.properties).find((p) => p.name === v.property);
            if (ir && (!fp || !(fp.options ?? []).includes(v.value))) err(setName, `${where}: "${v.property}=${v.value}" is not a Figma value of this set.`);
          }
        }
      }
      if (sets && u.setHash && !sets.some((st) => st.hash === u.setHash)) warn(setName, 'Figma changed this set since the usage guidance was written: check it is still right.');
    }
    if (d.code) {
      const c = d.code;
      if (!['proposed', 'accepted', 'rejected'].includes(c.status)) err(setName, 'code.status must be proposed, accepted or rejected.');
      if (!c.props || typeof c.props !== 'object') err(setName, 'code.props must be an object keyed by Figma property name.');
      for (const [prop, cd] of Object.entries(c.props ?? {})) {
        const where = `code.props.${prop}`;
        const fp = sets?.flatMap((st) => st.properties).find((x) => x.name === prop);
        if (ir && !fp) { err(setName, `${where}: not a property of this Figma set.`); continue; }
        if (!(CODE_SHAPES as readonly string[]).includes(cd.shape)) { err(setName, `${where}: shape must be one of ${CODE_SHAPES.join(', ')}.`); continue; }
        if (!cd.reason?.trim()) err(setName, `${where}: says no reason.`);
        const needsProp = !['state', 'none'].includes(cd.shape);
        if (needsProp && !cd.prop) err(setName, `${where}: shape "${cd.shape}" needs a prop.`);
        if (cd.prop !== undefined && !/^[A-Za-z_$][\w$-]*$/.test(cd.prop)) err(setName, `${where}: "${cd.prop}" is not a prop name.`);
        if (cd.on !== undefined && cd.on !== 'parent') err(setName, `${where}: on must be "parent".`);
        if (['enum', 'state'].includes(cd.shape) && !cd.values) err(setName, `${where}: shape "${cd.shape}" needs values.`);
        for (const [fv, t] of Object.entries(cd.values ?? {})) {
          if (fp?.options && !fp.options.includes(fv)) err(setName, `${where}: "${fv}" is not a value of this Figma property.`);
          if (t === null) continue;
          const keys = Object.keys(t ?? {}).sort().join(',');
          if (!['value', 'prop,value', 'component', 'component,withArgs', 'css'].includes(keys)) err(setName, `${where}: the target of "${fv}" must be {value}, {prop, value}, {component} or {css}.`);
          for (const ref of [...String((t as { value?: unknown }).value ?? '').matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!)) {
            if (sets && !sets.some((st) => st.properties.some((x) => x.name === ref && x.type === 'VARIANT'))) err(setName, `${where}: "{${ref}}" in "${fv}" is not a variant property of this set.`);
          }
        }
      }
      if (sets && c.setHash && !sets.some((st) => st.hash === c.setHash)) warn(setName, 'Figma changed this set since the code map was decided: check it is still right.');
    }
    const names = new Map<string, string>();
    for (const [prop, pd] of Object.entries(d.props ?? {})) {
      if (ir && !figmaProps.has(prop)) { err(setName, 'Not a property of this Figma set.', prop); continue; }
      if (pd.status && !['proposed', 'accepted', 'rejected'].includes(pd.status)) err(setName, 'status must be proposed, accepted or rejected.', prop);
      if (pd.name !== undefined) {
        if (!IDENT.test(pd.name)) err(setName, `"${pd.name}" is not a camelCase identifier.`, prop);
        else if (RESERVED.has(pd.name)) err(setName, `"${pd.name}" is reserved (a DOM or framework name).`, prop);
        const other = names.get(pd.name);
        if (other) err(setName, `"${pd.name}" is also the name for "${other}".`, prop);
        names.set(pd.name, prop);
      }
      if (pd.confidence !== undefined && !(pd.confidence >= 0 && pd.confidence <= 1)) err(setName, 'confidence must be between 0 and 1.', prop);
      if (pd.role !== undefined && pd.role !== 'api' && pd.role !== 'internal') err(setName, 'role must be "api" or "internal".', prop);
      if (pd.values !== undefined) {
        const fp = sets?.flatMap((s) => s.properties).find((x) => x.name === prop);
        if (fp && fp.type !== 'VARIANT') err(setName, 'values apply to variant properties only.', prop);
        for (const [fv, cv] of Object.entries(pd.values)) {
          if (fp?.options && !fp.options.includes(fv)) err(setName, `"${fv}" is not a value of this Figma property.`, prop);
          if (typeof cv !== 'string' || !/^[A-Za-z0-9][\w.-]*$/.test(cv)) err(setName, `"${cv}" is not a usable code value (letters, digits, - _ .).`, prop);
        }
        const vs = Object.values(pd.values);
        if (new Set(vs).size !== vs.length) err(setName, 'Two Figma values have the same code value.', prop);
      }
      if (pd.components !== undefined) {
        const fp = sets?.flatMap((s) => s.properties).find((x) => x.name === prop);
        if (fp && fp.type !== 'VARIANT') err(setName, 'components apply to variant properties only.', prop);
        for (const [fv, comp] of Object.entries(pd.components)) {
          if (fp?.options && !fp.options.includes(fv)) err(setName, `"${fv}" is not a value of this Figma property.`, prop);
          if (fp && String(fp.default) === fv) err(setName, `"${fv}" is the Figma default: it cannot be a separate component.`, prop);
          if (typeof comp !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(comp)) err(setName, `"${comp}" is not a PascalCase component name.`, prop);
        }
      }
      const rn = pd.revision?.name;
      if (rn !== undefined && (!IDENT.test(rn) || RESERVED.has(rn))) err(setName, `Revision "${rn}" is not a usable camelCase name.`, prop);
    }
    // Once revisions are accepted, names must still be unique.
    const finalNames = Object.entries(d.props ?? {}).map(([prop, pd]) => ({ prop, name: pd.revision?.name ?? pd.name, revised: Boolean(pd.revision?.name) }));
    for (const x of finalNames.filter((f) => f.revised)) {
      const other = finalNames.find((f) => f.prop !== x.prop && f.name === x.name);
      if (other) err(setName, `Revision "${x.name}" is also the name for "${other.prop}".`, x.prop);
    }
  }
  out.push(...validateFixes(f.fixes, byName, Boolean(ir)));
  return out;
}

/** Style fixes and accepted findings: a known set, a layer it has, an allowed property, a value with no CSS syntax in it.
 * Errors carry prop "fixes" (the set's fixes are left out) or "fixes[i]" (that fix is left out). */
function validateFixes(fixes: unknown, byName: Map<string, IRComponentSet[]>, withIr: boolean): DecisionProblem[] {
  const out: DecisionProblem[] = [];
  if (fixes === undefined) return out;
  if (!fixes || typeof fixes !== 'object' || Array.isArray(fixes)) return [{ set: '', severity: 'error', message: '"fixes" must be an object keyed by Figma component set name.' }];
  for (const [setName, sf] of Object.entries(fixes as Record<string, SetFixes>)) {
    const err = (message: string, prop = 'fixes') => out.push({ set: setName, prop, severity: 'error', message });
    if (!sf || typeof sf !== 'object') { err('Entry must be an object.'); continue; }
    const sets = byName.get(setName);
    if (withIr && !sets) { err('No Figma component set has this name: its style fixes are not applied.'); continue; }
    const layers = new Set(sets?.flatMap((s) => s.variants.flatMap((v) => v.parts.map((p) => p.path))) ?? []);
    const options = new Map(sets?.flatMap((s) => s.properties.filter((p) => p.type === 'VARIANT').map((p) => [p.name, p.options ?? []] as const)) ?? []);
    for (const [i, x] of (Array.isArray(sf.styles) ? sf.styles : []).entries()) {
      const at = `fixes[${i}]`;
      if (!x || typeof x !== 'object') { err('Not an object.', at); continue; }
      const allowed = (FIX_PROPERTIES as readonly string[]).includes(x.property) || (x.arm === 'ai' && (AI_PROPERTIES as readonly string[]).includes(x.property));
      if (!allowed) err(`"${x.property}" is not a property a style fix may set (${FIX_PROPERTIES.join(', ')}${x.arm === 'ai' ? `, and for AI fixes ${AI_PROPERTIES.join(', ')}` : ''}).`, at);
      if (typeof x.value !== 'string' || !x.value.trim() || /[;{}<>!]/.test(x.value)) err('value must be a plain CSS value.', at);
      if (x.arm !== undefined && !isArm(x.arm)) err(`"${String(x.arm)}" is not a fix strategy (${FIX_ARMS.join(', ')}).`, at);
      if (x.copy !== undefined && !(Number.isInteger(x.copy) && x.copy >= 0)) err('copy must be a whole number (which copy of a repeated layer).', at);
      if (!['auto', 'accepted', 'rejected'].includes(x.status)) err('status must be auto, accepted or rejected.', at);
      if (typeof x.layer !== 'string') err('layer must be a Figma layer path ("" for the root).', at);
      else if (withIr && x.layer && !layers.has(x.layer)) err(`No layer "${x.layer}" in this set (renamed in Figma?).`, at);
      if (!x.when || typeof x.when !== 'object') err('when must be an object of Figma variant values.', at);
      for (const [k, v] of Object.entries(x.when ?? {})) {
        if (withIr && !options.has(k)) err(`"${k}" is not a variant property of this set.`, at);
        else if (withIr && !options.get(k)!.includes(v)) err(`"${v}" is not a value of ${k}.`, at);
      }
    }
    if (sf.styles !== undefined && !Array.isArray(sf.styles)) err('styles must be an array.');
    if (sf.accepted !== undefined && !Array.isArray(sf.accepted)) err('accepted must be an array.');
    for (const [i, a] of (Array.isArray(sf.accepted) ? sf.accepted : []).entries()) {
      if (!a?.finding || typeof a.reason !== 'string' || !a.reason.trim()) err(`accepted[${i}]: needs a finding id and a reason.`, 'fixes');
    }
  }
  return out;
}

let FIXES = new Map<string, StyleFix[]>();

/**
 * Whether a fix pins a size Figma works out: a fixed length on a layer Figma sizes by its content (hug) or by the space
 * it fills. It makes the variant match as drawn and nothing else: with a longer label, or in another container, the
 * layer keeps the old size. Such a fix is not made any more (an automatic one is not applied either); one a person
 * accepted stays, and the accuracy account counts it as open.
 */
export function pinsSize(fx: Pick<StyleFix, 'property' | 'value' | 'arm' | 'signature'>): boolean {
  if (fx.property !== 'width' && fx.property !== 'height') return false;
  if (!/^-?[\d.]+px$/.test(String(fx.value).trim())) return false;
  if (fx.arm === 'pin') return true;
  const sizing = fx.signature?.split('|')[2];
  return sizing === 'hug' || sizing === 'fill';
}

/** The style fixes generate applies: those not rejected, and valid (problems from validateDecisions leave them out).
 * An automatic fix that pins a size is left out too (see pinsSize). */
export function activeFixes(file: DecisionsFile | undefined, problems: DecisionProblem[] = []): Map<string, StyleFix[]> {
  const out = new Map<string, StyleFix[]>();
  for (const [setName, sf] of Object.entries(file?.fixes ?? {})) {
    const bad = problems.filter((p) => p.severity === 'error' && p.set === setName);
    if (bad.some((p) => p.prop === 'fixes')) continue;
    const skip = new Set(bad.map((p) => /^fixes\[(\d+)\]$/.exec(p.prop ?? '')?.[1]).filter(Boolean).map(Number));
    const styles = (sf.styles ?? []).filter((x, i) => !skip.has(i) && x.status !== 'rejected' && !(x.status === 'auto' && pinsSize(x)));
    if (styles.length) out.set(setName, styles);
  }
  return out;
}

/** Makes style fixes visible to the templates for one generation run. */
export function setActiveFixes(map: Map<string, StyleFix[]>): void {
  FIXES = map;
}

/** Style fixes in force for a set. */
export function decidedFixes(set: Pick<IRComponentSet, 'name'>): StyleFix[] {
  return FIXES.get(set.name) ?? [];
}

/** What the generator applies for each set: accepted entries, or also proposed ones when previewing. */
export interface ActiveDecision {
  archetype?: Archetype;
  description?: string;
  usage?: UsageDecision;
  /** Code map decisions in force, and whether they are accepted or only previewed. */
  code?: { status: DecisionStatus; props: Record<string, CodePropDecision> };
  props: Map<string, { name?: string; description?: string; role?: 'api' | 'internal'; values?: Record<string, string>; components?: Record<string, string> }>;
  status: DecisionStatus;
}

let ACTIVE = new Map<string, ActiveDecision>();

export function activeDecisions(file: DecisionsFile | undefined, level: ApplyLevel): Map<string, ActiveDecision> {
  const out = new Map<string, ActiveDecision>();
  if (!file || level === 'none') return out;
  const ok = (s: DecisionStatus | undefined) => s === 'accepted' || (level === 'proposed' && s === 'proposed');
  for (const [setName, d] of Object.entries(file.sets)) {
    const props = new Map<string, { name?: string; description?: string; role?: 'api' | 'internal'; values?: Record<string, string>; components?: Record<string, string> }>();
    for (const [prop, pd] of Object.entries(d.props ?? {})) {
      // Previewing proposals shows pending revisions too.
      const rev = level === 'proposed' ? pd.revision : undefined;
      const base = ok(pd.status ?? d.status);
      const name = rev?.name ?? (base ? pd.name : undefined);
      const description = (base ? pd.description : undefined) ?? rev?.description;
      const role = base ? pd.role : undefined;
      const values = base ? pd.values : undefined;
      const components = base ? pd.components : undefined;
      if (!name && !description && !role && !values && !components) continue;
      props.set(prop, { ...(name ? { name } : {}), ...(description ? { description } : {}), ...(role ? { role } : {}), ...(values ? { values } : {}), ...(components ? { components } : {}) });
    }
    const description = ok(d.status) ? d.description : undefined;
    const archetype = ok(d.status) ? d.archetype : undefined;
    const usage = d.usage && ok(d.usage.status) ? d.usage : undefined;
    const code = d.code && ok(d.code.status) ? { status: d.code.status, props: d.code.props } : undefined;
    if (props.size || description || archetype || usage || code) out.set(setName, { ...(archetype ? { archetype } : {}), ...(description ? { description } : {}), ...(usage ? { usage } : {}), ...(code ? { code } : {}), props, status: d.status });
  }
  return out;
}

/** Makes decisions visible to the templates for one generation run. */
export function setActiveDecisions(map: Map<string, ActiveDecision>): void {
  ACTIVE = map;
}

/** Code name decided for a Figma property of a set, if any. */
export function decidedName(set: Pick<IRComponentSet, 'name'>, figmaProp: string): string | undefined {
  return ACTIVE.get(set.name)?.props.get(figmaProp)?.name;
}

/** A Figma property decided to be internal (not API): hidden from controls and the props table. */
export function decidedInternal(set: Pick<IRComponentSet, 'name'>, figmaProp: string): boolean {
  return ACTIVE.get(set.name)?.props.get(figmaProp)?.role === 'internal';
}

/** The separate component a Figma value is, when decided ("Skeleton" -> "ButtonSkeleton"). */
export function decidedComponent(set: Pick<IRComponentSet, 'name'>, figmaProp: string, figmaValue: string): string | undefined {
  return ACTIVE.get(set.name)?.props.get(figmaProp)?.components?.[figmaValue];
}

/** Code value decided for one value of a Figma variant property, if any. */
export function decidedValue(set: Pick<IRComponentSet, 'name'>, figmaProp: string, figmaValue: string): string | undefined {
  return ACTIVE.get(set.name)?.props.get(figmaProp)?.values?.[figmaValue];
}

/** Description decided for a Figma property of a set, if any. */
export function decidedDescription(set: Pick<IRComponentSet, 'name'>, figmaProp: string): string | undefined {
  return ACTIVE.get(set.name)?.props.get(figmaProp)?.description;
}

/** Usage guidance for a set, when accepted (or proposed, when previewing proposals). */
export function decidedUsage(set: Pick<IRComponentSet, 'name'>): UsageDecision | undefined {
  return ACTIVE.get(set.name)?.usage;
}

/** Code map decisions for a set, when accepted (or proposed, when previewing proposals). */
export function decidedCode(set: Pick<IRComponentSet, 'name'>): { status: DecisionStatus; props: Record<string, CodePropDecision> } | undefined {
  return ACTIVE.get(set.name)?.code;
}

/** Merges a drafted code map into the file as a proposal: a proposed one is replaced, an accepted or rejected one is
 * kept (a person decides again only on request). Properties not in the draft keep their decision. */
export function mergeCode(file: DecisionsFile, setName: string, code: CodeDecision): 'added' | 'updated' | 'kept' {
  const current = file.sets[setName];
  if (!current) { file.sets[setName] = { status: 'proposed', code: { ...code, status: 'proposed' } }; return 'added'; }
  if (current.code && current.code.status !== 'proposed') return 'kept';
  current.code = { ...code, props: { ...(current.code?.props ?? {}), ...code.props }, status: 'proposed' };
  return 'updated';
}

export function decidedSetDescription(set: Pick<IRComponentSet, 'name'>): string | undefined {
  return ACTIVE.get(set.name)?.description;
}

/** Merges one AI proposal into the file. A proposed set is replaced. An accepted set is never overwritten: a name
 * or description that differs from what was accepted is added as a revision of that property, for a person to
 * accept. A rejected set is kept as it is. */
export function mergeProposal(file: DecisionsFile, setName: string, proposal: SetDecision): 'added' | 'updated' | 'revised' | 'kept' {
  const current = file.sets[setName];
  if (!current) { file.sets[setName] = { ...withAi(proposal), status: 'proposed' }; return 'added'; }
  // Usage guidance has its own status and its own skill: a new interpretation keeps it.
  if (current.status === 'proposed') { file.sets[setName] = { ...withAi(proposal), ...(current.usage ? { usage: current.usage } : {}), ...(current.code ? { code: current.code } : {}), status: 'proposed' }; return 'updated'; }
  if (current.status === 'rejected') return 'kept';
  let revised = false;
  for (const [figma, pd] of Object.entries(proposal.props ?? {})) {
    const cur = current.props?.[figma];
    if ((cur?.status ?? current.status) === 'rejected') continue;
    const name = pd.name && pd.name !== cur?.name ? pd.name : undefined;
    // Accepted wording stays: only a missing description is proposed.
    const description = pd.description && !cur?.description ? pd.description : undefined;
    if (!name && !description) { if (cur?.revision) { delete cur.revision; } continue; }
    current.props = { ...current.props, [figma]: { ...cur, revision: { ...(name ? { name } : {}), ...(description ? { description } : {}), ...(pd.confidence !== undefined ? { confidence: pd.confidence } : {}), evidence: pd.evidence ?? [] }, ai: { ...(name ? { name } : {}), ...(description ? { description } : {}) } } };
    revised = true;
  }
  if (revised && proposal.setHash) current.setHash = proposal.setHash;
  return revised ? 'revised' : 'kept';
}

/** A proposal with each property's name and description also kept as the AI's original. */
function withAi(d: SetDecision): SetDecision {
  if (!d.props) return d;
  return { ...d, props: Object.fromEntries(Object.entries(d.props).map(([k, p]) => [k, p.name || p.description ? { ...p, ai: { ...(p.name ? { name: p.name } : {}), ...(p.description ? { description: p.description } : {}) } } : p])) };
}

/** Sets with something waiting for a person: a proposed set, or revisions of properties in an accepted set. */
export function hasProposals(d: SetDecision): boolean {
  return d.status === 'proposed' || Object.values(d.props ?? {}).some((p) => p.revision) || d.usage?.status === 'proposed' || d.code?.status === 'proposed';
}

/**
 * Accepts or rejects a set's proposals: the set itself when proposed, otherwise the revisions in it. Returns the
 * lessons: where the person accepted something other than what the AI proposed (they edited the entry first), or
 * rejected it. Properties keep no AI original once decided.
 */
export function decide(d: SetDecision, action: 'accept' | 'reject', ctx: { set: string; by?: string; date: string } = { set: '', date: '' }): Lesson[] {
  const lessons: Lesson[] = [];
  const wasProposed = d.status === 'proposed';
  if (d.status === 'proposed') d.status = action === 'accept' ? 'accepted' : 'rejected';
  if (d.usage?.status === 'proposed') d.usage.status = action === 'accept' ? 'accepted' : 'rejected';
  if (d.code?.status === 'proposed') d.code.status = action === 'accept' ? 'accepted' : 'rejected';
  for (const [figma, p] of Object.entries(d.props ?? {})) {
    // Only what this decision covers: every property of a proposed set, or a revision of an accepted one.
    if (!wasProposed && !p.revision) continue;
    if (p.revision && action === 'accept') {
      if (p.revision.name) p.name = p.revision.name;
      if (p.revision.description) p.description = p.revision.description;
      if (p.revision.confidence !== undefined) p.confidence = p.revision.confidence;
      if (p.revision.evidence?.length) p.evidence = p.revision.evidence;
    }
    if (p.ai && ctx.set) {
      const lesson = (field: 'name' | 'description', person: string | undefined) => {
        const ai = p.ai![field];
        if (!ai) return;
        if (action === 'reject') lessons.push({ set: ctx.set, figma, field, ai, verdict: 'rejected', ...(ctx.by ? { by: ctx.by } : {}), date: ctx.date });
        else if (person !== undefined && person !== ai) lessons.push({ set: ctx.set, figma, field, ai, person, verdict: 'edited', ...(ctx.by ? { by: ctx.by } : {}), date: ctx.date });
      };
      lesson('name', p.name);
      lesson('description', p.description);
    }
    delete p.revision;
    delete p.ai;
  }
  return lessons;
}

/** Adds lessons to the file, keeping the most recent MAX_LESSONS and no exact repeats. */
export function addLessons(file: DecisionsFile, lessons: Lesson[]): void {
  if (!lessons.length) return;
  const key = (l: Lesson) => `${l.set}|${l.figma}|${l.field}|${l.ai}|${l.person ?? ''}|${l.verdict}`;
  const fresh = new Set(lessons.map(key));
  file.lessons = [...(file.lessons ?? []).filter((l) => !fresh.has(key(l))), ...lessons].slice(-MAX_LESSONS);
}

/** The lessons that matter for these Figma properties: the same property name first, then the most recent; at most n. */
export function relevantLessons(lessons: Lesson[] | undefined, figmaProps: string[], n = 20): Lesson[] {
  const all = [...(lessons ?? [])].reverse();
  const names = new Set(figmaProps.map((x) => x.toLowerCase()));
  const same = all.filter((l) => names.has(l.figma.toLowerCase()));
  return [...same, ...all.filter((l) => !same.includes(l))].slice(0, n);
}

/** Lines for GENERATION-REPORT.md. */
export function decisionsReport(file: DecisionsFile | undefined, level: ApplyLevel, problems: DecisionProblem[]): string[] {
  if (!file) return [];
  const sets = Object.values(file.sets);
  const count = (s: DecisionStatus) => sets.filter((d) => d.status === s).length;
  const applied = activeDecisions(file, level);
  const renamed = [...applied.values()].reduce((n, d) => n + [...d.props.values()].filter((p) => p.name).length, 0);
  const described = [...applied.values()].reduce((n, d) => n + [...d.props.values()].filter((p) => p.description).length, 0);
  return [
    '## Decisions',
    '',
    `From \`${DECISIONS_FILE}\`: ${sets.length} component set(s): ${count('accepted')} accepted, ${count('proposed')} proposed, ${count('rejected')} rejected.`,
    level === 'proposed'
      ? `**Preview: proposed decisions are applied too** (\`--decisions proposed\`). Accept them before publishing.`
      : level === 'none' ? 'Decisions were not applied (`--decisions none`).' : 'Only accepted decisions are applied.',
    `Applied: ${renamed} property name(s) and ${described} description(s) in ${applied.size} set(s).`,
    ...(problems.length ? ['', ...problems.map((p) => `- ${p.severity === 'error' ? '**Error**' : 'Warning'}: ${p.set}${p.prop ? ` › ${p.prop}` : ''}: ${p.message}`)] : []),
    '',
  ];
}
