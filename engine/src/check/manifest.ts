/**
 * The check manifest: for every Figma variant of a component and every layer the generated code renders, what the
 * Storybook render must measure: the layer's box, whether it shows, and the values Figma states for it (spacing,
 * radius, opacity, fill, text). Written by generate from the IR (whose values are the ones Figma resolved), read by
 * "ds-sync check", which measures the same layers in the browser.
 */
import type { IRComponentSet, IRPart, IRStyle } from '../ir/types.ts';

/** Properties the style check compares, with the CSS property each one is. Lengths in px, colours as #rrggbb(aa). */
export type CheckProperty =
  | 'padding-top' | 'padding-right' | 'padding-bottom' | 'padding-left' | 'column-gap' | 'row-gap' | 'border-radius' | 'opacity'
  | 'background-color' | 'color' | 'font-family' | 'font-size' | 'font-weight' | 'line-height' | 'letter-spacing'
  /** "top right bottom left #colour align": the edge drawn around the box, however the CSS draws it (see edgeOf). The
   * alignment (inside, outside, center) is for a fix; the comparison reads widths and colour. */
  | 'stroke'
  /** "x y blur spread #colour[ inset]" per shadow, joined by " | " (drop and inner shadows with a blur). */
  | 'shadow';

export interface ExpectedLayer {
  /** data-layer value; "root" for the component's root element. */
  role: string;
  /** Figma layer path ("" for the root). */
  layer: string;
  /** Which element of this role, in document order (repeated items share a role). */
  copy: number;
  /** Figma node type. */
  type: string;
  /** Hidden in this variant. */
  hidden?: true;
  /** Box relative to the variant's root: x, y, width, height (px). */
  box: [number, number, number, number];
  /** Figma auto-layout sizing (FIXED, HUG, FILL; "" when not in an auto-layout frame). */
  sizing: [string, string];
  /** Role of the layer it sits in ("root" for the root's children; "" for the root). */
  parent: string;
  /** Which copy of that role it sits in, when not the first (repeated groups). */
  parentCopy?: number;
  /** Layout direction of the layer it sits in: HORIZONTAL, VERTICAL or "" (none). */
  parentLayout: string;
  /** Positioned absolutely, or in a frame without auto-layout: siblings do not move it. */
  free?: true;
  /** A nested generated component (or an icon): only its box is checked, the component paints itself. */
  nested?: true;
  /** Rotated in Figma, or inside a rotated layer: its box is not compared (Figma and the browser bound it differently). */
  rotated?: true;
  /** Figma's auto-layout maximum width and height, when set: a layer that hugs grows up to it, then stops (in Figma too). */
  max?: [number | null, number | null];
  styles: Partial<Record<CheckProperty, number | string>>;
  /** The values Figma takes from a variable (of those in styles): the Tokens check expects each to follow its token. */
  bound?: CheckProperty[];
}

export interface ExpectedVariant {
  nodeId: string;
  name: string;
  /** Figma variant values. */
  values: Record<string, string>;
  layers: ExpectedLayer[];
}

export interface ComponentCheck {
  /** Figma component set name (the key of its fixes in the decisions file). */
  set: string;
  /** Figma variant properties a style fix can target (the others do not reach the CSS). */
  axes: string[];
  /** State values the CSS has no selector for (skipped by the template): a fix cannot target them. */
  unreachable: Record<string, string[]>;
  /** Fonts the layers use. */
  fonts: string[];
  variants: ExpectedVariant[];
}

export interface CheckManifest {
  note: string;
  fileKey: string;
  version: string;
  components: (ComponentCheck & { name: string; story: string })[];
  /** Every colour the file's variables take, in every mode (#rrggbb or #rrggbbaa). */
  palette?: string[];
  /** The tokens' CSS custom properties (colours and numbers): the Tokens check gives each another value at once, and a
   * value Figma binds to a variable must change with them. */
  tokens?: string[];
  /** Components the style check cannot measure, and why. */
  notChecked: { name: string; reason: string }[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const SHAPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'POLYGON', 'REGULAR_POLYGON']);
/** Node types that paint a box: their fill is the element's background. */
const BOXES = new Set(['FRAME', 'COMPONENT', 'RECTANGLE', 'GROUP', 'SECTION', 'ELLIPSE']);

/** The one colour a list of fills paints, when it is a single solid colour; "transparent" for none; undefined otherwise. */
function solid(fills: IRStyle['fills']): string | undefined {
  if (!fills.length) return 'transparent';
  if (fills.length > 1 || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(fills[0]!.value)) return undefined;
  return fills[0]!.value.toLowerCase();
}

export interface ShadowPart { x: number; y: number; blur: number; spread: number; color: string; inset: boolean }

/** Parses CSS box-shadow fragments ("inset 0px 2px 8px 0px #00000026"). */
export function parseShadow(css: string): ShadowPart | undefined {
  const color = /(#[0-9a-f]{3,8}|rgba?\([^)]*\))/i.exec(css)?.[1];
  const n = [...css.replace(color ?? '', '').matchAll(/-?[\d.]+(?=px|\b)/g)].map((m) => Number(m[0]));
  if (!color || n.length < 2) return undefined;
  return { x: n[0] ?? 0, y: n[1] ?? 0, blur: n[2] ?? 0, spread: n[3] ?? 0, color: color.toLowerCase(), inset: /\binset\b/.test(css) };
}

/**
 * A box's edge and its shadows as the check compares them. The generator draws Figma strokes as inset or outer
 * box-shadows (or borders, for dashes), and a shadow without blur draws an edge too: so every edge counts the same,
 * whatever draws it. Widths per side (top, right, bottom, left); "shadow" keeps the blurred ones. The browser side
 * (MEASURE in style.ts) applies the same rule to the computed border and box-shadow.
 */
export function edgeOf(s: { strokes?: { value: string }[]; strokeWeight?: { value: number }; strokeAlign?: string; strokeSides?: { top: number; right: number; bottom: number; left: number }; dashes?: number[]; shadows?: string[] }): { stroke?: string; shadow?: string } {
  const w = [0, 0, 0, 0];
  const add = (i: number, n: number) => { w[i] = (w[i] ?? 0) + n; };
  let color: string | undefined;
  const fill = s.strokes?.length === 1 ? s.strokes[0]!.value.toLowerCase() : undefined;
  if (fill && /^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(fill) && !s.dashes?.length) {
    const weight = s.strokeWeight?.value ?? 1;
    const sides = s.strokeSides ? [s.strokeSides.top, s.strokeSides.right, s.strokeSides.bottom, s.strokeSides.left] : [weight, weight, weight, weight];
    sides.forEach((x, i) => add(i, x));
    if (sides.some((x) => x > 0)) color = fill;
  }
  let align = color ? (s.strokeAlign ?? 'INSIDE').toLowerCase() : undefined;
  const effects: string[] = [];
  for (const p of (s.shadows ?? []).map(parseShadow)) {
    if (!p) continue;
    if (p.blur > 0 || (!p.inset && (p.x || p.y))) { effects.push(`${r2(p.x)} ${r2(p.y)} ${r2(p.blur)} ${r2(p.spread)} ${p.color}${p.inset ? ' inset' : ''}`); continue; }
    if (p.inset && (p.x || p.y)) { if (p.y > 0) add(0, p.y); if (p.x < 0) add(1, -p.x); if (p.y < 0) add(2, -p.y); if (p.x > 0) add(3, p.x); }
    else for (let i = 0; i < 4; i++) add(i, p.spread);
    color ??= p.color;
    align ??= p.inset ? 'inside' : 'outside';
  }
  return {
    ...(w.some((x) => x > 0) && color ? { stroke: `${w.map(r2).join(' ')} ${color} ${align ?? 'inside'}` } : {}),
    ...(effects.length ? { shadow: effects.join(' | ') } : {}),
  };
}

function boxStyles(s: IRStyle, type: string, visibleChildren: number): ExpectedLayer['styles'] {
  const out: ExpectedLayer['styles'] = {};
  // A line drawn from a stroke (0 thick, or thinner than a pixel) paints with its background: not an edge to compare.
  if ((s.width ?? 0) >= 1 && (s.height ?? 0) >= 1) Object.assign(out, edgeOf(s));
  const fill = solid(s.fills);
  if (fill) out['background-color'] = fill;
  if (s.layoutMode) {
    out['padding-top'] = r2(s.paddingTop?.value ?? 0);
    out['padding-right'] = r2(s.paddingRight?.value ?? 0);
    out['padding-bottom'] = r2(s.paddingBottom?.value ?? 0);
    out['padding-left'] = r2(s.paddingLeft?.value ?? 0);
    // Spacing between children shows only with two of them, and space-between spreads them instead. Negative spacing
    // (overlapping items) is drawn with gap 0 and negative margins: the items' positions check it.
    if (visibleChildren > 1 && s.primaryAlign !== 'SPACE_BETWEEN' && !s.wrap && (s.itemSpacing?.value ?? 0) >= 0) out[s.layoutMode === 'VERTICAL' ? 'row-gap' : 'column-gap'] = r2(s.itemSpacing?.value ?? 0);
  }
  // No radius in the IR is either none or one per corner (not read): only a stated radius is checked.
  if (s.cornerRadius && type !== 'ELLIPSE') out['border-radius'] = r2(s.cornerRadius.value);
  out.opacity = r2(s.opacity ?? 1);
  return out;
}

/** Of the values the check compares, those Figma takes from a variable. */
function boundOf(s: IRStyle, styles: ExpectedLayer['styles'], text: boolean): CheckProperty[] {
  const out: CheckProperty[] = [];
  if (s.fills.length === 1 && s.fills[0]!.variableId) out.push(text ? 'color' : 'background-color');
  if (!text) {
    if ((s.strokes.length === 1 && s.strokes[0]!.variableId) || s.strokeWeight?.variableId) out.push('stroke');
    const sides: [CheckProperty, IRStyle['paddingTop']][] = [['padding-top', s.paddingTop], ['padding-right', s.paddingRight], ['padding-bottom', s.paddingBottom], ['padding-left', s.paddingLeft]];
    for (const [k, v] of sides) if (v?.variableId) out.push(k);
    if (s.itemSpacing?.variableId) out.push(s.layoutMode === 'VERTICAL' ? 'row-gap' : 'column-gap');
    if (s.cornerRadius?.variableId) out.push('border-radius');
  }
  return out.filter((k) => styles[k] !== undefined);
}

/** Figma's auto-layout maximum size, when the layer has one. */
const maxOf = (st: IRStyle): { max?: [number | null, number | null] } =>
  st.maxWidth || st.maxHeight ? { max: [st.maxWidth ?? null, st.maxHeight ?? null] } : {};

/** styles, and bound when Figma takes any of them from a variable. */
function withBound(s: IRStyle, styles: ExpectedLayer['styles'], text: boolean): Pick<ExpectedLayer, 'styles' | 'bound'> {
  const bound = boundOf(s, styles, text);
  return { styles, ...(bound.length ? { bound } : {}) };
}

function textStyles(s: IRStyle): ExpectedLayer['styles'] {
  const out: ExpectedLayer['styles'] = {};
  const fill = solid(s.fills);
  if (fill && fill !== 'transparent') out.color = fill;
  const t = s.text ?? {};
  if (t.fontFamily) out['font-family'] = t.fontFamily;
  if (t.fontSize) out['font-size'] = r2(t.fontSize);
  if (t.fontWeight) out['font-weight'] = t.fontWeight;
  if (t.lineHeightPx) out['line-height'] = r2(t.lineHeightPx);
  out['letter-spacing'] = r2(t.letterSpacing ?? 0);
  out.opacity = r2(s.opacity ?? 1);
  return out;
}

export interface CheckLayerInfo {
  path: string;
  role: string;
  splitType?: string;
}

/**
 * Expected values for every variant of a set. layers: the template's layers (role per Figma path); rendered: the roles
 * the generated component marks with data-layer; nested: roles that are nested components or icons; axes: the variant
 * properties its CSS selects on.
 */
export function buildCheck(set: IRComponentSet, layers: CheckLayerInfo[], o: { rendered: Set<string>; nested: Set<string>; axes: string[]; unreachable?: Record<string, string[]> }): ComponentCheck {
  const roleOf = (p: IRPart) => layers.find((l) => l.path === p.path && (!l.splitType || l.splitType === p.type))?.role;
  const fonts = new Set<string>();
  const variants = set.variants.map((v): ExpectedVariant => {
    // Parts come in document order, a layer after the one it sits in: a layer's parent is the last part seen with the
    // parent's path (repeated items share a path, so a path alone does not say which copy).
    const last = new Map<string, { part: IRPart; origin: [number, number]; copy: number; rotated: boolean }>();
    const styleOfParent = (p: IRPart): IRStyle | undefined => (p.parent ? last.get(p.parent)?.part.style : v.style);
    const visibleChildren = (path: string) => v.parts.filter((c) => c.parent === path && !c.hidden).length;
    const root: ExpectedLayer = {
      role: 'root', layer: '', copy: 0, type: 'COMPONENT', box: [0, 0, r2(v.style.width ?? 0), r2(v.style.height ?? 0)],
      sizing: [v.style.sizingH ?? '', v.style.sizingV ?? ''], parent: '', parentLayout: '', ...maxOf(v.style), ...withBound(v.style, boxStyles(v.style, 'COMPONENT', visibleChildren('')), false),
    };
    const copies = new Map<string, number>();
    const out: ExpectedLayer[] = [root];
    // A repeated instance renders the copies a variant shows (or binds to a boolean), in order (layers() in the generic
    // template): a copy hidden for good is not rendered, so it does not count.
    const instancesAt = new Map<string, number>();
    for (const p of v.parts) if (p.type === 'INSTANCE') instancesAt.set(p.path, (instancesAt.get(p.path) ?? 0) + 1);
    for (const p of v.parts) {
      if (p.type === 'INSTANCE' && p.hidden && !p.refs?.visible && (instancesAt.get(p.path) ?? 0) > 1) continue;
      const up = p.parent ? last.get(p.parent) : undefined;
      const origin: [number, number] = [r2((up?.origin[0] ?? 0) + (p.style.x ?? 0)), r2((up?.origin[1] ?? 0) + (p.style.y ?? 0))];
      const rotated = Boolean(up?.rotated) || Math.abs(p.style.rotation ?? 0) > 0.01;
      const role = roleOf(p);
      const copy = role ? copies.get(role) ?? 0 : 0;
      last.set(p.path, { part: p, origin, copy, rotated });
      if (!role || !o.rendered.has(role)) continue;
      copies.set(role, copy + 1);
      const parentStyle = styleOfParent(p);
      const parentRole = up ? roleOf(up.part) : 'root';
      const parentCopy = up && parentRole ? up.copy : 0;
      const nested = o.nested.has(role) || p.type === 'INSTANCE' || SHAPES.has(p.type);
      if (p.type === 'TEXT' && p.style.text?.fontFamily && !p.hidden) fonts.add(p.style.text.fontFamily);
      const inParent = parentRole === 'root' || (parentRole && o.rendered.has(parentRole)) ? parentRole : '';
      out.push({
        role, layer: p.path, copy, type: p.type, ...(p.hidden ? { hidden: true as const } : {}),
        box: [origin[0], origin[1], r2(p.style.width ?? 0), r2(p.style.height ?? 0)],
        sizing: [p.style.sizingH ?? '', p.style.sizingV ?? ''],
        parent: inParent,
        ...(inParent && inParent !== 'root' && parentCopy ? { parentCopy } : {}),
        parentLayout: parentStyle?.layoutMode && parentStyle.layoutMode !== 'NONE' ? parentStyle.layoutMode : '',
        ...(p.style.absolute || !parentStyle?.layoutMode || parentStyle.layoutMode === 'NONE' ? { free: true as const } : {}),
        ...(nested ? { nested: true as const } : {}),
        ...(rotated ? { rotated: true as const } : {}),
        ...maxOf(p.style),
        ...(p.hidden || nested ? { styles: {} } : p.type === 'TEXT' ? withBound(p.style, textStyles(p.style), true) : BOXES.has(p.type) ? withBound(p.style, boxStyles(p.style, p.type, visibleChildren(p.path)), false) : { styles: {} }),
      });
    }
    return { nodeId: v.nodeId, name: v.name, values: v.values, layers: out };
  });
  return { set: set.name, axes: o.axes, unreachable: o.unreachable ?? {}, fonts: [...fonts], variants };
}

/** The roles a generated component marks with data-layer (literal attributes in its source). */
export function renderedRoles(source: string): Set<string> {
  return new Set([...source.matchAll(/data-layer="([^"]+)"/g)].map((m) => m[1]!));
}
