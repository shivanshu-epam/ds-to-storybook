/**
 * Discovery: find every component set in a Figma file, classify every top-level frame,
 * and propose which generated component each set becomes and which template builds it.
 *
 * Rules first; anything below the confidence threshold is listed for a person to confirm
 * (the Claude Skill in Phase B asks these questions). Nothing here needs node ids in config.
 */
import type { ComponentTarget } from '../config.ts';
import type { FigmaReader } from '../figma/client.ts';
import type { FigmaNode, FileResponse } from '../figma/types.ts';
import { looseKey } from '../util/core.ts';
import { asComponentSet, isIconNode } from '../ir/build.ts';

export type FrameKind = 'documentation' | 'example' | 'page-text' | 'other';
export type PageKind = 'components' | 'icons' | 'parts' | 'patterns' | 'skip' | 'empty';

export interface DiscoveredSet {
  id: string;
  name: string;
  key?: string;
  page: string;
  /** Ancestor frames between the page and the set (nested sets). */
  path: string[];
}

export interface DiscoveredFrame {
  id: string;
  name: string;
  page: string;
  kind: FrameKind;
  confidence: number;
  reason: string;
}

export interface Proposal {
  /** Generated component name (PascalCase). */
  name: string;
  template: 'action' | 'checkbox' | 'checkbox-single' | 'radio-single' | 'combobox' | 'disclosure' | 'button' | 'link' | 'accordion' | 'switch' | 'radio' | 'radio-field' | 'radio-group' | 'input' | 'dialog' | 'generic';
  /** Template role -> component set id. */
  sets: Record<string, string>;
  page: string;
  docFrames: string[];
  confidence: number;
  reason: string;
}

export interface Discovery {
  fileKey: string;
  fileName: string;
  version: string;
  pages: { name: string; kind: PageKind; reason: string; sets: number; frames: number; standaloneComponents: number }[];
  sets: DiscoveredSet[];
  frames: DiscoveredFrame[];
  proposals: Proposal[];
  /** Items below the confidence threshold, for a person to confirm. */
  review: { item: string; question: string; current: string }[];
}

export interface Overrides {
  /** Set name or id -> override. */
  sets?: Record<string, { exclude?: boolean; name?: string; template?: Proposal['template'] }>;
  /** Frame id -> kind. */
  frames?: Record<string, FrameKind>;
  /** Page names to skip entirely. */
  skipPages?: string[];
  /**
   * Accepted design issues, by component name, e.g. {"Input": "Placeholder contrast 4.39:1 on Filled; fix in Figma"}.
   * Their accessibility checks are reported as warnings (todo) instead of failing, and the reason is shown in the docs.
   */
  /**
   * Accepted design issues by component: their axe checks report instead of failing.
   * A string applies to every Figma mode. An object applies per mode: keys like "theme=dark"
   * (several as "theme=dark project=project-b"), or "default" for the default modes.
   */
  knownIssues?: Record<string, string | Record<string, string>>;
}

const REVIEW_THRESHOLD = 0.7;
const DOC_NAME = /documentation|\bdocs?\b|usage|guideline|anatomy|\bspecs?\b|accessibility|do'?s|don'?t|handoff|how to read|overview|token map|redlines?/i;
const EXAMPLE_NAME = /example|demo|playground|showcase|preview|use ?case|pattern|instances?/i;
const SKIP_PAGE = /\b(qa|test|tests|archive|archived|deprecated|deprecation|playground|cover|scratch|sandbox|wip)\b|^[_.]/i;
/** Sets kept for history, not for use: left out unless an override names them. */
const RETIRED_SET = /deprecated|do ?not ?use|\bold(er)?\b/i;

export const pascalName = (s: string) => {
  const p = s.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('');
  return /^[0-9]/.test(p) ? `C${p}` : p || 'Component';
};

/** Counts node types below a frame (two levels), to tell prose from live examples. */
function contentProfile(node: FigmaNode, depth = 0, acc = { text: 0, instance: 0, other: 0 }) {
  for (const c of node.children ?? []) {
    if (c.type === 'TEXT') acc.text++;
    else if (c.type === 'INSTANCE') acc.instance++;
    else acc.other++;
    if (depth < 2 && c.type !== 'INSTANCE') contentProfile(c, depth + 1, acc);
  }
  return acc;
}

export function classifyFrame(node: FigmaNode, detail?: FigmaNode): { kind: FrameKind; confidence: number; reason: string } {
  if (node.type === 'TEXT') return { kind: 'page-text', confidence: 0.9, reason: 'Top-level text (page title or description).' };
  if (DOC_NAME.test(node.name)) return { kind: 'documentation', confidence: 0.9, reason: `Name "${node.name}" matches documentation vocabulary.` };
  if (EXAMPLE_NAME.test(node.name)) return { kind: 'example', confidence: 0.85, reason: `Name "${node.name}" matches example vocabulary.` };
  if (node.type === 'INSTANCE') return { kind: 'example', confidence: 0.75, reason: 'A loose instance on the page.' };
  if (detail) {
    const p = contentProfile(detail);
    const total = p.text + p.instance + p.other || 1;
    if (p.text / total >= 0.5 && p.text >= 5) return { kind: 'documentation', confidence: 0.75, reason: `Mostly text (${p.text} of ${total} layers).` };
    if (p.instance / total >= 0.4) return { kind: 'example', confidence: 0.7, reason: `Mostly instances (${p.instance} of ${total} layers).` };
    return { kind: 'other', confidence: 0.4, reason: `Mixed content (${p.text} text, ${p.instance} instances, ${p.other} other).` };
  }
  return { kind: 'other', confidence: 0.3, reason: 'No name or content signal.' };
}

function classifyPage(page: FigmaNode, setsOnPage: number, overrides: Overrides): { kind: PageKind; reason: string } {
  const children = page.children ?? [];
  if (overrides.skipPages?.some((p) => looseKey(p) === looseKey(page.name))) return { kind: 'skip', reason: 'Skipped by overrides.' };
  if (SKIP_PAGE.test(page.name)) return { kind: 'skip', reason: `Page name "${page.name}" looks like a working or QA page.` };
  const comps = children.filter((c) => c.type === 'COMPONENT');
  if (comps.length >= 10 && comps.filter((c) => /^icons?\//i.test(c.name)).length / comps.length > 0.5) return { kind: 'icons', reason: `${comps.length} standalone icon components.` };
  if (setsOnPage > 0) return { kind: 'components', reason: `${setsOnPage} component set(s).` };
  if (comps.length) return { kind: 'parts', reason: `${comps.length} standalone components (no sets): treated as building blocks.` };
  if (children.length) return { kind: 'patterns', reason: 'Frames only, no component sets: patterns or compositions.' };
  return { kind: 'empty', reason: 'Empty page.' };
}

/** Sets that share a base name on one page (CheckboxControl / CheckboxField / CheckboxGroup -> Checkbox). */
function baseName(name: string): { base: string; suffix: string } {
  const m = /^(.*?)(Control|Field|Group|Item|Trigger|Menu)$/.exec(name.replace(/\s+/g, ''));
  return m && m[1] ? { base: m[1], suffix: m[2]! } : { base: name.replace(/\s+/g, ''), suffix: '' };
}

/** A variant property with exactly two options that read as off/on. */
function hasOnOffAxis(node?: FigmaNode): boolean {
  // An axis about being shown (Visible, Open, Expanded) is a popover's or a panel's state, not a switch's.
  const defs = (Object.entries(node?.componentPropertyDefinitions ?? {}) as [string, { type?: string; variantOptions?: string[] }][]).filter(([k]) => !/visib|open|expand|show/i.test(k)).map(([, d]) => d);
  return defs.some((d) => d.type === 'VARIANT' && d.variantOptions?.length === 2 && /^(off|false|unchecked|unselected|inactive)$/i.test(d.variantOptions.find((o) => /^(off|false|unchecked|unselected|inactive)$/i.test(o)) ?? '') && d.variantOptions.some((o) => /^(on|true|checked|selected|active)$/i.test(o)));
}

/**
 * Disclosure by structure (phase 3): a True/False variant axis about being expanded or open, one layer shown only in
 * the expanded variants (the panel) and one frame beside it shown in all (the header). The generator checks the same.
 */
function disclosureStructure(node?: FigmaNode): string | undefined {
  const defs = Object.entries(node?.componentPropertyDefinitions ?? {}) as [string, { type?: string; variantOptions?: string[] }][];
  const axis = defs.find(([k, d]) => d.type === 'VARIANT' && /expand|open/i.test(k) && d.variantOptions?.length === 2 && d.variantOptions.every((o) => /^(true|false)$/i.test(o)))?.[0];
  // A boolean property shows the panel and a nested instance triggers it (a Collapsible): the generator checks the trigger is a button.
  const bool = defs.find(([k, d]) => d.type === 'BOOLEAN' && /expand|open/i.test(k))?.[0];
  if (!axis && bool && node?.children?.length) {
    let bound = false;
    let instances = 0;
    const walk = (n: FigmaNode) => { if ((n.componentPropertyReferences as Record<string, string> | undefined)?.visible === bool) bound = true; else if (n.type === 'INSTANCE') instances++; if (n.type !== 'INSTANCE') n.children?.forEach(walk); };
    node.children.forEach(walk);
    return bound && instances ? bool.replace(/#[\d:]+$/, '') : undefined;
  }
  if (!axis || !node?.children?.length) return undefined;
  const valueOf = (v: FigmaNode) => Object.fromEntries(v.name.split(',').map((x) => x.split('=').map((y) => y.trim()) as [string, string]))[axis];
  const walk = (n: FigmaNode, prefix: string, out: Map<string, { visible: boolean; type: string; parent: string }>, depth: number, hidden: boolean) => {
    if (depth > 3) return;
    for (const k of n.children ?? []) {
      const path = prefix ? `${prefix}/${k.name}` : k.name;
      const vis = !hidden && k.visible !== false;
      out.set(path, { visible: vis, type: k.type, parent: prefix });
      if (k.type !== 'INSTANCE') walk(k, path, out, depth + 1, !vis);
    }
  };
  const variants = node.children.filter((v) => v.type === 'COMPONENT').map((v) => { const m = new Map<string, { visible: boolean; type: string; parent: string }>(); walk(v, '', m, 0, false); return { on: /^true$/i.test(valueOf(v) ?? ''), m }; });
  const on = variants.filter((v) => v.on);
  const off = variants.filter((v) => !v.on);
  if (!on.length || !off.length) return undefined;
  const vis = (v: (typeof variants)[number], path: string) => v.m.get(path)?.visible === true;
  let parent = '';
  for (let depth = 0; depth < 3; depth++) {
    const kids = [...new Set(variants.flatMap((v) => [...v.m].filter(([, x]) => x.parent === parent && x.type !== 'TEXT').map(([k]) => k)))];
    const panels = kids.filter((k) => on.every((v) => vis(v, k)) && off.every((v) => !vis(v, k)));
    const headers = kids.filter((k) => variants.every((v) => vis(v, k) && v.m.get(k)!.type !== 'INSTANCE'));
    if (panels.length === 1 && headers.length === 1) return axis;
    if (kids.length !== 1) return undefined;
    parent = kids[0]!;
  }
  return undefined;
}

/**
 * A select or combobox: a variant value that means open (State=Opened, isOpen=True) and a nested list, menu or dropdown
 * instance as the popup, in a set named as a select, combobox, dropdown, picker or autocomplete (or one holding a list).
 */
function comboStructure(node: FigmaNode | undefined, name: string, nodes: Map<string, FigmaNode>): string | undefined {
  const defs = Object.entries(node?.componentPropertyDefinitions ?? {}) as [string, { type?: string; variantOptions?: string[] }][];
  const axis = defs.find(([k, d]) => d.type === 'VARIANT' && (d.variantOptions?.some((o) => /^(is[ _-]?)?(open|opened|expanded)$/i.test(o.trim())) || (/open|expand/i.test(k) && d.variantOptions?.every((o) => /^(true|false)$/i.test(o)))))?.[0];
  if (!axis || !node?.children?.length || /^[_.]|base$/i.test(name.trim()) || /accordion|collapsible|dialog|modal|drawer/i.test(name)) return undefined;
  let popup: string | undefined;
  const walk = (n: FigmaNode) => {
    if (popup) return;
    if (n.type === 'INSTANCE') {
      const main = n.componentId ? nodes.get(n.componentId) : undefined;
      const label = `${n.name} ${main?.name ?? ''}`;
      if (/menu|list|dropdown|popover|option/i.test(label) && !/icon|trigger|button|field|input|header|label|footer/i.test(label)) popup = n.name;
      return;
    }
    n.children?.forEach(walk);
  };
  node.children.forEach(walk);
  if (!popup || !/select|combo ?box|dropdown|picker|autocomplete/i.test(name)) return undefined;
  return `${axis.replace(/#[\d:]+$/, '')} opens the "${popup}" popup`;
}

/**
 * The variant axis holding a checked state: named for it (Checked=True/False), or valued Checked/Unchecked under any
 * name (Carbon's Selection=Unchecked/Checked/Indeterminate). A third value is allowed only for the mixed state.
 */
function checkedAxis(node?: FigmaNode): string | undefined {
  const defs = Object.entries(node?.componentPropertyDefinitions ?? {}) as [string, { type?: string; variantOptions?: string[] }][];
  return defs.find(([k, d]) => {
    const o = d.variantOptions ?? [];
    if (d.type !== 'VARIANT' || !o.some((x) => /^(true|checked|on)$/i.test(x)) || !o.some((x) => /^(false|unchecked|off)$/i.test(x))) return false;
    const named = /check/i.test(k) || (o.some((x) => /^checked$/i.test(x)) && o.some((x) => /^unchecked$/i.test(x)));
    return named && (o.length === 2 || (o.length === 3 && o.some((x) => /^(indeterminate|intermediate|mixed|partial)$/i.test(x))));
  })?.[0];
}

function propose(sets: DiscoveredSet[], nodes: Map<string, FigmaNode>, overrides: Overrides): Proposal[] {
  const out: Proposal[] = [];
  const claimed = new Set<string>();
  const byPage = new Map<string, DiscoveredSet[]>();
  for (const s of sets) byPage.set(s.page, [...(byPage.get(s.page) ?? []), s]);
  const layerNames = (id: string) => {
    const names = new Set<string>();
    const walk = (n: FigmaNode) => { names.add(n.name); if (n.type !== 'INSTANCE') n.children?.forEach(walk); };
    nodes.get(id)?.children?.forEach(walk);
    return names;
  };
  const props = (id: string) => Object.keys(nodes.get(id)?.componentPropertyDefinitions ?? {}).map((k) => k.replace(/#[\d:]+$/, ''));

  for (const [page, list] of byPage) {
    // Checkbox archetype: Control + Field (+ Group) with a box and a mark layer.
    const groups = new Map<string, Record<string, DiscoveredSet>>();
    for (const s of list) {
      const { base, suffix } = baseName(s.name);
      if (suffix) groups.set(base, { ...(groups.get(base) ?? {}), [suffix.toLowerCase()]: s });
    }
    for (const [base, g] of groups) {
      if (/checkbox/i.test(base) && g.control && g.field && layerNames(g.control.id).has('_box') && layerNames(g.control.id).has('_mark')) {
        const sets: Record<string, string> = { control: g.control.id, field: g.field.id };
        if (g.group) sets.group = g.group.id;
        Object.values(sets).forEach((id) => claimed.add(id));
        out.push({ name: pascalName(base), template: 'checkbox', sets, page, docFrames: [], confidence: 0.9, reason: 'Checkbox control, field and group sets with _box/_mark layers: checkbox archetype.' });
      }
    }
    // Radio archetype: a control with a selected axis, plus optional field and group sets. Each stays its own component.
    const radioOf = new Map<string, Proposal['template']>();
    for (const [base, g] of groups) {
      if (!/radio/i.test(base) || !g.control || !hasOnOffAxis(nodes.get(g.control.id))) continue;
      radioOf.set(g.control.id, 'radio');
      if (g.field) radioOf.set(g.field.id, 'radio-field');
      if (g.group) radioOf.set(g.group.id, 'radio-group');
    }
    for (const s of list) {
      if (claimed.has(s.id)) continue;
      const names = layerNames(s.id);
      const p = props(s.id);
      let template: Proposal['template'] = 'generic';
      let reason = 'No archetype template matches; generic template renders the Figma layers (visuals only, behaviour not specified).';
      let confidence = 0.8;
      const radioTemplate = radioOf.get(s.id);
      if (radioTemplate) {
        template = radioTemplate;
        reason = radioTemplate === 'radio' ? 'Radio control with a selected axis: radio archetype (native radio, WAI-ARIA radio group).' : radioTemplate === 'radio-field' ? 'Radio field: the row with the radio becomes its <label>.' : 'Radio group: role="radiogroup" with a shared name and value.';
        confidence = 0.85;
      } else if (comboStructure(nodes.get(s.id), s.name, nodes)) {
        template = 'combobox';
        reason = `${comboStructure(nodes.get(s.id), s.name, nodes)}: select-only combobox archetype (WAI-ARIA combobox), recognised from structure.`;
        confidence = 0.75;
      } else if (/^button$/i.test(s.name) && p.includes('Variant') && p.some((x) => /^state$/i.test(x))) {
        template = 'action';
        reason = 'Named Button with Variant and State axes: action archetype (WAI-ARIA button).';
        confidence = 0.9;
      } else if (/accordion/i.test(s.name) && names.has('_header') && names.has('_panel')) {
        template = 'accordion';
        reason = 'Accordion item with _header and _panel layers: disclosure archetype (WAI-ARIA accordion).';
        confidence = 0.9;
      } else if (/^(dialog|modal|drawer|alert ?dialog)$/i.test(s.name.replace(/\s+/g, ' ').trim())) {
        template = 'dialog';
        reason = 'Dialog or modal: dialog archetype (native <dialog>, WAI-ARIA dialog pattern).';
        confidence = 0.85;
      } else if (/input|text ?field|text ?box/i.test(s.name) && p.some((x) => /placeholder/i.test(x))) {
        template = 'input';
        reason = 'Text input with a Placeholder property: input archetype (native <input> with label and description).';
        confidence = 0.85;
      } else if (/switch|toggle(?!tip)/i.test(s.name) && hasOnOffAxis(nodes.get(s.id))) {
        template = 'switch';
        reason = 'Switch or toggle with an on/off variant axis: switch archetype (WAI-ARIA switch).';
        confidence = 0.85;
      } else if (disclosureStructure(nodes.get(s.id))) {
        template = 'disclosure';
        reason = `${disclosureStructure(nodes.get(s.id))} axis with a header and a panel shown only when expanded: disclosure archetype (WAI-ARIA disclosure), recognised from structure.`;
        confidence = 0.8;
      } else if (checkedAxis(nodes.get(s.id)) && /radio/i.test(s.name) && !/group/i.test(s.name) && !/^[_.]|base$/i.test(s.name.trim())) {
        template = 'radio-single';
        reason = `${checkedAxis(nodes.get(s.id))} axis on a set named as a radio: radio archetype (WAI-ARIA radio), selected by its group.`;
        confidence = 0.75;
      } else if (checkedAxis(nodes.get(s.id)) && !/radio|switch|toggle/i.test(s.name) && !/^[_.]|base$/i.test(s.name.trim())) {
        template = 'checkbox-single';
        reason = `${checkedAxis(nodes.get(s.id))} axis: checkbox archetype (WAI-ARIA checkbox), recognised from the property.`;
        confidence = 0.75;
      } else if (/\bbutton\b|button$/i.test(s.name.replace(/([a-z])([A-Z])/g, '$1 $2')) && !/group|bar/i.test(s.name) && !/^[_.]|base$/i.test(s.name.trim())) {
        template = 'button';
        reason = 'Named as a button, with no checked or expanded axis: button archetype (native <button>, WAI-ARIA button). Figma has no structural marker for a button, so the name is the evidence; override with an archetype decision if wrong.';
        confidence = 0.7;
      } else if (/\blink\b|link$/i.test(s.name.replace(/([a-z])([A-Z])/g, '$1 $2')) && !/group|list/i.test(s.name) && !/^[_.]|base$/i.test(s.name.trim())) {
        template = 'link';
        reason = 'Named as a link: link archetype (native <a>, pass href). The name is the evidence; override with an archetype decision if wrong.';
        confidence = 0.7;
      } else if (/button|accordion|checkbox|radio|switch|tab|dialog|modal|menu|select|dropdown|input|slider/i.test(s.name)) {
        confidence = 0.6;
        reason += ' The name suggests an interactive component, so behaviour must be specified before production use.';
      }
      // Specialised templates name the whole component (an "AccordionItem" set builds Accordion + AccordionItem).
      const name = template === 'accordion' ? pascalName(s.name.replace(/\s*item$/i, '')) : pascalName(s.name);
      out.push({ name, template, sets: template === 'accordion' ? { item: s.id } : { main: s.id }, page, docFrames: [], confidence, reason });
    }
  }

  // Overrides and unique names.
  const final: Proposal[] = [];
  const used = new Set<string>();
  for (const p of out) {
    const firstSet = sets.find((s) => s.id === Object.values(p.sets)[0]);
    const o = overrides.sets?.[p.name] ?? (firstSet ? overrides.sets?.[firstSet.name] ?? overrides.sets?.[firstSet.id] : undefined);
    if (o?.exclude) continue;
    const name = o?.name ?? p.name;
    let unique = name;
    for (let i = 2; used.has(unique); i++) unique = `${name}${i}`;
    used.add(unique);
    final.push({ ...p, name: unique, ...(o?.template ? { template: o.template, reason: `${p.reason} Template overridden to ${o.template}.` } : {}) });
  }
  return final;
}

/** `version`: a Figma version id to read instead of the latest (reproducible runs). */
export async function discover(client: FigmaReader, fileKey: string, overrides: Overrides = {}, log: (m: string) => void = () => {}, version?: string): Promise<Discovery> {
  const file: FileResponse = await client.file(fileKey, 2, version);
  const allSets: NonNullable<FileResponse['componentSets']> = { ...(file.componentSets ?? {}) };
  const pages = (file.document.children ?? []).filter((p) => p.type === 'CANVAS');

  // Where each set lives. Top-level sets are visible at depth 2; nested ones need their ancestors.
  const located = new Map<string, { page: string; path: string[] }>();
  for (const page of pages) for (const c of page.children ?? []) if (c.type === 'COMPONENT_SET') located.set(c.id, { page: page.name, path: [] });
  const nestedIds = Object.keys(allSets).filter((id) => !located.has(id));
  const fullNodes = new Map<string, FigmaNode>();
  if (nestedIds.length) {
    const res = await client.fileWithIds(fileKey, nestedIds, file.version);
    const walk = (n: FigmaNode, page: string, path: string[]) => {
      if (n.type === 'COMPONENT_SET' && allSets[n.id]) {
        located.set(n.id, { page, path });
        fullNodes.set(n.id, n);
        return;
      }
      for (const c of n.children ?? []) walk(c, n.type === 'CANVAS' ? n.name : page, n.type === 'CANVAS' || n.type === 'DOCUMENT' ? path : [...path, n.name]);
    };
    walk(res.document, '', []);
  }

  // Sets inside frames (a page frame "Checkbox" holding the sets next to "_Introduction" docs frames) are not in
  // the depth-2 file or its set map. Read the other top-level frames a few levels deeper to find them.
  const skipped = (p: FigmaNode) => SKIP_PAGE.test(p.name) || Boolean(overrides.skipPages?.some((x) => looseKey(x) === looseKey(p.name)));
  const containers = pages
    .filter((p) => !skipped(p))
    .flatMap((p) => (p.children ?? []).filter((c) => (c.type === 'FRAME' || c.type === 'SECTION' || c.type === 'GROUP') && !/^_/.test(c.name) && !DOC_NAME.test(c.name)).map((c) => ({ page: p.name, node: c })));
  // Breadth-first, a few levels per request: a container whose children were cut off by the depth limit is read
  // again in the next round (Blade nests its sets six levels inside the page frame).
  let queue = containers;
  let looked = 0;
  for (let round = 0; round < 4 && queue.length; round++) {
    const next: typeof containers = [];
    for (let i = 0; i < queue.length; i += 25) {
      const batch = queue.slice(i, i + 25);
      looked += batch.length;
      const res = await client.nodes(fileKey, batch.map((c) => c.node.id), file.version, 4);
      for (const c of batch) {
        const root = res.nodes[c.node.id]?.document;
        const walk = (n: FigmaNode, path: string[], depth: number) => {
          if (n.type === 'COMPONENT_SET') {
            if (!located.has(n.id)) located.set(n.id, { page: c.page, path });
            if (!allSets[n.id]) allSets[n.id] = { name: n.name } as NonNullable<FileResponse['componentSets']>[string];
            return;
          }
          if (n.type === 'INSTANCE' || n.type === 'COMPONENT' || n.type === 'TEXT') return;
          // At the depth limit Figma returns containers with an empty child list: read those again next round.
          if (!n.children?.length) {
            if (depth >= 4 && (n.type === 'FRAME' || n.type === 'SECTION' || n.type === 'GROUP')) next.push({ page: c.page, node: n });
            return;
          }
          for (const k of n.children) walk(k, [...path, n.name], depth + 1);
        };
        if (root) walk(root, [], 0);
      }
    }
    queue = next;
  }
  if (looked) log(`Discovery: looked inside ${looked} frame(s) for nested component sets`);

  const pageInfo = pages.map((p) => {
    const setsOnPage = [...located.values()].filter((l) => l.page === p.name).length;
    const { kind, reason } = classifyPage(p, setsOnPage, overrides);
    const kids = p.children ?? [];
    return { name: p.name, kind, reason, sets: setsOnPage, frames: kids.filter((c) => c.type !== 'COMPONENT_SET' && c.type !== 'COMPONENT').length, standaloneComponents: kids.filter((c) => c.type === 'COMPONENT').length };
  });
  const activePages = new Set(pageInfo.filter((p) => p.kind === 'components').map((p) => p.name));

  const kept = (name: string, id: string) => !RETIRED_SET.test(name) || Boolean(overrides.sets?.[name] ?? overrides.sets?.[id]);
  const located2 = Object.entries(allSets)
    .map(([id, s]) => ({ id, name: s.name, ...(s.key ? { key: s.key } : {}), page: located.get(id)?.page ?? '', path: located.get(id)?.path ?? [] }))
    .filter((s) => activePages.has(s.page));
  const retired = located2.filter((s) => !kept(s.name, s.id));
  if (retired.length) log(`Discovery: left out ${retired.length} retired set(s) (deprecated, do-not-use or old): ${retired.slice(0, 5).map((s) => s.name).join(', ')}${retired.length > 5 ? ', …' : ''}`);
  const sets: DiscoveredSet[] = located2.filter((s) => kept(s.name, s.id));

  // Frame candidates on component pages, read two levels deep for a content profile.
  const candidates = pages
    .filter((p) => activePages.has(p.name))
    .flatMap((p) => (p.children ?? []).filter((c) => c.type !== 'COMPONENT_SET' && c.type !== 'COMPONENT').map((c) => ({ page: p.name, node: c })));
  const unclear = candidates.filter((c) => c.node.type === 'FRAME' || c.node.type === 'SECTION').filter((c) => !DOC_NAME.test(c.node.name) && !EXAMPLE_NAME.test(c.node.name));
  const details = new Map<string, FigmaNode>();
  for (let i = 0; i < unclear.length; i += 25) {
    const res = await client.nodes(fileKey, unclear.slice(i, i + 25).map((c) => c.node.id), file.version, 3);
    for (const [id, e] of Object.entries(res.nodes)) if (e) details.set(id, e.document);
  }
  const frames: DiscoveredFrame[] = candidates.map(({ page, node }) => {
    const forced = overrides.frames?.[node.id];
    const c = forced ? { kind: forced, confidence: 1, reason: 'Set by overrides.' } : classifyFrame(node, details.get(node.id));
    return { id: node.id, name: node.name, page, ...c };
  });

  // Set content (for template matching): top-level sets via the nodes endpoint.
  const topIds = sets.map((s) => s.id).filter((id) => !fullNodes.has(id));
  for (let i = 0; i < topIds.length; i += 25) {
    const res = await client.nodes(fileKey, topIds.slice(i, i + 25), file.version);
    for (const [id, e] of Object.entries(res.nodes)) if (e) fullNodes.set(id, e.document);
  }

  // Dependencies: local sets that the found components place as instances but that live where discovery does not look
  // (internal pages, "_" frames). Without them those layers render as empty boxes (Blade's focus rings and icon sizes).
  let added = 0;
  for (let round = 0; round < 3; round++) {
    const known = new Set(sets.flatMap((s) => (fullNodes.get(s.id)?.children ?? []).map((v) => v.id)));
    const wanted = new Map<string, FigmaNode>();
    const walk = (n: FigmaNode) => { if (n.type === 'INSTANCE' && n.componentId && !known.has(n.componentId) && !wanted.has(n.componentId)) wanted.set(n.componentId, n); n.children?.forEach(walk); };
    for (const s of sets) fullNodes.get(s.id)?.children?.forEach(walk);
    if (!wanted.size) break;
    const setIds = new Set<string>();
    const ids = [...wanted.keys()];
    for (let i = 0; i < ids.length; i += 50) {
      const res = await client.nodes(fileKey, ids.slice(i, i + 50), file.version, 1);
      for (const [id, e] of Object.entries(res.nodes)) {
        const c = e?.components?.[id] as { name: string; componentSetId?: string; remote?: boolean } | undefined;
        if (!e || !c || c.remote) continue;
        if (c.componentSetId) { if (!sets.some((s) => s.id === c.componentSetId)) setIds.add(c.componentSetId); continue; }
        // A standalone component (no variants) that is not an icon: icons are exported as SVG, not generated.
        const names = Object.fromEntries(Object.entries(e.components ?? {}).map(([k, v]) => [k, v.name]));
        if (e.document.type === 'COMPONENT' && e.document.children?.length && !isIconNode(wanted.get(id)!, names)) setIds.add(id);
      }
    }
    if (!setIds.size) break;
    const list = [...setIds];
    for (let i = 0; i < list.length; i += 25) {
      const res = await client.nodes(fileKey, list.slice(i, i + 25), file.version);
      for (const [id, e] of Object.entries(res.nodes)) {
        const doc = e ? asComponentSet(e.document) : undefined;
        if (!doc || doc.type !== 'COMPONENT_SET' || !doc.children?.some((v) => v.type === 'COMPONENT')) continue;
        fullNodes.set(id, doc);
        sets.push({ id, name: doc.name, page: located.get(id)?.page || 'Dependencies', path: located.get(id)?.path ?? [] });
        added++;
      }
    }
  }
  if (added) log(`Discovery: added ${added} set(s) that other components use but that live outside the component pages`);

  const proposals = propose(sets, fullNodes, overrides).map((p) => ({
    ...p,
    docFrames: frames.filter((f) => f.page === p.page && f.kind === 'documentation').map((f) => f.id),
  }));

  const review: Discovery['review'] = [
    ...frames.filter((f) => f.confidence < REVIEW_THRESHOLD).map((f) => ({ item: `Frame "${f.name}" (${f.id}) on ${f.page}`, question: 'Is this documentation, an example, or something else?', current: `${f.kind} (${f.reason})` })),
    ...proposals.filter((p) => p.confidence < REVIEW_THRESHOLD).map((p) => ({ item: `Component ${p.name} (${p.page})`, question: 'Which archetype is this, and what should it do (keyboard, focus, ARIA)?', current: `${p.template}: ${p.reason}` })),
  ];
  log(`Discovery: ${sets.length} component sets on ${activePages.size} pages, ${frames.length} frames, ${review.length} item(s) to review`);
  return { fileKey, fileName: file.name, version: file.version, pages: pageInfo, sets, frames, proposals, review };
}

/** Engine targets for the IR, built from discovery instead of hand-written config. */
export function targetsFromDiscovery(d: Discovery): ComponentTarget[] {
  return d.sets.map((s) => {
    const p = d.proposals.find((x) => Object.values(x.sets).includes(s.id));
    return {
      id: `auto.${s.id}`,
      archetype: p?.template === 'action' ? 'action' : p?.template === 'checkbox' || p?.template === 'checkbox-single' ? 'selection.binary' : p?.template === 'radio-single' ? 'radio' : p?.template === 'disclosure' ? 'disclosure' : p?.template === 'button' ? 'action' : p?.template === 'link' ? 'generic' : p?.template === 'accordion' ? 'disclosure' : p?.template === 'switch' ? 'switch' : p?.template?.startsWith('radio') ? 'radio' : p?.template === 'input' ? 'input' : p?.template === 'dialog' ? 'dialog' : 'generic',
      figma: { page: s.page, componentSet: { id: s.id, name: s.name }, docFrames: p?.docFrames ?? [] },
    };
  });
}

export function discoveryMarkdown(d: Discovery): string {
  const lines = [
    `# Discovery: ${d.fileName}`,
    '',
    `File \`${d.fileKey}\`, version ${d.version}. ${d.sets.length} component sets, ${d.proposals.length} components proposed, ${d.review.length} item(s) to review.`,
    '',
    '## Pages',
    '',
    '| Page | Kind | Sets | Why |',
    '| --- | --- | --- | --- |',
    ...d.pages.map((p) => `| ${p.name} | ${p.kind} | ${p.sets} | ${p.reason} |`),
    '',
    '## Proposed components',
    '',
    '| Component | Template | Figma sets | Confidence | Why |',
    '| --- | --- | --- | --- | --- |',
    ...d.proposals.map((p) => `| ${p.name} | ${p.template} | ${Object.entries(p.sets).map(([r, id]) => `${d.sets.find((s) => s.id === id)?.name} (${r})`).join(', ')} | ${p.confidence} | ${p.reason} |`),
    '',
    '## Frames',
    '',
    '| Page | Frame | Kind | Confidence | Why |',
    '| --- | --- | --- | --- | --- |',
    ...d.frames.map((f) => `| ${f.page} | ${f.name} | ${f.kind} | ${f.confidence} | ${f.reason} |`),
    '',
    '## Needs a person',
    '',
    ...(d.review.length ? d.review.map((r) => `- **${r.item}**: ${r.question} Currently: ${r.current}`) : ['Nothing.']),
    '',
    'Answer by adding `overrides` to the `generate` section of `ds-sync.config.json`.',
    '',
  ];
  return lines.join('\n');
}
