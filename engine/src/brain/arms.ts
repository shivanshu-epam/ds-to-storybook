/**
 * The brain's actions: the ways a finding can be fixed. Each one is a style fix in the decisions file, made of Figma's
 * own values or Figma's own sizing modes (fill, hug) and nothing else, so a fix never invents a design.
 *
 * The same finding can need different arms in different places: a width the generated CSS gets wrong because the
 * flex layout shrinks it needs "exact", one where a later rule wins needs "important". Which arm works for which kind
 * of finding is what the brain learns (policy.ts).
 */
import type { Finding } from '../check/findings.ts';
import type { ExpectedLayer } from '../check/manifest.ts';
import { axisOf, onMainAxis, sizingOf } from './signature.ts';

export const ARMS = [
  { id: 'restate', title: 'Restate Figma\'s value', what: 'The property gets Figma\'s value (a size along the row also stops shrinking).' },
  { id: 'exact', title: 'Pin the size', what: 'Width or height, and its minimum and maximum, get Figma\'s size; the flex layout cannot change it.' },
  { id: 'important', title: 'Restate over every other rule', what: 'Figma\'s value, marked !important: for a value a state or a later rule overrides.' },
  { id: 'grow', title: 'Fill along the row', what: 'The layer fills what its siblings leave along its row (flex: 1 1 0), as Figma\'s "fill" does.' },
  { id: 'stretch', title: 'Fill across the row', what: 'The layer stretches across its row (align-self: stretch), as Figma\'s "fill" does.' },
  { id: 'pin', title: 'Freeze a hug size', what: 'A layer that hugs its content gets the size Figma gives it, in the variants where it differs.' },
  { id: 'ai', title: 'Ask the AI', what: 'Claude proposes a fix from the evidence and past attempts; kept only if the next measurement confirms it.' },
  { id: 'ask', title: 'Ask a person', what: 'No fix is tried: the finding is listed for a person to fix in Figma, accept, or report.' },
] as const;
export type ArmId = (typeof ARMS)[number]['id'];
/** The arms that write a fix without AI, in the order tried when nothing is known yet. "pin" stays an arm (past fixes
 * and the policy name it) but armsFor no longer offers it: see pinsSize in decisions.ts. */
export const FIX_ARMS: ArmId[] = ['restate', 'exact', 'important', 'grow', 'stretch', 'pin'];
export const isArm = (x: unknown): x is ArmId => ARMS.some((a) => a.id === x);

const SIZE = new Set(['width', 'height']);

/** The arms that can act on a finding, given the Figma layer it is about (in that variant). */
export function armsFor(f: Pick<Finding, 'property' | 'figma' | 'type' | 'expected' | 'status' | 'class'>, l: ExpectedLayer | undefined): ArmId[] {
  if (f.status !== 'open' || f.class !== 'generator' || !l || (l.hidden && f.property !== 'display')) return [];
  // A negative gap is drawn with margins (the generator does it): restating it as a gap cannot work.
  if ((f.property === 'column-gap' || f.property === 'row-gap') && typeof f.figma === 'number' && f.figma < 0) return [];
  const out: ArmId[] = [];
  const size = SIZE.has(f.property);
  if (f.figma !== undefined) {
    out.push('restate');
    if (size) out.push('exact');
    else if (f.property !== 'display') out.push('important');
  }
  if (size && f.figma === undefined && !l.rotated) {
    const axis = axisOf(f.property)!;
    const sizing = sizingOf(l, axis);
    if (sizing === 'FILL' && l.parentLayout) out.push(onMainAxis(l, axis) ? 'grow' : 'stretch');
    // A layer that hugs its content is not frozen at Figma's size ("pin", no longer offered): it would match this
    // variant and break with any other content. What makes the content's size differ is the generator's to fix.
  }
  return out;
}

/** The CSS a fix writes for its arm: declarations on the layer, and on the component inside it when it is nested. */
export function armDeclarations(arm: ArmId | undefined, property: string, value: string, l: Pick<ExpectedLayer, 'parentLayout' | 'nested'>): { decls: string[]; inner?: string[] } {
  const size = SIZE.has(property);
  const axis = axisOf(property);
  const main = size && axis !== undefined && onMainAxis(l, axis);
  const inner = size && l.nested ? [`${property}: 100%;`] : undefined;
  const withInner = (decls: string[]) => (inner ? { decls, inner } : { decls });
  switch (arm ?? 'restate') {
    case 'exact': return withInner([`${property}: ${value};`, `min-${property}: ${value};`, `max-${property}: ${value};`, 'flex: none;']);
    case 'important': return { decls: [`${property}: ${value} !important;`] };
    case 'ai': return { decls: [`${property}: ${value};`] };
    case 'grow': return withInner(['flex: 1 1 0px;', `min-${property}: 0;`, `max-${property}: none;`]);
    case 'stretch': return withInner(['align-self: stretch;', `${property}: auto;`, `max-${property}: none;`]);
    case 'pin': return withInner([`${property}: ${value};`, 'flex-shrink: 0;']);
    default: return withInner([`${property}: ${value};`, ...(main ? ['flex-shrink: 0;'] : [])]);
  }
}
