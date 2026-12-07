import { describe, expect, it } from 'vitest';

import type { FigmaNode } from '../src/figma/types.ts';
import { promoteOverriddenText } from '../src/generate/promote.ts';
import { genericTemplate, instanceRef, type RegistryEntry } from '../src/generate/templates/generic.ts';
import { loadTokens, TokenResolver } from '../src/generate/tokens.ts';
import { wcGeneric } from '../src/generate/wc/components.ts';
import { buildComponentSet } from '../src/ir/build.ts';
import type { IRComponentSet } from '../src/ir/types.ts';

const resolver = new TokenResolver(loadTokens({ variables: {} }));
const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
const target = (id: string, name: string) => ({ id, archetype: 'generic', figma: { page: 'p', componentSet: { id, name } } });
const build = (node: FigmaNode, names: Record<string, string> = {}) => buildComponentSet({ target: target(node.id, node.name), set: node, docFrames: [], componentNames: names, resolve: () => undefined });
const file = (r: ReturnType<typeof genericTemplate>, re: RegExp) => r.files.find((f) => re.test(f.path))!.content;
const variant = (values: Record<string, string>) => Object.entries(values).map(([k, v]) => `${k}=${v}`).join(', ');

// An item whose headline is fixed text (no text property), with a different sample per Type.
const itemVariant = (id: string, type: string, text: string): FigmaNode => ({
  id, name: variant({ Type: type }), type: 'COMPONENT', layoutMode: 'HORIZONTAL', layoutSizingHorizontal: 'FIXED', absoluteBoundingBox: box(200, 32),
  children: [{ id: `${id}t`, name: 'headline', type: 'TEXT', characters: text, absoluteBoundingBox: box(100, 20) }],
});
const itemNode: FigmaNode = {
  id: 'I:1', name: 'Item', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { Type: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Menu'] } },
  children: [itemVariant('I:2', 'Default', 'List item'), itemVariant('I:3', 'Menu', 'Menu item')],
};
// A button with a Disabled state.
const buttonNode: FigmaNode = {
  id: 'B:1', name: 'Btn', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { State: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Disabled'] } },
  children: ['Default', 'Disabled'].map((s, i) => ({ id: `B:${i + 2}`, name: `State=${s}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(80, 32), opacity: s === 'Disabled' ? 0.5 : 1, children: [] })),
};
// A panel that places both: the item stretched to fill with its own text, the button disabled while loading.
const panelVariant = (id: string, state: string): FigmaNode => ({
  id, name: variant({ State: state }), type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(320, 100),
  children: [
    { id: `${id}i`, name: 'item', type: 'INSTANCE', componentId: 'I:3', layoutSizingHorizontal: 'FILL', absoluteBoundingBox: box(320, 32), children: [{ id: `${id}it`, name: 'headline', type: 'TEXT', characters: 'Bubble tea', absoluteBoundingBox: box(100, 20) }] },
    { id: `${id}b`, name: 'action', type: 'INSTANCE', componentId: state === 'Loading' ? 'B:3' : 'B:2', absoluteBoundingBox: box(80, 32), children: [] },
    { id: `${id}x`, name: 'banner', type: 'INSTANCE', componentId: 'X:9', absoluteBoundingBox: box(320, 58), children: [] },
  ],
});
const panelNode: FigmaNode = {
  id: 'P:1', name: 'Panel', type: 'COMPONENT_SET',
  componentPropertyDefinitions: { State: { type: 'VARIANT', defaultValue: 'Open', variantOptions: ['Open', 'Loading'] } },
  children: [panelVariant('P:2', 'Open'), panelVariant('P:3', 'Loading')],
};
const names = { 'I:2': 'Type=Default', 'I:3': 'Type=Menu', 'B:2': 'State=Default', 'B:3': 'State=Disabled', 'X:9': 'Sentiment=Success' };

function setup() {
  const item = build(itemNode, names);
  const button = build(buttonNode, names);
  const panel = build(panelNode, names);
  const sets: IRComponentSet[] = [item, button, panel];
  const promoted = promoteOverriddenText(sets, (s) => s === item || s === panel);
  const registry = new Map<string, RegistryEntry>();
  for (const v of item.variants) registry.set(v.nodeId, { component: 'Item', importPath: '../Item/Item', kind: 'generic', set: item, template: 'generic' });
  for (const v of button.variants) registry.set(v.nodeId, { component: 'Btn', importPath: '../Btn/Btn', kind: 'action', set: button, template: 'action' });
  const lookup = (id: string) => registry.get(id);
  const instance = (part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; };
  const gen = (set: IRComponentSet, name: string) => genericTemplate({ fileKey: 'F', version: '1', sets: { main: set }, resolver, icons: new Map() }, name, { title: name, lookup, instance: instance as never });
  return { item, panel, promoted, gen };
}

describe('nested components as Figma places them', () => {
  it('makes fixed text that placements change a text prop, defaulting to each variant\'s own sample', () => {
    const { item, promoted, gen } = setup();
    expect(promoted.map((p) => [p.set.name, p.property, p.examples])).toEqual([['Item', 'Headline', ['Bubble tea']]]);
    expect(item.properties.find((p) => p.name === 'Headline')).toMatchObject({ type: 'TEXT', default: 'List item', promotedFrom: 'headline', promotedVaries: true });
    const r = gen(item, 'Item');
    const tsx = file(r, /Item\.tsx$/);
    expect(tsx).toContain('headline = (({"menu":"Menu item"} as Record<string, string>)[String(type)] ?? "List item")');
    expect(tsx).toContain('{headline}');
    // Lit: not set, the variant's own text.
    const wc = wcGeneric({ fileKey: 'F', version: '1', sets: { main: item }, resolver, icons: new Map() }, 'Item', r.core as never, { prefix: 'ds', packageName: 'p' }, () => undefined, (n) => `ds-${n.toLowerCase()}`);
    const lit = wc.files.find((f) => /ds-item\.ts$/.test(f.path))!.content;
    expect(lit).toContain('this.headline ?? ');
  });

  it('passes the text a placement shows, the disabled state its parent\'s props give it, and keeps resized or missing parts at their Figma size', () => {
    const { panel, gen } = setup();
    const r = gen(panel, 'Panel');
    const tsx = file(r, /Panel\.tsx$/);
    expect(tsx).toContain('<Item type="menu" headline="Bubble tea" />');
    expect(tsx).toContain('<Btn disabled={(({ "loading": true } as Record<string, boolean>)[String(state)] ?? false)} />');
    const css = file(r, /\.module\.css$/);
    // The item fills the panel's width, as Figma stretches it; the banner (a component not generated) keeps its size.
    expect(css).toContain('.root .item > *, .root .item ::part(root) {\n  width: 100%;\n}');
    expect(css).toMatch(/\.root \.banner \{[^}]*height: 58px;[^}]*width: 320px;/);
  });
});

describe('a placed checkbox field', () => {
  const fieldVariant = (id: string, type: string, state: string): FigmaNode => ({
    id, name: `Type=${type}, State=${state}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(200, 48),
    children: [{ id: `${id}c`, name: '_control', type: 'INSTANCE', componentId: 'CC:2', absoluteBoundingBox: box(20, 20), children: [] }],
  });
  const field = build({
    id: 'CF:1', name: 'CheckboxField', type: 'COMPONENT_SET',
    componentPropertyDefinitions: {
      'Has label#1:0': { type: 'BOOLEAN', defaultValue: false }, 'Label#2:0': { type: 'TEXT', defaultValue: 'Label' }, 'Value#3:0': { type: 'TEXT', defaultValue: 'Checkbox label' },
      Type: { type: 'VARIANT', defaultValue: 'Unselected', variantOptions: ['Unselected', 'Selected'] }, State: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Read-only'] },
    },
    children: [fieldVariant('CF:2', 'Unselected', 'Default'), fieldVariant('CF:3', 'Selected', 'Read-only')],
  }, { 'CC:2': 'Size=Md, Type=Unselected, State=Default' });
  const entry: RegistryEntry = { component: 'Checkbox', importPath: '../Checkbox/Checkbox', kind: 'checkbox', set: field, template: 'checkbox' };

  it('sets the checkbox\'s own props from the Figma placement: size of its control, label, heading, checked and read-only', () => {
    const ref = instanceRef(entry, { path: 'terms', parent: '', name: 'terms', type: 'INSTANCE', style: {} as never, instanceComponentId: 'CF:3', instanceProps: { Value: 'I agree', 'Has label': true, Label: 'Terms' } }, new Map());
    expect(ref.attrs).toEqual(['size="md"', 'label="I agree"', 'heading="Terms"', 'defaultChecked', 'readOnly']);
  });
});

describe('layers inside a layer a boolean shows', () => {
  it('are not hidden themselves: the panel\'s own presence shows or hides them', () => {
    const node: FigmaNode = {
      id: 'D:1', name: 'Picker', type: 'COMPONENT_SET',
      componentPropertyDefinitions: { 'Show panel#1:0': { type: 'BOOLEAN', defaultValue: false } },
      children: [{
        id: 'D:2', name: 'Default', type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(200, 40),
        children: [{ id: 'D:2p', name: 'panel', type: 'FRAME', visible: false, layoutMode: 'VERTICAL', componentPropertyReferences: { visible: 'Show panel#1:0' }, absoluteBoundingBox: box(200, 100),
          children: [{ id: 'D:2t', name: 'month', type: 'TEXT', characters: 'July 2026', absoluteBoundingBox: box(80, 20) }] }],
      }],
    };
    const set = build(node);
    expect(set.variants[0]!.parts.find((p) => p.path === 'panel/month')).toMatchObject({ hidden: true, hiddenByAncestor: true });
    const r = genericTemplate({ fileKey: 'F', version: '1', sets: { main: set }, resolver, icons: new Map() }, 'Picker', { title: 'Picker', instance: () => undefined });
    expect(file(r, /Picker\.tsx$/)).toMatch(/\{showPanel && \(\s*<div className=\{styles\.panel\}/);
    expect(file(r, /\.module\.css$/)).not.toMatch(/\.root \.month \{\s*display: none;/);
  });
});
