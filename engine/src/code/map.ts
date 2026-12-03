// Code mode: map each Figma property of a component to the API of the same component in code. Code wins for API
// (prop names, value names, shapes); Figma keeps visuals and tokens. Every mapping says why it was made, and every
// Figma item without a code counterpart (and every code prop without a Figma one) is listed for review.
import type { CodePropDecision, DecisionStatus } from '../decisions/decisions.ts';
import type { IRComponentSet, IRProperty } from '../ir/types.ts';
import type { ApiProp, ComponentApi } from './api.ts';

/** Where one Figma value goes in code. */
export type ValueTarget =
  | { value: string }
  /** Another prop set to a value (Size=Expressive -> isExpressive: true). */
  | { prop: string; value: string | boolean | number }
  /** A separate component (State=Skeleton -> ButtonSkeleton). withArgs: a variant of the same component
   * (Expandable -> ExpandableSearch) that takes the same props, so stories pass them on. */
  | { component: string; withArgs?: boolean }
  /** Handled by the browser, not a prop (hover, focus, pressed). */
  | { css: string };

export interface PropMapping {
  figma: string;
  figmaType: IRProperty['type'];
  /** Code prop the Figma property becomes, when there is one. */
  code?: string;
  shape: 'enum' | 'boolean' | 'inverted' | 'axis-to-boolean' | 'text' | 'children' | 'slot' | 'state' | 'none';
  /** Figma value -> code. null: no counterpart in code. */
  values?: Record<string, ValueTarget | null>;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  /** Set by a reviewed decision (ds-sync.decisions.json), not by name matching. */
  decided?: DecisionStatus;
  /** The prop is on the parent component this one is rendered inside. */
  on?: 'parent';
  /** shape "none" confirmed by a decision: code has no counterpart (reviewed, not a gap). */
  confirmed?: boolean;
}

export interface CodeMapEntry {
  component: string;
  export: string;
  found: boolean;
  mappings: PropMapping[];
  /** Code props no Figma property maps to (documented from code only). */
  codeOnly: string[];
  /** Figma items with no code counterpart, and other points for review. */
  conflicts: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const SIZE: Record<string, string> = { '2xlarge': '2xl', xxlarge: '2xl', '2xl': '2xl', xxl: '2xl', xlarge: 'xl', extralarge: 'xl', xl: 'xl', large: 'lg', lg: 'lg', l: 'lg', medium: 'md', md: 'md', m: 'md', small: 'sm', sm: 'sm', s: 'sm', xsmall: 'xs', extrasmall: 'xs', xs: 'xs', '2xsmall': '2xs', xxsmall: '2xs', '2xs': '2xs' };
const canon = (s: string) => SIZE[norm(s)] ?? norm(s);
const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
// "default" makes an uncontrolled initial value (defaultOpen, defaultSelected): the same Figma state.
const PREFIX = new Set(['has', 'is', 'show', 'with', 'enable', 'enabled', 'hide', 'disable', 'should', 'default']);
// Words that name the same thing in design and in code. "low" is the opposite of "high" (see NEGATIVE).
const SYNONYM: Record<string, string> = {
  error: 'invalid', warning: 'warn', message: 'text', caption: 'text', counter: 'count',
  expanded: 'open', visible: 'open', checked: 'selected', low: 'high',
};
const core = (s: string) => words(s).filter((w) => !PREFIX.has(w)).map((w) => SYNONYM[w] ?? w);
/** "Show label" vs hideLabel, "High contrast" vs lowContrast: the same words, opposite meaning. */
const NEGATIVE = new Set(['hide', 'hidden', 'disable', 'no', 'without', 'low']);
/** Words code adds to a Figma name without changing what it means: "Close" -> hideCloseButton, "Current" -> isCurrentPage. */
const GENERIC = new Set(['button', 'page', 'icon', 'item', 'label', 'mode']);
const inverted = (figma: string, code: string) => words(figma).some((w) => NEGATIVE.has(w)) !== words(code).some((w) => NEGATIVE.has(w));
const APPEARANCE = new Set(['kind', 'variant', 'style', 'type', 'appearance', 'emphasis', 'intent', 'hierarchy', 'color', 'colour', 'theme']);
const PSEUDO: Record<string, string> = { hover: 'hover', hovered: 'hover', focus: 'focus', focused: 'focus', active: 'pressed', pressed: 'pressed', focusvisible: 'focus' };
/** Figma state value -> usual code boolean names. */
const STATE_PROPS: Record<string, string[]> = {
  disabled: ['disabled'], error: ['invalid', 'error', 'hasError'], invalid: ['invalid'], warning: ['warn', 'warning'], warn: ['warn'],
  readonly: ['readOnly'], selected: ['isSelected', 'selected'], checked: ['checked'], open: ['open', 'isOpen'], expanded: ['open', 'expanded', 'isExpanded'],
  loading: ['loading', 'isLoading', 'busy'], indeterminate: ['indeterminate'], required: ['required'],
};

const sameWords = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((w) => b.includes(w));
const nameScore = (figma: string, code: string) => {
  if (norm(figma) === norm(code)) return 1;
  const f = core(figma), c = core(code);
  if (sameWords(f, c)) return 0.9;
  if (APPEARANCE.has(norm(figma)) && APPEARANCE.has(norm(code))) return 0.5;
  // One generic word more in code: "Close" -> hideCloseButton.
  if (f.length > 0 && c.length === f.length + 1 && f.every((w) => c.includes(w)) && GENERIC.has(c.find((w) => !f.includes(w))!)) return 0.8;
  return 0;
};

/** Figma and code name the same thing ("Error text" and invalidText, "Label text" and labelText). */
export const sameName = (figma: string, code: string) => nameScore(figma, code) >= 0.9;
/** Words of a name, lower case: "labelText" -> ["label", "text"]. */
export const nameWords = words;

/** The boolean prop that best matches a Figma name: the closest name, then a controlled prop before its default* twin. */
const bestBoolean = (name: string, props: ApiProp[], used: Set<string>, min = 0.8) =>
  props
    .filter((c) => c.type.kind === 'boolean' && !used.has(c.name) && nameScore(name, c.name) >= min)
    .sort((a, b) => nameScore(name, b.name) - nameScore(name, a.name) || Number(/^default/.test(a.name)) - Number(/^default/.test(b.name)))[0];

/** A separate component for a Figma value: Skeleton -> ButtonSkeleton, Expandable -> ExpandableSearch. */
const componentFor = (value: string, exp: string, exportsList: string[]): ValueTarget | undefined => {
  const v = value.replace(/[^A-Za-z0-9]/g, '');
  if (!v) return undefined;
  if (exportsList.includes(`${exp}${v}`)) return { component: `${exp}${v}` };
  if (exportsList.includes(`${v}${exp}`)) return { component: `${v}${exp}`, withArgs: true };
  return undefined;
};
const TRUE = /^true$/i;
/** Text properties that hold what a person typed into a field: its value, not a label. */
const FIELD_WORDS = new Set(['input', 'body', 'query', 'field', 'value']);
/** Takes text: string, or a union with string (defaultValue?: string | number). */
const stringy = (c: ApiProp) => c.type.kind === 'string' || (c.type.kind === 'other' && /\bstring\b/.test(c.type.text));
const why = (figma: string, code: string) => (norm(figma) === norm(code) ? 'Same name' : `Same meaning as ${code}`);

function enumMatch(options: string[], code: string[]): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const o of options) out[o] = code.find((c) => canon(c) === canon(o)) ?? code.find((c) => sameWords(words(c), words(o)));
  return out;
}

/** A boolean prop whose name holds the value's words: "Icon only" -> hasIconOnly, "Expressive" -> isExpressive. */
const booleanFor = (value: string, props: ApiProp[], used: Set<string>) => {
  const v = core(value);
  return props.find((p) => p.type.kind === 'boolean' && !used.has(p.name) && v.length > 0 && sameWords(v, core(p.name)));
};

export interface MapOptions {
  /** Reviewed decisions for this component's set(s): applied first, checked against the API. */
  decided?: { status: DecisionStatus; props: Record<string, CodePropDecision> };
  /** API of the component this one is rendered inside (for decisions with on: "parent"). */
  parent?: ComponentApi;
}

/** Why a decision cannot apply to this API, or undefined when it can. */
function decisionProblem(d: CodePropDecision, p: IRProperty, api: ComponentApi, exportsList: string[], parent?: ComponentApi): string | undefined {
  if (d.on === 'parent' && !parent?.found) return 'it names the parent component, and this component is not rendered inside one';
  const owner = d.on === 'parent' ? parent! : api;
  const has = (name: string) => owner.props.some((x) => x.name === name) || owner.inherited.includes(name) || (name === 'children' && owner.accepts.children);
  if (d.prop && !has(d.prop)) return `${owner.export} has no prop "${d.prop}"`;
  const enumOptions = owner.props.find((x) => x.name === d.prop)?.type;
  for (const [fv, t] of Object.entries(d.values ?? {})) {
    if (!(p.options ?? []).includes(fv)) return `"${fv}" is not a value of Figma ${p.name}`;
    if (!t) continue;
    if ('prop' in t && !has(t.prop)) return `${owner.export} has no prop "${t.prop}"`;
    if ('component' in t && !exportsList.includes(t.component)) return `the code has no export "${t.component}"`;
    if ('value' in t && !('prop' in t) && d.shape === 'enum' && enumOptions?.kind === 'enum' && !/\{/.test(t.value) && !enumOptions.options.includes(t.value)) return `"${t.value}" is not a value of ${d.prop} (${enumOptions.options.join(', ')})`;
  }
  return undefined;
}

export function mapComponent(component: string, sets: IRComponentSet[], api: ComponentApi, exportsList: string[] = [], opts: MapOptions = {}): CodeMapEntry {
  const entry: CodeMapEntry = { component, export: api.export, found: api.found, mappings: [], codeOnly: [], conflicts: [] };
  if (!api.found) { entry.conflicts.push(`No export "${api.export}" in code: the Figma API is kept.`); return entry; }
  const props = api.props;
  const used = new Set<string>();
  // A value made from another property ("{Position}-start") shares that property's prop: it does not reserve it.
  const shared = (m: PropMapping) => Object.values(m.values ?? {}).some((t) => t && 'value' in t && !('prop' in t) && /\{/.test(String(t.value)));
  const take = (m: PropMapping) => { entry.mappings.push(m); if (m.code && m.on !== 'parent' && !shared(m)) used.add(m.code); for (const t of Object.values(m.values ?? {})) if (t && 'prop' in t && m.on !== 'parent') used.add(t.prop); };
  const all = sets.flatMap((s) => s.properties);
  // Reviewed decisions first, so name matching never takes a prop a person assigned elsewhere.
  const decidedNames = new Set<string>();
  for (const p of all) {
    const d = opts.decided?.props[p.name];
    if (!d || decidedNames.has(p.name)) continue;
    const problem = decisionProblem(d, p, api, exportsList, opts.parent);
    if (problem) { entry.conflicts.push(`Decision for Figma "${p.name}" not applied: ${problem}. Name matching is used instead.`); continue; }
    decidedNames.add(p.name);
    take({
      figma: p.name, figmaType: p.type, shape: d.shape, ...(d.prop ? { code: d.prop } : {}), ...(d.values ? { values: d.values as Record<string, ValueTarget | null> } : {}),
      confidence: 'high', reason: d.reason, decided: opts.decided!.status, ...(d.on ? { on: d.on } : {}), ...(d.shape === 'none' ? { confirmed: true } : {}),
    });
  }
  // Variant properties first (their values decide the most), then booleans, text and slots.
  const order = (p: IRProperty) => ({ VARIANT: 0, TEXT: 1, BOOLEAN: 2, INSTANCE_SWAP: 3 })[p.type];
  for (const p of [...all].sort((a, b) => order(a) - order(b))) {
    if (decidedNames.has(p.name)) continue;
    const base = { figma: p.name, figmaType: p.type };
    if (p.type === 'VARIANT') {
      const opts = p.options ?? [];
      if (opts.length === 2 && opts.every((o) => /^(true|false)$/i.test(o))) {
        const on = opts.find((o) => TRUE.test(o))!, off = opts.find((o) => !TRUE.test(o))!;
        const b = bestBoolean(p.name, props, used);
        const sure = (n: string) => (nameScore(p.name, n) >= 0.9 ? 'high' : 'medium');
        if (b && inverted(p.name, b.name)) { take({ ...base, code: b.name, shape: 'inverted', values: { [on]: { value: 'false' }, [off]: { value: 'true' } }, confidence: 'medium', reason: `Opposite of ${b.name}.` }); continue; }
        if (b) { take({ ...base, code: b.name, shape: 'boolean', confidence: sure(b.name), reason: `${why(p.name, b.name)}, both true/false.` }); continue; }
        // "Horizontal" is a value of orientation.
        // "Show text" on a password field is type="text".
        const isValue = (o: string) => canon(o) === canon(p.name) || sameWords(core(p.name), words(o));
        const e = props.find((c) => c.type.kind === 'enum' && !used.has(c.name) && c.type.options.some(isValue));
        if (e && e.type.kind === 'enum') {
          const value = e.type.options.find(isValue)!;
          const other = e.type.options.length === 2 ? e.type.options.find((o) => o !== value)! : undefined;
          take({ ...base, code: e.name, shape: 'enum', values: { [on]: { value }, [off]: other ? { value: other } : { value: 'base' } }, confidence: 'medium', reason: `"${p.name}" is ${e.name}="${value}".` });
          continue;
        }
        // "Text filled": the field holds text (its value prop set to the Figma text).
        const field = ['defaultValue', 'value'].map((n) => props.find((c) => c.name === n && stringy(c))).find(Boolean);
        if (field && words(p.name).includes('filled')) {
          const text = all.find((x) => x.type === 'TEXT' && words(x.name).some((w) => FIELD_WORDS.has(w)));
          take({ ...base, code: field.name, shape: 'state', values: { [on]: { prop: field.name, value: String(text?.default ?? 'Text') }, [off]: { prop: field.name, value: '' } }, confidence: 'medium', reason: `Filled: ${field.name} is set.` });
          continue;
        }
        // "Expandable" on Search is ExpandableSearch; "Skeleton" on DataTable is DataTableSkeleton.
        const comp = componentFor(p.name, api.export, exportsList);
        if (comp) { take({ ...base, shape: 'state', values: { [on]: comp, [off]: { value: 'base' } }, confidence: 'medium', reason: `True is the separate component ${(comp as { component: string }).component}.` }); continue; }
        // "Open" with no prop for it: the menu or list opens when a person clicks the component.
        if (sameWords(core(p.name), ['open'])) { take({ ...base, shape: 'state', values: { [on]: { css: 'open' }, [off]: { value: 'base' } }, confidence: 'medium', reason: 'Opens by interaction (click or keyboard); no prop sets it.' }); continue; }
        take({ ...base, shape: 'none', confidence: 'low', reason: 'No boolean prop with this name in code.' });
        continue;
      }
      const isState = opts.some((o) => PSEUDO[norm(o)] || norm(o) === 'disabled');
      // Best enum prop: values in common first, then the name.
      let best: { prop: ApiProp; matched: Record<string, string | undefined>; score: number } | undefined;
      for (const c of props) {
        if (c.type.kind !== 'enum' || used.has(c.name)) continue;
        const matched = enumMatch(opts, c.type.options);
        const share = opts.filter((o) => matched[o]).length / Math.max(1, opts.filter((o) => !PSEUDO[norm(o)] && norm(o) !== 'disabled').length);
        const score = share + nameScore(p.name, c.name);
        if ((share >= 0.5 || (share > 0 && nameScore(p.name, c.name) >= 0.9)) && (!best || score > best.score)) best = { prop: c, matched, score };
      }
      const values: Record<string, ValueTarget | null> = {};
      const stateValue = (o: string): ValueTarget | null => {
        const n = norm(o);
        if (PSEUDO[n]) return { css: PSEUDO[n]! };
        const names = STATE_PROPS[n] ?? [];
        const b = props.find((c) => c.type.kind === 'boolean' && names.includes(c.name)) ?? (n === 'disabled' && api.inherited.includes('disabled') ? { name: 'disabled' } : undefined);
        if (b) return { prop: b.name, value: true };
        const own = booleanFor(o, props, used);
        if (own) return { prop: own.name, value: true };
        // State=Filled: the field holds Figma's input text.
        if (n === 'filled') {
          const fp = ['defaultValue', 'value'].map((x) => props.find((c) => c.name === x && stringy(c))).find(Boolean);
          const text = all.find((x) => x.type === 'TEXT' && words(x.name).some((w) => FIELD_WORDS.has(w)));
          if (fp) return { prop: fp.name, value: String(text?.default ?? 'Text') };
        }
        // "25%" on a progress bar is value={25}.
        const pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(o.trim());
        const num = props.find((c) => c.name === 'value' && c.type.kind === 'number');
        if (pct && num) return { prop: num.name, value: Number(pct[1]) };
        return componentFor(o, api.export, exportsList) ?? null;
      };
      if (best) {
        for (const o of opts) {
          const m = best.matched[o];
          values[o] = m ? { value: m } : isState ? stateValue(o) : booleanFor(o, props, used) ? { prop: booleanFor(o, props, used)!.name, value: true } : componentFor(o, api.export, exportsList) ?? null;
        }
        take({ ...base, code: best.prop.name, shape: 'enum', values, confidence: best.score >= 1.5 ? 'high' : 'medium', reason: `${opts.filter((o) => best!.matched[o]).length}/${opts.length} values match ${best.prop.name}${nameScore(p.name, best.prop.name) >= 0.9 ? ', same name' : ''}.` });
        continue;
      }
      if (isState) {
        for (const o of opts) values[o] = String(p.default) === o ? { value: 'base' } : stateValue(o);
        take({ ...base, shape: 'state', values, confidence: 'medium', reason: 'State property: hover, focus and pressed come from CSS; other values map to props or components.' });
        continue;
      }
      if (opts.length === 2) {
        for (const o of opts) {
          const b = booleanFor(o, props, used);
          if (!b) continue;
          const other = opts.find((x) => x !== o)!;
          take({ ...base, code: b.name, shape: 'axis-to-boolean', values: { [o]: { value: 'true' }, [other]: { value: 'false' } }, confidence: 'medium', reason: `"${o}" is the boolean ${b.name}.` });
          break;
        }
        if (entry.mappings.at(-1)?.figma === p.name) continue;
      }
      // Unchecked / Checked / Indeterminate: the default is the base, each other value a boolean prop or a component.
      {
        const t = Object.fromEntries(opts.map((o) => [o, String(p.default) === o ? ({ value: 'base' } as ValueTarget) : stateValue(o)]));
        // Values code has no counterpart for stay listed (null); at least one other value must map.
        if (opts.length > 1 && t[String(p.default)] && opts.some((o) => o !== String(p.default) && t[o])) {
          take({ ...base, shape: 'state', values: t, confidence: 'medium', reason: 'Each value is a prop or a component of its own; the default is the base.' });
          continue;
        }
      }
      take({ ...base, shape: 'none', confidence: 'low', reason: 'No code prop has these values.' });
      continue;
    }
    if (p.type === 'BOOLEAN') {
      const b = bestBoolean(p.name, props, used);
      if (b && inverted(p.name, b.name)) { take({ ...base, code: b.name, shape: 'inverted', confidence: 'medium', reason: `Opposite of ${b.name}: Figma on is ${b.name}={false}.` }); continue; }
      if (b) { take({ ...base, code: b.name, shape: 'boolean', confidence: nameScore(p.name, b.name) >= 0.9 ? 'high' : 'medium', reason: `${why(p.name, b.name)}.` }); continue; }
      // A Figma toggle that shows a slot: the slot prop's presence in code ("Icon" -> renderIcon).
      const shares = (c: ApiProp) => core(c.name).some((w) => w !== 'text' && core(p.name).includes(w));
      const s = props.find((c) => (c.type.kind === 'node' || (c.type.kind === 'other' && c.type.text === 'component')) && shares(c)) ?? props.find((c) => c.type.kind === 'string' && shares(c));
      if (s) { take({ ...base, code: s.name, shape: 'slot', confidence: 'medium', reason: `Shown when ${s.name} is set.` }); continue; }
      take({ ...base, shape: 'none', confidence: 'low', reason: 'No code prop with this name: a Figma construction toggle, or missing in code.' });
      continue;
    }
    if (p.type === 'TEXT') {
      const texty = (c: ApiProp) => (c.type.kind === 'string' || c.type.kind === 'node') && !used.has(c.name);
      // "Tag text" on Tag is its `text`: the component's own name is not part of the property's name.
      const ownWords = new Set(words(api.export));
      const bare = core(p.name).filter((w) => !ownWords.has(w));
      const t = props.find((c) => texty(c) && nameScore(p.name, c.name) >= 0.9) ?? props.find((c) => texty(c) && sameWords(bare, core(c.name))) ?? props.find((c) => texty(c) && core(c.name).some((w) => core(p.name).includes(w) && w !== 'text'));
      if (t) { take({ ...base, code: t.name, shape: 'text', confidence: nameScore(p.name, t.name) >= 0.9 ? 'high' : 'medium', reason: 'Text prop with a matching name.' }); continue; }
      // Inputs and toggles hold a value, not content (a button inherits `value` too, so only these count).
      const formControl = props.some((c) => ['value', 'checked', 'toggled', 'defaultValue'].includes(c.name)) || api.inherited.some((n) => ['placeholder', 'checked', 'readOnly'].includes(n));
      // "Input text" in a field is what was typed: its value (uncontrolled, so the story stays editable). A "Text
      // filled" variant may already have claimed the same prop: both describe the field's value.
      const field = ['defaultValue', 'value'].map((n) => props.find((c) => c.name === n && stringy(c))).find((c) => c && (!used.has(c.name) || entry.mappings.some((m) => m.shape === 'state' && (m.code === c.name || Object.values(m.values ?? {}).some((t) => t && 'prop' in t && t.prop === c.name)))));
      if (formControl && field && words(p.name).some((w) => FIELD_WORDS.has(w))) { take({ ...base, code: field.name, shape: 'text', confidence: 'medium', reason: `The text typed into the field: ${field.name}.` }); continue; }
      if (api.accepts.children && !formControl && !used.has('children')) { take({ ...base, code: 'children', shape: 'children', confidence: 'medium', reason: 'The component takes children; the Figma text is its content.' }); continue; }
      take({ ...base, shape: 'none', confidence: 'low', reason: 'No text prop in code.' });
      continue;
    }
    // The element a tooltip or popover attaches to is the component's child: "Trigger" on Tooltip is children.
    const childrenProp = props.find((c) => c.name === 'children' && c.type.kind === 'node');
    if (childrenProp && !used.has('children') && words(p.name).some((w) => ['trigger', 'anchor', 'target'].includes(w))) {
      take({ ...base, code: 'children', shape: 'slot', confidence: 'medium', reason: 'The element the component attaches to: its child.' });
      continue;
    }
    // A swap whose visibility toggle already maps to a slot prop is that same slot.
    const slotOf = new Set(entry.mappings.filter((m) => m.shape === 'slot' && m.figmaType === 'BOOLEAN').map((m) => m.code));
    const s = props.find((c) => (!used.has(c.name) || slotOf.has(c.name)) && (c.type.kind === 'node' || (c.type.kind === 'other' && c.type.text === 'component')) && core(c.name).some((w) => core(p.name).includes(w)));
    if (s) take({ ...base, code: s.name, shape: 'slot', confidence: 'medium', reason: 'Slot prop with a matching name.' });
    else take({ ...base, shape: 'none', confidence: 'low', reason: 'No slot prop in code.' });
  }
  entry.codeOnly = props.map((p) => p.name).filter((n) => !used.has(n));
  // Figma's order, as in the property panel.
  const index = new Map(all.map((p, i) => [p.name, i] as const));
  entry.mappings.sort((a, b) => (index.get(a.figma) ?? 0) - (index.get(b.figma) ?? 0));
  for (const m of entry.mappings) {
    // Confirmed gaps are reviewed: listed in the map, not raised again for review.
    if (m.confirmed) continue;
    if (m.shape === 'none') entry.conflicts.push(`Figma "${m.figma}" has no counterpart in code (${m.reason})`);
    for (const [v, t] of Object.entries(m.values ?? {})) if (t === null && !m.decided) entry.conflicts.push(`Figma ${m.figma}=${v} has no counterpart in code${m.code ? ` (${m.code})` : ''}.`);
  }
  return entry;
}

/** Mappings the generator applies today: the generated component takes the code prop and value names. Children, slots,
 * inverted toggles and state props are listed for review; the generated component keeps Figma's shape for them. */
export const applied = (m: PropMapping) => Boolean(m.code) && m.on !== 'parent' && !Object.values(m.values ?? {}).some((t) => t && 'value' in t && /\{/.test(String(t.value))) && ((m.shape === 'enum' || m.shape === 'axis-to-boolean') || (m.shape === 'boolean' && (m.figmaType === 'BOOLEAN' || m.figmaType === 'VARIANT')));

/** CODE-MAP.md: for review in the pull request. */
export function codeMapReport(entries: CodeMapEntry[], from: string): string {
  const fmt = (t: ValueTarget | null) => (!t ? '—' : 'value' in t && !('prop' in t) ? `\`${t.value}\`` : 'prop' in t ? `\`${t.prop}={${JSON.stringify(t.value)}}\`` : 'component' in t ? `<\`${t.component}\`>` : t.css === 'open' ? 'opened by interaction' : `CSS :${t.css}`);
  const found = entries.filter((e) => e.found);
  const lines = [
    '# Figma to code map',
    '',
    `Code mode: the API of each component comes from \`${from}\` (code wins for prop names, value names and shapes); visuals and tokens come from Figma. Review the mappings below; anything wrong can be corrected in ds-sync.decisions.json. "Applied": the generated component uses the code name; "listed": noted for review, Figma's shape is kept.`,
    '',
    `- Components with a code counterpart: ${found.length}/${entries.length}`,
    `- Figma properties mapped: ${found.reduce((n, e) => n + e.mappings.filter((m) => m.shape !== 'none').length, 0)}/${found.reduce((n, e) => n + e.mappings.length, 0)}`,
    `- Code-only props (documented from code): ${found.reduce((n, e) => n + e.codeOnly.length, 0)}`,
    '',
  ];
  if (entries.length > found.length) lines.push(`Not in code (Figma API kept): ${entries.filter((e) => !e.found).map((e) => e.component).join(', ')}`, '');
  for (const e of found) {
    lines.push(`## ${e.component} → \`${e.export}\``, '', '| Figma | Code | How | Values | Confidence | Applied |', '| --- | --- | --- | --- | --- | --- |');
    for (const m of e.mappings) lines.push(`| ${m.figma} | ${m.code ? `\`${m.on === 'parent' ? 'parent.' : ''}${m.code}\`` : '—'} | ${m.decided ? `**Decision (${m.decided}):** ` : ''}${m.confirmed ? 'Not in code: ' : ''}${m.reason} | ${m.values ? Object.entries(m.values).map(([v, t]) => `${v} → ${fmt(t)}`).join('<br>') : ''} | ${m.confidence} | ${applied(m) ? 'yes' : m.code ? 'listed' : ''} |`);
    lines.push('');
    if (e.codeOnly.length) lines.push(`Only in code: ${e.codeOnly.map((n) => `\`${n}\``).join(', ')}`, '');
    if (e.conflicts.length) lines.push('For review:', '', ...e.conflicts.map((c) => `- ${c}`), '');
  }
  return lines.join('\n') + '\n';
}

// The map applied to generation: set name -> Figma property -> mapping. Code wins for the API; a reviewed decision
// (ds-sync.decisions.json) still wins over code, so a wrong mapping can be corrected.
let ACTIVE = new Map<string, Map<string, PropMapping>>();

export function setActiveCodeMap(entries: { sets: IRComponentSet[]; entry: CodeMapEntry }[]): void {
  ACTIVE = new Map();
  for (const { sets, entry } of entries) {
    if (!entry.found) continue;
    for (const s of sets) ACTIVE.set(s.name, new Map(entry.mappings.filter((m) => s.properties.some((p) => p.name === m.figma)).map((m) => [m.figma, m])));
  }
}

/** How a Figma variant property appears in code: its prop, each Figma value's code value, and whether it is a boolean. */
export function codeAxis(set: Pick<IRComponentSet, 'name'>, figma: string): { prop: string; value: (figmaValue: string) => string | undefined; boolean: boolean } | undefined {
  const m = ACTIVE.get(set.name)?.get(figma);
  if (!m?.code || m.on === 'parent' || !(m.shape === 'enum' || m.shape === 'axis-to-boolean' || m.shape === 'boolean')) return undefined;
  const direct = Object.fromEntries(Object.entries(m.values ?? {}).flatMap(([k, t]) => (t && 'value' in t && !('prop' in t) ? [[k, t.value]] : [])));
  // A value made from another property ("{Position}-start") cannot be one generated prop value.
  if (Object.values(direct).some((v) => /\{/.test(String(v)))) return undefined;
  // Two Figma values on one code value would merge two designs: keep Figma's names then.
  if (new Set(Object.values(direct)).size !== Object.values(direct).length) return undefined;
  return { prop: m.code, value: (v) => direct[v], boolean: m.shape !== 'enum' };
}

/** Code name of a Figma boolean property, when code has the same boolean. */
export function codeBoolean(set: Pick<IRComponentSet, 'name'>, figma: string): string | undefined {
  const m = ACTIVE.get(set.name)?.get(figma);
  return m?.shape === 'boolean' && m.figmaType === 'BOOLEAN' ? m.code : undefined;
}
