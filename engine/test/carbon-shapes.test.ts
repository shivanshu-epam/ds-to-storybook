// Shapes from Carbon's Figma library that discovery and the generic template once got wrong: a checkbox whose checked
// axis is "Selection" with three values (Unchecked, Checked, Indeterminate) and a read-only state, a Toggletip whose
// Visible=False/True axis made it look like a switch, and a Toggletip open by default whose popover paints far outside
// its 16px box.
import { describe, expect, it } from 'vitest';

import { discover } from '../src/discover/discover.ts';
import type { FigmaReader } from '../src/figma/client.ts';
import type { FigmaNode } from '../src/figma/types.ts';
import { bleedOf, genericTemplate, type GenericCore } from '../src/generate/templates/generic.ts';
import { loadTokens, TokenResolver } from '../src/generate/tokens.ts';
import { wcGeneric } from '../src/generate/wc/components.ts';
import { buildComponentSet } from '../src/ir/build.ts';

const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
const STATES = ['Enabled', 'Read-only', 'Disabled'];
const SELECTION = ['Unchecked', 'Checked', 'Indeterminate'];

const checkboxVariant = (state: string, selection: string, i: number): FigmaNode => ({
  id: `C:${i + 2}`, name: `State=${state}, Selection=${selection}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(160, 20),
  children: [
    { id: `C:${i + 2}b`, name: 'box', type: 'RECTANGLE', absoluteBoundingBox: box(16, 16), fills: [{ type: 'SOLID', color: { r: selection === 'Unchecked' ? 1 : 0, g: 0, b: 0, a: 1 } }] },
    { id: `C:${i + 2}t`, name: 'value', type: 'TEXT', characters: 'Checkbox label', componentPropertyReferences: { characters: 'Value text#1:0' }, absoluteBoundingBox: box(120, 20) },
  ],
} as FigmaNode);
const checkbox: FigmaNode = {
  id: 'C:1', name: 'Checkbox', type: 'COMPONENT_SET',
  componentPropertyDefinitions: {
    'Value text#1:0': { type: 'TEXT', defaultValue: 'Checkbox label' },
    State: { type: 'VARIANT', defaultValue: 'Enabled', variantOptions: STATES },
    Selection: { type: 'VARIANT', defaultValue: 'Unchecked', variantOptions: SELECTION },
  },
  children: STATES.flatMap((st, a) => SELECTION.map((se, b) => checkboxVariant(st, se, a * 3 + b))),
} as FigmaNode;
const toggletip: FigmaNode = {
  id: 'T:1', name: 'Toggletip', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { Visible: { type: 'VARIANT', defaultValue: 'False', variantOptions: ['False', 'True'] } },
  children: ['False', 'True'].map((v, i) => ({ id: `T:${i + 2}`, name: `Visible=${v}`, type: 'COMPONENT', absoluteBoundingBox: box(16, 16), children: [] }) as FigmaNode),
} as FigmaNode;
const toggle: FigmaNode = {
  id: 'S:1', name: 'Toggle', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { Toggled: { type: 'VARIANT', defaultValue: 'Off', variantOptions: ['Off', 'On'] } },
  children: ['Off', 'On'].map((v, i) => ({ id: `S:${i + 2}`, name: `Toggled=${v}`, type: 'COMPONENT', absoluteBoundingBox: box(48, 24), children: [] }) as FigmaNode),
} as FigmaNode;

const page: FigmaNode = { id: '0:1', name: 'Components', type: 'CANVAS', children: [checkbox, toggletip, toggle] } as FigmaNode;
const byId = new Map<string, FigmaNode>();
const index = (n: FigmaNode) => { byId.set(n.id, n); (n.children ?? []).forEach(index); };
index(page);
const cut = (n: FigmaNode, depth: number | undefined, d = 0): FigmaNode => ({ ...n, children: depth !== undefined && d >= depth ? [] : (n.children ?? []).map((c) => cut(c, depth, d + 1)) }) as FigmaNode;
const client: FigmaReader = {
  file: async () => ({ name: 'Carbon-like', version: '1', lastModified: '', document: { id: '0:0', name: 'Document', type: 'DOCUMENT', children: [cut(page, 1)] }, componentSets: Object.fromEntries([checkbox, toggletip, toggle].map((n) => [n.id, { name: n.name }])) }) as never,
  nodes: async (_k, ids, _v, depth) => ({ nodes: Object.fromEntries(ids.map((id) => [id, { document: cut(byId.get(id)!, depth) }])) }) as never,
  fileWithIds: async () => { throw new Error('not used'); },
  localVariables: async () => { throw new Error('not used'); },
};

const resolver = new TokenResolver(loadTokens({ variables: {} }));
const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
const set = buildComponentSet({ target: target(checkbox.id, checkbox.name), set: checkbox, docFrames: [], componentNames: {}, resolve: () => undefined });
const ctx = { fileKey: 'F', version: '1', sets: { main: set }, resolver, icons: new Map() };
const result = genericTemplate(ctx, 'Checkbox', { title: 'Checkbox', instance: () => undefined, behavior: 'checkbox-single' });
const file = (re: RegExp) => result.files.find((f) => re.test(f.path))!.content;


describe('Carbon shapes: discovery', () => {
  it('takes a three-value Selection axis (Unchecked, Checked, Indeterminate) as a checkbox', async () => {
    const d = await discover(client, 'F', {}, () => {});
    expect(d.proposals.find((p) => p.name === 'Checkbox')?.template).toBe('checkbox-single');
    expect(d.proposals.find((p) => p.name === 'Checkbox')?.reason).toMatch(/Selection axis/);
  });

  it('does not take a Toggletip (Visible=False/True) for a switch, but still takes a Toggle with an on/off axis', async () => {
    const d = await discover(client, 'F', {}, () => {});
    expect(d.proposals.find((p) => p.name === 'Toggletip')?.template).not.toBe('switch');
    expect(d.proposals.find((p) => p.name === 'Toggle')?.template).toBe('switch');
  });
});

describe('Carbon shapes: a tri-state checkbox', () => {
  it('is a WAI-ARIA checkbox with an indeterminate prop that sets aria-checked="mixed"', () => {
    const tsx = file(/Checkbox\.tsx$/);
    expect(tsx).toContain('role="checkbox"');
    expect(tsx).toContain('indeterminate?: boolean;');
    expect(tsx).toContain('indeterminate = false');
    expect(tsx).toContain("aria-checked={indeterminate ? 'mixed' : on}");
    expect(tsx).toContain("data-selection={indeterminate ? 'indeterminate' : on ? 'checked' : 'unchecked'}");
    // Selection is the checked state, not a prop of its own.
    expect(tsx).not.toMatch(/selection\?: /);
  });

  it('does not toggle when read-only, and says so with aria-readonly', () => {
    const tsx = file(/Checkbox\.tsx$/);
    expect(tsx).toContain("const readOnly = state === 'read-only';");
    expect(tsx).toContain('aria-readonly={readOnly || undefined}');
    expect(tsx).toContain('if (event.defaultPrevented || readOnly) return;');
  });

  it('shows the Indeterminate variants with indeterminate set, and documents the mapping', () => {
    const stories = file(/stories\.tsx$/);
    expect(stories).toContain("getByRole('checkbox')");
    expect(stories).toContain('indeterminate: true');
    expect(stories).toContain('indeterminate: { control: \'boolean\'');
    expect(result.report.props.find((p) => p.figma === 'Selection (variant)')?.note).toBe('Unchecked → not checked, Checked → checked, Indeterminate → indeterminate; aria-checked.');
  });

  it('is the same checkbox in Web Components, where a click clears the mixed state as a native checkbox does', () => {
    const wc = wcGeneric(ctx as never, 'Checkbox', result.core as GenericCore, { prefix: 'ds', packageName: 'p' }, (() => undefined) as never, (c) => `ds-${c.toLowerCase()}`);
    const code = wc.files.find((f) => /ds-checkbox\.ts$/.test(f.path))!.content;
    expect(code).toContain('indeterminate: { type: Boolean, reflect: true }');
    expect(code).toContain("aria-checked=${this.indeterminate ? 'mixed' : this.checked ? 'true' : 'false'}");
    expect(code).toContain(`aria-readonly=\${this.state === "read-only" ? 'true' : nothing}`);
    expect(code).toContain('this.indeterminate = false;');
    expect(code).toContain(`data-selection=\${this.indeterminate ? "indeterminate" : this.checked ? "checked" : "unchecked"}`);
  });
});

describe('Carbon shapes: a variant that paints outside its box', () => {
  it('pads story grid cells by the widest overflow on each side, so an open popover does not cover its neighbours', () => {
    // Figma paint boxes (left and top overflow, painted width and height) of a 16px icon with a popover to its left or right.
    const left = { nodeId: '1', name: 'Position=Left', width: 16, height: 16, paintBox: [298, 70, 314, 100] as [number, number, number, number] };
    const right = { nodeId: '2', name: 'Position=Right', width: 16, height: 16, paintBox: [0, 42, 318, 100] as [number, number, number, number] };
    expect(bleedOf([left, right])).toEqual([70, 302, 42, 298]);
  });

  it('leaves cells alone when nothing paints outside', () => {
    expect(bleedOf([{ nodeId: '1', name: 'a', width: 16, height: 16 }])).toBeUndefined();
    expect(bleedOf(undefined)).toBeUndefined();
  });
});

describe('Names from Figma that start with a number', () => {
  it('become valid identifiers (Ant Design\'s "50% height" property)', async () => {
    const { pascal } = await import('../src/generate/templates/common.ts');
    const { camel } = await import('../src/generate/templates/generic.ts');
    expect(camel('50% height')).toBe('height50');
    expect(pascal('404 page')).toBe('Page404');
    expect(pascal('16:9')).toBe('N169');
    expect(pascal('has icon')).toBe('HasIcon');
    for (const n of ['50% height', '404 page', '16:9', '2x large']) expect(camel(n)).toMatch(/^[A-Za-z_$][\w$]*$/);
  });
});
