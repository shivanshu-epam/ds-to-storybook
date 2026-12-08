/**
 * Compares what the browser measured for one Figma variant with what the check manifest expects, layer by layer.
 *
 * Tolerances: boxes ±1px; colours ±2 per channel (alpha ±0.02); font size and weight exact; line height ±0.5px;
 * letter spacing ±0.05px; font family by its first name.
 *
 * One cause, one finding: a layer's position is compared only when the layer around it has Figma's size (and, in an
 * auto-layout frame, the siblings before it too); a size that follows its content (hug) only when its children have
 * theirs; a size that fills its parent only when the parent has its own. A text's width follows its font, so it is
 * compared only when Figma fixes it. A missing font explains a small difference (up to 4px or 12%) in a size that follows
 * text the check cannot see (inside a nested component), or that fills what such a size leaves (beside it, along the
 * flow). It never explains a fixed size or a position. Not compared: rotated layers' boxes (Figma and the browser
 * bound them differently), the thickness of a line (0 in Figma, its stroke in the browser), and the size of a root
 * that fills (it fills whatever it is placed in; in the story, a grid cell).
 */
import { parseShadow, type CheckProperty, type ExpectedLayer, type ExpectedVariant } from './manifest.ts';

export interface MeasuredLayer {
  role: string;
  visible: boolean;
  /** Relative to the variant's root element. */
  box: [number, number, number, number];
  /** Computed values, as the browser gives them. */
  styles: Partial<Record<CheckProperty, string>>;
  /** A font the browser lacks, used by text inside this element (or by it). */
  font?: string;
  /** Which copy of a repeated layer it is (data-copy); absent on the first copy and on layers that are not repeated. */
  copy?: number;
}

export interface MeasuredVariant {
  nodeId: string;
  error?: string;
  /** The root first, then every own data-layer element in document order. */
  layers: MeasuredLayer[];
}

/** What the comparison found, before it is classified (findings.ts). */
export interface Difference {
  dimension: 'structure' | 'layout' | 'style';
  role: string;
  layer: string;
  copy: number;
  type: string;
  property: string;
  expected: string;
  actual: string;
  /** Figma's value for a style fix (px number, colour or family), when one can restate it. */
  figma?: number | string;
  /** A text whose font the browser does not have: its size differences come from the font. */
  font?: string;
}

/** The key of a compared value, the same for the finding it becomes when it differs. */
export const comparedKey = (x: { nodeId?: string; layer?: string; copy?: number; property: string }) => `${x.nodeId ?? ''}|${x.layer ?? ''}|${x.copy ?? 0}|${x.property}`;

export interface VariantStats {
  layers: number;
  layersMatching: number;
  boxes: number;
  boxesMatching: number;
  values: number;
  valuesMatching: number;
}

const TOL = 1.01;
const SHAPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'STAR', 'LINE', 'POLYGON', 'REGULAR_POLYGON', 'ELLIPSE']);
/** Whether a size difference is small enough for a fallback font to cause it. */
export const fontSized = (want: number, have: number) => Math.abs(want - have) <= Math.max(4, want * 0.12);
const SPACING = [['padding-left', 'padding-right', 'column-gap'], ['padding-top', 'padding-bottom', 'row-gap']] as const;
const size = (b: [number, number, number, number], i: 0 | 1) => (i === 0 ? b[2] : b[3]);
const px = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  if (s === 'normal') return 0;
  const m = /^(-?[\d.]+)px/.exec(s.trim());
  return m ? Number(m[1]) : Number.isFinite(Number(s)) && s.trim() !== '' ? Number(s) : undefined;
};

/** rgb()/rgba()/#hex -> [r, g, b, a(0-1)], or undefined for colours the check cannot read (color(), oklch()...). */
export function rgba(s: string | undefined): [number, number, number, number] | undefined {
  if (!s) return undefined;
  const t = s.trim().toLowerCase();
  if (t === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(t);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, hex[2] ? parseInt(hex[2], 16) / 255 : 1];
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(t);
  if (!m) return undefined;
  const parts = m[1]!.split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith('%') ? (Number(x.slice(0, -1)) / 100) * 255 : Number(x)));
  if (parts.length < 3 || parts.some((x) => !Number.isFinite(x))) return undefined;
  const a = parts[3] === undefined ? 1 : m[1]!.split(/[\s,/]+/).filter(Boolean)[3]!.endsWith('%') ? parts[3]! / 255 : parts[3]!;
  return [parts[0]!, parts[1]!, parts[2]!, a];
}

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');
/** A colour as #rrggbb, or #rrggbbaa when not opaque. */
export const asHex = (c: [number, number, number, number]) => (c[3] === 0 ? 'transparent' : `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}${c[3] < 1 ? hex2(c[3] * 255) : ''}`);

/** First family in a font-family list, unquoted and lower case. */
export const firstFamily = (s: string) => (s.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase();

/** Whether a measured value matches Figma's, within the tolerances. */
/** "1 1 1 1 #d9d9d9" -> widths and colour. */
function edgeParts(v: string): [number[], string] {
  const parts = v.trim().split(/\s+/);
  return [parts.slice(0, 4).map(Number), parts[4] ?? 'none'];
}

export function sameValue(prop: CheckProperty, expected: number | string, actual: string | undefined, box?: [number, number, number, number]): boolean | undefined {
  if (actual === undefined) return undefined;
  switch (prop) {
    case 'background-color':
    case 'color': {
      const e = rgba(String(expected));
      const a = rgba(actual);
      if (!e || !a) return undefined;
      if (e[3] === 0 && a[3] < 0.02) return true;
      return e.slice(0, 3).every((v, i) => Math.abs(v - a[i]!) <= 2) && Math.abs(e[3] - a[3]) <= 0.02;
    }
    case 'stroke': {
      // "top right bottom left #colour": every side within half a pixel, and the colour where there is an edge.
      const [ew, ec] = edgeParts(String(expected));
      const [aw, ac] = edgeParts(actual);
      // A fully transparent stroke draws nothing (Carbon's fields carry one as a placeholder): match no visible edge.
      const clear = rgba(ec);
      if (clear && clear[3] === 0) { const a = rgba(ac); return !aw.some((x) => x > 0) || !a || a[3] < 0.02; }
      if (!ew.every((x, i) => Math.abs(x - (aw[i] ?? 0)) <= 0.5)) return false;
      if (!ew.some((x) => x > 0)) return true;
      const e = rgba(ec), a = rgba(ac);
      return Boolean(e && a && e.slice(0, 3).every((v, i) => Math.abs(v - a[i]!) <= 2) && Math.abs(e[3] - a[3]) <= 0.02);
    }
    case 'shadow': {
      const es = String(expected).split(' | ');
      const as = actual === 'none' ? [] : actual.split(' | ');
      if (es.length !== as.length) return false;
      return es.every((x, i) => {
        const p = parseShadow(x), q = parseShadow(as[i]!);
        if (!p || !q || p.inset !== q.inset) return false;
        if ([p.x - q.x, p.y - q.y, p.blur - q.blur, p.spread - q.spread].some((d) => Math.abs(d) > 1)) return false;
        const e = rgba(p.color), a = rgba(q.color);
        return Boolean(e && a && e.slice(0, 3).every((v, j) => Math.abs(v - a[j]!) <= 2) && Math.abs(e[3] - a[3]) <= 0.02);
      });
    }
    case 'font-family':
      return firstFamily(actual) === String(expected).toLowerCase();
    case 'font-weight':
      return Number(actual) === Number(expected);
    case 'opacity':
      return Math.abs(Number(actual) - Number(expected)) <= 0.01;
    case 'line-height': {
      // "normal" is the font's own line height: not a number to compare.
      if (actual === 'normal') return false;
      const a = px(actual);
      return a === undefined ? undefined : Math.abs(a - Number(expected)) <= 0.5;
    }
    case 'letter-spacing': {
      const a = px(actual);
      return a === undefined ? undefined : Math.abs(a - Number(expected)) <= 0.05;
    }
    case 'border-radius': {
      // A radius of half the box or more draws the same pill whatever its value.
      const corners = actual.split('|').map((x) => px(x));
      if (corners.some((x) => x === undefined)) return undefined;
      const half = box ? Math.min(box[2], box[3]) / 2 : Infinity;
      return corners.every((c) => Math.abs(c! - Number(expected)) <= 0.5 || (c! >= half - 0.5 && Number(expected) >= half - 0.5));
    }
    case 'font-size':
      return Math.abs((px(actual) ?? NaN) - Number(expected)) <= 0.01;
    default: {
      const a = px(actual);
      return a === undefined ? undefined : Math.abs(a - Number(expected)) <= 0.5;
    }
  }
}

const show = (prop: CheckProperty, v: number | string): string => (typeof v === 'number' && prop !== 'opacity' && prop !== 'font-weight' ? `${v}px` : String(v));
const showActual = (prop: CheckProperty, v: string): string => {
  if (prop === 'background-color' || prop === 'color') { const c = rgba(v); return c ? asHex(c) : v; }
  if (prop === 'border-radius') { const cs = [...new Set(v.split('|'))]; return cs.join(' '); }
  return v;
};

/** Compares one variant. fontsMissing: font families the browser does not have. */
export function compareVariant(exp: ExpectedVariant, got: MeasuredVariant, fontsMissing: Set<string> = new Set()): { differences: Difference[]; stats: VariantStats; compared: string[] } {
  const differences: Difference[] = [];
  /** "role#copy|property" of everything compared (matching or not): a later difference on one of these is a regression,
   * where a difference on something not compared before was only hidden behind another one (see the brain). */
  const compared: string[] = [];
  const stats: VariantStats = { layers: 0, layersMatching: 0, boxes: 0, boxesMatching: 0, values: 0, valuesMatching: 0 };
  if (got.error || !got.layers.length) return { differences, stats, compared };
  const measured = new Map<string, MeasuredLayer[]>();
  measured.set('root', [got.layers[0]!]);
  // Copies are matched by data-copy when the component marks them (a copy a variant does not render leaves a gap),
  // otherwise by their order.
  for (const m of got.layers.slice(1)) {
    const list = measured.get(m.role) ?? [];
    if (m.copy !== undefined) list[m.copy] = m;
    else list.push(m);
    measured.set(m.role, list);
  }
  const key = (e: Pick<ExpectedLayer, 'role' | 'copy'>) => `${e.role}#${e.copy}`;
  const expected = new Map(exp.layers.map((e) => [key(e), e]));
  const find = (e: Pick<ExpectedLayer, 'role' | 'copy'>) => (e.role === 'root' ? got.layers[0] : measured.get(e.role)?.[e.copy]);
  /** Per layer: whether each dimension has Figma's size (whether reported or not), and whether it is shown. */
  const sizeOk = new Map<string, [boolean, boolean]>();
  const shown = new Map<string, boolean>();
  const missing = new Set<string>();
  /** Per layer: whether it sits where Figma puts it in the layer around it, across and down. */
  const posOk = new Map<string, [boolean, boolean]>();
  /** Values that differ, as "layer#copy|property": a child is not reported for moving with its parent's spacing. */
  const valueBad = new Set<string>();
  const reportedHidden = new Set<string>();
  const parentOf = (e: ExpectedLayer) => (e.parent ? expected.get(`${e.parent}#${e.parentCopy ?? 0}`) : undefined);
  const inSame = (a: ExpectedLayer, b: ExpectedLayer) => a.parent === b.parent && (a.parentCopy ?? 0) === (b.parentCopy ?? 0);
  const children = (e: ExpectedLayer) => exp.layers.filter((c) => c.parent === e.role && (c.parentCopy ?? 0) === e.copy && c !== e && !c.hidden);
  /** The missing font that sizes this layer along an axis, when its size follows text in it and is off by a little. */
  const textSized = (e: ExpectedLayer, i: 0 | 1): string | undefined => {
    const m = find(e);
    if (!m?.font || !m.visible || (e.sizing[i] || (e.type === 'TEXT' ? 'HUG' : 'FIXED')) !== 'HUG') return undefined;
    const off = Math.abs(size(m.box, i) - size(e.box, i)) > TOL;
    return off && fontSized(size(e.box, i), size(m.box, i)) ? m.font : undefined;
  };
  /** A size not compared: a rotated layer, a line's thickness, a root that fills. */
  const notCompared = (e: ExpectedLayer, i: 0 | 1) => Boolean(e.rotated) || (SHAPES.has(e.type) && size(e.box, i) < 0.01) || (e.role === 'root' && e.sizing[i] === 'FILL');

  for (const e of exp.layers) {
    const k = key(e);
    const m = find(e);
    const parent = parentOf(e);
    const parentShown = !parent || shown.get(key(parent)) !== false;
    const add = (d: Omit<Difference, 'role' | 'layer' | 'copy' | 'type'>) => differences.push({ role: e.role, layer: e.layer, copy: e.copy, type: e.type, ...d });
    if (!m) {
      shown.set(k, false);
      if (e.hidden) continue;
      missing.add(k);
      // A layer inside one that is missing or hidden is not reported again.
      if (parentShown && !(parent && missing.has(key(parent)))) add({ dimension: 'structure', property: 'present', expected: 'rendered', actual: 'not rendered' });
      continue;
    }
    shown.set(k, m.visible);
    if (e.hidden) {
      if (m.visible && !(parent && reportedHidden.has(key(parent)))) {
        reportedHidden.add(k);
        add({ dimension: 'structure', property: 'display', expected: 'hidden', actual: 'shown', figma: 'none' });
      } else if (m.visible) reportedHidden.add(k);
      continue;
    }
    stats.layers++;
    compared.push(`${k}|present`, `${k}|display`);
    const before = differences.length;
    if (!m.visible) {
      if (parentShown) add({ dimension: 'structure', property: 'display', expected: 'shown', actual: 'hidden' });
      continue;
    }

    // Sizes.
    const pm = parent ? find(parent) : undefined;
    const parentOk = parent ? sizeOk.get(key(parent)) ?? [false, false] : [true, true];
    const textFont = e.type === 'TEXT' && typeof e.styles['font-family'] === 'string' && fontsMissing.has(e.styles['font-family'].toLowerCase()) ? e.styles['font-family'] : undefined;
    const ok: [boolean, boolean] = [notCompared(e, 0) || Math.abs(m.box[2] - e.box[2]) <= TOL, notCompared(e, 1) || Math.abs(m.box[3] - e.box[3]) <= TOL];
    sizeOk.set(k, ok);
    for (const i of [0, 1] as const) {
      const sizing = e.sizing[i] || (e.type === 'TEXT' ? 'HUG' : 'FIXED');
      // Children come after their parent in the manifest, so a hug size is judged once they are measured (below).
      if (notCompared(e, i) || sizing === 'HUG' || (sizing === 'FILL' && !parentOk[i])) continue;
      stats.boxes++;
      compared.push(`${k}|${i === 0 ? 'width' : 'height'}`);
      if (ok[i]) { stats.boxesMatching++; continue; }
      const prop = i === 0 ? 'width' : 'height';
      // Along the flow, a layer that fills takes what its siblings leave: a sibling sized by text in a font the browser
      // lacks moves it too.
      const along = (e.parentLayout === 'VERTICAL' ? 1 : 0) === i;
      const why = sizing === 'FILL' && along && fontSized(size(e.box, i), size(m.box, i)) ? exp.layers.filter((sib) => sib !== e && inSame(sib, e) && !sib.hidden).map((sib) => textSized(sib, i)).find(Boolean) : undefined;
      add({ dimension: 'layout', property: prop, expected: `${size(e.box, i)}px (${sizing.toLowerCase()})`, actual: `${Math.round(size(m.box, i) * 100) / 100}px`, ...(sizing === 'FIXED' ? { figma: size(e.box, i) } : {}), ...(why ? { font: why } : {}) });
    }

    // Position in the layer around it. Not reported when it moves with something already reported: the parent's size
    // or spacing, or a layer before it in the same flow.
    if (parent && pm && !e.rotated) {
      const axis = e.parentLayout === 'VERTICAL' ? 1 : 0;
      const earlier = exp.layers.filter((s) => inSame(s, e) && s !== e && !s.hidden && !s.free && exp.layers.indexOf(s) < exp.layers.indexOf(e));
      const pk = key(parent);
      const pos: [boolean, boolean] = [true, true];
      for (const i of [0, 1] as const) {
        // A line (no thickness in Figma) is drawn with its stroke around it: its centre is where Figma has it.
        const line = SHAPES.has(e.type) && size(e.box, i) < 0.01 ? size(m.box, i) / 2 : 0;
        const want = e.box[i] - parent.box[i];
        const have = m.box[i] + line - pm.box[i];
        pos[i] = Math.abs(want - have) <= TOL;
        const settled = parentOk[0] && parentOk[1] && ok[i] && !SPACING[i].some((p) => valueBad.has(`${pk}|${p}`))
          && (e.free || earlier.every((s) => sizeOk.get(key(s))?.[axis] !== false && posOk.get(key(s))?.[axis] !== false && !missing.has(key(s))));
        if (!settled) continue;
        stats.boxes++;
        compared.push(`${k}|${i === 0 ? 'x' : 'y'}`);
        if (pos[i]) { stats.boxesMatching++; continue; }
        add({ dimension: 'layout', property: i === 0 ? 'x' : 'y', expected: `${Math.round(want * 100) / 100}px`, actual: `${Math.round(have * 100) / 100}px` });
      }
      posOk.set(k, pos);
    }

    // Values.
    for (const [prop, want] of Object.entries(e.styles) as [CheckProperty, number | string][]) {
      const have = m.styles[prop];
      const same = sameValue(prop, want, have, e.box);
      if (same === undefined) continue;
      stats.values++;
      compared.push(`${k}|${prop}`);
      if (same) { stats.valuesMatching++; continue; }
      valueBad.add(`${k}|${prop}`);
      add({ dimension: 'style', property: prop, expected: show(prop, want), actual: showActual(prop, have!), figma: want });
    }
    if (differences.length === before) stats.layersMatching++;
  }

  // Hug sizes, now that every child is measured: compared only when the children have Figma's size, and the layer's
  // own spacing on that axis has Figma's value (a wrong padding or gap is already reported).
  for (const e of exp.layers) {
    const k = key(e);
    const m = find(e);
    if (!m || e.hidden || !m.visible || e.type === 'TEXT') continue;
    for (const i of [0, 1] as const) {
      if ((e.sizing[i] || 'FIXED') !== 'HUG' || notCompared(e, i)) continue;
      const kids = children(e);
      if (!kids.every((c) => sizeOk.get(key(c))?.[i] !== false && !missing.has(key(c)))) continue;
      if (SPACING[i].some((p) => valueBad.has(`${k}|${p}`))) continue;
      // Figma hugs a rotated child by its turned bounds: not something the check compares.
      if (kids.some((c) => c.rotated)) continue;
      stats.boxes++;
      compared.push(`${k}|${i === 0 ? 'width' : 'height'}`);
      if (sizeOk.get(k)?.[i]) { stats.boxesMatching++; continue; }
      const had = differences.some((d) => d.role === e.role && d.copy === e.copy);
      const why = e.nested && fontSized(size(e.box, i), size(m.box, i)) ? m.font : undefined;
      differences.push({ dimension: 'layout', role: e.role, layer: e.layer, copy: e.copy, type: e.type, property: i === 0 ? 'width' : 'height', expected: `${size(e.box, i)}px (hug)`, actual: `${Math.round(size(m.box, i) * 100) / 100}px`, ...(why ? { font: why } : {}) });
      if (!had) stats.layersMatching = Math.max(0, stats.layersMatching - 1);
    }
  }
  return { differences, stats, compared };
}
