/**
 * Variant styles -> compact CSS.
 *
 * For every (part, CSS property) the generator finds the smallest set of Figma
 * axes the value actually depends on, then emits one rule per combination of
 * those axes. Padding that only varies by Size becomes three rules, not 180.
 * State axes become selectors (":hover", ":disabled", "[data-state=open]"...)
 * supplied by the archetype template.
 */
import type { IRPart, IRStyle, IRValue, IRVariant } from '../ir/types.ts';
import { fontStack, type TokenResolver } from './tokens.ts';

export interface StateSelector {
  /** Role the selector applies to ("root" or a part role). */
  target: string;
  /** Appended to the target, e.g. ':is(:hover, [data-force-state~="hover"])'. */
  selector: string;
}

export interface VariantAxis {
  figma: string;
  /** data attribute name without the data- prefix. */
  attr: string;
  values: Record<string, string>;
}

export interface StateAxis {
  figma: string;
  /** Figma value -> selector; null = the base state; "skip" = do not generate (no code equivalent). */
  states: Record<string, StateSelector | null | 'skip'>;
}

export interface Found {
  style: IRStyle;
  part?: IRPart;
  /** Style of the parent node (needed by kind "node" for auto-layout sizing and absolute positions). */
  parentStyle?: IRStyle;
}

export interface RoleDef {
  role: string;
  /**
   * box / text / icon: fixed vocabularies used by archetype templates.
   * node: full generic rendering of any Figma layer (layout, sizing, position, paint, text).
   */
  kind: 'box' | 'text' | 'icon' | 'node';
  /** Finds this role's node in a variant. Return undefined when the part is absent. */
  find: (v: IRVariant) => Found | undefined;
  /** Ancestor role, for composing state selectors. Root is implicit. */
  parent?: string;
  /** Emit width/height from Figma (fixed-size parts such as a checkbox box). */
  fixedSize?: boolean;
  /** Emit min-height from Figma (controls with a fixed height). */
  minHeight?: boolean;
  /** Part is optional: absent or hidden variants get display:none. */
  presence?: boolean;
  /** Style hidden layers too (optional slots rendered only when a prop is passed). */
  includeHidden?: boolean;
  /** Display used when present (default: flex for auto-layout, else inline-flex). */
  display?: string;
  /** Extra hints for token matching, e.g. ["interactive"]. */
  hint?: string[];
  /** Box around a nested generated component: only its size and position (the component paints itself). */
  layoutOnly?: boolean;
  /** A shape (boolean operation) wrapping icons: Figma paints the icons with the shape's fill, so it sets color, not a background. */
  shapeGroup?: boolean;
  /** An icon inside such a shape: it takes the shape's colour. */
  inheritColor?: boolean;
  /** Figma overlaps this layer's children (negative item spacing) in some variant: see "--ds-overlap-x/y". */
  overlap?: boolean;
  /** Position among its siblings in a variant, when Figma reorders them between variants (CSS order). */
  order?: (v: IRVariant) => number | undefined;
  /**
   * A layer inside a nested component that this component restyles: the selector after the host's role
   * (" [data-layer=…]" in React, a ::part in Web Components), and the only CSS properties it may set.
   */
  inner?: { host: string; layer: string; props: string[] };
}

export interface StyleModel {
  /** Class of the element that carries the data attributes (default "root"). Role "root" refers to it. */
  rootClass?: string;
  axes: VariantAxis[];
  stateAxes: StateAxis[];
  roles: RoleDef[];
}

export interface StyleResult {
  css: string;
  /** role.property -> Figma axes it depends on (for docs and review). */
  dependencies: Record<string, string[]>;
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const EMPTY = '∅';

const STEM: Record<string, string> = { focused: 'focus', hovered: 'hover', selected: 'checked', unselected: 'unchecked', enabled: 'default', invalid: 'error' };

/** Variant values as weak token hints: "Focused" -> "focus". */
function words(v: IRVariant): string[] {
  return Object.values(v.values).flatMap((x) => x.toLowerCase().split(/[^a-z0-9]+/)).filter(Boolean).flatMap((w) => (STEM[w] ? [STEM[w]!, w] : [w]));
}

function color(r: TokenResolver, v: IRValue<string> | undefined, strong: string[], weak: string[]): string | undefined {
  if (!v || !v.value.startsWith('#')) return undefined;
  return r.css(v.value, v.variableId, strong, weak);
}

function length(r: TokenResolver, v: IRValue<number> | undefined, strong: string[], weak: string[]): string | undefined {
  if (!v) return undefined;
  return v.value === 0 ? '0' : r.css(px(v.value), v.variableId, strong, weak);
}

const JUSTIFY: Record<string, string> = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', SPACE_BETWEEN: 'space-between' };
const ALIGN: Record<string, string> = { MIN: 'flex-start', CENTER: 'center', MAX: 'flex-end', BASELINE: 'baseline' };

/** Generic rendering of one Figma node: its own paint and layout, plus how it sits in its parent. */
function nodeDeclarations(role: RoleDef, found: Found, variant: IRVariant, r: TokenResolver): Record<string, string> {
  const s = found.style;
  const type = found.part?.type ?? 'FRAME';
  const out: Record<string, string> = {};
  if (type === 'TEXT') {
    Object.assign(out, declarations({ ...role, kind: 'text' }, found, variant, r));
    out['white-space'] = s.sizingH === 'HUG' ? 'nowrap' : 'normal';
    // Figma rounds a single-line text box up to whole pixels (14.52px line -> 15px box); auto-height parents add those up.
    const lh = s.text?.lineHeightPx;
    if (lh && s.height !== undefined && s.sizingV !== 'FIXED' && s.height > lh && s.height < lh * 2) out['min-height'] = px(s.height);
    if (s.textAlign) out['text-align'] = ({ CENTER: 'center', RIGHT: 'right', JUSTIFIED: 'justify' } as Record<string, string>)[s.textAlign] ?? 'left';
  } else if (type === 'INSTANCE' && found.part?.instanceOf && (found.part.icon || /^icons?\//i.test(found.part.instanceOf))) {
    Object.assign(out, declarations({ ...role, kind: 'icon' }, found, variant, r));
    if (role.inheritColor) delete out.color;
  } else if (role.layoutOnly) {
    // The nested component draws its own fill, border, radius and padding.
  } else {
    Object.assign(out, declarations({ ...role, kind: 'box' }, found, variant, r));
    if (type === 'ELLIPSE') out['border-radius'] = '50%';
    const shape = found.part?.shape;
    if (role.shapeGroup) {
      // Boolean operation around icons: the result is the icons, filled with the shape's paint.
      const paint = out.background && out.background !== 'transparent' ? out.background : undefined;
      out.background = 'transparent';
      out['box-shadow'] = 'none';
      out.color = paint ?? 'currentColor';
    } else if (shape) {
      // The real outline from Figma. One colour: a mask over the paint (so variant colours still apply). Several: the SVG itself.
      const stroke = color(r, s.strokes[0], ['border', 'icon', 'fg'], words(variant));
      const paint = out.background && out.background !== 'transparent' ? out.background : stroke;
      const image = `url("${shape.uri}") center / 100% 100% no-repeat`;
      if (shape.mono) {
        out.background = paint ?? 'currentColor';
        out['-webkit-mask'] = image;
        out.mask = image;
      } else out.background = image;
      out['box-shadow'] = 'none';
      delete out['border-radius'];
    }
    if (s.layoutMode) {
      if (s.primaryAlign) out['justify-content'] = JUSTIFY[s.primaryAlign] ?? 'flex-start';
      if (s.counterAlign) out['align-items'] = ALIGN[s.counterAlign] ?? 'flex-start';
      out['flex-wrap'] = s.wrap ? 'wrap' : 'nowrap';
    }
    if (s.clips) out.overflow = 'hidden';
  }
  // Size and position inside the parent.
  const parent = found.parentStyle;
  const inFlow = parent?.layoutMode && !s.absolute;
  const parentRow = parent?.layoutMode === 'HORIZONTAL';
  if (role.role !== 'root' && parent && !inFlow) {
    out.position = 'absolute';
    out.left = px(s.x ?? 0);
    out.top = px(s.y ?? 0);
  }
  // Figma constraints: a layer outside auto layout that stretches, sticks to the far side, centres or scales with its
  // parent (the inside of a focus ring stretched over a button) follows the parent's size instead of a fixed box.
  const pin = role.role !== 'root' && parent && !inFlow && s.constraints ? s.constraints : undefined;
  const pinned = { w: false, h: false };
  if (pin) {
    const pct = (n: number, of?: number) => (of ? `${Math.round((n / of) * 10000) / 100}%` : px(n));
    const along = (c: string | undefined, pos: number, size: number | undefined, of: number | undefined, start: 'left' | 'top', end: 'right' | 'bottom', dim: 'width' | 'height') => {
      if (!c || size === undefined || of === undefined) return false;
      if (c === 'LEFT_RIGHT' || c === 'TOP_BOTTOM') { out[start] = px(pos); out[end] = px(of - pos - size); return true; }
      if (c === 'RIGHT' || c === 'BOTTOM') { delete out[start]; out[end] = px(of - pos - size); return false; }
      if (c === 'CENTER') { out[start] = `calc(50% - ${px(of / 2 - pos)})`; return false; }
      if (c === 'SCALE') { out[start] = pct(pos, of); out[dim] = pct(size, of); return true; }
      return false;
    };
    pinned.w = along(pin.h, s.x ?? 0, s.width, parent?.width, 'left', 'right', 'width');
    pinned.h = along(pin.v, s.y ?? 0, s.height, parent?.height, 'top', 'bottom', 'height');
  }
  // A frame that hugs its contents, whose visible children all fill it along that axis, has nothing to hug: Figma keeps
  // its last size (a date field 280px wide around a text that fills it). In CSS it would shrink to the text.
  const own = role.role === 'root' ? '' : found.part?.path;
  const kids = s.layoutMode && own !== undefined ? variant.parts.filter((p) => p.parent === own && !p.hidden && !p.style.absolute) : [];
  const hugsNothing = (axis: 'sizingH' | 'sizingV') => s[axis] === 'HUG' && kids.length > 0 && kids.every((k) => k.style[axis] === 'FILL');
  const fixedW = s.sizingH === 'FIXED' || hugsNothing('sizingH') || (!s.sizingH && !s.layoutMode && type !== 'TEXT') || (!inFlow && role.role !== 'root' && type !== 'TEXT');
  const fixedH = s.sizingV === 'FIXED' || hugsNothing('sizingV') || (!s.sizingV && !s.layoutMode && type !== 'TEXT') || (!inFlow && role.role !== 'root' && type !== 'TEXT');
  if (s.sizingH === 'FILL' && inFlow) {
    if (parentRow) out.flex = '1 1 0';
    else out['align-self'] = 'stretch';
  } else if (pinned.w) {
    // The constraint sets the width (stretch or scale).
  } else if (fixedW && s.width !== undefined && (!inFlow || !(type === 'INSTANCE' && found.part?.instanceOf && !(found.part.icon || /^icons?\//i.test(found.part.instanceOf))))) {
    // A nested component sizes itself in the flow; an overlay one (a focus ring) takes Figma's size, set by its constraints.
    out.width = px(s.width);
  }
  if (s.sizingV === 'FILL' && inFlow) {
    if (!parentRow) out.flex = '1 1 0';
    else out['align-self'] = 'stretch';
  } else if (pinned.h) {
    // The constraint sets the height.
  } else if (fixedH && s.height !== undefined && type !== 'TEXT' && (!inFlow || !(type === 'INSTANCE' && found.part?.instanceOf && !(found.part.icon || /^icons?\//i.test(found.part.instanceOf))))) {
    out.height = px(s.height);
  }
  if (inFlow) out['flex-shrink'] = s.sizingH === 'FIXED' && parentRow ? '0' : out['flex-shrink'] ?? '1';
  // Thick dashed lines (see box declarations): border-box sizing must include the painted border.
  for (const [k, dim] of [['--grow-h', 'height'], ['--grow-w', 'width']] as const) {
    if (out[k] === undefined) continue;
    const grow = Number(out[k]);
    delete out[k];
    const base = dim === 'height' ? s.height : s.width;
    if (out[dim] !== undefined && base !== undefined) out[dim] = px(base + grow);
  }
  const order = role.order?.(variant);
  if (order !== undefined) out.order = String(order);
  // Layer opacity on any layer, text included (Blade hides Amount Base's currency code with opacity 0).
  if (out.opacity === undefined && type === 'TEXT') out.opacity = s.opacity !== undefined ? String(s.opacity) : '1';
  return out;
}

function declarations(role: RoleDef, found: Found, variant: IRVariant, r: TokenResolver): Record<string, string> {
  if (role.kind === 'node') return nodeDeclarations(role, found, variant, r);
  const s = found.style;
  const roleHint = role.hint ?? [];
  const weak = words(variant);
  const vertical = s.layoutMode === 'VERTICAL';
  const out: Record<string, string> = {};
  if (role.kind === 'text') {
    const c = color(r, s.fills[0], ['fg', 'text', ...roleHint], weak);
    if (c) out.color = c;
    const t = s.text;
    if (t?.fontFamily) out['font-family'] = fontStack(t.fontFamily);
    if (t?.fontSize) out['font-size'] = px(t.fontSize);
    if (t?.fontWeight) out['font-weight'] = String(t.fontWeight);
    if (t?.lineHeightPx) out['line-height'] = px(t.lineHeightPx);
    if (t?.letterSpacing) out['letter-spacing'] = px(t.letterSpacing);
    return out;
  }
  if (role.kind === 'icon') {
    out.transform = s.rotation ? `rotate(${s.rotation}deg)` : 'none';
    if (s.width) out.width = px(s.width);
    if (s.height) out.height = px(s.height);
    const c = color(r, found.part?.innerColor, ['icon', 'fg', ...roleHint], weak);
    if (c) out.color = c;
    return out;
  }
  // box
  out.background = color(r, s.fills[0], ['bg', 'surface', ...roleHint], weak) ?? (s.fills[0]?.value.startsWith('linear-gradient(') ? s.fills[0].value : 'transparent');
  const shadows: string[] = [];
  const stroke = color(r, s.strokes[0], ['border', 'focus', ...roleHint], weak);
  const w = s.strokeWeight?.value ?? 1;
  const dashes = s.dashes?.length ? s.dashes : undefined;
  // A line: a stroked shape with no thickness of its own (Figma LINE, or a frame 0 high), or a thin dashed one.
  const zero = s.width !== undefined && s.height !== undefined && Math.min(s.width, s.height) === 0;
  const thin = (dashes || zero) && s.width !== undefined && s.height !== undefined && Math.min(s.width, s.height) <= w * 2;
  if (stroke && thin) {
    const horizontal = s.width! >= s.height!;
    if (dashes) {
      // Repeat the exact Figma dash and gap along the long side. Figma spreads the dashes evenly: a whole number of
      // periods fits the length, scaled to fit, with a dash centred on each period boundary (half a dash at each end).
      const [dash = w, gap = dash] = dashes;
      const length = horizontal ? s.width! : s.height!;
      const periods = Math.max(1, Math.round(length / (dash + gap)));
      const period = length / periods;
      const half = (dash * period) / (dash + gap) / 2;
      out.background = `repeating-linear-gradient(${horizontal ? '90deg' : '180deg'}, ${stroke} 0 ${px(half)}, transparent ${px(half)} ${px(period - half)}, ${stroke} ${px(period - half)} ${px(period)})`;
    } else out.background = stroke;
    // A centred or outside stroke is thicker than the shape: grow the box with padding (fractional padding stays exact,
    // where sub-pixel borders and shadow spreads are rounded or blurred), paint it, and take the space back with a
    // negative margin, so the line is as thick as in Figma and centred where Figma draws it.
    // Where it paints: Figma's own render bounds when known (a line can paint above, below or across its position),
    // else by stroke alignment. "before" is how far the paint starts above (left of) the line; "thick" its thickness.
    // Only when the paint covers the line's own position (padding cannot be negative); otherwise use the alignment.
    const pb = zero && s.paintBox && (horizontal ? s.paintBox[1] >= 0 && s.paintBox[3] >= s.paintBox[1] : s.paintBox[0] >= 0 && s.paintBox[2] >= s.paintBox[0]) ? s.paintBox : undefined;
    // A zero-thickness line takes Figma's render bounds; a shape with its own thickness grows by its stroke
    // (centred: half on each side; outside: all of it on each side).
    const ext = s.strokeAlign === 'OUTSIDE' ? w : s.strokeAlign === 'INSIDE' ? 0 : w / 2;
    const before = pb ? (horizontal ? pb[1] : pb[0]) : ext;
    const extra = pb ? (horizontal ? pb[3] : pb[2]) : 2 * ext;
    if (extra > 0) {
      const after = extra - before;
      out.padding = horizontal ? `${px(before)} 0 ${px(after)}` : `0 ${px(after)} 0 ${px(before)}`;
      out.margin = horizontal ? `${px(-before || 0)} 0 ${px(-after || 0)}` : `0 ${px(-after || 0)} 0 ${px(-before || 0)}`;
      out[horizontal ? '--grow-h' : '--grow-w'] = String(extra);
    }
  } else if (stroke && dashes) {
    // A dashed box: CSS cannot set the dash length; dotted when dashes are as short as the stroke.
    out.outline = `${px(w)} ${(dashes[0] ?? w) <= w ? 'dotted' : 'dashed'} ${stroke}`;
    out['outline-offset'] = s.strokeAlign === 'OUTSIDE' ? '0' : s.strokeAlign === 'CENTER' ? px(-w / 2) : px(-w);
  } else if (stroke && s.strokeSides) {
    const { top, right, bottom, left } = s.strokeSides;
    if (top) shadows.push(`inset 0 ${px(top)} 0 0 ${stroke}`);
    if (bottom) shadows.push(`inset 0 ${px(-bottom)} 0 0 ${stroke}`);
    if (left) shadows.push(`inset ${px(left)} 0 0 0 ${stroke}`);
    if (right) shadows.push(`inset ${px(-right)} 0 0 0 ${stroke}`);
  } else if (stroke) {
    if (s.strokeAlign === 'OUTSIDE') shadows.push(`0 0 0 ${px(w)} ${stroke}`);
    else if (s.strokeAlign === 'CENTER') shadows.push(`0 0 0 ${px(w / 2)} ${stroke}`, `inset 0 0 0 ${px(w / 2)} ${stroke}`);
    else shadows.push(`inset 0 0 0 ${px(w)} ${stroke}`);
  }
  shadows.push(...(s.shadows ?? []));
  out['box-shadow'] = shadows.length ? shadows.join(', ') : 'none';
  const radius = length(r, s.cornerRadius, ['radius', ...roleHint], weak);
  if (radius) out['border-radius'] = radius;
  if (s.paddingTop || s.paddingRight || s.paddingBottom || s.paddingLeft) {
    const v = (x: IRValue<number> | undefined, h: string[]) => length(r, x, [...h, 'space'], weak) ?? '0';
    out.padding = [v(s.paddingTop, ['block', 'stack', 'inset']), v(s.paddingRight, ['inline', 'inset']), v(s.paddingBottom, ['block', 'stack', 'inset']), v(s.paddingLeft, ['inline', 'inset'])].join(' ');
  }
  // CSS gap cannot be negative. Figma's overlap (avatars stacked 12px over each other) becomes gap 0 and a negative
  // margin on every item after the first: the template adds "> * + *" rules that read these custom properties.
  const spacing = s.itemSpacing?.value ?? 0;
  if (spacing < 0) out.gap = '0';
  else {
    const gap = length(r, s.itemSpacing, vertical ? ['stack', 'gap', 'space'] : ['inline', 'gap', 'space'], weak);
    if (gap) out.gap = gap;
  }
  if (role.overlap) {
    out['--ds-overlap-x'] = spacing < 0 && !vertical ? px(spacing) : '0px';
    out['--ds-overlap-y'] = spacing < 0 && vertical ? px(spacing) : '0px';
  }
  if (s.layoutMode) out['flex-direction'] = s.layoutMode === 'VERTICAL' ? 'column' : 'row';
  if (role.fixedSize && s.width) out.width = px(s.width);
  if (role.fixedSize && s.height) out.height = px(s.height);
  // A component whose Figma frame has a fixed width or height keeps it (a checkbox field 320px wide): without it the
  // root shrinks to its content. So does an auto-layout frame inside it (a checkbox group's items, 100px tall).
  const frame = role.role === 'root' || found.part?.type === 'FRAME';
  if (frame && !role.fixedSize && s.layoutMode) {
    if (s.sizingH === 'FIXED' && s.width) out.width = px(s.width);
    if (s.sizingV === 'FIXED' && s.height) out.height = px(s.height);
  }
  if (role.minHeight && s.height) out['min-height'] = px(s.height);
  // Figma's auto-layout size limits (a header at least 40px tall, whatever its text).
  if (s.minWidth) out['min-width'] = px(s.minWidth);
  if (s.maxWidth) out['max-width'] = px(s.maxWidth);
  if (s.minHeight) out['min-height'] = px(s.minHeight);
  if (s.maxHeight) out['max-height'] = px(s.maxHeight);
  out.opacity = s.opacity !== undefined ? String(s.opacity) : '1';
  return out;
}

function subsets<T>(items: T[]): T[][] {
  const out: T[][] = [[]];
  for (const item of items) for (const s of [...out]) out.push([...s, item]);
  return out.sort((a, b) => a.length - b.length);
}

export function generateStyles(variants: IRVariant[], model: StyleModel, resolver: TokenResolver): StyleResult {
  const stateNames = model.stateAxes.map((a) => a.figma);
  const allAxes = [...model.axes.map((a) => a.figma), ...stateNames];
  const usable = variants.filter((v) => model.stateAxes.every((a) => a.states[v.values[a.figma] ?? ''] !== 'skip'));

  // role -> variant index -> declarations
  const table = new Map<string, Record<string, string>[]>();
  for (const role of model.roles) {
    table.set(role.role, usable.map((v) => {
      const found = role.find(v);
      // A restyled layer inside a nested component: only the properties this component overrides, nothing where it does not.
      if (role.inner) {
        if (!found) return {};
        if (found.part?.hidden) return role.inner.props.includes('display') ? { display: 'none' } : {};
        const d = declarations(role, found, v, resolver);
        const picked = Object.fromEntries(Object.entries(d).filter(([k]) => role.inner!.props.includes(k)));
        if (role.inner.props.includes('display')) picked.display = role.display ?? 'block';
        return picked;
      }
      // A layer missing from a variant is hidden there. Generic layers bound to a boolean property (includeHidden)
      // are hidden too when absent: the property can show a hidden layer, but not one the variant does not have.
      if (!found) return role.presence || (role.includeHidden && role.kind === 'node') ? { display: 'none' } : {};
      // A layer hidden only because a layer around it is needs no rule of its own: that layer's presence shows or hides it.
      if (found.part?.hidden && !found.part.hiddenByAncestor && !role.includeHidden) return role.presence ? { display: 'none' } : {};
      const d = declarations(role, found, v, resolver);
      if (role.presence || d['flex-direction'] || role.kind === 'node') d.display = role.display ?? (d['flex-direction'] ? 'flex' : 'inline-flex');
      return d;
    }));
  }

  interface Rule { role: string; axes: Record<string, string>; decls: Record<string, string> }
  const rules: Rule[] = [];
  const dependencies: Record<string, string[]> = {};
  // Rules apply in this order (see "ordered" below): fewer conditions first, states last.
  const weight = (r: Rule) => model.stateAxes.filter((sa) => r.axes[sa.figma] !== undefined && sa.states[r.axes[sa.figma]!] !== null).length * 100 + Object.keys(r.axes).length;
  // Whether a rule reaches a variant. A base state has no selector, so a rule for it reaches every state.
  const stateOf = new Map(model.stateAxes.map((sa) => [sa.figma, sa]));
  const reaches = (r: Rule, v: IRVariant) => Object.entries(r.axes).every(([a, val]) => v.values[a] === val || stateOf.get(a)?.states[val] === null);

  for (const role of model.roles) {
    const rows = table.get(role.role)!;
    const props = [...new Set(rows.flatMap((d) => Object.keys(d)))].sort();
    for (const prop of props) {
      const values = rows.map((d) => d[prop] ?? EMPTY);
      // Choose the axis set S with the fewest rules: one rule per combination of S (its majority value),
      // plus one override per variant that differs from its group. A single odd variant then costs one
      // extra rule instead of multiplying every rule by every axis.
      // Overrides are for rare, isolated variants: at most 5% (min 1), each weighed as 3 rules so a real pattern wins ties.
      const maxExceptions = Math.max(1, Math.floor(usable.length * 0.05));
      let best: { deps: string[]; groups: Map<string, { axes: Record<string, string>; value: string }>; exceptions: number[]; cost: number } | undefined;
      // When no axis set stays within the override limit (variants with the same values but different styles: a
      // variant whose name lacks a property, or two copies), the full set is used with as many overrides as it needs.
      for (const [set, limit] of [...subsets(allAxes).map((x) => [x, maxExceptions] as const), [allAxes, Infinity] as const]) {
        if (best && limit === Infinity) break;
        const counts = new Map<string, Map<string, number>>();
        usable.forEach((v, i) => {
          const key = set.map((a) => v.values[a]).join('|');
          const c = counts.get(key) ?? new Map<string, number>();
          c.set(values[i]!, (c.get(values[i]!) ?? 0) + 1);
          counts.set(key, c);
        });
        const majority = new Map([...counts].map(([k, c]) => [k, [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0]]));
        const exceptions = usable.map((v, i) => (majority.get(set.map((a) => v.values[a]).join('|')) === values[i] ? -1 : i)).filter((i) => i >= 0);
        if (exceptions.length > limit) continue;
        const cost = counts.size + exceptions.length * 3;
        if (best && cost >= best.cost) continue;
        const groups = new Map<string, { axes: Record<string, string>; value: string }>();
        usable.forEach((v) => {
          const axes = Object.fromEntries(set.map((a) => [a, v.values[a]!]));
          groups.set(JSON.stringify(axes), { axes, value: majority.get(set.map((a) => v.values[a]).join('|'))! });
        });
        best = { deps: set, groups, exceptions, cost };
      }
      const { deps, groups, exceptions } = best!;
      dependencies[`${role.role}.${prop}`] = exceptions.length ? [...deps, `+${exceptions.length} variant override${exceptions.length > 1 ? 's' : ''}`] : deps;
      const emit = (axes: Record<string, string>, value: string) => {
        const key = JSON.stringify(axes);
        const existing = rules.find((r) => r.role === role.role && JSON.stringify(r.axes) === key);
        if (existing) existing.decls[prop] = value;
        else rules.push({ role: role.role, axes, decls: { [prop]: value } });
      };
      for (const i of exceptions) {
        if (values[i] !== EMPTY) emit({ ...usable[i]!.values }, values[i]!);
      }
      for (const { axes, value } of groups.values()) {
        if (value === EMPTY) continue;
        // A non-base state that equals its base is inherited, not emitted.
        const baseAxes = { ...axes };
        for (const sa of model.stateAxes) {
          if (!(sa.figma in axes)) continue;
          const base = Object.entries(sa.states).find(([, sel]) => sel === null)?.[0];
          if (base) baseAxes[sa.figma] = base;
        }
        if (JSON.stringify(baseAxes) !== JSON.stringify(axes)) {
          const base = groups.get(JSON.stringify(baseAxes));
          if (base && base.value === value) continue;
        }
        emit(axes, value);
      }
      // Check the rules as the browser applies them: each variant must end up with its own value. A rule for the base
      // state (State=Enabled) has no state condition, so it also reaches Hover, Disabled, Skeleton…: a value Figma sets
      // on the base state only (padding 8 on Enabled) would spread to the other states. Those variants get a rule of
      // their own, which restates their value, or resets it where Figma sets none.
      if (model.stateAxes.length) {
        const reset = prop === 'display' ? 'revert' : 'unset';
        let fixes = 0;
        for (let round = 0; round < 3; round++) {
          const mine = rules.map((r, k) => ({ r, k })).filter(({ r }) => r.role === role.role && prop in r.decls).sort((a, b) => weight(a.r) - weight(b.r) || a.k - b.k);
          let fixed = 0;
          usable.forEach((v, i) => {
            let got = EMPTY;
            for (const { r } of mine) if (reaches(r, v)) got = r.decls[prop]!;
            const want = values[i]!;
            if (got === want || (want === EMPTY && (got === EMPTY || got === reset))) return;
            emit({ ...v.values }, want === EMPTY ? reset : want);
            fixed++;
          });
          fixes += fixed;
          if (!fixed) break;
        }
        if (fixes) dependencies[`${role.role}.${prop}`] = [...dependencies[`${role.role}.${prop}`]!, `+${fixes} state override${fixes > 1 ? 's' : ''}`];
      }
    }
  }

  const selectorFor = (rule: Rule) => ruleSelector(model, rule.role, rule.axes);

  const ordered = rules.sort((a, b) => weight(a) - weight(b) || model.roles.findIndex((x) => x.role === a.role) - model.roles.findIndex((x) => x.role === b.role));

  const css = ordered
    .map((r) => `${selectorFor(r)} {\n${Object.entries(r.decls).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`)
    .join('\n\n');
  return { css: css + '\n', dependencies };
}

/**
 * The selector of a rule for one role under some Figma axis values (variant values become data attributes, state values
 * their selectors), as generateStyles writes it: conditions inside :where(), so every rule for a role weighs the same.
 */
export function ruleSelector(model: StyleModel, role: string, axes: Record<string, string>): string {
  const roleDef = new Map(model.roles.map((r) => [r.role, r]));
  const ancestors = (role: string): string[] => {
    const out: string[] = [];
    let p = roleDef.get(role)?.parent;
    while (p) {
      out.push(p);
      p = roleDef.get(p)?.parent;
    }
    return out;
  };

  // Conditions sit inside :where(), which has zero specificity: every rule for a part weighs the same,
  // so source order alone decides (base, then variant overrides, then states).
  const where = (s: string) => (s ? `:where(${s})` : '');
  const rule = { role, axes };
  const rootClass = model.rootClass ?? 'root';
  let attrs = '';
  for (const axis of model.axes) {
    const v = rule.axes[axis.figma];
    if (v !== undefined) attrs += `[data-${axis.attr}="${axis.values[v] ?? v}"]`;
  }
  const conds: StateSelector[] = [];
  for (const sa of model.stateAxes) {
    const v = rule.axes[sa.figma];
    const sel = v !== undefined ? sa.states[v] : null;
    if (sel && sel !== 'skip') conds.push(sel);
  }
  const onRoot = conds.filter((c) => c.target === 'root').map((c) => c.selector).join('');
  const others = conds.filter((c) => c.target !== 'root');
  const root = `.${rootClass}${where(attrs + onRoot)}`;
  if (rule.role === 'root') return root + where(others.map((c) => `:has(.${c.target}${c.selector})`).join(''));
  const innerOf = model.roles.find((x) => x.role === rule.role)?.inner;
  if (innerOf) {
    // React: the nested component marks its layers with data-layer. Web Components: with part, reached through ::part.
    const base = root + where(others.map((c) => `:has(.${c.target}${c.selector})`).join('')) + ` .${innerOf.host}`;
    return `${base} [data-layer="${innerOf.layer}"], ${base} ::part(${innerOf.layer})`;
  }
  const chain = [...ancestors(rule.role)].reverse();
  const inChain = others.filter((c) => c.target === rule.role || chain.includes(c.target));
  const outside = others.filter((c) => !inChain.includes(c));
  let sel = root + where(outside.map((c) => `:has(.${c.target}${c.selector})`).join(''));
  const targets = new Map(inChain.map((c) => [c.target, c.selector]));
  // Only the nearest in-chain targets need to appear; intermediate ancestors are implicit.
  for (const anc of chain) if (targets.has(anc)) sel += ` .${anc}${where(targets.get(anc)!)}`;
  sel += ` .${rule.role}${where(targets.get(rule.role) ?? '')}`;
  return sel;
}
