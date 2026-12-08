// Shapes from Ant Design's Figma library that the generic template once got wrong: a link whose label a boolean
// property turns off (Breadcrumb Link, Label=false leaves only the icon), and a button holding a badge (Float Button,
// "21"), whose name must contain the text people see in it.
import { describe, expect, it } from 'vitest';

import type { FigmaNode } from '../src/figma/types.ts';
import { genericTemplate, instanceRef, type GenericCore, type RegistryEntry } from '../src/generate/templates/generic.ts';
import { loadTokens, TokenResolver } from '../src/generate/tokens.ts';
import { wcGeneric } from '../src/generate/wc/components.ts';
import { buildComponentSet } from '../src/ir/build.ts';

const resolver = new TokenResolver(loadTokens({ variables: {} }));
const box = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h });
const build = (node: FigmaNode, names: Record<string, string> = {}) => buildComponentSet({ target: { id: node.id, archetype: 'generic', figma: { page: 'p', componentSet: { id: node.id, name: node.name } } }, set: node, docFrames: [], componentNames: names, resolve: () => undefined });
const ctx = (main: ReturnType<typeof build>) => ({ fileKey: 'F', version: '1', sets: { main }, resolver, icons: new Map() });
const file = (r: ReturnType<typeof genericTemplate>, re: RegExp) => r.files.find((f) => re.test(f.path))!.content;
const wcFile = (core: GenericCore, name: string, instance: unknown) =>
  wcGeneric(ctx(core.set) as never, name, core, { prefix: 'ds', packageName: 'p' }, instance as never, (c) => `ds-${c.toLowerCase()}`).files.find((f) => f.path.endsWith('.ts') && !f.path.endsWith('.stories.ts'))!.content;

describe('Ant shapes: a link whose label a boolean turns off', () => {
  const variant = (state: string, i: number): FigmaNode => ({
    id: `B:${i + 2}`, name: `State=${state}`, type: 'COMPONENT', layoutMode: 'HORIZONTAL', absoluteBoundingBox: box(120, 22),
    children: [
      { id: `B:${i + 2}i`, name: 'icon', type: 'RECTANGLE', absoluteBoundingBox: box(14, 14) },
      { id: `B:${i + 2}t`, name: 'label', type: 'TEXT', characters: 'Breadcrumb Link', componentPropertyReferences: { characters: 'Text#1:0', visible: 'Label#2:0' }, absoluteBoundingBox: box(100, 22) },
    ],
  } as FigmaNode);
  const node: FigmaNode = {
    id: 'B:1', name: 'Breadcrumb Link', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { State: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Hover'] }, 'Label#2:0': { type: 'BOOLEAN', defaultValue: true }, 'Text#1:0': { type: 'TEXT', defaultValue: 'Breadcrumb Link' } },
    children: ['Default', 'Hover'].map(variant),
  } as FigmaNode;
  const r = genericTemplate(ctx(build(node)), 'BreadcrumbLink', { title: 'BreadcrumbLink', instance: () => undefined, behavior: 'link' });

  it('is named by its text (aria-label), so it keeps a name with the label off', () => {
    const tsx = file(r, /BreadcrumbLink\.tsx$/);
    expect(tsx).toContain("aria-label={typeof text === 'string' && rest.href !== undefined ? text : undefined}");
    expect((r.core as GenericCore).nameFrom).toBe('text');
    expect(wcFile(r.core as GenericCore, 'BreadcrumbLink', () => undefined)).toContain('aria-label=${this.accessibleLabel ?? (this.href ? this.text : nothing)}');
  });
});

describe('Ant shapes: a button holding a badge', () => {
  const badgeNode: FigmaNode = {
    id: 'G:1', name: 'Badge', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { Type: { type: 'VARIANT', defaultValue: 'Small', variantOptions: ['Small'] } },
    children: [{ id: 'G:2', name: 'Type=Small', type: 'COMPONENT', absoluteBoundingBox: box(20, 16), children: [{ id: 'G:2t', name: 'count', type: 'TEXT', characters: '21', absoluteBoundingBox: box(14, 16) }] }],
  } as FigmaNode;
  const badge = build(badgeNode);
  const reg = new Map<string, RegistryEntry>([['G:2', { component: 'Badge', importPath: '../Badge/Badge', kind: 'generic', set: badge }]]);
  const lookup = (x: string) => reg.get(x);
  const instance = (part: { instanceComponentId?: string }) => { const e = part.instanceComponentId ? reg.get(part.instanceComponentId) : undefined; return e ? instanceRef(e, part as never, new Map(), lookup) : undefined; };
  const node: FigmaNode = {
    id: 'F:1', name: 'Float Button', type: 'COMPONENT_SET',
    componentPropertyDefinitions: { Shape: { type: 'VARIANT', defaultValue: 'Square', variantOptions: ['Square', 'Circle'] }, 'Description#2:0': { type: 'BOOLEAN', defaultValue: false }, 'Description text#1:0': { type: 'TEXT', defaultValue: 'Help' } },
    children: ['Square', 'Circle'].map((shape, i) => ({
      id: `F:${i + 2}`, name: `Shape=${shape}`, type: 'COMPONENT', layoutMode: 'VERTICAL', absoluteBoundingBox: box(40, 40),
      children: [
        { id: `F:${i + 2}t`, name: 'help', type: 'TEXT', characters: 'Help', visible: false, componentPropertyReferences: { characters: 'Description text#1:0', visible: 'Description#2:0' }, absoluteBoundingBox: box(30, 16) },
        { id: `F:${i + 2}b`, name: 'badge', type: 'INSTANCE', componentId: 'G:2', absoluteBoundingBox: box(20, 16), children: [] },
      ],
    } as FigmaNode)),
  } as FigmaNode;
  const r = genericTemplate(ctx(build(node, { 'G:2': 'Type=Small' })), 'FloatButton', { title: 'FloatButton', lookup, instance: instance as never, behavior: 'button' });
  const core = r.core as GenericCore;

  it('is named from its content: the hidden label text, then the badge as people see it', () => {
    const tsx = file(r, /FloatButton\.tsx$/);
    expect(core.nameToggle).toBe('description');
    // No aria-label: it would leave out the "21" people see (WCAG 2.5.3, label in name).
    expect(tsx).not.toContain('aria-label={typeof descriptionText');
    expect(tsx).toContain("{!description && <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' }}>{descriptionText}</span>}");
    expect(tsx).toContain('<Badge');
  });

  it('does the same in Web Components', () => {
    const el = wcFile(core, 'FloatButton', instance);
    expect(el).toContain('aria-label=${this.accessibleLabel ?? nothing}');
    expect(el).toContain('${this.description ? nothing : html`<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap">${this.descriptionText}</span>`}');
  });
});
