/**
 * The kind of a finding: what the brain learns about. Two findings with the same signature are the same problem in
 * different places (a nested component that fills its row but is drawn too narrow, in Ant's Menu and in Carbon's
 * Tabs), so a strategy that fixed one is the one to try first on the other.
 *
 * A signature holds no names and no values: no component, layer, colour or size. It can leave the project (the shared
 * prior, an opt-in share file) without saying anything about the design system it came from.
 *
 *   layout/width | instance | fill | main | nested | first | flow
 *   └ dimension/property      │      │      │       │        │      └ positioned by its siblings (flow) or not (free)
 *                 layer kind ─┘      │      │       │        └ the first of a repeated layer, or a copy
 *                 sizing on the axis ┘      │       └ a nested generated component, or the component's own layer
 *                 the parent's layout on that axis (main, cross), or its direction for other properties
 */
import type { Finding } from '../check/findings.ts';
import type { ExpectedLayer } from '../check/manifest.ts';

const SHAPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'POLYGON', 'REGULAR_POLYGON', 'ELLIPSE', 'RECTANGLE']);

const family = (p: string) => (p.startsWith('padding-') ? 'padding' : p === 'column-gap' || p === 'row-gap' ? 'gap' : p);

const kindOf = (type: string | undefined) => {
  if (!type) return 'layer';
  if (type === 'TEXT') return 'text';
  if (type === 'INSTANCE') return 'instance';
  if (SHAPES.has(type)) return 'shape';
  return 'frame';
};

/** The axis a property is measured on: 0 across, 1 down, undefined for values that have none. */
export const axisOf = (property: string): 0 | 1 | undefined => (property === 'width' || property === 'x' || property === 'column-gap' ? 0 : property === 'height' || property === 'y' || property === 'row-gap' ? 1 : undefined);

/** Figma's sizing of a layer on an axis, with Figma's defaults outside auto-layout (a text hugs, anything else is fixed). */
export const sizingOf = (l: Pick<ExpectedLayer, 'sizing' | 'type'>, axis: 0 | 1) => l.sizing[axis] || (l.type === 'TEXT' ? 'HUG' : 'FIXED');

/** Whether the axis is the parent's main axis (the one its children line up on). */
export const onMainAxis = (l: Pick<ExpectedLayer, 'parentLayout'>, axis: 0 | 1) => (axis === 0 ? l.parentLayout === 'HORIZONTAL' : l.parentLayout === 'VERTICAL');

export function signatureOf(f: Pick<Finding, 'dimension' | 'property' | 'type' | 'copy'>, l?: ExpectedLayer): string {
  const axis = axisOf(f.property);
  const sizing = l && axis !== undefined && (f.property === 'width' || f.property === 'height') ? sizingOf(l, axis).toLowerCase() : '-';
  const parent = !l?.parentLayout ? 'none' : axis === undefined ? l.parentLayout.toLowerCase() : onMainAxis(l, axis) ? 'main' : 'cross';
  return [`${f.dimension}/${family(f.property)}`, kindOf(l?.type ?? f.type), sizing, parent, l?.nested ? 'nested' : 'own', f.copy ? 'copy' : 'first', l?.free ? 'free' : 'flow'].join('|');
}

/** The coarse kind: dimension and property family only. What the brain falls back on for a signature it has not seen. */
export const coarseOf = (signature: string) => signature.split('|')[0]!;

/** A signature in words, for the app and the CLI. */
export function describeSignature(signature: string): string {
  const [what = '', kind = '', sizing = '', parent = '', nested = '', copy = '', flow = ''] = signature.split('|');
  const [, property = what] = what.split('/');
  const bits = [`${property} of ${kind === 'instance' ? 'a nested component' : `a ${kind}`}`];
  if (sizing !== '-') bits.push(`that ${sizing === 'fill' ? 'fills' : sizing === 'hug' ? 'hugs its content' : 'has a fixed size'}`);
  if (parent === 'main' || parent === 'cross') bits.push(`on its row's ${parent} axis`);
  if (nested === 'nested' && kind !== 'instance') bits.push('(nested)');
  if (copy === 'copy') bits.push('(a repeated copy)');
  if (flow === 'free') bits.push('(positioned freely)');
  return bits.join(' ');
}
