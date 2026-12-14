// Code mode, real components: for each Figma component that exists in code, stories and a docs page that render the
// team's own component (imported from their package), set up from Figma through the code map. Figma decides what
// is shown (every property, value and designed variant); code decides how it is called.
import type { ComponentApi } from '../../code/api.ts';
import { nameWords, sameName, type CodeMapEntry, type PropMapping, type ValueTarget } from '../../code/map.ts';
import type { UsageDecision } from '../../decisions/decisions.ts';
import type { IRComponentSet } from '../../ir/types.ts';
import { metaDoc, usageOf } from '../agents.ts';
import { usageSection } from '../docs.ts';
import { pascal, q, type GeneratedFile } from '../templates/common.ts';

export interface CodeStoriesInput {
  name: string;
  title: string;
  from: string;
  sets: IRComponentSet[];
  entry: CodeMapEntry;
  api: ComponentApi;
  fileKey: string;
  /** Usage guidance (decisions). */
  usage?: UsageDecision;
  /** Accessibility contract of the component's kind (reference spec). */
  accessibility?: { pattern: string; role: string; name: string; keyboard?: { key: string; action: string }[] };
  /** Example props from the config (data Figma does not have). */
  examples?: Record<string, string | number | boolean>;
  /** Export that holds this one (AccordionItem -> Accordion): stories render inside it. */
  parent?: string;
  /** Icon components (module and its exports), for slots that take a component such as renderIcon. */
  icons?: { from: string; names: Set<string> };
  /** Reviewed accessibility issues of the code itself (config code.knownIssues): those axe rules are not checked there. */
  knownIssues?: KnownIssue[];
}

/** An accessibility issue in the team's component, not in ds-sync's stories: reviewed, with its reason. */
export interface KnownIssue {
  /** Story name ("State"); every story of the component when omitted. */
  story?: string;
  /** axe rule ids not checked there. */
  rules: string[];
  reason: string;
}

/** Code props that give a control its accessible name, and the messages its states show. */
const LABEL_PROPS = ['labelText', 'label', 'legendText', 'titleText'];
const MESSAGE_PROPS: Record<string, string> = { invalidText: 'invalid', warnText: 'warn', warningText: 'warning' };
/** WCAG 1.4.3: text of an inactive (disabled) component needs no contrast; disabled copies are marked data-inactive. */
const INACTIVE_CONTRAST = "{ id: 'color-contrast', selector: '*:not([data-inactive] *)' }";

type Args = Record<string, string | boolean | number>;

const PRIMARY = ['kind', 'variant', 'style', 'type', 'appearance', 'emphasis', 'intent', 'color', 'hierarchy', 'status', 'severity'];
const lit = (v: string | boolean | number) => (typeof v === 'string' ? q(v) : String(v));
const obj = (a: Args) => `{ ${Object.entries(a).map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : q(k)}: ${lit(v)}`).join(', ')} }`;
const TAKEN = new Set(['Default', 'Error', 'Map', 'Set', 'Date', 'Image', 'Option', 'Range', 'File', 'Text', 'Node', 'Element', 'Event', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'Promise', 'JSON', 'Math', 'URL', 'Selection', 'Location', 'History', 'Storage', 'Window', 'Document', 'Function', 'RegExp', 'Meta', 'StoryObj', 'Story', 'Labelled', 'Row', 'Matrix', 'fn']);

/** A code prop some Figma property or value already sets. */
const figmaOfProp = (entry: CodeMapEntry, prop: string) => entry.mappings.some((m) => m.code === prop || Object.values(m.values ?? {}).some((t) => t && 'prop' in t && t.prop === prop));

/** Code args for one Figma value, or a separate component, or nothing (a CSS state, or no counterpart). */
function target(m: PropMapping, t: ValueTarget | null | undefined, resolve: (v: string) => string = (v) => v): { args?: Args; component?: string; withArgs?: boolean; parentArgs?: Args } | undefined {
  if (!t || 'css' in t) return undefined;
  if ('component' in t) return { component: t.component, ...(t.withArgs ? { withArgs: true, args: {} } : {}) };
  let a: Args;
  if ('prop' in t) a = { [t.prop]: t.value };
  else if (t.value === 'base') a = {};
  else if (m.shape === 'axis-to-boolean' || m.shape === 'boolean' || m.shape === 'inverted') a = { [m.code!]: t.value === 'true' };
  else a = { [m.code!]: resolve(String(t.value)) };
  // A prop of the parent component (AccordionItem Size is Accordion's size).
  return m.on === 'parent' ? { args: {}, parentArgs: a } : { args: a };
}

/** A mapping whose values name another Figma property ("{Position}-start"). */
const templated = (m: PropMapping) => Object.values(m.values ?? {}).some((t) => t && 'value' in t && !('prop' in t) && /\{/.test(String(t.value)));
const refsOf = (m: PropMapping) => new Set(Object.values(m.values ?? {}).flatMap((t) => (t && 'value' in t && !('prop' in t) ? [...String(t.value).matchAll(/\{([^}]+)\}/g)].map((x) => x[1]!) : [])));

/** How Figma's value of a property is set in code, for all mapping shapes with values. */
function valueTargets(m: PropMapping, defaultValue?: string): Record<string, ValueTarget | null> | undefined {
  // Confirmed not in code: the code renders the Figma default; the other values have no counterpart.
  if (m.confirmed && m.figmaType === 'VARIANT' && defaultValue !== undefined) return { [defaultValue]: { value: 'base' } };
  if (m.values) return m.values;
  if (m.figmaType === 'VARIANT' && m.shape === 'boolean' && m.code) return { True: { value: 'true' }, False: { value: 'false' }, true: { value: 'true' }, false: { value: 'false' } };
  return undefined;
}

export function codeStories(x: CodeStoriesInput): { files: GeneratedFile[]; shown: string[]; needsData: string[]; interactive: { values: Record<string, string[]>; variants: string[] }; copied: string[]; unknownIssues: string[] } {
  const { name, entry, api } = x;
  const exp = api.export;
  const props = new Map(api.props.map((p) => [p.name, p]));
  const all = x.sets.flatMap((s) => s.properties);
  const byFigma = new Map(entry.mappings.map((m) => [m.figma, m]));
  const defaults: Record<string, string> = Object.fromEntries(all.filter((p) => p.type === 'VARIANT').map((p) => [p.name, String(p.default)]));
  // "{Position}" in a value: that property's code value in the same design.
  const resolver = (ctx: Record<string, string>) => (v: string) => v.replace(/\{([^}]+)\}/g, (_, ref: string) => {
    const fv = ctx[ref] ?? defaults[ref] ?? '';
    const t = byFigma.get(ref) && valueTargets(byFigma.get(ref)!, defaults[ref])?.[fv];
    return t && 'value' in t && !('prop' in t) ? String(t.value) : fv.toLowerCase();
  });
  /** Code args (and parent args) for a set of Figma values: plain mappings first, then values made from others. */
  const argsAt = (ctx: Record<string, string>, only?: string) => {
    const a: Args = {}, pa: Args = {};
    let comp: string | undefined, withArgs = false, ok = true;
    const ms = [...entry.mappings].filter((m) => m.figma in ctx && (!only || m.figma === only || refsOf(m).has(only))).sort((x, y) => Number(templated(x)) - Number(templated(y)));
    for (const m of ms) {
      const vt = valueTargets(m, defaults[m.figma]);
      const t = vt ? target(m, vt[ctx[m.figma]!], resolver(ctx)) : undefined;
      if (!t) { if (!(vt?.[ctx[m.figma]!] && 'value' in vt[ctx[m.figma]!]! && (vt[ctx[m.figma]!] as { value: string }).value === 'base')) ok = false; continue; }
      if (t.component) { comp = t.component; withArgs = Boolean(t.withArgs); }
      Object.assign(a, t.args ?? {});
      Object.assign(pa, t.parentArgs ?? {});
    }
    return { a, pa, comp, withArgs, ok };
  };
  const components = new Set<string>([exp, ...(x.parent ? [x.parent] : [])]);
  const used = new Set<string>(['Default']);
  const story = (s: string) => {
    let n = pascal(s) || 'Story';
    if (/^[0-9]/.test(n)) n = `S${n}`;
    if (TAKEN.has(n) || n === exp) n = `${n}Story`;
    for (let i = 2; used.has(n); i++) n = `${pascal(s)}${i}`;
    used.add(n);
    return n;
  };

  // Default args: Figma's default variant and copy, in code terms; required props get a value so the component renders.
  const args: Args = {};
  const iconArgs: Record<string, string> = {};
  const iconImports = new Set<string>();
  const actionsRequired: string[] = [];
  // Text and toggles first, then variants: the default variant decides when both set a prop (Text filled=False
  // leaves the field empty even though Figma's input text has copy).
  const parentDefaults: Args = {};
  const variantDefaults = () => { const r = argsAt(defaults); Object.assign(args, r.a); Object.assign(parentDefaults, r.pa); };
  variantDefaults();
  for (const p of all) {
    const m = byFigma.get(p.name);
    if (p.type === 'VARIANT') continue;
    if (!m?.code) continue;
    if (m.on === 'parent') {
      if (p.type === 'BOOLEAN' && (m.shape === 'boolean' || m.shape === 'inverted')) parentDefaults[m.code] = (String(p.default) === 'true') !== (m.shape === 'inverted');
      else if (p.type === 'TEXT') parentDefaults[m.code] = String(p.default);
      continue;
    }
    // A field's typed text shows only in the variants that fill it (State=Filled, Text filled=True).
    const filledBy = entry.mappings.some((o) => o !== m && Object.values(o.values ?? {}).some((t) => t && 'prop' in t && t.prop === m.code));
    if (p.type === 'TEXT' && (m.shape === 'text' || m.shape === 'children') && !filledBy) args[m.code] = String(p.default);
    else if (p.type === 'BOOLEAN' && m.shape === 'boolean') args[m.code] = String(p.default) === 'true';
    else if (p.type === 'BOOLEAN' && m.shape === 'inverted') args[m.code] = String(p.default) !== 'true';
  }
  variantDefaults();
  Object.assign(args, x.examples ?? {});
  // An id links labels and messages to the control (Carbon and most libraries need it for accessible names).
  if (props.has('id') && !('id' in args)) args.id = `${name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}-1`;
  // Copy Figma has as text layers, not as properties: the label a control needs for its name ("Choose a time" on the
  // time picker), and the messages its error and warning states show. Each one says where it came from.
  const dv = x.sets[0]!.variants.find((v) => Object.entries(v.values).every(([k, val]) => String(x.sets[0]!.properties.find((p) => p.name === k)?.default) === val)) ?? x.sets[0]!.variants[0];
  const texts = (x.sets.flatMap((st) => st.variants.filter((v) => v === dv || v.nodeId === dv?.nodeId)).flatMap((v) => v.parts)).filter((pt) => !pt.hidden).flatMap((pt) => [
    ...(pt.type === 'TEXT' && pt.text ? [{ name: pt.name, parent: pt.parent, text: pt.text, from: `layer "${pt.path}"`, own: true }] : []),
    ...Object.entries(pt.instanceProps ?? {}).flatMap(([k, val]) => (typeof val === 'string' && val.trim() ? [{ name: k, parent: pt.path, text: val, from: `"${k}" on "${pt.path}"`, own: false }] : [])),
  ]);
  const ownWords = nameWords(exp);
  // The component's own text layers first (a nested instance's "Label text" belongs to that instance): a layer
  // named like the prop, a layer in the label's frame, then copy named like the prop on a nested instance, then
  // "<Component> text" ("Tooltip text" on a tooltip, "Button text" on a menu button).
  const copyFor = (prop: string) => {
    const label = LABEL_PROPS.includes(prop);
    const inLabel = (t: (typeof texts)[number]) => nameWords(t.parent).some((w) => ['label', 'legend', 'title'].includes(w));
    const ofComponent = (t: (typeof texts)[number]) => { const w = nameWords(t.name); return w.at(-1) === 'text' && w.length > 1 && w.slice(0, -1).every((x) => ownWords.includes(x)) && w.includes(ownWords.at(-1)!); };
    return texts.find((t) => t.own && sameName(t.name, prop))
      ?? (label ? texts.find((t) => t.own && inLabel(t)) : undefined)
      ?? texts.find((t) => !t.own && sameName(t.name, prop))
      ?? (label ? texts.find(ofComponent) : undefined);
  };
  const states = new Set(entry.mappings.flatMap((m) => Object.values(m.values ?? {}).flatMap((t) => (t && 'prop' in t ? [t.prop] : []))));
  const copied: string[] = [];
  for (const p of api.props) {
    if (p.name in args || figmaOfProp(entry, p.name) || !(p.type.kind === 'string' || p.type.kind === 'node')) continue;
    const message = MESSAGE_PROPS[p.name];
    if (!LABEL_PROPS.includes(p.name) && !(message && states.has(message))) continue;
    // The prop that names the component: the first label prop only (Tooltip has label and description).
    if (LABEL_PROPS.includes(p.name) && LABEL_PROPS.some((l) => l !== p.name && l in args)) continue;
    const c = copyFor(p.name);
    const text = c?.text ?? (LABEL_PROPS.includes(p.name) ? ownWords.join(' ').replace(/^./, (ch) => ch.toUpperCase()) : undefined);
    if (!text) continue;
    args[p.name] = text;
    copied.push(`${p.name} = ${JSON.stringify(text)} (${c ? `Figma ${c.from}` : 'the component name: Figma has no copy for it'})`);
  }
  for (const p of api.props) {
    if (p.optional || p.name in args) continue;
    if (p.type.kind === 'string' || p.type.kind === 'node') args[p.name] = p.name === 'id' ? `${name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}-1` : p.name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
    else if (p.type.kind === 'enum') args[p.name] = p.type.options[0]!;
    else if (p.type.kind === 'boolean') args[p.name] = false;
    else if (p.type.kind === 'number') args[p.name] = /max/i.test(p.name) ? 100 : /^(value|defaultValue)$/.test(p.name) ? 50 : 0;
    else if (p.type.kind === 'other' && /^on[A-Z]/.test(p.name)) actionsRequired.push(p.name);
  }
  // Icon slots: the Figma default icon, as the icon component of the same name.
  // The element a tooltip attaches to (Figma "Trigger"): the designed instance, as a button around its icon.
  let childArg: string | undefined;
  const trigger = entry.mappings.find((m) => m.figmaType === 'INSTANCE_SWAP' && m.code === 'children' && m.shape === 'slot');
  if (trigger) {
    const inst = dv?.parts.find((pt) => pt.refs?.mainComponent === trigger.figma)?.instanceOf ?? trigger.figma;
    const id = pascal(inst);
    const isIcon = Boolean(x.icons?.names.has(id));
    if (isIcon) iconImports.add(id);
    childArg = `<button type="button" aria-label=${q(inst)} style={{ display: 'inline-flex', border: 0, background: 'none', padding: 0 }}>${isIcon ? `<${id} />` : inst}</button>`;
  }
  for (const m of entry.mappings.filter((m) => m.figmaType === 'INSTANCE_SWAP' && m.code && m.code !== 'children')) {
    const icon = dv?.parts.find((pt) => pt.refs?.mainComponent === m.figma)?.instanceOf;
    const id = icon ? pascal(icon) : undefined;
    const p = props.get(m.code!);
    if (!id || !x.icons?.names.has(id) || !p || !(p.type.kind === 'other' && p.type.text === 'component')) continue;
    iconArgs[m.code!] = id;
    iconImports.add(id);
    if (props.has('iconDescription') && !('iconDescription' in args)) args.iconDescription = icon!;
  }
  const own = new Set(api.props.map((p) => p.name));
  const holdsValue = ['value', 'checked', 'toggled'].some((n) => own.has(n)) || api.inherited.includes('placeholder');
  const actions = [...new Set([...actionsRequired, ...['onClick', 'onChange', 'onToggle', 'onClose', 'onSelect'].filter((a) => own.has(a) || (a === 'onClick' && api.inherited.includes('onClick')) || (a === 'onChange' && holdsValue && api.inherited.includes('onChange')))])];

  // Controls: every code prop, with the Figma property it comes from.
  const figmaOf = new Map<string, string[]>();
  for (const m of entry.mappings) {
    if (m.on === 'parent') continue;
    for (const p of [m.code, ...Object.values(m.values ?? {}).flatMap((t) => (t && 'prop' in t ? [t.prop] : []))]) if (p) figmaOf.set(p, [...(figmaOf.get(p) ?? []), m.figma]);
  }
  const argTypes = api.props.map((p) => {
    const figma = figmaOf.get(p.name);
    const desc = [figma ? `Figma: ${[...new Set(figma)].join(', ')}.` : 'Code only (not in Figma).', p.description ?? ''].filter(Boolean).join(' ');
    const control = p.name === 'children' && childArg ? 'control: false' : p.type.kind === 'enum' ? `control: '${p.type.options.length > 5 ? 'select' : 'inline-radio'}', options: [${p.type.options.map(q).join(', ')}]`
      : p.type.kind === 'boolean' ? "control: 'boolean'" : p.type.kind === 'string' || p.type.kind === 'node' || (p.type.kind === 'other' && /^(string \| number|number \| string)$/.test(p.type.text)) ? "control: 'text'" : p.type.kind === 'number' ? "control: 'number'" : 'control: false';
    return `    ${/^[A-Za-z_$][\w$]*$/.test(p.name) ? p.name : q(p.name)}: { ${control}, description: ${q(desc)} },`;
  });
  // Inherited props a Figma property maps to (children for the label text): controls too, with their Figma source.
  for (const [prop, figma] of figmaOf) {
    if (props.has(prop) || !api.inherited.includes(prop)) continue;
    argTypes.push(`    ${/^[A-Za-z_$][\w$]*$/.test(prop) ? prop : q(prop)}: { control: '${prop === 'disabled' || prop === 'readOnly' ? 'boolean' : 'text'}', description: ${q(`Figma: ${[...new Set(figma)].join(', ')}.`)} },`);
  }

  const idArg = 'id' in args;
  // Items are rendered inside their parent component, one parent per copy (a row of copies stays valid markup).
  // A component of the parent's own family (BreadcrumbSkeleton for a BreadcrumbItem) stands for the whole parent:
  // it is not nested inside another one.
  const wrap = (jsx: string, pa: Args = {}, comp?: string) => {
    if (!x.parent || (comp && comp !== exp && comp.startsWith(x.parent))) return jsx;
    const all2 = { ...parentDefaults, ...pa };
    return `<${x.parent}Story${Object.keys(all2).length ? ` {...${obj(all2)}}` : ''}>${jsx}</${x.parent}Story>`;
  };
  const deco = x.parent ? '\n  decorators: [inParent],' : '';
  // Several copies side by side: the same landmark or id repeats only because the story shows copies.
  
  // Required props Figma cannot fill (data arrays, render functions): the stories show nothing useful without
  // example data, so they are kept out of the test run and reported.
  const needsData = api.props.filter((p) => !p.optional && !(p.name in args) && !(p.name in iconArgs) && !(p.name === 'children' && childArg) && !actions.includes(p.name));
  // Cells take the designed width when the Figma component has a fixed or filling width (a fluid field fills its
  // container; without a width it shrinks to its content).
  const cellWidth = (prop: string, value: string) => {
    const set0 = x.sets[0]!;
    const v = set0.variants.find((vv) => vv.values[prop] === value && Object.entries(vv.values).every(([k, val]) => k === prop || val === dv?.values[k])) ?? set0.variants.find((vv) => vv.values[prop] === value);
    return v && (v.style.sizingH === 'FIXED' || v.style.sizingH === 'FILL') && v.style.width ? Math.round(v.style.width) : undefined;
  };
  const cellAttrs = (prop: string | undefined, value: string | undefined, a: Args | undefined) => {
    const w = prop && value ? cellWidth(prop, value) : dv?.style.sizingH && dv.style.sizingH !== 'HUG' && dv.style.width ? Math.round(dv.style.width) : undefined;
    return `${w ? ` width={${w}}` : ''}${a?.disabled === true ? ' inactive' : ''}`;
  };
  const variantText = (prop: string, value: string) => {
    const v = x.sets[0]!.variants.find((vv) => vv.values[prop] === value && Object.entries(vv.values).every(([k, val]) => k === prop || val === dv?.values[k])) ?? x.sets[0]!.variants.find((vv) => vv.values[prop] === value);
    return v?.parts.find((pt) => pt.type === 'TEXT' && pt.text && !pt.hidden)?.text;
  };
  // axe rules per story: copies side by side repeat ids and landmarks; disabled copies are exempt from contrast;
  // reviewed known issues of the code are not checked where they apply.
  const issues = x.knownIssues ?? [];
  const storyNames = new Set<string>(['Default', 'Optional parts']);
  const a11yFor = (storyName: string, multi: boolean) => {
    storyNames.add(storyName);
    const known = issues.filter((k) => !k.story || k.story === storyName);
    const rules = [
      ...(multi ? ["{ id: 'landmark-unique', enabled: false }", "{ id: 'duplicate-id', enabled: false }", INACTIVE_CONTRAST] : []),
      ...[...new Set(known.flatMap((k) => k.rules))].map((r) => `{ id: ${q(r)}, enabled: false }`),
    ];
    const why = known.map((k) => `    // Known issue (config code.knownIssues): ${k.rules.join(', ')}: ${k.reason.replace(/\s+/g, ' ')}\n`).join('');
    return { why, param: rules.length ? `a11y: { config: { rules: [${rules.join(', ')}] } }` : '' };
  };
  const stories: string[] = [];
  const sections: { heading: string; story: string; note?: string }[] = [];
  const shown: string[] = [];
  const variantProps = all.filter((p) => p.type === 'VARIANT');
  const primary = PRIMARY.map((n) => variantProps.find((p) => p.name.trim().toLowerCase() === n && byFigma.get(p.name)?.shape === 'enum')).find(Boolean);
  if (primary) {
    const m = byFigma.get(primary.name)!;
    for (const o of primary.options ?? []) {
      if (o === String(primary.default)) continue;
      const r = argsAt({ ...defaults, [primary.name]: o }, primary.name);
      if (!r.ok || r.comp || Object.keys(r.pa).length) continue;
      const a = a11yFor(o, false);
      stories.push(`/** Figma ${primary.name}=${o}. */\nexport const ${story(o)}: Story = {\n  name: ${q(o)},\n  args: ${obj(r.a)},${deco}${a.param ? `\n  parameters: {\n${a.why}    ${a.param},\n  },` : ''}\n};`);
    }
  }
  // One story per Figma variant property: each value, set the way code sets it.
  for (const p of variantProps) {
    const m = byFigma.get(p.name);
    const vt = m ? valueTargets(m, defaults[m.figma]) : undefined;
    if (!m || !vt || m.confirmed) continue;
    const cells = (p.options ?? []).map((o) => {
      const r = argsAt({ ...defaults, [p.name]: o }, p.name);
      return { o, t: r.ok ? { args: r.a, parentArgs: r.pa, ...(r.comp ? { component: r.comp, withArgs: r.withArgs } : {}) } : undefined };
    }).filter((c) => c.t);
    // A variant component (DefinitionTooltip) gets the base's props, but not the trigger element made for the base:
    // its child is the copy of that Figma variant.
    if (cells.length < 1) continue;
    for (const c of cells) if (c.t!.component) components.add(c.t!.component);
    const skipped = (p.options ?? []).filter((o) => !cells.some((c) => c.o === o));
    const n = story(p.name);
    const note = skipped.length ? `${skipped.join(', ')}: ${skipped.every((o) => vt[o] && 'css' in vt[o]!) ? 'real interactions on the component (hover, focus, press or open it)' : 'no counterpart in code'}.` : undefined;
    const a = a11yFor(p.name, true);
    stories.push(`/** Figma ${p.name}${note ? `. ${note}` : ''} */
export const ${n}: Story = {
  name: ${q(p.name)},
  parameters: {
${a.why}    controls: { disable: true },
    ${a.param},
  },
  render: (args) => (
    <Row>
${cells.map((c, i) => `      <Labelled label=${q(c.o)}${cellAttrs(p.name, c.o, c.t!.args)}>${wrap(c.t!.component ? `<${c.t!.component}Story${c.t!.withArgs ? ` {...args}${idArg ? ` id={\`\${args.id}-${i + 1}\`}` : ''}${childArg ? ` children={${q(variantText(p.name, c.o) ?? c.o)}}` : ''}` : ''} />` : `<Component {...args} {...${obj(c.t!.args!)}}${idArg ? ` id={\`\${args.id}-${i + 1}\`}` : ''} />`, c.t!.parentArgs, c.t!.component)}</Labelled>`).join('\n')}
    </Row>
  ),
};`);
    sections.push({ heading: p.name, story: n, ...(note ? { note } : {}) });
    shown.push(p.name);
  }
  // Figma booleans and slots that map to code: on and off.
  const toggles = all.filter((p) => p.type === 'BOOLEAN' && ['boolean', 'inverted'].includes(byFigma.get(p.name)?.shape ?? ''));
  if (toggles.length) {
    const n = story('Options');
    const a = a11yFor('Optional parts', true);
    stories.push(`/** Figma boolean properties, each switched from its default. */
export const ${n}: Story = {
  name: 'Optional parts',
  parameters: {
${a.why}    controls: { disable: true },
    ${a.param},
  },
  render: (args) => (
    <Row>
      <Labelled label="Default"${cellAttrs(undefined, undefined, undefined)}>${wrap('<Component {...args} />')}</Labelled>
${toggles.map((p, i) => { const m = byFigma.get(p.name)!; const v = (String(p.default) !== 'true') !== (m.shape === 'inverted'); return `      <Labelled label=${q(`${p.name}: ${String(p.default) === 'true' ? 'off' : 'on'}`)}${cellAttrs(undefined, undefined, undefined)}>${m.on === 'parent' ? wrap(`<Component {...args}${idArg ? ` id={\`\${args.id}-${i + 1}\`}` : ''} />`, { [m.code!]: v }) : wrap(`<Component {...args} ${m.code}={${v}}${idArg ? ` id={\`\${args.id}-${i + 1}\`}` : ''} />`)}</Labelled>`; }).join('\n')}
    </Row>
  ),
};`);
    sections.push({ heading: 'Optional parts', story: n });
    shown.push(...toggles.map((p) => p.name));
  }

  // Every designed Figma variant through the map: the real component next to Figma, for the visual check.
  const rows = x.sets.flatMap((s) => s.variants.map((v) => {
    // A variant property no mapping covers has no code counterpart: the variant cannot be set up.
    const unmapped = Object.keys(v.values).some((k) => !byFigma.get(k) || !valueTargets(byFigma.get(k)!, defaults[k]));
    const r = argsAt(v.values);
    return { v, a: r.a, pa: r.pa, comp: r.comp, withArgs: r.withArgs, ok: r.ok && !unmapped, width: Math.round(v.style.width ?? 0) };
  })).filter((r) => r.ok);
  stories.push(`/** Every designed Figma variant that code can express, set through the Figma-to-code map (test only; compared with
 * Figma's renders by "ds-sync visual"). ${x.sets.reduce((n, s) => n + s.variants.length, 0) - rows.length} variant(s) need a hover, focus or press, or have no code counterpart. */
export const FigmaVariants: Story = {
  name: 'Figma variants',
  tags: ['!dev', '!test', '!autodocs', '!manifest'],
  parameters: { controls: { disable: true } },
  render: (args) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 24 }}>
${rows.map((r) => `      <div data-figma-variant=${q(r.v.nodeId)} title=${q(r.v.name)} style={{ display: 'flex', width: ${r.width} }}>${wrap(r.comp ? `<${r.comp}Story${r.withArgs ? ` {...args} {...${obj(r.a)}}${childArg ? ` children={${q(r.v.parts.find((pt) => pt.type === 'TEXT' && pt.text && !pt.hidden)?.text ?? r.comp)}}` : ''}` : ''} />` : `<Component {...args} {...${obj(r.a)}} />`, r.pa, r.comp)}</div>`).join('\n')}
    </div>
  ),
};`);

  const interactive = { values: {} as Record<string, string[]>, variants: [] as string[] };
  for (const m of entry.mappings) {
    const vals = Object.entries(m.values ?? {}).filter(([, t]) => t && 'css' in t).map(([v]) => v);
    if (vals.length) interactive.values[m.figma] = vals;
  }
  for (const s of x.sets) for (const v of s.variants) if (!rows.some((r) => r.v.nodeId === v.nodeId) && Object.entries(v.values).some(([k, val]) => interactive.values[k]?.includes(val))) interactive.variants.push(v.nodeId);
  const set = x.sets[0]!;
  const defaultA11y = a11yFor('Default', false);
  const unknownIssues = issues.filter((k) => k.story && !storyNames.has(k.story)).map((k) => k.story!);
  const desc = x.sets.map((s) => s.description).find((d) => d?.trim());
  const tsx = `// Generated by ds-sync (code mode) from Figma "${set.name}" (${set.nodeId}): renders ${exp} from ${x.from}. Your edits are kept on every sync.
import type { ComponentType } from 'react';
import type { ${x.parent ? 'Decorator, ' : ''}Meta, StoryObj } from '@storybook/react-vite';
${actions.length ? "import { fn } from 'storybook/test';\n" : ''}import { ${[...components].sort().join(', ')} } from ${q(x.from)};
${iconImports.size ? `import { ${[...iconImports].sort().join(', ')} } from ${q(x.icons!.from)};\n` : ''}
import { Labelled, Row } from '../../storybook/layout';

// The code component takes any of its props; stories pass them as plain objects.
const Component = ${exp} as unknown as ComponentType<Record<string, unknown>>;
${[...components].filter((c) => c !== exp).sort().map((c) => `const ${c}Story = ${c} as unknown as ComponentType<Record<string, unknown>>;\n`).join('')}
${metaDoc({ description: desc?.trim() ? desc.trim() : `${exp} from ${x.from}.`, ...(usageOf(x.usage) ? { usage: usageOf(x.usage)! } : {}) })}const meta: Meta<typeof Component> = {
  title: ${q(x.title)},
  component: Component,
${copied.length ? `  // From Figma copy (no Figma property sets these): ${copied.join('; ')}.\n` : ''}  args: { ${[obj(args).slice(2, -2), ...Object.entries(iconArgs).map(([k, v]) => `${k}: ${v}`), ...(childArg ? [`children: ${childArg}`] : []), ...actions.map((a) => `${a}: fn()`)].filter(Boolean).join(', ')} },
  argTypes: {
${argTypes.join('\n')}
  },
  parameters: { figma: { fileKey: ${q(x.fileKey)}, nodeId: ${q(set.nodeId)} }, generator: 'code' },${needsData.length ? `\n  // Needs example data Figma does not have (${needsData.map((p) => p.name).join(', ')}): not in the test run until a story provides it.\n  tags: ['!test'],` : ''}
};

export default meta;
type Story = StoryObj<typeof meta>;
${x.parent ? `\n// ${exp} is used inside ${x.parent}.\nconst inParent: Decorator = (Story) => ${wrap('<Story />')};\n` : ''}
/** Figma default variant, rendered by ${exp}. */
export const Default: Story = {${x.parent ? `\n  decorators: [inParent],\n` : ''}${defaultA11y.param ? `${x.parent ? '' : '\n'}  parameters: {\n${defaultA11y.why}    ${defaultA11y.param},\n  },\n` : ''}};

${stories.join('\n\n')}
`;
  const table = (head: string[], rows: string[][]) => `<table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>{${JSON.stringify(c)}}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const fmt = (t: ValueTarget | null) => (!t ? '—' : 'css' in t ? (t.css === 'open' ? 'opened by interaction' : `:${t.css} (CSS)`) : 'component' in t ? `<${t.component}>` : 'prop' in t ? `${t.prop}=${JSON.stringify(t.value)}` : t.value);
  const mdx = `import { Canvas, Controls, Meta, Primary, Title } from '@storybook/addon-docs/blocks';

import * as Stories from './${name}.stories';

<Meta of={Stories} />

<Title>${exp}</Title>

## Overview

<p>{${JSON.stringify(desc?.trim() ? desc.trim() : `${exp} from ${x.from}.`)}}</p>

## Preview

<Primary />

## Variants

${sections.map((s) => `### ${s.heading}\n\n${s.note ? `<p>{${JSON.stringify(s.note)}}</p>\n\n` : ''}<Canvas of={Stories.${s.story}} />`).join('\n\n')}

${usageSection(x.usage).join('\n')}

## Properties

<Controls of={Stories.Default} />

## Figma to code

<p>{${JSON.stringify(`How each Figma property of "${set.name}" is set on ${exp} (CODE-MAP.md has the reasons).`)}}</p>

${table(['Figma', 'Code', 'Values'], entry.mappings.map((m) => [m.figma, m.code ?? '—', m.values ? Object.entries(m.values).map(([v, t]) => `${v} → ${fmt(t)}`).join(', ') : '']))}

${entry.codeOnly.length ? `### Only in code\n\n${table(['Prop', 'Description'], entry.codeOnly.map((p) => [p, props.get(p)?.description ?? '']))}\n\n` : ''}${entry.conflicts.length ? `### For review\n\n<ul>${entry.conflicts.map((c) => `<li>{${JSON.stringify(c)}}</li>`).join('')}</ul>\n\n` : ''}${x.accessibility ? `## Accessibility\n\n<ul><li>{${JSON.stringify(`Pattern: ${x.accessibility.pattern}; role: ${x.accessibility.role}.`)}}</li><li>{${JSON.stringify(`Name: ${x.accessibility.name}`)}}</li>${(x.accessibility.keyboard ?? []).map((k) => `<li>{${JSON.stringify(`${k.key}: ${k.action}`)}}</li>`).join('')}</ul>\n\n<p>{${JSON.stringify('The contract for this kind of component (ds-sync reference spec); the story tests check the rendered markup with axe.')}}</p>\n\n` : ''}${issues.length ? `## Known issues\n\n<p>{${JSON.stringify(`Accessibility issues in ${exp} itself, reviewed and accepted in the ds-sync configuration. The story tests skip these axe rules where listed and check everything else.`)}}</p>\n\n${table(['Where', 'axe rules', 'Why'], issues.map((k) => [k.story ?? 'Every story', k.rules.join(', '), k.reason]))}\n\n` : ''}## Code

<p>{${JSON.stringify(`import { ${exp} } from '${x.from}';`)}}</p>
`;
  return { files: [{ path: `src/components/${name}/${name}.stories.tsx`, content: tsx }, { path: `src/components/${name}/${name}.mdx`, content: mdx }], shown, needsData: needsData.map((p) => p.name), interactive, copied, unknownIssues };
}
