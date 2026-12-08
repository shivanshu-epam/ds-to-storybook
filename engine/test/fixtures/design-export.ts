// A small Figma file as the plugin exports it (REST shapes): a Button set (Size × State), a Badge set and a variable
// collection. `edit` changes it the way a designer would, to test change sets end to end with the real engine.
import type { ExportManifest } from '../../src/figma/export.ts';
import type { FigmaNode } from '../../src/figma/types.ts';
import { zip } from './zip.ts';

const solid = (r: number, g: number, b: number) => ({ type: 'SOLID', color: { r, g, b, a: 1 } });
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

function text(id: string, characters: string, x: number, y: number): FigmaNode {
  return { id, name: 'Label', type: 'TEXT', characters, absoluteBoundingBox: box(x, y, 60, 20), style: { fontFamily: 'Inter', fontWeight: 500, fontSize: 14, lineHeightPx: 20 }, fills: [solid(1, 1, 1)] } as FigmaNode;
}

function variant(id: string, name: string, x: number, y: number, o: { padding?: number; fill?: [number, number, number]; label?: string }): FigmaNode {
  const p = o.padding ?? 16;
  return {
    id, name, type: 'COMPONENT', absoluteBoundingBox: box(x, y, 100, 40), layoutMode: 'HORIZONTAL', itemSpacing: 8,
    paddingLeft: p, paddingRight: p, paddingTop: 10, paddingBottom: 10, primaryAxisAlignItems: 'CENTER', counterAxisAlignItems: 'CENTER',
    cornerRadius: 8, fills: [solid(...(o.fill ?? [0.06, 0.38, 1]))], strokes: [],
    children: [text(`${id}-t`, o.label ?? 'Button', x + p, y + 10)],
  } as unknown as FigmaNode;
}

export interface DesignOptions {
  buttonPadding?: number;
  /** Adds a Size=Large variant to Button. */
  buttonLarge?: boolean;
  badgeFill?: [number, number, number];
  /** Moves the Button set on the canvas (no real change). */
  moveButton?: number;
  /** A new Chip component set. */
  chip?: boolean;
  primary?: { r: number; g: number; b: number };
}

export function design(o: DesignOptions = {}): { manifest: ExportManifest; pages: FigmaNode[] } {
  const dx = o.moveButton ?? 0;
  const buttons = [
    variant('10:1', 'Size=Small, State=Default', 20 + dx, 20, { padding: o.buttonPadding }),
    variant('10:2', 'Size=Small, State=Disabled', 140 + dx, 20, { padding: o.buttonPadding, fill: [0.8, 0.8, 0.8] }),
    ...(o.buttonLarge ? [variant('10:3', 'Size=Large, State=Default', 260 + dx, 20, { padding: 24 })] : []),
  ];
  const sizes = o.buttonLarge ? ['Small', 'Large'] : ['Small'];
  const button = {
    id: '10:0', name: 'Button', type: 'COMPONENT_SET', absoluteBoundingBox: box(0 + dx, 0, 400, 80), description: 'Triggers an action.',
    componentPropertyDefinitions: { Size: { type: 'VARIANT', defaultValue: 'Small', variantOptions: sizes }, State: { type: 'VARIANT', defaultValue: 'Default', variantOptions: ['Default', 'Disabled'] } },
    children: buttons,
  } as unknown as FigmaNode;
  const badge = {
    id: '20:0', name: 'Badge', type: 'COMPONENT_SET', absoluteBoundingBox: box(0, 200, 300, 60), description: 'A short status label.',
    componentPropertyDefinitions: { Tone: { type: 'VARIANT', defaultValue: 'Info', variantOptions: ['Info', 'Success'] } },
    children: [
      variant('20:1', 'Tone=Info', 20, 210, { fill: o.badgeFill ?? [0.9, 0.95, 1], label: 'Info', padding: 8 }),
      variant('20:2', 'Tone=Success', 140, 210, { fill: [0.85, 1, 0.9], label: 'Done', padding: 8 }),
    ],
  } as unknown as FigmaNode;
  const chip = {
    id: '30:0', name: 'Chip', type: 'COMPONENT_SET', absoluteBoundingBox: box(0, 400, 300, 60), description: '',
    componentPropertyDefinitions: { Selected: { type: 'VARIANT', defaultValue: 'False', variantOptions: ['False', 'True'] } },
    children: [variant('30:1', 'Selected=False', 20, 410, { label: 'Chip' }), variant('30:2', 'Selected=True', 140, 410, { label: 'Chip', fill: [0.2, 0.2, 0.2] })],
  } as unknown as FigmaNode;
  const page: FigmaNode = { id: '1:0', name: 'Components', type: 'CANVAS', children: [button, badge, ...(o.chip ? [chip] : [])] } as FigmaNode;
  const sets = [button, badge, ...(o.chip ? [chip] : [])];
  const components: ExportManifest['components'] = {};
  const componentSets: ExportManifest['componentSets'] = {};
  for (const s of sets) {
    componentSets[s.id] = { key: `k${s.id}`, name: s.name };
    for (const v of s.children ?? []) components[v.id] = { key: `k${v.id}`, name: v.name, componentSetId: s.id };
  }
  const primary = o.primary ?? { r: 0.06, g: 0.38, b: 1 };
  const manifest: ExportManifest = {
    format: 'ds-sync/figma-export@1', plugin: '0.5.0', fileKey: 'DESIGNKEY', fileName: 'Acme Design', exportedAt: '2026-12-07T10:00:00Z',
    pages: [{ id: '1:0', name: 'Components', file: 'pages/0.json' }], components, componentSets, styles: {}, styleNodes: {},
    variables: { meta: {
      variableCollections: { 'C:1': { id: 'C:1', name: 'Brand', modes: [{ modeId: 'm1', name: 'Light' }], defaultModeId: 'm1', variableIds: ['V:1'] } },
      variables: { 'V:1': { id: 'V:1', name: 'color/primary', variableCollectionId: 'C:1', resolvedType: 'COLOR', valuesByMode: { m1: { ...primary, a: 1 } }, codeSyntax: {}, scopes: ['ALL_SCOPES'] } },
    } } as unknown as ExportManifest['variables'],
    renders: { svg: [], png: { scale: 2, ids: sets.flatMap((s) => (s.children ?? []).map((v) => v.id)) } },
  };
  return { manifest, pages: [page] };
}

const safe = (id: string) => id.replace(/:/g, '-').replace(/;/g, '_');

/** The export zip; extra manifest fields (an @2 review, a binding) can be added. */
export function designZip(o: DesignOptions = {}, extra: Partial<ExportManifest> = {}): Buffer {
  const { manifest, pages } = design(o);
  const m = { ...manifest, ...extra };
  const files: Record<string, string | Buffer> = { 'export.json': JSON.stringify(m) };
  pages.forEach((p, i) => { files[`pages/${i}.json`] = JSON.stringify(p); });
  // A PNG per variant whose bytes name the version (to check which render a composed export keeps).
  for (const id of m.renders.png.ids) files[`png/${safe(id)}@2x.png`] = Buffer.from(`png ${id} pad=${o.buttonPadding ?? 16} badge=${(o.badgeFill ?? []).join(',')}`);
  return zip(files);
}
