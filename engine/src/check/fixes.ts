/**
 * Style fixes: from findings to entries in the decisions file, and from those entries to CSS.
 *
 * A fix restates Figma's value for a layer. It targets the fewest variant properties that decide Figma's value (one
 * rule per size, not one per variant), and only the combinations where the check found a difference. Emitted last in
 * the component's CSS with one more class, so it outranks the generated rules; a fix for a base state (State=Enabled)
 * excludes the other states, which the generated CSS lets inherit from it.
 */
import { createHash } from 'node:crypto';

import { armDeclarations, type ArmId } from '../brain/arms.ts';
import { axisOf, sizingOf } from '../brain/signature.ts';
import type { FixProperty, StyleFix } from '../decisions/decisions.ts';
import { ruleSelector, type StyleModel } from '../generate/styles.ts';
import { fontStack } from '../generate/tokens.ts';
import { styleFixReaches, type Finding } from './findings.ts';
import type { ComponentCheck, ExpectedLayer, ExpectedVariant } from './manifest.ts';

/** A fix's id in the app: its set, layer, property and the variants it reaches. */
export const fixId = (set: string, f: Pick<StyleFix, 'layer' | 'type' | 'property' | 'when'>) => `x${createHash('sha1').update([set, f.layer, f.type ?? '', f.property, JSON.stringify(f.when)].join('|')).digest('hex').slice(0, 10)}`;

/** The CSS property a finding's fix sets: an edge or a shadow is one box-shadow (the generator draws both with it). */
export const fixProperty = (finding: string) => (finding === 'stroke' || finding === 'shadow' ? 'box-shadow' : finding);

/** Figma's edge and shadows as one CSS box-shadow, from the check's values (see edgeOf in manifest.ts). */
export function edgeCss(stroke: string | undefined, shadow: string | undefined): string | undefined {
  const out: string[] = [];
  if (stroke) {
    const [t = 0, r = 0, b = 0, l = 0] = stroke.split(/\s+/).slice(0, 4).map(Number);
    const [, , , , color = '#000000', align = 'inside'] = stroke.split(/\s+/);
    const px = (n: number) => `${Math.round(n * 100) / 100}px`;
    if (t === r && r === b && b === l) {
      if (align === 'outside') out.push(`0 0 0 ${px(t)} ${color}`);
      else if (align === 'center') out.push(`0 0 0 ${px(t / 2)} ${color}`, `inset 0 0 0 ${px(t / 2)} ${color}`);
      else out.push(`inset 0 0 0 ${px(t)} ${color}`);
    } else {
      if (t) out.push(`inset 0 ${px(t)} 0 0 ${color}`);
      if (b) out.push(`inset 0 ${px(-b)} 0 0 ${color}`);
      if (l) out.push(`inset ${px(l)} 0 0 0 ${color}`);
      if (r) out.push(`inset ${px(-r)} 0 0 0 ${color}`);
    }
  }
  for (const x of shadow ? shadow.split(' | ') : []) {
    const [sx, sy, blur, spread, color, inset] = x.split(/\s+/);
    out.push(`${inset ? 'inset ' : ''}${sx}px ${sy}px ${blur}px ${spread}px ${color}`);
  }
  return out.length ? out.join(', ') : undefined;
}

/** Figma's value of a property for a layer in one variant (what a fix would restate). */
export function figmaValue(l: ExpectedLayer, property: string): number | string | undefined {
  if (property === 'display') return l.hidden ? 'none' : 'shown';
  if (l.hidden) return undefined;
  if (property === 'box-shadow') return edgeCss(l.styles.stroke as string | undefined, l.styles.shadow as string | undefined) ?? 'none';
  if (property === 'width' || property === 'height') {
    const i = property === 'width' ? 0 : 1;
    const fixed = l.sizing[i] === 'FIXED' || (!l.sizing[i] && l.type !== 'TEXT');
    return fixed ? l.box[i + 2] : undefined;
  }
  return l.styles[property as keyof ExpectedLayer['styles']];
}

/** The value an arm restates for a layer: Figma's value, Figma's size for a layer that hugs ("pin"), or Figma's sizing
 * mode for one that fills ("grow", "stretch"). Undefined where the arm has nothing to restate. */
export function armValue(arm: ArmId | undefined, l: ExpectedLayer, property: string): number | string | undefined {
  if (arm === 'grow' || arm === 'stretch' || arm === 'pin') {
    const axis = axisOf(property);
    if (l.hidden || axis === undefined) return undefined;
    const sizing = sizingOf(l, axis);
    if (arm === 'pin') return sizing === 'HUG' ? l.box[axis + 2] : undefined;
    return sizing === 'FILL' ? 'FILL' : undefined;
  }
  return figmaValue(l, property);
}

export function cssValue(property: string, v: number | string): string {
  if (v === 'FILL') return 'fill';
  if (typeof v === 'number') return property === 'opacity' || property === 'font-weight' ? String(v) : `${v}px`;
  if (property === 'font-family') return fontStack(v);
  return v;
}

/** A layer that shows without a value Figma states for the property (a size that hugs or fills). */
const NONE = '\u0000none';
const same = (a: number | string | undefined, b: number | string | undefined) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.01 : a === b);
const layerIn = (v: ExpectedVariant, layer: string, type?: string, copy = 0) => v.layers.find((l) => l.layer === layer && l.copy === copy && (layer === '' || !type || l.type === type));
const reachable = (c: ComponentCheck, v: ExpectedVariant) => Object.entries(c.unreachable).every(([a, vals]) => !vals.includes(v.values[a] ?? ''));
const matches = (v: ExpectedVariant, when: Record<string, string>) => Object.entries(when).every(([k, x]) => v.values[k] === x);

function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) for (const s of [...out]) out.push([...s, item]);
  return out.sort((a, b) => a.length - b.length);
}

/** The arm a group of findings (same layer, copy and property) gets, and the kind of finding it is; none to leave it. */
export type ChooseArm = (group: Finding[], layer: ExpectedLayer | undefined) => { arm: ArmId; signature?: string } | undefined;

/** Without a brain: restate Figma's value where a fix can (the loop before the brain). */
const restateOnly: ChooseArm = (group) => (group[0]!.fix === 'override' ? { arm: 'restate' } : undefined);

/**
 * New fixes for a component's open findings (skip: findings not to fix). choose picks each group's arm (the brain);
 * unfixable: findings no fix can target, with why.
 */
export function deriveFixes(comp: ComponentCheck & { name: string }, findings: Finding[], skip: Set<string>, date: string, choose: ChooseArm = restateOnly, by?: string): { fixes: StyleFix[]; unfixable: Map<string, string>; chosen: Map<string, ArmId> } {
  const fixes: StyleFix[] = [];
  const unfixable = new Map<string, string>();
  /** Finding id → the arm chosen for it (whether a fix could be written or not). */
  const chosen = new Map<string, ArmId>();
  const candidates = findings.filter((f) => f.component === comp.name && f.status === 'open' && f.class === 'generator' && styleFixReaches(f) && !skip.has(f.id));
  const groups = new Map<string, Finding[]>();
  for (const f of candidates) {
    const k = `${f.layer}\u0000${f.type}\u0000${f.copy ?? 0}\u0000${fixProperty(f.property)}`;
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }
  const usable = comp.variants.filter((v) => reachable(comp, v));
  const axes = comp.axes.slice(0, 8);
  for (const all of groups.values()) {
    const { layer = '', type, copy = 0 } = all[0]!;
    const first = usable.find((v) => v.nodeId === all[0]!.nodeId);
    const pick = choose(all, first ? layerIn(first, layer, type, copy) : undefined);
    if (!pick) continue;
    const { arm, signature } = pick;
    for (const f of all) chosen.set(f.id, arm);
    const fs = all;
    const property = fixProperty(fs[0]!.property);
    // Every variant the fix could reach: where the layer shows without a value the arm restates (it hugs its content,
    // say), a fix must not reach it. Where it is hidden, the fix does not matter.
    const pairs = usable.flatMap((v) => {
      const l = layerIn(v, layer, type, copy);
      if (!l || (l.hidden && property !== 'display')) return [];
      return [{ v, x: armValue(arm, l, property) ?? NONE }];
    });
    // The fewest variant properties that decide the value for this layer.
    const S = subsets(axes).find((s) => {
      const seen = new Map<string, number | string>();
      return pairs.every(({ v, x }) => { const k = s.map((a) => v.values[a]).join('\u0000'); const prev = seen.get(k); if (prev === undefined) { seen.set(k, x); return true; } return same(prev, x); });
    });
    const byCombo = new Map<string, { when: Record<string, string>; fs: Finding[] }>();
    for (const f of fs) {
      const v = usable.find((x) => x.nodeId === f.nodeId);
      if (!v) { unfixable.set(f.id, 'This variant\'s state has no selector in the generated CSS, so a fix cannot target it.'); continue; }
      if (!S) { unfixable.set(f.id, 'Variants with the same property values differ in Figma, so no selector can tell them apart.'); continue; }
      const when = Object.fromEntries(S.map((a) => [a, v.values[a]!]));
      const k = JSON.stringify(when);
      byCombo.set(k, { when, fs: [...(byCombo.get(k)?.fs ?? []), f] });
    }
    for (const { when, fs: group } of byCombo.values()) {
      const x = pairs.find((p) => matches(p.v, when))?.x;
      if (x === undefined || x === NONE || (property === 'display' && x !== 'none')) { for (const f of group) unfixable.set(f.id, 'Figma shows the layer: a style fix can hide a layer, not render one.'); continue; }
      const how = arm === 'grow' || arm === 'stretch' ? `fills it as Figma does (${arm === 'grow' ? 'along' : 'across'} the row)` : arm === 'pin' ? `gives it Figma's size (${x}px)` : `restates Figma's value${arm === 'exact' ? ', pinned' : arm === 'important' ? ' over every other rule' : ''}`;
      fixes.push({
        layer, ...(type && layer ? { type } : {}), when, property: property as FixProperty, value: cssValue(property, x), figma: x,
        ...(group[0]!.actual ? { was: group[0]!.actual } : {}), findings: group.map((f) => f.id),
        ...(arm !== 'restate' ? { arm } : {}), ...(copy ? { copy } : {}), ...(signature ? { signature } : {}), status: 'auto',
        reason: `Figma ${group[0]!.expected}; the generated CSS gave ${group[0]!.actual}${group.length > 1 ? ` (${group.length} variants)` : ''}. The fix ${how}.`, ...(by ? { by } : {}), date,
      });
    }
  }
  return { fixes, unfixable, chosen };
}

export interface FixContext {
  model: StyleModel;
  check: ComponentCheck;
  /** The CSS role of a Figma layer path ("root" for ""), or undefined when the layer is not rendered. */
  roleOf: (layer: string, type?: string) => string | undefined;
  /** The token for a colour the fix's layer takes from a variable (its fill, or its stroke for an edge), in the variants
   * the fix reaches: var(--x), or undefined when Figma draws that colour without one. */
  token?: (fix: StyleFix, paint: 'fill' | 'stroke', colour: string) => string | undefined;
}

/**
 * A fix's value with each colour Figma takes from a variable restated as its token, so the fix follows the theme like the
 * rest of the CSS (the Tokens check counts a fixed colour where Figma binds a variable as a miss). Fixes saved before the
 * generator drew each variant in its own mode of a variable (Carbon's tags) hold the colour itself.
 */
function withTokens(fix: StyleFix, l: ExpectedLayer, o: FixContext): string {
  const paint = fix.property === 'box-shadow' ? 'stroke' : fix.property === 'background-color' || fix.property === 'color' ? 'fill' : undefined;
  const bound: string[] = l.bound ?? [];
  if (!paint || !o.token || !bound.includes(paint === 'stroke' ? 'stroke' : fix.property)) return fix.value;
  return fix.value.replace(/#[0-9a-f]{6}(?:[0-9a-f]{2})?\b/gi, (c) => o.token!(fix, paint, c.toLowerCase()) ?? c);
}

/**
 * The CSS for a component's fixes, and the fixes left out (their layer is gone, or Figma has another value now: the
 * fix was for a value Figma no longer has).
 */
export function fixesCss(fixes: StyleFix[], o: FixContext): { css: string; applied: StyleFix[]; dropped: { fix: StyleFix; why: string }[] } {
  const applied: StyleFix[] = [];
  const dropped: { fix: StyleFix; why: string }[] = [];
  const rules: { weight: number; text: string }[] = [];
  const stateOf = new Map(o.model.stateAxes.map((sa) => [sa.figma, sa]));
  for (const fix of fixes) {
    const role = fix.layer === '' ? 'root' : o.roleOf(fix.layer, fix.type);
    if (!role) { dropped.push({ fix, why: `the layer "${fix.layer}" is not rendered any more` }); continue; }
    const targets = o.check.variants.filter((v) => matches(v, fix.when)).map((v) => layerIn(v, fix.layer, fix.type, fix.copy ?? 0)).filter((l): l is ExpectedLayer => Boolean(l));
    const shown = targets.filter((l) => !l.hidden || fix.property === 'display');
    // An AI fix's value is its own (checked by the measurement that kept it), not one Figma states for the property.
    const values = fix.arm === 'ai' ? shown.map(() => fix.figma) : shown.map((l) => armValue(fix.arm, l, fix.property));
    if (!shown.length) { dropped.push({ fix, why: 'no variant it applies to has this layer any more' }); continue; }
    if (values.some((x) => x === undefined || !same(x, fix.figma))) { dropped.push({ fix, why: `Figma has another value now (${[...new Set(values.map((x) => x ?? 'its content\'s size'))].join(', ')}; the fix restated ${fix.figma})` }); continue; }
    // A base state's rule reaches every state in the generated CSS: the fix excludes the others.
    const exclude: string[] = [];
    let weight = Object.keys(fix.when).length + (fix.copy ? 50 : 0);
    for (const [axis, value] of Object.entries(fix.when)) {
      const sa = stateOf.get(axis);
      if (!sa) continue;
      const sel = sa.states[value];
      if (sel && sel !== 'skip') { weight += 100; continue; }
      for (const other of Object.values(sa.states)) {
        if (!other || other === 'skip') continue;
        exclude.push(other.target === 'root' ? `:not(${other.selector})` : `:not(:has(.${other.target}${other.selector}))`);
      }
    }
    const base = ruleSelector(o.model, role, fix.when);
    if (fix.copy && base.includes(',')) { dropped.push({ fix, why: 'a copy inside a nested component has no selector of its own' }); continue; }
    const rootClass = `.${o.model.rootClass ?? 'root'}`;
    const selector = `${rootClass}${rootClass}${exclude.length ? `:where(${[...new Set(exclude)].join('')})` : ''}${base.slice(rootClass.length)}${fix.copy ? `[data-copy="${fix.copy}"]` : ''}`;
    const first = targets[0]!;
    const { decls, inner } = armDeclarations(fix.arm, fix.property, withTokens(fix, first, o), first);
    const figma = fix.figma === 'FILL' ? 'fill' : typeof fix.figma === 'number' && fix.property !== 'opacity' && fix.property !== 'font-weight' ? `${fix.figma}px` : fix.figma;
    rules.push({ weight, text: `${selector} { ${decls.join(' ')} } /* Figma ${figma}${fix.was ? `, was ${fix.was}` : ''}${fix.arm && fix.arm !== 'restate' ? ` (${fix.arm})` : ''} */` });
    // A nested component sits in a wrapper the size goes on: the component fills it.
    if (inner) rules.push({ weight, text: `${selector} > * { ${inner.join(' ')} }` });
    applied.push(fix);
  }
  if (!rules.length) return { css: '', applied, dropped };
  const css = [
    '/* Style fixes from "ds-sync check" (ds-sync.decisions.json, "fixes"): each restates Figma\'s value where the generated',
    '   CSS differed. One more class than the rules above, so they win; listed for review, and reverted there. */',
    ...rules.sort((a, b) => a.weight - b.weight).map((r) => r.text),
  ].join('\n');
  return { css: `${css}\n`, applied, dropped };
}
