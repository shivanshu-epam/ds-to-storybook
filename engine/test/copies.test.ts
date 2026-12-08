// Repeated nested instances (list items, menu items, steps) as Ant Design's Figma library places them:
// - Menu: the default variant (Mode=Horizontal) has one item, Mode=Inline has three. Every copy a variant has must render.
// - Dropdown Menu: hidden copies between shown ones, and a copy after the divider (the submenu item).
// The check numbers copies the same way the component renders them (data-copy), so it can tell which one differs.
import { describe, expect, it } from 'vitest';

import { buildCheck, renderedRoles } from '../src/check/manifest.ts';
import { compareVariant, type MeasuredLayer } from '../src/check/compare.ts';
import { MEASURE } from '../src/check/style.ts';
import type { FigmaNode } from '../src/figma/types.ts';
import { genericTemplate, instanceRef, type GenericCore, type RegistryEntry } from '../src/generate/templates/generic.ts';
import { loadTokens, TokenResolver } from '../src/generate/tokens.ts';
import { wcGeneric } from '../src/generate/wc/components.ts';
import { buildComponentSet } from '../src/ir/build.ts';

const resolver = new TokenResolver(loadTokens({ variables: {} }));
const at = (x: number, y: number, w: number, h: number) => ({ x, y, width: w, height: h });
const build = (node: FigmaNode) => buildComponentSet({ target: { id: node.id, archetype: 'generic', figma: { page: 'p', componentSet: { id: node.id, name: node.name } } }, set: node, docFrames: [], componentNames: {}, resolve: () => undefined });
const ctx = (main: ReturnType<typeof build>) => ({ fileKey: 'F', version: '1', sets: { main }, resolver, icons: new Map() });
const file = (r: ReturnType<typeof genericTemplate>, re: RegExp) => r.files.find((f) => re.test(f.path))!.content;

// The nested item component.
const itemNode: FigmaNode = {
  id: 'I:1', name: 'Item', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { State: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default'] } },
  children: [{ id: 'I:2', name: 'State=Default', type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: at(0, 0, 120, 32), children: [{ id: 'I:2t', name: 'label', type: 'TEXT', characters: 'Item', absoluteBoundingBox: at(0, 0, 60, 22) }] }],
} as FigmaNode;
const reg = new Map<string, RegistryEntry>([['I:2', { component: 'Item', importPath: '../Item/Item', kind: 'generic', set: build(itemNode) }]]);
const lookup = (x: string) => reg.get(x);
const instance = (part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? reg.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; };
const item = (id: string, y: number, extra: Partial<FigmaNode> = {}): FigmaNode => ({ id, name: 'Item', type: 'INSTANCE', componentId: 'I:2', absoluteBoundingBox: at(0, y, 120, 32), children: [], ...extra } as FigmaNode);

describe('Repeated items: a variant with more copies than the default one', () => {
  const node: FigmaNode = {
    id: 'M:1', name: 'Menu', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { Mode: { type: 'VARIANT', defaultValue: 'Horizontal', variantOptions: ['Horizontal', 'Inline'] } },
    children: [
      { id: 'M:2', name: 'Mode=Horizontal', type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: at(0, 0, 120, 32), children: [item('M:2a', 0)] },
      { id: 'M:3', name: 'Mode=Inline', type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: at(0, 0, 120, 96), children: [item('M:3a', 0), item('M:3b', 32), item('M:3c', 64)] },
    ],
  } as FigmaNode;
  const set = build(node);
  const r = genericTemplate(ctx(set), 'Menu', { title: 'Menu', instance, lookup });
  const tsx = file(r, /Menu\.tsx$/);
  const css = file(r, /Menu\.module\.css$/);

  it('renders every copy the fullest variant has, each marked with data-copy', () => {
    // (Items a consumer passes render through Children.map; Figma's copies are the fallback.)
    expect(tsx).toContain('data-copy="1"');
    expect(tsx).toContain('data-copy="2"');
    expect(tsx).not.toContain('data-copy="3"');
  });

  it('hides the copies a variant does not have', () => {
    const roles = (r.core as GenericCore).layers.find((l) => l.role === 'item')!.copyRoles!;
    expect(roles).toEqual(['itemCopy1', 'itemCopy2']);
    expect(tsx).toContain('${styles.item} ${styles.itemCopy1}');
    // Shown in Mode=Inline, not in Mode=Horizontal.
    expect(css).toMatch(/data-mode="horizontal"[^{]*\.itemCopy1[^{]*\{[^}]*display: none/);
  });

  it('gives the Web Component copies the same classes', () => {
    const wc = wcGeneric(ctx(set) as never, 'Menu', r.core as GenericCore, { prefix: 'ds', packageName: 'p' }, instance as never, (c) => `ds-${c.toLowerCase()}`).files.find((f) => f.path.endsWith('.ts') && !f.path.endsWith('.stories.ts'))!.content;
    expect(wc).toContain('class="item itemCopy2" part="item" data-copy="2"');
  });

  it('numbers the copies in the check as the component renders them', () => {
    const c = buildCheck(set, (r.core as GenericCore).layers, { rendered: renderedRoles(tsx), nested: new Set(['item']), axes: ['Mode'] });
    const inline = c.variants.find((v) => v.values.Mode === 'Inline')!;
    expect(inline.layers.filter((l) => l.role === 'item').map((l) => l.copy)).toEqual([0, 1, 2]);
  });
});

describe('Repeated items: hidden copies, and a copy after another layer', () => {
  const divider: FigmaNode = { id: 'D:1', name: 'Divider', type: 'RECTANGLE', absoluteBoundingBox: at(0, 64, 120, 8) } as FigmaNode;
  const node: FigmaNode = {
    id: 'P:1', name: 'Dropdown', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Large'] }, 'Submenu#1:0': { type: 'BOOLEAN', defaultValue: true } },
    children: ['Default', 'Large'].map((size, i) => ({
      id: `P:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: at(0, 0, 120, 104),
      children: [
        item(`P:${i + 2}a`, 0),
        item(`P:${i + 2}h`, 32, { visible: false }),
        item(`P:${i + 2}b`, 32),
        { ...divider, id: `P:${i + 2}d` },
        item(`P:${i + 2}s`, 72, { componentPropertyReferences: { visible: 'Submenu#1:0' } }),
      ],
    })),
  } as FigmaNode;
  const set = build(node);
  const r = genericTemplate(ctx(set), 'Dropdown', { title: 'Dropdown', instance, lookup });
  const tsx = file(r, /Dropdown\.tsx$/);
  const css = file(r, /Dropdown\.module\.css$/);

  it('does not render a copy hidden for good', () => {
    expect(tsx).toContain('data-copy="2"');
    expect(tsx).not.toContain('data-copy="3"');
  });

  it('puts the copy after the divider where Figma has it (CSS order)', () => {
    const copy2 = (r.core as GenericCore).layers.find((l) => l.role === 'item')!.copyRoles![1]!;
    const orderOf = (role: string) => Number(new RegExp(`\\.${role} \\{[^}]*order: (\\d+)`).exec(css)?.[1]);
    expect(orderOf(copy2)).toBeGreaterThan(orderOf('divider'));
    expect(orderOf('divider')).toBeGreaterThan(orderOf('item'));
  });

  it('matches copies by data-copy, so a missing copy does not shift the others', () => {
    const c = buildCheck(set, (r.core as GenericCore).layers, { rendered: renderedRoles(tsx), nested: new Set(['item']), axes: ['Size'] });
    const v = c.variants[0]!;
    expect(v.layers.filter((l) => l.role === 'item').map((l) => [l.copy, l.box[1]])).toEqual([[0, 0], [1, 32], [2, 72]]);
    const m = (role: string, y: number, copy?: number): MeasuredLayer => ({ role, visible: true, box: [0, y, 120, role === 'divider' ? 8 : 32], styles: {}, ...(copy !== undefined ? { copy } : {}) });
    // Copy 1 is not rendered in this story; copy 2 still matches copy 2.
    const got = { nodeId: v.nodeId, layers: [{ role: 'root', visible: true, box: [0, 0, 120, 104] as [number, number, number, number], styles: {} }, m('item', 0), m('divider', 64), m('item', 72, 2)] };
    const { differences } = compareVariant(v, got);
    expect(differences.filter((d) => d.role === 'item' && d.copy === 2)).toEqual([]);
    expect(differences.some((d) => d.role === 'item' && d.copy === 1 && d.property === 'present')).toBe(true);
  });
});

describe('Negative spacing: items Figma overlaps', () => {
  const node: FigmaNode = {
    id: 'A:1', name: 'Avatar Group', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Custom'] } },
    children: [['Default', 4], ['Custom', -12]].map(([size, gap], i) => ({
      id: `A:${i + 2}`, name: `Size=${size}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: gap, absoluteBoundingBox: at(0, 0, 100, 32),
      children: [0, 1, 2].map((k) => ({ id: `A:${i + 2}${k}`, name: `dot${k}`, type: 'RECTANGLE', absoluteBoundingBox: at(k * (32 + (gap as number)), 0, 32, 32) })),
    })),
  } as FigmaNode;
  const set = build(node);
  const r = genericTemplate(ctx(set), 'AvatarGroup', { title: 'AvatarGroup', instance: () => undefined });
  const css = file(r, /AvatarGroup\.module\.css$/);

  it('draws the overlap with gap 0 and a negative margin on each item after the first', () => {
    const custom = /data-size="custom"[^{]*\{([^}]*)\}/.exec(css)![1]!;
    expect(custom).toContain('gap: 0;');
    expect(custom).toContain('--ds-overlap-x: -12px;');
    expect(css).toMatch(/data-size="default"[^{]*\{[^}]*--ds-overlap-x: 0px/);
    expect(css).toContain('.root > * + * {\n  margin-left: var(--ds-overlap-x, 0px);');
  });

  it('checks the overlap by the items\' positions, not by a gap CSS cannot have', () => {
    const c = buildCheck(set, (r.core as GenericCore).layers, { rendered: renderedRoles(file(r, /AvatarGroup\.tsx$/)), nested: new Set(), axes: ['Size'] });
    const custom = c.variants.find((v) => v.values.Size === 'Custom')!;
    expect(custom.layers[0]!.styles['column-gap']).toBeUndefined();
    expect(custom.layers.find((l) => l.role === 'dot1')!.box[0]).toBe(20);
  });
});

describe('Size limits bound to a variable (Ant: a step description at most 140px wide)', async () => {
  const { numberVariables, fillBoundLimits } = await import('../src/ir/extract.ts');
  const meta = {
    variableCollections: { c: { defaultModeId: 'm1', modes: [{ modeId: 'm1' }, { modeId: 'm2' }] } },
    variables: {
      'v:size': { id: 'v:size', resolvedType: 'FLOAT', variableCollectionId: 'c', valuesByMode: { m1: { type: 'VARIABLE_ALIAS', id: 'v:base' }, m2: 200 } },
      'v:base': { id: 'v:base', resolvedType: 'FLOAT', variableCollectionId: 'c', valuesByMode: { m1: 140, m2: 160 } },
    },
  };
  it('reads the number at the default mode, following aliases', () => {
    expect(numberVariables(meta).get('v:size')).toBe(140);
  });
  it('fills in a bound limit the export left without a number, and keeps one it has', () => {
    const node = { id: 'n', name: 'text', type: 'TEXT', boundVariables: { maxWidth: { type: 'VARIABLE_ALIAS', id: 'v:size' }, minWidth: { type: 'VARIABLE_ALIAS', id: 'v:base' } }, minWidth: 100, children: [] } as unknown as FigmaNode;
    fillBoundLimits(node, numberVariables(meta));
    expect(node.maxWidth).toBe(140);
    expect(node.minWidth).toBe(100);
  });
});

describe('Strokes and shadows in the check', async () => {
  const { edgeOf } = await import('../src/check/manifest.ts');
  const { sameValue } = await import('../src/check/compare.ts');
  const { edgeCss, figmaValue, fixProperty } = await import('../src/check/fixes.ts');

  it('reads Figma\'s stroke per side, with its alignment, and keeps blurred shadows apart', () => {
    expect(edgeOf({ strokes: [{ value: '#D9D9D9' }], strokeWeight: { value: 1 }, strokeAlign: 'INSIDE' })).toEqual({ stroke: '1 1 1 1 #d9d9d9 inside' });
    expect(edgeOf({ strokes: [{ value: '#f0f0f0' }], strokeSides: { top: 0, right: 0, bottom: 1, left: 0 } }).stroke).toBe('0 0 1 0 #f0f0f0 inside');
    expect(edgeOf({ strokes: [], shadows: ['0px 6px 16px 0px #00000014', 'inset 0px -1px 0px 0px #f0f0f0'] })).toEqual({ stroke: '0 0 1 0 #f0f0f0 inside', shadow: '0 6 16 0 #00000014' });
    // Dashed strokes are drawn another way (repeating gradients): not compared as an edge.
    expect(edgeOf({ strokes: [{ value: '#d9d9d9' }], dashes: [4, 2] })).toEqual({});
  });

  it('compares the edge by widths and colour, whatever draws it', () => {
    expect(sameValue('stroke', '1 1 1 1 #d9d9d9 inside', '1 1 1 1 #d9d9d9')).toBe(true);
    expect(sameValue('stroke', '1 1 1 1 #d9d9d9 inside', '0 0 0 0 none')).toBe(false);
    expect(sameValue('stroke', '1 1 1 1 #d9d9d9 inside', '1 1 1 1 #1677ff')).toBe(false);
    // A fully transparent stroke draws nothing: no edge, or a transparent one, matches it; a visible one does not.
    expect(sameValue('stroke', '0 0 1 0 #ffffff00 inside', '0 0 0 0 none')).toBe(true);
    expect(sameValue('stroke', '0 0 1 0 #ffffff00 inside', '0 0 1 0 transparent')).toBe(true);
    expect(sameValue('stroke', '0 0 1 0 #ffffff00 inside', '0 0 1 0 #161616')).toBe(false);
    expect(sameValue('shadow', '0 6 16 0 #00000014', '0 6 16 0 #00000014')).toBe(true);
    expect(sameValue('shadow', '0 6 16 0 #00000014', 'none')).toBe(false);
  });

  it('fixes an edge or a shadow with one box-shadow that restates both', () => {
    expect(fixProperty('stroke')).toBe('box-shadow');
    expect(edgeCss('1 1 1 1 #d9d9d9 outside', '0 6 16 0 #00000014')).toBe('0 0 0 1px #d9d9d9, 0px 6px 16px 0px #00000014');
    expect(edgeCss('0 0 1 0 #f0f0f0 inside', undefined)).toBe('inset 0 -1px 0 0 #f0f0f0');
    const layer = { role: 'card', layer: 'card', copy: 0, type: 'FRAME', box: [0, 0, 10, 10], sizing: ['FIXED', 'FIXED'], parent: 'root', parentLayout: '', styles: { stroke: '1 1 1 1 #d9d9d9 inside' } } as never;
    expect(figmaValue(layer, 'box-shadow')).toBe('inset 0 0 0 1px #d9d9d9');
  });
});

describe('the in-browser edge reader', () => {
  // The script is a string injected into the page: run its helpers here, against computed styles as Chromium reports them.
  const script = MEASURE;
  const fn = (name: string) => script.slice(script.indexOf(`function ${name}(`), script.indexOf('\n  }\n', script.indexOf(`function ${name}(`)) + 4);
  const edge = new Function(`${fn('hex')}\n${fn('r2')}\n${fn('edge')}\nreturn edge;`)() as (cs: unknown) => { stroke: string; shadow: string };
  const cs = (o: Record<string, string>) => ({ boxShadow: o.boxShadow ?? 'none', getPropertyValue: (k: string) => o[k] ?? (k.endsWith('-style') ? 'none' : '0px') });

  it('reads an inset ring and a blurred shadow as Figma\'s stroke and shadow', () => {
    expect(edge(cs({ boxShadow: 'rgb(217, 217, 217) 0px 0px 0px 1px inset, rgba(0, 0, 0, 0.16) 0px 6px 16px 0px' }))).toEqual({ stroke: '1 1 1 1 #d9d9d9', shadow: '0 6 16 0 #00000029' });
  });

  it('reads borders, one-sided inset lines, and ignores transparent shadows', () => {
    expect(edge(cs({ 'border-top-style': 'solid', 'border-top-width': '2px', 'border-top-color': 'rgb(22, 119, 255)' })).stroke).toBe('2 0 0 0 #1677ff');
    expect(edge(cs({ boxShadow: 'rgb(0, 0, 0) 0px -1px 0px 0px inset' })).stroke).toBe('0 0 1 0 #000000');
    expect(edge(cs({ boxShadow: 'rgba(0, 0, 0, 0) 0px 0px 0px 0px' }))).toEqual({ stroke: '0 0 0 0 none', shadow: 'none' });
  });
});
