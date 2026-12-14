// ds-sync check: the manifest generate writes, the comparison with what the browser measures, findings and their
// classes, style fixes (from findings, and as CSS), the loop, and the accuracy account.
import { describe, expect, it } from 'vitest';

import { compareVariant, type MeasuredLayer } from '../src/check/compare.ts';
import { accuracy, accuracyMarkdown, figmaPalette, fromDifference, testFindings, visualFindings, type Finding, type StyleRun } from '../src/check/findings.ts';
import { deriveFixes, fixesCss } from '../src/check/fixes.ts';
import { checkLoop } from '../src/check/loop.ts';
import { buildCheck, type CheckManifest, type ComponentCheck, type ExpectedLayer, type ExpectedVariant } from '../src/check/manifest.ts';
import { boundaryRoles, MEASURE } from '../src/check/style.ts';
import { emptyDecisions, setActiveFixes, validateDecisions, activeFixes, type DecisionsFile, type StyleFix } from '../src/decisions/decisions.ts';
import type { FigmaNode } from '../src/figma/types.ts';
import { genericTemplate, type GenericCore } from '../src/generate/templates/generic.ts';
import { loadTokens, TokenResolver } from '../src/generate/tokens.ts';
import { wcGeneric } from '../src/generate/wc/components.ts';
import { buildComponentSet } from '../src/ir/build.ts';
import type { IRComponentSet, IRPart, IRStyle } from '../src/ir/types.ts';

const resolver = new TokenResolver(loadTokens({ variables: {} }));
const bb = (x: number, y: number, w: number, h: number) => ({ x, y, width: w, height: h });
const solid = (r: number, g: number, b: number) => [{ type: 'SOLID', color: { r, g, b, a: 1 } }];
const SIZES = { Small: [8, 24], Large: [16, 40] } as const;
const STATES = ['Enabled', 'Hover'];

// A tag: a padded auto-layout root with a label, and an icon box only the large size shows.
const variant = (size: keyof typeof SIZES, state: string, i: number): FigmaNode => {
  const [pad, h] = SIZES[size];
  const w = 2 * pad + 40 + (size === 'Large' ? 20 : 0);
  return {
    id: `T:${i + 2}`, name: `Size=${size}, State=${state}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', itemSpacing: 4,
    paddingLeft: pad, paddingRight: pad, paddingTop: 0, paddingBottom: 0, cornerRadius: 4, layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'FIXED',
    fills: solid(state === 'Hover' ? 0.9 : 1, 1, 1), absoluteBoundingBox: bb(0, 0, w, h),
    children: [
      { id: `T:${i + 2}i`, name: 'Box', type: 'RECTANGLE', visible: size === 'Large', layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED', fills: solid(0, 0, 1), absoluteBoundingBox: bb(pad, (h - 16) / 2, 16, 16) },
      { id: `T:${i + 2}t`, name: 'Label', type: 'TEXT', characters: 'Tag', componentPropertyReferences: { characters: 'Text#1:0' }, fills: solid(0.07, 0.07, 0.07), style: { fontFamily: 'Inter', fontSize: 14, fontWeight: 400, lineHeightPx: 22 }, absoluteBoundingBox: bb(size === 'Large' ? pad + 20 : pad, (h - 22) / 2, 40, 22) },
    ],
  } as FigmaNode;
};
const tagNode: FigmaNode = {
  id: 'T:1', name: 'Tag', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small', 'Large'] }, State: { type: 'VARIANT', defaultValue: 'Enabled', variantOptions: STATES }, 'Text#1:0': { type: 'TEXT', defaultValue: 'Tag' } },
  children: (['Small', 'Large'] as const).flatMap((s, a) => STATES.map((st, b) => variant(s, st, a * 2 + b))),
} as FigmaNode;
const set = buildComponentSet({ target: { id: 'T:1', archetype: 'generic', figma: { page: 'p', componentSet: { id: 'T:1', name: 'Tag' } } }, set: tagNode, docFrames: [], componentNames: {}, resolve: () => undefined });
const ctx = { fileKey: 'F', version: '1', sets: { main: set }, resolver, icons: new Map() };
const make = () => genericTemplate(ctx, 'Tag', { title: 'Tag', instance: () => undefined });
const core = make().core as GenericCore;
const check = core.check!;
const comp = { ...check, name: 'Tag', story: 'components-tag--figma-variants' };
const manifest: CheckManifest = { note: '', fileKey: 'F', version: '1', components: [comp], notChecked: [] };
const v = (name: string) => check.variants.find((x) => x.name === name)!;

/** What a browser would measure if the code matched Figma exactly. */
const exact = (ev: ExpectedVariant): MeasuredLayer[] => ev.layers.filter((l) => !(l.hidden && l.role !== 'root')).map((l) => ({
  role: l.role, visible: true, box: [...l.box] as [number, number, number, number],
  styles: Object.fromEntries(Object.entries(l.styles).map(([k, x]) => [k, k === 'border-radius' ? [x, x, x, x].map((y) => `${y}px`).join('|') : typeof x === 'number' && k !== 'opacity' && k !== 'font-weight' ? `${x}px` : k === 'background-color' || k === 'color' ? hexToRgb(String(x)) : k === 'font-family' ? `"${x}", sans-serif` : String(x)])),
}));
const hexToRgb = (h: string) => (h === 'transparent' ? 'rgba(0, 0, 0, 0)' : `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`);
const tweak = (ms: MeasuredLayer[], role: string, f: (m: MeasuredLayer) => void) => { const m = ms.find((x) => x.role === role)!; f(m); return ms; };

describe('check manifest (written by generate)', () => {
  it('has every variant, its root and each rendered layer, with Figma\'s box and values', () => {
    expect(check.set).toBe('Tag');
    expect(check.variants).toHaveLength(4);
    expect(check.axes).toEqual(expect.arrayContaining(['Size', 'State']));
    const large = v('Size=Large, State=Enabled');
    const root = large.layers[0]!;
    expect(root).toMatchObject({ role: 'root', layer: '', box: [0, 0, 92, 40], sizing: ['HUG', 'FIXED'] });
    expect(root.styles).toMatchObject({ 'padding-left': 16, 'padding-right': 16, 'column-gap': 4, 'border-radius': 4, 'background-color': '#ffffff', opacity: 1 });
    const label = large.layers.find((l) => l.layer === 'Label')!;
    expect(label).toMatchObject({ type: 'TEXT', parent: 'root', box: [36, 9, 40, 22] });
    expect(label.styles).toMatchObject({ 'font-family': 'Inter', 'font-size': 14, 'font-weight': 400, 'line-height': 22, color: '#121212' });
    expect(check.fonts).toEqual(['Inter']);
  });

  it('places each repeated copy where Figma has it, and marks rotated layers', () => {
    // Repeated instances share a layer path (and a role): five stars, the last one turned.
    const style = (x: number, extra: Partial<IRStyle> = {}): IRStyle => ({ x, y: 0, width: 16, height: 16, fills: [], strokes: [], sizingH: 'FIXED', sizingV: 'FIXED', ...extra } as IRStyle);
    const part = (x: number, extra: Partial<IRStyle> = {}): IRPart => ({ path: 'Star', parent: '', name: 'Star', type: 'INSTANCE', style: style(x, extra) });
    const stars = { name: 'Rate', variants: [{ nodeId: 'R:2', name: 'Default', values: {}, style: style(0, { width: 96, layoutMode: 'HORIZONTAL' }), parts: [part(0), part(20), part(40), part(60), part(80, { rotation: 45 })] }] } as unknown as IRComponentSet;
    const c = buildCheck(stars, [{ path: 'Star', role: 'star' }], { rendered: new Set(['star']), nested: new Set(['star']), axes: [] });
    const copies = c.variants[0]!.layers.filter((l) => l.role === 'star');
    expect(copies.map((l) => [l.copy, l.box[0]])).toEqual([[0, 0], [1, 20], [2, 40], [3, 60], [4, 80]]);
    expect(copies.map((l) => Boolean(l.rotated))).toEqual([false, false, false, false, true]);
  });

  it('measures a layer of the component\'s own inside a Figma shape (Blade: an icon in a boolean "Union")', () => {
    // icon-wrapper > Union (a boolean shape) > mainIcon (an icon instance), and a spinner the component nests. The Union
    // and the spinner both paint themselves (only their box is checked); only the spinner is another component, whose
    // data-layers the measurement leaves to it. Treating the Union as one too hid the icon ("not rendered").
    const style = (extra: Partial<IRStyle> = {}): IRStyle => ({ x: 0, y: 0, width: 16, height: 16, fills: [], strokes: [], sizingH: 'FIXED', sizingV: 'FIXED', ...extra } as IRStyle);
    const parts: IRPart[] = [
      { path: 'icon-wrapper', parent: '', name: 'icon-wrapper', type: 'FRAME', style: style({ layoutMode: 'VERTICAL' }) },
      { path: 'icon-wrapper/Union', parent: 'icon-wrapper', name: 'Union', type: 'BOOLEAN_OPERATION', style: style({ x: 1.33, y: 0.67, width: 13.33, height: 14.67 }) },
      { path: 'icon-wrapper/Union/mainIcon', parent: 'icon-wrapper/Union', name: 'mainIcon', type: 'INSTANCE', style: style({ x: -1.33, y: -0.67 }) },
      { path: 'spinner', parent: '', name: 'spinner', type: 'INSTANCE', style: style() },
    ];
    const set = { name: 'Button', variants: [{ nodeId: 'B:1', name: 'iconOnly=True', values: { iconOnly: 'True' }, style: style({ width: 32, layoutMode: 'HORIZONTAL' }), parts }] } as unknown as IRComponentSet;
    const roles = ['iconWrapper', 'union', 'mainIcon', 'spinner'];
    const c = buildCheck(set, parts.map((p, i) => ({ path: p.path, role: roles[i]! })), { rendered: new Set(roles), nested: new Set(['spinner']), axes: [] });
    expect(c.variants[0]!.layers.find((l) => l.role === 'mainIcon')).toMatchObject({ parent: 'union', nested: true });
    expect(c.variants[0]!.layers.find((l) => l.role === 'union')).toMatchObject({ nested: true });
    expect(boundaryRoles(c.variants).sort()).toEqual(['mainIcon', 'spinner']);
  });

  it('marks layers a variant hides', () => {
    expect(v('Size=Small, State=Enabled').layers.find((l) => l.layer === 'Box')).toMatchObject({ hidden: true });
    expect(v('Size=Large, State=Enabled').layers.find((l) => l.layer === 'Box')?.hidden).toBeUndefined();
  });
});

describe('comparing what the browser measured with Figma', () => {
  const ev = v('Size=Large, State=Enabled');

  it('finds nothing when the render matches, within a pixel and two colour steps', () => {
    const ms = tweak(exact(ev), 'label', (m) => { m.box[0] += 0.6; m.styles.color = 'rgb(19, 17, 18)'; });
    const r = compareVariant(ev, { nodeId: ev.nodeId, layers: ms });
    expect(r.differences).toEqual([]);
    expect(r.stats.layers).toBe(3);
    expect(r.stats.layersMatching).toBe(3);
    expect(r.stats.values).toBeGreaterThan(10);
  });

  it('measures a Figma shape without the stroke painted in its padding (DSAI: a 2px dotted divider drawn 4px)', () => {
    // The generator paints a thick dashed line's stroke in padding, and takes the room back with a negative margin.
    const painted = (pad: boolean) => tweak(exact(ev), 'box', (m) => { m.box[1] -= 1; m.box[3] += 2; if (pad) Object.assign(m.styles, { 'padding-top': '1px', 'padding-bottom': '1px' }); });
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: painted(true) }).differences).toEqual([]);
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: painted(false) }).differences.map((d) => `${d.role}.${d.property}`)).toEqual(['box.height']);
  });

  it('reports a value Figma states, with the value a fix would restate', () => {
    const ms = tweak(exact(ev), 'root', (m) => { m.styles['padding-left'] = '8px'; });
    const [d] = compareVariant(ev, { nodeId: ev.nodeId, layers: ms }).differences;
    expect(d).toMatchObject({ dimension: 'style', role: 'root', layer: '', property: 'padding-left', expected: '16px', actual: '8px', figma: 16 });
  });

  it('reports one cause once: layers that move with a wrong padding, or with a layer before them, are not reported too', () => {
    const ms = tweak(tweak(exact(ev), 'root', (m) => { m.styles['padding-left'] = '8px'; }), 'box', (m) => { m.box[0] -= 8; });
    tweak(ms, 'label', (m) => { m.box[0] -= 8; });
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: ms }).differences.map((d) => `${d.role}.${d.property}`)).toEqual(['root.padding-left']);
    // The box alone sits 8px left of where Figma has it; the label after it moves with it.
    const moved = tweak(tweak(exact(ev), 'box', (m) => { m.box[0] -= 8; }), 'label', (m) => { m.box[0] -= 8; });
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: moved }).differences.map((d) => `${d.role}.${d.property}`)).toEqual(['box.x']);
  });

  it('does not judge a text\'s width that follows its font; a missing font never explains a fixed size', () => {
    const ms = tweak(exact(ev), 'label', (m) => { m.box[2] += 6; m.font = 'Inter'; });
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: ms }, new Set(['inter'])).differences).toEqual([]);
    const fixedText: ExpectedVariant = { ...ev, layers: ev.layers.map((l) => (l.role === 'label' ? { ...l, sizing: ['FIXED', 'FIXED'] as [string, string] } : l)) };
    const [d] = compareVariant(fixedText, { nodeId: ev.nodeId, layers: ms }, new Set(['inter'])).differences;
    expect(d).toMatchObject({ property: 'width', figma: 40 });
    expect(d!.font).toBeUndefined();
    expect(fromDifference(d!, { component: 'Tag', set: 'Tag', variant: ev.name, nodeId: ev.nodeId, values: ev.values })).toMatchObject({ class: 'generator', fix: 'override' });
  });

  // A row: a nested button that hugs its (unseen) label, then a frame that fills what is left.
  const layer = (o: Partial<ExpectedLayer> & Pick<ExpectedLayer, 'role' | 'box'>): ExpectedLayer => ({ layer: o.role, copy: 0, type: 'FRAME', sizing: ['FIXED', 'FIXED'], parent: 'root', parentLayout: 'HORIZONTAL', styles: {}, ...o });
  const row: ExpectedVariant = { nodeId: 'R:1', name: 'Row', values: {}, layers: [
    layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 200, 40], parent: '', parentLayout: '' }),
    layer({ role: 'button', type: 'INSTANCE', nested: true, box: [0, 0, 74, 32], sizing: ['HUG', 'FIXED'] }),
    layer({ role: 'rest', box: [74, 0, 126, 32], sizing: ['FILL', 'FIXED'] }),
  ] };
  const measure = (ev2: ExpectedVariant, f: (ms: MeasuredLayer[]) => void = () => {}) => { const ms = ev2.layers.map((l) => ({ role: l.role, visible: true, box: [...l.box] as [number, number, number, number], styles: {} })); f(ms); return { nodeId: ev2.nodeId, layers: ms }; };

  it('puts a small size difference down to a missing font inside a nested component, and what fills beside it: open until a loadable font loads, not measured here for a platform font', () => {
    const got = measure(row, (ms) => { Object.assign(ms[1]!, { font: 'SF Pro Text', box: [0, 0, 72, 32] }); ms[2]!.box = [72, 0, 128, 32]; });
    const ds = compareVariant(row, got).differences;
    expect(ds.map((d) => `${d.role}.${d.property}:${d.font ?? ''}`).sort()).toEqual(['button.width:SF Pro Text', 'rest.width:SF Pro Text']);
    const as = (font: string) => ds.map((d) => { const f = fromDifference({ ...d, font }, { component: 'Row', set: 'Row', variant: 'Row', nodeId: 'R:1', values: {} }); return `${f.class}/${f.status}`; });
    // Apple's SF Pro cannot ship with a Storybook: not measured here. A published font can be loaded: open until it is.
    expect(as('SF Pro Text')).toEqual(['setup/unmeasured', 'setup/unmeasured']);
    expect(as('Lato')).toEqual(['setup/open', 'setup/open']);
    // Far off: not a font.
    const far = compareVariant(row, measure(row, (ms) => { Object.assign(ms[1]!, { font: 'SF Pro Text', box: [0, 0, 160, 32] }); ms[2]!.box = [160, 0, 40, 32]; })).differences;
    expect(far.filter((d) => d.font)).toEqual([]);
    expect(far.map((d) => `${d.role}.${d.property}`).sort()).toEqual(['button.width', 'rest.width']);
  });

  it('does not compare a rotated layer\'s box, a line\'s thickness, or the size of a root that fills', () => {
    const odd: ExpectedVariant = { nodeId: 'O:1', name: 'Odd', values: {}, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 200, 40], sizing: ['FILL', 'FIXED'], parent: '', parentLayout: '' }),
      layer({ role: 'turned', box: [10, 0, 50, 40], rotated: true }),
      layer({ role: 'line', type: 'VECTOR', nested: true, box: [60, 20, 100, 0], free: true }),
    ] };
    const got = measure(odd, (ms) => { ms[0]!.box = [0, 0, 640, 40]; ms[1]!.box = [3, -4, 64, 52]; ms[2]!.box = [60, 18.5, 100, 3]; });
    expect(compareVariant(odd, got).differences).toEqual([]);
  });

  it('places repeated copies in their own place, and children in their own copy of a repeated group', () => {
    const groups: ExpectedVariant = { nodeId: 'G:1', name: 'Groups', values: {}, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 100, 20], parent: '', parentLayout: '' }),
      layer({ role: 'group', box: [0, 0, 50, 20] }),
      layer({ role: 'dot', box: [5, 5, 10, 10], parent: 'group' }),
      layer({ role: 'group', copy: 1, box: [50, 0, 50, 20] }),
      layer({ role: 'dot', copy: 1, box: [55, 5, 10, 10], parent: 'group', parentCopy: 1 }),
    ] };
    expect(compareVariant(groups, measure(groups)).differences).toEqual([]);
    const off = compareVariant(groups, measure(groups, (ms) => { ms[4]!.box[0] += 6; })).differences;
    expect(off.map((d) => `${d.role}#${d.copy}.${d.property}`)).toEqual(['dot#1.x']);
  });

  it('does not offer a fix for spacing CSS cannot draw (a negative gap); does for a nested component Figma sizes', () => {
    const at = { component: 'Group', set: 'Group', variant: 'v', nodeId: 'G:1', values: {} };
    expect(fromDifference({ dimension: 'style', role: 'root', layer: '', copy: 0, type: 'COMPONENT', property: 'column-gap', expected: '-12px', actual: 'normal', figma: -12 }, at)).toMatchObject({ fix: 'none', status: 'open' });
    expect(fromDifference({ dimension: 'layout', role: 'image', layer: 'Image', copy: 0, type: 'INSTANCE', property: 'height', expected: '120px (fixed)', actual: '0px', figma: 120 }, at)).toMatchObject({ fix: 'override', status: 'open' });
  });

  it('reports a hug size only when the content inside has Figma\'s sizes', () => {
    const ms = tweak(exact(ev), 'root', (m) => { m.box[2] += 10; });
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: ms }).differences.map((d) => d.property)).toEqual(['width']);
    tweak(ms, 'box', (m) => { m.box[2] += 10; });
    // The box (fixed 16px) is 26px now: that is the finding, not the root that holds it.
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: ms }).differences.map((d) => `${d.role}.${d.property}`)).toEqual(['box.width']);
  });

  it('reports a layer Figma hides that the code shows, and one it shows that the code does not render', () => {
    const small = v('Size=Small, State=Enabled');
    const box = small.layers.find((l) => l.role === 'box')!;
    const shown = [...exact(small), { role: 'box', visible: true, box: box.box, styles: {} }];
    expect(compareVariant(small, { nodeId: small.nodeId, layers: shown }).differences[0]).toMatchObject({ dimension: 'structure', property: 'display', expected: 'hidden', figma: 'none' });
    const missing = exact(ev).filter((m) => m.role !== 'box');
    expect(compareVariant(ev, { nodeId: ev.nodeId, layers: missing }).differences[0]).toMatchObject({ dimension: 'structure', property: 'present', role: 'box' });
  });
});

/** Findings as the style check makes them, from a padding the code got wrong in the large size. */
const paddingFindings = (sizes = ['Large']): Finding[] => check.variants.filter((x) => sizes.some((s) => x.values.Size === s)).map((x) => fromDifference({ dimension: 'style', role: 'root', layer: '', copy: 0, type: 'COMPONENT', property: 'padding-left', expected: '16px', actual: '8px', figma: 16 }, { component: 'Tag', set: 'Tag', variant: x.name, nodeId: x.nodeId, values: x.values }));

describe('style fixes', () => {
  it('target the fewest variant properties that decide Figma\'s value: one fix per size, not per variant', () => {
    const { fixes } = deriveFixes(comp, paddingFindings(), new Set(), '2026-12-08');
    expect(fixes).toHaveLength(1);
    expect(fixes[0]).toMatchObject({ layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '16px', figma: 16, was: '8px', status: 'auto', date: '2026-12-08' });
    expect(fixes[0]!.findings).toHaveLength(2);
  });

  it('never reach a variant where Figma sizes the layer by its content', () => {
    const title = (active: string): ExpectedLayer => ({ role: 'title', layer: 'Title', copy: 0, type: 'INSTANCE', nested: true, box: [0, 0, active === 'False' ? 193 : 72, 40], sizing: [active === 'False' ? 'FIXED' : 'HUG', 'FIXED'], parent: 'root', parentLayout: 'HORIZONTAL', styles: {} });
    const vs = ['S', 'L'].flatMap((size) => ['False', 'True'].map((active): ExpectedVariant => ({ nodeId: `M:${size}${active}`, name: `Size=${size}, Active=${active}`, values: { Size: size, Active: active }, layers: [
      { role: 'root', layer: '', copy: 0, type: 'COMPONENT', box: [0, 0, 240, 40], sizing: ['FIXED', 'FIXED'], parent: '', parentLayout: '', styles: {} }, title(active)] })));
    const menu: ComponentCheck & { name: string } = { name: 'Menu', set: 'Menu', axes: ['Size', 'Active'], unreachable: {}, fonts: [], variants: vs };
    const found = vs.filter((x) => x.values.Active === 'False').map((x): Finding => ({ id: `w${x.nodeId}`, dimension: 'layout', component: 'Menu', set: 'Menu', variant: x.name, nodeId: x.nodeId, values: x.values, layer: 'Title', role: 'title', copy: 0, type: 'INSTANCE', property: 'width', expected: '193px (fixed)', actual: '177px', figma: 193, class: 'generator', fix: 'override', status: 'open', reason: '' }));
    const { fixes } = deriveFixes(menu, found, new Set(), '2026-12-08');
    expect(fixes.map((f) => f.when)).toEqual([{ Active: 'False' }]);
    // A fix written for every variant is dropped: some of them hug.
    const wide: StyleFix = { ...fixes[0]!, when: {} };
    const r = fixesCss([wide], { model: { axes: [], stateAxes: [], roles: [] }, check: menu, roleOf: () => 'title' });
    expect(r.css).toBe('');
    expect(r.dropped[0]!.why).toMatch(/its content's size/);
  });

  it('become a CSS block after the generated rules, one class stronger', () => {
    const fix: StyleFix = { layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '16px', figma: 16, was: '8px', findings: ['f1'], status: 'auto', reason: '', date: '' };
    setActiveFixes(new Map([['Tag', [fix]]]));
    try {
      const r = make();
      const css = r.files.find((f) => f.path.endsWith('.module.css'))!.content;
      expect(css).toMatch(/Style fixes from "ds-sync check"/);
      expect(css).toContain('.root.root:where([data-size="large"]) { padding-left: 16px; } /* Figma 16px, was 8px */');
      expect(css.trimEnd().endsWith('/* Figma 16px, was 8px */')).toBe(true);
      expect(r.report.assumptions.join(' ')).toMatch(/One style fix from ds-sync check/);
      // Web Components share the CSS.
      const wc = wcGeneric(ctx as never, 'Tag', r.core as GenericCore, { prefix: 'ds', packageName: 'p' }, (() => undefined) as never, (c) => `ds-${c.toLowerCase()}`);
      expect(wc.files.find((f) => f.path.endsWith('.css'))!.content).toContain('.root.root:where([data-size="large"]) { padding-left: 16px; }');
    } finally {
      setActiveFixes(new Map());
    }
  });

  it('size a nested component through its wrapper, which the component then fills', () => {
    const nestedCheck: ComponentCheck = { set: 'Card', axes: [], unreachable: {}, fonts: [], variants: [{ nodeId: 'C:1', name: 'Default', values: {}, layers: [
      { role: 'root', layer: '', copy: 0, type: 'COMPONENT', box: [0, 0, 200, 160], sizing: ['FIXED', 'HUG'], parent: '', parentLayout: '', styles: {} },
      { role: 'image', layer: 'Image', copy: 0, type: 'INSTANCE', box: [0, 0, 200, 120], sizing: ['FILL', 'FIXED'], parent: 'root', parentLayout: 'VERTICAL', nested: true, styles: {} },
    ] }] };
    const fix: StyleFix = { layer: 'Image', type: 'INSTANCE', when: {}, property: 'height', value: '120px', figma: 120, was: '0px', findings: ['f1'], status: 'auto', reason: '', date: '' };
    const { css } = fixesCss([fix], { model: { axes: [], stateAxes: [], roles: [] }, check: nestedCheck, roleOf: () => 'image' });
    expect(css).toContain('.root.root .image { height: 120px; flex-shrink: 0; } /* Figma 120px, was 0px */');
    expect(css).toContain('.root.root .image > * { height: 100%; }');
  });

  it('for a base state, leave the other states alone (the generated CSS lets them inherit from it)', () => {
    const fix: StyleFix = { layer: 'Label', when: { State: 'Enabled' }, property: 'font-size', value: '14px', figma: 14, findings: ['f1'], status: 'auto', reason: '', date: '' };
    const { css } = fixesCss([fix], { model: { axes: [{ figma: 'Size', attr: 'size', values: { Small: 'small', Large: 'large' } }], stateAxes: [{ figma: 'State', states: { Enabled: null, Hover: { target: 'root', selector: ':is(:hover, [data-force-state~="hover"])' } } }], roles: [] }, check, roleOf: () => 'label' });
    expect(css).toContain('.root.root:where(:not(:is(:hover, [data-force-state~="hover"]))) .label { font-size: 14px; }');
  });

  it('are dropped once Figma has another value, or the layer is gone', () => {
    const stale: StyleFix = { layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '20px', figma: 20, findings: ['f1'], status: 'auto', reason: '', date: '' };
    const gone: StyleFix = { ...stale, layer: 'Old', figma: 16 };
    const r = fixesCss([stale, gone], { model: { axes: [], stateAxes: [], roles: [] }, check, roleOf: () => undefined });
    expect(r.css).toBe('');
    expect(r.dropped.map((d) => d.why)).toEqual([expect.stringMatching(/Figma has another value now \(16/), expect.stringMatching(/not rendered/)]);
  });

  it('restate a colour Figma takes from a variable as its token (Carbon: tag colours saved as #e8daff)', () => {
    // Each tag colour is a mode of tag-background's collections; a fix saved while every colour rendered blue holds the hex.
    const tokens = loadTokens({ variables: {
      Primitives: [['purple-20', 'C', '#e8daff'], ['blue-20', 'C', '#d0e2ff']],
      Theme: [['Tag/Blue/tag-background', 'C', { White: '@Primitives:blue-20' }], ['Tag/Purple/tag-background', 'C', { White: '@Primitives:purple-20' }]],
      'Color palette 1': [['tag-background', 'C', { Blue: '@Theme:Tag/Blue/tag-background', Purple: '@Theme:Tag/Purple/tag-background' }]],
    } });
    const fill = (r: number, g: number, b: number) => [{ type: 'SOLID', color: { r: r / 255, g: g / 255, b: b / 255, a: 1 }, boundVariables: { color: { type: 'VARIABLE_ALIAS', id: 'VariableID:bg' } } }];
    const colour = (name: string, i: number, rgb: [number, number, number]): FigmaNode => ({
      id: `C:${i}`, name: `Color=${name}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', paddingLeft: 8, paddingRight: 8, paddingTop: 0, paddingBottom: 0,
      layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'FIXED', fills: fill(...rgb), absoluteBoundingBox: bb(0, 0, 56, 24),
      children: [{ id: `C:${i}t`, name: 'Label', type: 'TEXT', characters: 'Tag', fills: solid(0.07, 0.07, 0.07), style: { fontFamily: 'Inter', fontSize: 14, fontWeight: 400, lineHeightPx: 22 }, absoluteBoundingBox: bb(8, 1, 40, 22) }],
    }) as FigmaNode;
    const node = { id: 'C:0', name: 'Tag', type: 'COMPONENT_SET', componentPropertyDefinitions: { Color: { type: 'VARIANT', defaultValue: 'Blue', variantOptions: ['Blue', 'Purple'] } },
      children: [colour('Blue', 1, [208, 226, 255]), colour('Purple', 2, [232, 218, 255])] } as FigmaNode;
    const tagSet = buildComponentSet({ target: { id: 'C:0', archetype: 'generic', figma: { page: 'p', componentSet: { id: 'C:0', name: 'Tag' } } }, set: node, docFrames: [], componentNames: {}, resolve: () => undefined });
    const fix: StyleFix = { layer: '', when: { Color: 'Purple' }, property: 'background-color', value: '#e8daff', figma: '#e8daff', was: '#d0e2ff', findings: ['f1'], status: 'auto', reason: '', date: '' };
    setActiveFixes(new Map([['Tag', [fix]]]));
    try {
      const r = genericTemplate({ fileKey: 'F', version: '1', sets: { main: tagSet }, resolver: new TokenResolver(tokens, { 'VariableID:bg': 'Color palette 1:tag-background' }), icons: new Map() }, 'Tag', { title: 'Tag', instance: () => undefined });
      const css = r.files.find((f) => f.path.endsWith('.module.css'))!.content;
      const rule = css.split('\n').find((l) => l.includes('/* Figma #e8daff'))!;
      expect(rule).toMatch(/background(-color)?: var\(--Tag-Purple-tag-background\)/);
      expect(rule.replace(/\/\*.*\*\//, '')).not.toMatch(/#e8daff/);
    } finally {
      setActiveFixes(new Map());
    }
  });

  it('are checked in the decisions file: an allowed property, a layer of the set, its variant values', () => {
    const ir = { components: [set] } as never;
    const file: DecisionsFile = { version: 1, sets: {}, fixes: { Tag: { styles: [
      { layer: 'Label', when: { Size: 'Large' }, property: 'font-size', value: '14px', figma: 14, findings: [], status: 'auto', reason: '', date: '' },
      { layer: 'Nope', when: { Size: 'Huge' }, property: 'transform' as never, value: 'x;y', figma: 1, findings: [], status: 'auto', reason: '', date: '' },
    ] }, Gone: { styles: [] } } };
    const problems = validateDecisions(file, ir);
    expect(problems.filter((p) => p.prop === 'fixes[1]').map((p) => p.message).join(' ')).toMatch(/"transform" is not a property.*plain CSS value.*No layer "Nope".*"Huge" is not a value of Size/);
    expect(problems.find((p) => p.set === 'Gone')?.message).toMatch(/No Figma component set/);
    expect(activeFixes(file, problems).get('Tag')).toHaveLength(1);
  });
});

describe('the loop', () => {
  /** A fake Storybook: padding-left is wrong in the large size until a fix restates it; one other finding no fix reaches. */
  const fake = (opts: { fixWorks: boolean }) => {
    let file: DecisionsFile = emptyDecisions();
    let generated = 0;
    const deps = {
      date: '2026-12-08', log: () => {},
      generate: async () => { generated++; return manifest; },
      measure: async (_m: CheckManifest, only?: string[]): Promise<StyleRun> => {
        const fixed = opts.fixWorks && (file.fixes?.Tag?.styles ?? []).some((x) => x.property === 'padding-left' && x.status !== 'rejected');
        const findings = [...(fixed ? [] : paddingFindings()), fromDifference({ dimension: 'layout', role: 'label', layer: 'Label', copy: 0, type: 'TEXT', property: 'x', expected: '36px', actual: '30px' }, { component: 'Tag', set: 'Tag', variant: 'x', nodeId: 'T:2', values: {} })];
        return { fileKey: 'F', version: '1', date: '', components: only?.length || true ? [{ name: 'Tag', set: 'Tag', variants: 4, measured: 4, fontsMissing: [], stats: { layers: 10, layersMatching: 8, boxes: 20, boxesMatching: 19, values: 40, valuesMatching: 38 } }] : [], findings };
      },
      readDecisions: () => JSON.parse(JSON.stringify(file)) as DecisionsFile,
      writeDecisions: (f: DecisionsFile) => { file = f; },
    };
    return { deps, file: () => file, generated: () => generated };
  };

  it('writes the fix, regenerates, measures again, and stops when nothing a fix can restate is left', async () => {
    const f = fake({ fixWorks: true });
    const r = await checkLoop({ fix: true, rounds: 3 }, f.deps);
    expect(r.stopped).toBe('nothing left to fix');
    expect(r.added).toHaveLength(1);
    expect(f.file().fixes?.Tag?.styles?.[0]).toMatchObject({ property: 'padding-left', when: { Size: 'Large' }, status: 'auto' });
    expect(r.run.findings.map((x) => x.property)).toEqual(['x']);
    expect(r.rounds.map((x) => [x.open, x.fixable])).toEqual([[3, 2], [1, 0]]);
    expect(f.generated()).toBe(2);
  });

  it('removes a fix that changed nothing, tries the next strategy, and reports its findings when none works', async () => {
    const f = fake({ fixWorks: false });
    const r = await checkLoop({ fix: true, rounds: 3 }, f.deps);
    // Restating the value, then restating it over every other rule: both removed again.
    expect(r.failed.map((x) => x.arm ?? 'restate')).toEqual(['restate', 'important']);
    expect(r.episodes.map((e) => [e.arm, e.outcome, e.reward])).toEqual([['restate', 'no-change', -1], ['important', 'no-change', -1]]);
    expect(r.added).toHaveLength(0);
    expect(f.file().fixes).toBeUndefined();
    expect(r.run.findings.filter((x) => x.property === 'padding-left').every((x) => x.fix === 'none' && /\(restate, important\) did not change it/.test(x.reason))).toBe(true);
  });

  it('never makes again a fix a person reverted, and only measures without --fix', async () => {
    const f = fake({ fixWorks: true });
    f.deps.writeDecisions({ version: 1, sets: {}, fixes: { Tag: { styles: [{ layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '16px', figma: 16, findings: paddingFindings().map((x) => x.id), status: 'rejected', reason: '', date: '' }] } } });
    const r = await checkLoop({ fix: true, rounds: 3 }, f.deps);
    expect(r.added).toHaveLength(0);
    expect(r.stopped).toBe('no fix can restate what is left');
    const g = fake({ fixWorks: true });
    expect((await checkLoop({ fix: false, rounds: 3 }, g.deps)).stopped).toBe('measured only (no --fix)');
    expect(g.file().fixes).toBeUndefined();
  });
});

describe('findings from the story tests and the visual check', () => {
  const axe = (fg: string, bg: string) => `Expected the HTML found at $('span') to have no violations:\n\nReceived:\n\n"Elements must meet minimum color contrast ratio thresholds (color-contrast)"\n\nFix any of the following:\n  Element has insufficient color contrast of 4.34 (foreground color: ${fg}, background color: ${bg}, font size: 10.5pt (14px), font weight: normal). Expected contrast ratio of 4.5:1`;
  const report = { testResults: [{ name: '/p/src/components/Badge/Badge.stories.tsx', assertionResults: [
    { status: 'failed', title: 'Default', failureMessages: [axe('#141414', '#dc4446')] },
    { status: 'failed', title: 'Dot', failureMessages: [axe('#777777', '#ffffff')] },
    { status: 'failed', title: 'Click', failureMessages: ['Error: expected button to have focus'] },
    { status: 'passed', title: 'Other' },
  ] }] };

  it('explain a contrast failure between two of Figma\'s own colours as the design\'s, and report the rest', () => {
    const t = testFindings(report, new Set(['#141414', '#dc4446', '#ffffff']));
    expect(t).toMatchObject({ total: 4, failed: 3 });
    expect(t.findings.find((f) => f.variant === 'Default')).toMatchObject({ dimension: 'a11y', class: 'design', status: 'explained', actual: '4.34:1 (#141414 on #dc4446)' });
    expect(t.findings.find((f) => f.variant === 'Dot')).toMatchObject({ class: 'generator', status: 'open' });
    expect(t.findings.find((f) => f.variant === 'Click')).toMatchObject({ dimension: 'behaviour', status: 'open' });
  });

  it('know a translucent Figma colour by the colour the browser blends it to', () => {
    const blended = { testResults: [{ name: '/p/src/components/Text/Text.stories.tsx', assertionResults: [
      { status: 'failed', title: 'Secondary', failureMessages: [axe('#8c8c8c', '#ffffff')] },
      { status: 'failed', title: 'Other', failureMessages: [axe('#8d4c4c', '#ffffff')] },
    ] }] };
    const t = testFindings(blended, new Set(['#00000073', '#ffffff']));
    expect(t.findings.find((f) => f.variant === 'Secondary')).toMatchObject({ class: 'design', status: 'explained' });
    expect(t.findings.find((f) => f.variant === 'Other')).toMatchObject({ class: 'generator', status: 'open' });
    expect(figmaPalette(new Set(['#00000073']))('#8c8c8c', '#ffffff')).toBe(true);
    expect(figmaPalette(new Set(['#00000073']))('#8c8c8c', '#000000')).toBe(false);
  });

  it('explain renderer differences, tie the rest to the layer findings, or ask a person', () => {
    const style: StyleRun = { fileKey: 'F', version: '1', date: '', components: [], findings: paddingFindings() };
    const large = v('Size=Large, State=Enabled');
    const vis = visualFindings({ version: '1', results: [
      { component: 'Tag', nodeId: 'X', name: 'a', verdict: 'check', diff: 3, cause: 'anti-aliasing' },
      { component: 'Tag', nodeId: large.nodeId, name: large.name, verdict: 'differs', diff: 12, cause: 'size' },
      { component: 'Tag', nodeId: 'Y', name: 'c', verdict: 'differs', diff: 15, cause: 'other' },
      { component: 'Tag', nodeId: 'Z', name: 'd', verdict: 'match', diff: 0.1 },
    ] }, style);
    expect(vis).toMatchObject({ total: 4, matching: 1 });
    expect(vis.findings.map((f) => `${f.class}/${f.status}`)).toEqual(['renderer/explained', 'generator/open', 'needs-decision/open']);
  });

  it('put a pixel difference down to a missing font (not measured yet: your setup, open) only when it can be one: not a colour, nor a size far off', () => {
    const style: StyleRun = { fileKey: 'F', version: '1', date: '', components: [{ name: 'Tag', set: 'Tag', variants: 4, measured: 4, fontsMissing: ['Inter'], stats: { layers: 0, layersMatching: 0, boxes: 0, boxesMatching: 0, values: 0, valuesMatching: 0 } }], findings: [] };
    const vis = visualFindings({ version: '1', results: [
      { component: 'Tag', nodeId: 'A', name: 'a', verdict: 'differs', diff: 4, cause: 'size', detail: 'Figma 92×40, Storybook 95×40' },
      { component: 'Tag', nodeId: 'B', name: 'b', verdict: 'differs', diff: 9, cause: 'size', detail: 'Figma 240×120, Storybook 240×0' },
      { component: 'Tag', nodeId: 'C', name: 'c', verdict: 'differs', diff: 9, cause: 'colour', detail: 'Figma #1677ff, Storybook #ffffff' },
    ] }, style);
    expect(vis.findings.map((f) => `${f.class}/${f.status}`)).toEqual(['setup/open', 'generator/open', 'needs-decision/open']);
  });
});

describe('the accuracy account', () => {
  it('counts fixed findings from the fixes in force, accepted ones as explained, and is accurate only with nothing open', () => {
    const findings = paddingFindings(['Large']);
    const ledger = Object.fromEntries(findings.map((f) => [f.id, f]));
    const decisions: DecisionsFile = { version: 1, sets: {}, fixes: { Tag: { styles: [{ layer: '', when: { Size: 'Large' }, property: 'padding-left', value: '16px', figma: 16, was: '8px', findings: findings.map((f) => f.id), status: 'auto', reason: '', date: '' }] } } };
    const style: StyleRun = { fileKey: 'F', version: '1', date: '', components: [{ name: 'Tag', set: 'Tag', variants: 4, measured: 4, fontsMissing: [], stats: { layers: 12, layersMatching: 12, boxes: 30, boxesMatching: 30, values: 60, valuesMatching: 60 } }], findings: [] };
    const a = accuracy({ manifest, style, decisions, ledger, date: '2026-12-08' });
    expect(a.accurate).toBe(true);
    expect(a.dimensions.style).toMatchObject({ checked: 60, matching: 60, fixed: 2, open: 0, run: true });
    expect(a.dimensions.visual.run).toBe(false);
    expect(a.findings.every((f) => f.status === 'fixed' && f.actual === '8px')).toBe(true);

    const open = paddingFindings(['Small']);
    const b = accuracy({ manifest, style: { ...style, findings: open }, decisions: { ...decisions, fixes: { Tag: { ...decisions.fixes!.Tag, accepted: [{ finding: open[0]!.id, reason: 'Small tags are tighter on purpose', by: 'Ana', date: '2026-12-08' }] } } }, ledger, date: '2026-12-08' });
    expect(b.accurate).toBe(false);
    expect(b.findings.find((f) => f.id === open[0]!.id)).toMatchObject({ status: 'accepted', reason: 'Accepted by Ana: Small tags are tighter on purpose' });
    const md = accuracyMarkdown(b);
    expect(md).toContain('**Not yet accurate**: 1 finding open');
    expect(md).toContain('| Style | spacing, corner radius, opacity, fills and text have Figma\'s values | 60 values | 60 | 2 | 0 | 1 | 1 |');
    expect(md).toContain('- Tag › (root) (Size=Large): `padding-left: 16px` (was 8px)');
  });
});

describe('the token probe reads a length token of 0 (Ant: an input\'s paddingBlockSM)', () => {
  const start = MEASURE.indexOf('function sentinelFor(');
  const sentinelFor = (start < 0 ? () => undefined : new Function(`${MEASURE.slice(start, MEASURE.indexOf('\n  }\n', start) + 4)}\nreturn sentinelFor;`)()) as (v: string, i: number) => string | undefined;

  it('gives it a length of its own, so a padding written with it is seen to follow it', () => {
    expect(sentinelFor('0', 3)).toBe('9003px');
    expect(sentinelFor('4px', 3)).toBe('9003px');
    expect(sentinelFor('#ffffff', 1)).toBe('rgb(3, 0, 1)');
    expect(sentinelFor('1 2', 1)).toBeUndefined();
  });
});
