// The honest score: a size matched only by pinning it is open; a value Figma takes from a variable must follow its
// token; a layer Figma sizes by its content must hold longer text; a missing font is not measured, so it is open.
import { describe, expect, it } from 'vitest';

import { toAiFixes } from '../src/brain/ai.ts';
import { armsFor } from '../src/brain/arms.ts';
import { compareTokens, stretchVariant, type MeasuredLayer } from '../src/check/compare.ts';
import { accuracy, accuracyMarkdown, fromDifference, styleFixReaches, type Finding, type StyleRun } from '../src/check/findings.ts';
import type { CheckManifest, ExpectedLayer, ExpectedVariant } from '../src/check/manifest.ts';
import { buildCheck } from '../src/check/manifest.ts';
import { activeFixes, pinsSize, type DecisionsFile, type StyleFix } from '../src/decisions/decisions.ts';
import type { IRComponentSet, IRStyle } from '../src/ir/types.ts';

const layer = (o: Partial<ExpectedLayer> & Pick<ExpectedLayer, 'role' | 'box'>): ExpectedLayer => ({ layer: o.role, copy: 0, type: 'FRAME', sizing: ['FIXED', 'FIXED'], parent: 'root', parentLayout: 'HORIZONTAL', styles: {}, ...o });
type Box = [number, number, number, number];
const at = { component: 'Chip', set: 'Chip', variant: 'Size=M', nodeId: 'C:1', values: { Size: 'M' } };

const fix = (o: Partial<StyleFix>): StyleFix => ({ layer: 'Label', when: {}, property: 'width', value: '40px', figma: 40, findings: ['f1'], status: 'auto', reason: '', date: '2026-12-13', ...o });

describe('a fix that pins a size Figma works out', () => {
  it('is one when it freezes a hug size, or writes px on a layer that hugs or fills; not for a fixed size, a fill, or a colour', () => {
    expect(pinsSize(fix({ arm: 'pin' }))).toBe(true);
    expect(pinsSize(fix({ arm: 'ai', signature: 'layout/width|frame|hug|main|own|first|flow' }))).toBe(true);
    expect(pinsSize(fix({ arm: 'ai', signature: 'layout/height|frame|fill|cross|own|first|flow', property: 'height' }))).toBe(true);
    expect(pinsSize(fix({ arm: 'exact', signature: 'layout/width|instance|fixed|main|nested|first|flow' }))).toBe(false);
    expect(pinsSize(fix({ arm: 'grow', value: 'fill', signature: 'layout/width|frame|fill|main|own|first|flow' }))).toBe(false);
    expect(pinsSize(fix({ property: 'background-color', value: '#ffffff', figma: '#ffffff' }))).toBe(false);
  });

  it('is not applied when automatic, stays when a person accepted it, and the fixer no longer offers to freeze a hug size', () => {
    const file: DecisionsFile = { version: 1, sets: {}, fixes: { Chip: { styles: [fix({ arm: 'pin' }), fix({ arm: 'pin', status: 'accepted', layer: 'Icon' }), fix({ arm: 'restate', property: 'padding-left', value: '12px', figma: 12 })] } } };
    expect(activeFixes(file).get('Chip')!.map((x) => `${x.layer}.${x.property}`)).toEqual(['Icon.width', 'Label.padding-left']);
    const hugging = layer({ role: 'label', type: 'FRAME', box: [0, 0, 40, 20], sizing: ['HUG', 'FIXED'] });
    expect(armsFor({ property: 'width', type: 'FRAME', expected: '40px (hug)', status: 'open', class: 'generator' }, hugging)).toEqual([]);
    const filling = layer({ role: 'label', type: 'FRAME', box: [0, 0, 40, 20], sizing: ['FILL', 'FIXED'] });
    expect(armsFor({ property: 'width', type: 'FRAME', expected: '40px (fill)', status: 'open', class: 'generator' }, filling)).toEqual(['grow']);
  });

  it('counts as open in the account, with the reason, while an honest fix counts as fixed', () => {
    const manifest: CheckManifest = { note: '', fileKey: 'F', version: '1', components: [{ name: 'Chip', story: 's', set: 'Chip', axes: ['Size'], unreachable: {}, fonts: [], variants: [] }], notChecked: [] };
    const ledger: Record<string, Finding> = {
      p1: { id: 'p1', dimension: 'layout', component: 'Chip', set: 'Chip', layer: 'Icon', property: 'width', expected: '40px (hug)', actual: '36px', class: 'generator', fix: 'override', status: 'open', reason: '' },
      r1: { id: 'r1', dimension: 'style', component: 'Chip', set: 'Chip', layer: 'Label', property: 'padding-left', expected: '12px', actual: '8px', class: 'generator', fix: 'override', status: 'open', reason: '' },
    };
    const decisions: DecisionsFile = { version: 1, sets: {}, fixes: { Chip: { styles: [
      fix({ arm: 'pin', status: 'accepted', layer: 'Icon', findings: ['p1'], signature: 'layout/width|frame|hug|main|own|first|flow' }),
      fix({ arm: 'restate', property: 'padding-left', value: '12px', figma: 12, findings: ['r1'] }),
      fix({ arm: 'pin', layer: 'Gone', findings: ['p2'] }),
    ] } } };
    const style: StyleRun = { fileKey: 'F', version: '1', date: '', components: [{ name: 'Chip', set: 'Chip', variants: 1, measured: 1, fontsMissing: [], stats: { layers: 3, layersMatching: 3, boxes: 6, boxesMatching: 6, values: 9, valuesMatching: 9 } }], findings: [] };
    const a = accuracy({ manifest, style, decisions, ledger, date: '2026-12-13' });
    expect(a.findings.map((f) => `${f.id}:${f.status}${f.debt ? `:${f.debt}` : ''}`).sort()).toEqual(['p1:open:pinned', 'r1:fixed']);
    expect(a.fixes.map((x) => x.layer).sort()).toEqual(['Icon', 'Label']);
    expect(a.accurate).toBe(false);
    expect(a.findings.find((f) => f.id === 'p1')!.reason).toMatch(/pins width at 40px, where Figma works it out from the content/);
    expect(accuracyMarkdown(a)).toContain('1 of the open findings match only because a fix pins a size');
    // Runs from before these checks did not measure tokens or flexibility: not run, rather than 0 of 0.
    expect(a.dimensions.tokens.run).toBe(false);
    expect(a.dimensions.flexible.run).toBe(false);
  });
});

describe('the Tokens check', () => {
  const v: ExpectedVariant = { nodeId: 'C:1', name: 'Size=M', values: {}, layers: [
    layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 80, 32], parent: '', parentLayout: '', styles: { 'background-color': '#ffffff', 'padding-left': 12 }, bound: ['background-color', 'padding-left'] }),
    layer({ role: 'label', type: 'TEXT', box: [12, 5, 56, 22], styles: { color: '#111111' }, bound: ['color'] }),
    layer({ role: 'icon', type: 'FRAME', box: [0, 0, 1, 1], hidden: true, bound: ['background-color'], styles: { 'background-color': '#000000' } }),
  ] };
  const m = (role: string, fixed: string[], styles: MeasuredLayer['styles'] = {}): MeasuredLayer => ({ role, visible: true, box: [0, 0, 1, 1], styles, fixed });

  it('expects each value Figma takes from a variable to change with the tokens; one that stays is a fixed value', () => {
    const got = { nodeId: 'C:1', layers: [m('root', ['background-color', 'opacity'], { 'background-color': '#ffffff' }), m('label', [])] };
    const r = compareTokens(v, got);
    expect({ checked: r.checked, matching: r.matching }).toEqual({ checked: 3, matching: 2 });
    expect(r.differences).toEqual([expect.objectContaining({ dimension: 'tokens', role: 'root', property: 'background-color', actual: 'a fixed value (#ffffff)' })]);
    const f = fromDifference(r.differences[0]!, at);
    expect(f).toMatchObject({ dimension: 'tokens', class: 'generator', status: 'open', fix: 'none' });
    expect(styleFixReaches(f)).toBe(false);
  });

  it('is not run on a measurement without the probe', () => {
    const r = compareTokens(v, { nodeId: 'C:1', layers: [{ role: 'root', visible: true, box: [0, 0, 1, 1], styles: {} }] });
    expect(r).toEqual({ differences: [], checked: 0, matching: 0 });
  });

  it('knows which values Figma binds, from the IR', () => {
    const style = (o: Partial<IRStyle>): IRStyle => ({ fills: [], strokes: [], ...o });
    const set: IRComponentSet = {
      id: 'S', name: 'Chip', key: 'k', description: '', properties: {},
      variants: [{ nodeId: 'C:1', name: 'Size=M', values: { Size: 'M' }, style: style({ layoutMode: 'HORIZONTAL', fills: [{ value: '#ffffff', variableId: 'V:1' }], paddingLeft: { value: 12, variableId: 'V:2' }, paddingRight: { value: 12, variableId: null }, paddingTop: { value: 0, variableId: null }, paddingBottom: { value: 0, variableId: null }, cornerRadius: { value: 4, variableId: null } }), parts: [
        { path: 'Label', parent: '', type: 'TEXT', style: style({ fills: [{ value: '#111111', variableId: 'V:3' }], text: { fontFamily: 'Inter', fontSize: 14 } }) },
      ] }],
    } as unknown as IRComponentSet;
    const c = buildCheck(set, [{ path: 'Label', role: 'label' }], { rendered: new Set(['label']), nested: new Set(), axes: ['Size'] });
    expect(c.variants[0]!.layers.map((l) => `${l.role}:${(l.bound ?? []).join(',')}`)).toEqual(['root:background-color,padding-left', 'label:color']);
  });
});

describe('the Flexibility check', () => {
  // A chip that hugs its label, in a list item of fixed width.
  const v: ExpectedVariant = { nodeId: 'C:1', name: 'Size=M', values: {}, layers: [
    layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 300, 40], parent: '', parentLayout: '', sizing: ['FIXED', 'FIXED'] }),
    layer({ role: 'chip', type: 'FRAME', box: [8, 4, 64, 32], sizing: ['HUG', 'HUG'], parentLayout: 'HORIZONTAL' }),
    layer({ role: 'label', type: 'TEXT', box: [20, 9, 40, 22], sizing: ['HUG', 'HUG'], parent: 'chip', parentLayout: 'HORIZONTAL' }),
  ] };
  const ms = (chip: Box, label: Box, ink: Box, o: Partial<MeasuredLayer> = {}): MeasuredLayer[] => [
    { role: 'root', visible: true, box: [0, 0, 300, 40], styles: {} },
    { role: 'chip', visible: true, box: chip, styles: {} },
    { role: 'label', visible: true, box: label, styles: {}, ink, ...o },
  ];
  const base = ms([8, 4, 64, 32], [20, 9, 40, 22], [20, 9, 40, 22]);

  it('passes when the layers that hug grow with the longer text, up to the first one that does not hug', () => {
    const r = stretchVariant(v, { nodeId: 'C:1', layers: base, long: ms([8, 4, 152, 32], [20, 9, 128, 22], [20, 9, 128, 22]) });
    expect(r).toEqual({ differences: [], checked: 2, matching: 2 });
  });

  it('reports a layer that stays put while the text sticks out: its size is set somewhere', () => {
    const r = stretchVariant(v, { nodeId: 'C:1', layers: base, long: ms([8, 4, 64, 32], [20, 9, 40, 22], [20, 9, 128, 22]) });
    expect(r.checked).toBe(2);
    expect(r.differences.map((d) => `${d.role}.${d.property}: ${d.actual}`)).toEqual([
      'label.content-width: stays 40px: with longer text, "label" sticks out by 88px',
      'chip.content-width: stays 64px: with longer text, "label" sticks out by 76px',
    ]);
    const f = fromDifference(r.differences[1]!, at);
    expect(f).toMatchObject({ dimension: 'flexible', class: 'generator', status: 'open', fix: 'none' });
    expect(styleFixReaches(f)).toBe(false);
  });

  it('lets a text cut with an ellipsis stay cut, and is not run without the longer-text pass', () => {
    const r = stretchVariant(v, { nodeId: 'C:1', layers: base, long: ms([8, 4, 64, 32], [20, 9, 40, 22], [20, 9, 128, 22], { clips: true }) });
    expect(r).toEqual({ differences: [], checked: 0, matching: 0 });
    expect(stretchVariant(v, { nodeId: 'C:1', layers: base })).toEqual({ differences: [], checked: 0, matching: 0 });
  });

  it('does not report layers squeezed by a layer Figma sizes once it is full (Figma overflows there too)', () => {
    // The same chip in a fixed frame of 72px with 4px padding: the chip already takes all of it.
    const tight: ExpectedVariant = { ...v, layers: [{ ...v.layers[0]!, box: [0, 0, 72, 40] }, { ...v.layers[1]!, box: [4, 4, 64, 32] }, { ...v.layers[2]!, box: [16, 9, 40, 22] }] };
    const m = (chip: Box, label: Box, ink: Box): MeasuredLayer[] => [
      { role: 'root', visible: true, box: [0, 0, 72, 40], styles: { 'padding-left': '4px', 'padding-right': '4px' } },
      { role: 'chip', visible: true, box: chip, styles: {} },
      { role: 'label', visible: true, box: label, styles: {}, ink },
    ];
    const r = stretchVariant(tight, { nodeId: 'C:1', layers: m([4, 4, 64, 32], [16, 9, 40, 22], [16, 9, 40, 22]), long: m([4, 4, 64, 32], [16, 9, 40, 22], [16, 9, 128, 22]) });
    expect(r).toEqual({ differences: [], checked: 2, matching: 2 });
  });

  it('leaves a text Figma gives a width (it wraps), and quotes a text by its own name, "/" and all', () => {
    const fixedText: ExpectedVariant = { ...v, layers: [v.layers[0]!, v.layers[1]!, { ...v.layers[2]!, sizing: ['FIXED', 'HUG'] }] };
    expect(stretchVariant(fixedText, { nodeId: 'C:1', layers: base, long: ms([8, 4, 64, 32], [20, 9, 40, 22], [20, 9, 128, 22]) }).checked).toBe(0);
    const named: ExpectedVariant = { ...v, layers: [v.layers[0]!, { ...v.layers[1]!, layer: 'chip' }, { ...v.layers[2]!, layer: 'chip/Label (show/hide)' }] };
    const r = stretchVariant(named, { nodeId: 'C:1', layers: base, long: ms([8, 4, 64, 32], [20, 9, 40, 22], [20, 9, 128, 22]) });
    expect(r.differences[0]!.actual).toBe('stays 40px: with longer text, "Label (show/hide)" sticks out by 88px');
  });
});

describe('fonts first', () => {
  it('a difference a missing font can cause is not measured yet: your setup, open', () => {
    const f = fromDifference({ dimension: 'layout', role: 'label', layer: 'Label', copy: 0, type: 'TEXT', property: 'width', expected: '40px (hug)', actual: '43px', font: 'IBM Plex Sans' }, at);
    expect(f).toMatchObject({ class: 'setup', status: 'open' });
    expect(f.reason).toMatch(/Not measured yet: the browser does not have the font "IBM Plex Sans"/);
  });
});

describe('AI fixes', () => {
  it('may not pin a size Figma works out', () => {
    const comp = { name: 'Chip', set: 'Chip', axes: ['Size'], unreachable: {}, fonts: [], variants: [{ nodeId: 'C:1', name: 'Size=M', values: { Size: 'M' }, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 80, 32], parent: '', parentLayout: '', sizing: ['HUG', 'FIXED'] }),
      layer({ role: 'label', layer: 'Label', type: 'TEXT', box: [12, 5, 56, 22], sizing: ['HUG', 'HUG'] }),
    ] }] };
    const sent: Finding[] = [{ id: 'f1', dimension: 'layout', component: 'Chip', set: 'Chip', variant: 'Size=M', values: { Size: 'M' }, layer: '', property: 'width', expected: '80px (hug)', actual: '84px', class: 'generator', fix: 'none', status: 'open', reason: '' }];
    const r = toAiFixes(comp, { findings: [{ finding: 'f1', verdict: 'fix', reason: 'r', fixes: [{ property: 'width', value: '80px' }, { property: 'padding-left', value: '10px', layer: '(root)' }] }] } as never, sent, { layerOf: () => comp.variants[0]!.layers[0], date: '2026-12-13', by: 'ai' });
    expect(r.fixes.map((x) => `${x.property}: ${x.value}`)).toEqual(['padding-left: 10px']);
    expect(r.dropped).toEqual(['f1: width 80px would pin a size Figma works out (hug)']);
  });
});

describe('font family', () => {
  it('counts a font loaded as its variable build as the same family', async () => {
    const { compareVariant } = await import('../src/check/compare.ts');
    const v: ExpectedVariant = { nodeId: 'C:1', name: 'M', values: {}, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 80, 32], parent: '', parentLayout: '' }),
      layer({ role: 'label', type: 'TEXT', box: [12, 5, 56, 22], styles: { 'font-family': 'Inter' } }),
    ] };
    const got = (family: string) => ({ nodeId: 'C:1', layers: [
      { role: 'root', visible: true, box: [0, 0, 80, 32] as Box, styles: {} },
      { role: 'label', visible: true, box: [12, 5, 56, 22] as Box, styles: { 'font-family': family } },
    ] });
    expect(compareVariant(v, got('"Inter Variable", Inter, system-ui')).differences).toEqual([]);
    expect(compareVariant(v, got('Roboto, Inter')).differences.map((d) => d.property)).toEqual(['font-family']);
  });
});

describe('the Flexibility check, with large type', () => {
  it('does not count the ink large type already draws past its lines, only what longer text adds', () => {
    const v: ExpectedVariant = { nodeId: 'D:1', name: 'Size=XL', values: {}, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 400, 78], parent: '', parentLayout: '', sizing: ['HUG', 'HUG'] }),
      layer({ role: 'text', type: 'TEXT', box: [0, 0, 400, 78], sizing: ['FIXED', 'HUG'], parentLayout: 'VERTICAL' }),
    ] };
    const m = (h: number, ink: Box): MeasuredLayer[] => [
      { role: 'root', visible: true, box: [0, 0, 400, h], styles: {} },
      { role: 'text', visible: true, box: [0, 0, 400, h], styles: {}, ink },
    ];
    // One line of 78px draws 81px tall; three lines grow the box to 234px and draw 237px: it grew with the text.
    const grew = stretchVariant(v, { nodeId: 'D:1', layers: m(78, [0, -1.5, 380, 81]), long: m(234, [0, -1.5, 395, 237]) });
    expect(grew).toEqual({ differences: [], checked: 2, matching: 2 });
    // A box that stays 78px while three lines draw 237px does not.
    const stuck = stretchVariant(v, { nodeId: 'D:1', layers: m(78, [0, -1.5, 380, 81]), long: m(78, [0, -1.5, 395, 237]) });
    expect(stuck.differences.map((d) => `${d.role}.${d.property}`)).toEqual(['text.content-height', 'root.content-height']);
  });
});

describe('the Flexibility check, with a Figma maximum', () => {
  it('stops at a layer that reached the maximum width Figma gives it, and the layers around it', () => {
    const v: ExpectedVariant = { nodeId: 'T:1', name: 'Type=Body', values: {}, layers: [
      layer({ role: 'root', layer: '', type: 'COMPONENT', box: [0, 0, 105, 28], parent: '', parentLayout: '', sizing: ['HUG', 'HUG'] }),
      layer({ role: 'body', type: 'FRAME', box: [0, 0, 105, 24], sizing: ['HUG', 'HUG'], parentLayout: 'VERTICAL', max: [176, null] }),
      layer({ role: 'text', type: 'TEXT', box: [16, 2, 73, 20], sizing: ['HUG', 'HUG'], parent: 'body', parentLayout: 'HORIZONTAL' }),
    ] };
    const m = (root: Box, body: Box, text: Box, ink: Box): MeasuredLayer[] => [
      { role: 'root', visible: true, box: root, styles: {} },
      { role: 'body', visible: true, box: body, styles: {} },
      { role: 'text', visible: true, box: text, styles: {}, ink },
    ];
    const base = m([0, 0, 105, 28], [0, 0, 105, 24], [16, 2, 73, 20], [16, 2, 73, 20]);
    const capped = stretchVariant(v, { nodeId: 'T:1', layers: base, long: m([0, 0, 176, 28], [0, 0, 176, 24], [16, 2, 225, 20], [16, 2, 225, 20]) });
    expect(capped.differences).toEqual([]);
    // Without Figma's maximum, the same body is held back by the code.
    const free: ExpectedVariant = { ...v, layers: v.layers.map((l) => (l.role === 'body' ? { ...l, max: undefined } : l)) };
    const held = stretchVariant(free, { nodeId: 'T:1', layers: base, long: m([0, 0, 176, 28], [0, 0, 176, 24], [16, 2, 225, 20], [16, 2, 225, 20]) });
    expect(held.differences.map((d) => d.role)).toEqual(['body', 'root']);
  });
});
