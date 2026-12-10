/**
 * A website's components as a ds-sync Figma export.
 *
 * The crawler (crawl.ts) reads the site's buttons, fields, links, badges, cards… with their computed styles and a
 * screenshot each. This file, with no browser, groups them into component sets (one per kind) whose variants are the
 * distinct looks the site uses (Variant: Primary / Secondary / Outline…, Size: Small / Medium / Large), finds the site's
 * colours, radii and spacing as variables, and writes the same figma-export.zip the Figma plugin writes. The screenshots
 * become the "Figma renders", so the visual check compares the Storybook with the website.
 */
import { zip } from '../util/zip.ts';
import { EXPORT_FORMAT, type ExportManifest } from '../figma/export.ts';
import type { FigmaColor, FigmaNode, FigmaPaint, LocalVariablesResponse } from '../figma/types.ts';

export type SiteKind = 'button' | 'link' | 'input' | 'select' | 'checkbox' | 'radio' | 'switch' | 'badge' | 'card' | 'avatar';

export interface SiteStyle {
  bg: string; color: string; borderColor: string; border: [number, number, number, number]; radius: number;
  padding: [number, number, number, number]; fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number;
  letterSpacing: number; textTransform: string; textDecoration: string; gap: number; direction: 'row' | 'column';
  align: string; justify: string; shadow: string;
}

/** A part inside an element: its text, an icon, an image, or a block of text (a card's title and body). */
export interface SitePart { type: 'text' | 'icon' | 'image'; text?: string; w: number; h: number; style?: Partial<SiteStyle> }

export interface SiteElement {
  kind: SiteKind; page: string; text: string; w: number; h: number; style: SiteStyle; parts: SitePart[];
  /** Placeholder (fields), or the accessible name. */
  label?: string;
  /** checked / disabled / … as the page showed it. */
  state?: string[];
  /** PNG of the element at 2x, when it was screenshotted. */
  shot?: Buffer;
}

export interface SiteRead { url: string; title: string; pages: string[]; elements: SiteElement[]; body: { bg: string; color: string; fontFamily: string } }

const KIND_NAME: Record<SiteKind, string> = {
  button: 'Button', link: 'Link', input: 'Text field', select: 'Select', checkbox: 'Checkbox', radio: 'Radio', switch: 'Switch', badge: 'Badge', card: 'Card', avatar: 'Avatar',
};

// ---- colours ---------------------------------------------------------------------------------------------------------

export function parseColor(css: string): FigmaColor | undefined {
  const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(css ?? '');
  if (!m) return undefined;
  const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  return { r: Number(m[1]) / 255, g: Number(m[2]) / 255, b: Number(m[3]) / 255, a };
}
const visible = (c?: FigmaColor) => !!c && c.a > 0.02;
export const hexOf = (c: FigmaColor) => `#${[c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}${c.a < 0.99 ? Math.round(c.a * 255).toString(16).padStart(2, '0') : ''}`;

function hsl(c: FigmaColor): { h: number; s: number; l: number } {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === c.r ? ((c.g - c.b) / d + 6) % 6 : max === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4;
  return { h: h * 60, s, l };
}
const saturated = (c: FigmaColor) => hsl(c).s > 0.25 && hsl(c).l > 0.12 && hsl(c).l < 0.9;
function hueName(c: FigmaColor): string {
  const { h, s, l } = hsl(c);
  if (s < 0.15) return l > 0.9 ? 'white' : l < 0.15 ? 'black' : 'grey';
  return h < 15 || h >= 345 ? 'red' : h < 40 ? 'orange' : h < 65 ? 'yellow' : h < 165 ? 'green' : h < 195 ? 'teal' : h < 255 ? 'blue' : h < 290 ? 'purple' : 'pink';
}

// ---- grouping into variants -----------------------------------------------------------------------------------------

const round = (n: number) => Math.round(n * 10) / 10;
const lookKey = (e: SiteElement) => [e.style.bg, e.style.color, visible(parseColor(e.style.borderColor)) && e.style.border.some((b) => b > 0) ? e.style.borderColor : 'none', e.style.textDecoration.startsWith('underline') ? 'u' : ''].join('|');

/** "Primary", "Secondary", "Outline", "Ghost"… from how the element is painted, the most used filled look first. */
function lookNames(kind: SiteKind, looks: { key: string; sample: SiteElement; count: number }[]): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  const take = (key: string, name: string) => {
    let n = name;
    for (let i = 2; used.has(n); i++) n = `${name} ${i}`;
    used.add(n);
    names.set(key, n);
  };
  const sorted = [...looks].sort((a, b) => b.count - a.count);
  let primary = false;
  for (const l of sorted) {
    const bg = parseColor(l.sample.style.bg);
    const border = parseColor(l.sample.style.borderColor);
    const hasBorder = visible(border) && l.sample.style.border.some((b) => b > 0);
    if (visible(bg) && saturated(bg!)) {
      const hue = hueName(bg!);
      if (!primary) { primary = true; take(l.key, 'Primary'); }
      else take(l.key, hue === 'red' ? 'Danger' : hue === 'green' ? 'Success' : hue === 'orange' || hue === 'yellow' ? 'Warning' : hue[0]!.toUpperCase() + hue.slice(1));
    } else if (visible(bg) && hsl(bg!).l < 0.25) take(l.key, 'Dark');
    else if (visible(bg) && (kind === 'button' || kind === 'badge')) take(l.key, 'Secondary');
    else if (hasBorder) take(l.key, 'Outline');
    else take(l.key, kind === 'link' ? 'Default' : 'Ghost');
  }
  return names;
}

const SIZE_NAMES: Record<number, string[]> = { 1: ['Medium'], 2: ['Small', 'Large'], 3: ['Small', 'Medium', 'Large'], 4: ['XSmall', 'Small', 'Medium', 'Large'], 5: ['XSmall', 'Small', 'Medium', 'Large', 'XLarge'] };

/** Heights within 3 px are one size. */
function sizeNames(heights: number[]): (h: number) => string | undefined {
  const sorted = [...new Set(heights.map(Math.round))].sort((a, b) => a - b);
  const buckets: number[][] = [];
  for (const h of sorted) { const last = buckets.at(-1); if (last && h - last[0]! <= 3) last.push(h); else buckets.push([h]); }
  const kept = buckets.slice(0, 5);
  if (kept.length < 2) return () => undefined;
  const names = SIZE_NAMES[kept.length]!;
  return (h) => { const i = kept.findIndex((b) => Math.round(h) >= b[0]! - 1 && Math.round(h) <= b.at(-1)! + 1); return i >= 0 ? names[i] : undefined; };
}

export interface SiteVariant { props: Record<string, string>; sample: SiteElement; count: number }
export interface SiteComponent { kind: SiteKind; name: string; variants: SiteVariant[]; pages: string[] }

/** The site's components: one per kind seen at least `min` times, its variants the distinct looks and sizes. */
export function groupComponents(elements: SiteElement[], o: { min?: number; maxVariants?: number } = {}): SiteComponent[] {
  const out: SiteComponent[] = [];
  const kinds = [...new Set(elements.map((e) => e.kind))];
  for (const kind of kinds) {
    const all = elements.filter((e) => e.kind === kind);
    if (all.length < (o.min ?? (kind === 'card' ? 2 : 1))) continue;
    const looks = new Map<string, { key: string; sample: SiteElement; count: number }>();
    for (const e of all) { const k = lookKey(e); const l = looks.get(k); if (l) l.count++; else looks.set(k, { key: k, sample: e, count: 1 }); }
    // Rare looks on a busy site (a hover caught mid-way, a one-off promo) are noise: with more than 6 looks, keep those
    // seen at least twice; at most 6 in all.
    const lookList = [...looks.values()].sort((a, b) => b.count - a.count).filter((l, i, arr) => i === 0 || arr.length <= 6 || l.count > 1).slice(0, 6);
    const look = lookNames(kind, lookList);
    const size = kind === 'card' || kind === 'link' ? () => undefined : sizeNames(all.map((e) => e.h));
    const variants = new Map<string, SiteVariant>();
    for (const e of all) {
      const v = look.get(lookKey(e));
      if (!v) continue;
      const props: Record<string, string> = {};
      if (look.size > 1) props.Variant = v;
      const s = size(e.h);
      if (s) props.Size = s;
      const key = JSON.stringify(props);
      const cur = variants.get(key);
      // The variant's sample: the one with a screenshot, then the most common text length.
      if (!cur) variants.set(key, { props, sample: e, count: 1 });
      else { cur.count++; if (!cur.sample.shot && e.shot) cur.sample = e; }
    }
    const list = [...variants.values()].sort((a, b) => b.count - a.count).slice(0, o.maxVariants ?? 24);
    if (!list.length) continue;
    out.push({ kind, name: KIND_NAME[kind], variants: list, pages: [...new Set(all.map((e) => e.page))] });
  }
  return out.sort((a, b) => Object.keys(KIND_NAME).indexOf(a.kind) - Object.keys(KIND_NAME).indexOf(b.kind));
}

// ---- tokens ----------------------------------------------------------------------------------------------------------

interface Tokens { colors: Map<string, { name: string; color: FigmaColor }>; numbers: Map<string, { name: string; value: number }> }

/** The site's colours and radii, named by what they do (primary, text, surface, border) or by hue. */
export function siteTokens(read: SiteRead, components: SiteComponent[]): Tokens {
  const count = new Map<string, { c: FigmaColor; n: number; roles: Set<string> }>();
  const add = (css: string, role: string, n = 1) => {
    const c = parseColor(css);
    if (!visible(c)) return;
    const k = hexOf(c!);
    const cur = count.get(k) ?? { c: c!, n: 0, roles: new Set() };
    cur.n += n; cur.roles.add(role); count.set(k, cur);
  };
  add(read.body.bg, 'surface', 5);
  add(read.body.color, 'text', 5);
  for (const comp of components) for (const v of comp.variants) {
    const s = v.sample.style;
    add(s.bg, comp.kind === 'button' && saturated(parseColor(s.bg) ?? { r: 0, g: 0, b: 0, a: 0 }) ? 'primary' : 'fill', v.count);
    add(s.color, 'text', v.count);
    if (s.border.some((b) => b > 0)) add(s.borderColor, 'border', v.count);
  }
  const colors = new Map<string, { name: string; color: FigmaColor }>();
  const taken = new Set<string>();
  const name = (base: string) => { let n = base; for (let i = 2; taken.has(n); i++) n = `${base}-${i}`; taken.add(n); return n; };
  const byCount = [...count.entries()].sort((a, b) => b[1].n - a[1].n);
  const pick = (role: string, label: string) => { const e = byCount.find(([k, v]) => v.roles.has(role) && !colors.has(k)); if (e) colors.set(e[0], { name: name(label), color: e[1].c }); };
  // The page's own text and background name those two; the most used saturated fill is the primary.
  const fixed = (css: string, label: string) => { const c = parseColor(css); if (visible(c) && !colors.has(hexOf(c!))) colors.set(hexOf(c!), { name: name(label), color: c! }); };
  pick('primary', 'color/primary');
  fixed(read.body.color, 'color/text');
  fixed(read.body.bg, 'color/surface');
  pick('border', 'color/border');
  for (const [k, v] of byCount) if (!colors.has(k)) colors.set(k, { name: name(`color/${hueName(v.c)}`), color: v.c });

  const numbers = new Map<string, { name: string; value: number }>();
  const radii = [...new Set(components.flatMap((c) => c.variants.map((v) => Math.round(v.sample.style.radius))).filter((r) => r > 0 && r < 999))].sort((a, b) => a - b);
  radii.forEach((r, i) => numbers.set(`radius:${r}`, { name: `radius/${radii.length === 1 ? 'default' : ['small', 'medium', 'large', 'xlarge', 'xxlarge'][i] ?? `r${r}`}`, value: r }));
  const pads = [...new Set(components.flatMap((c) => c.variants.flatMap((v) => v.sample.style.padding.map(Math.round))).filter((p) => p > 0))].sort((a, b) => a - b).slice(0, 12);
  pads.forEach((p) => numbers.set(`space:${p}`, { name: `space/${p}`, value: p }));
  return { colors, numbers };
}

// ---- Figma nodes -----------------------------------------------------------------------------------------------------

class Ids { private n = 0; next(prefix = '1') { return `${prefix}:${++this.n}`; } }

function paint(css: string, tokens: Tokens): FigmaPaint[] {
  const c = parseColor(css);
  if (!visible(c)) return [];
  const t = tokens.colors.get(hexOf(c!));
  const { a, ...rgb } = c!;
  return [{ type: 'SOLID', color: { ...rgb, a: 1 }, ...(a < 0.99 ? { opacity: round(a * 100) / 100 } : {}), ...(t ? { boundVariables: { color: { type: 'VARIABLE_ALIAS', id: `VariableID:${t.name}` } } } : {}) }];
}

function shadowEffects(css: string): FigmaNode['effects'] {
  if (!css || css === 'none') return undefined;
  const out: NonNullable<FigmaNode['effects']> = [];
  for (const part of css.split(/,(?![^(]*\))/)) {
    const color = parseColor(/rgba?\([^)]*\)/.exec(part)?.[0] ?? '');
    const nums = part.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g)?.map((n) => parseFloat(n)) ?? [];
    if (!color || nums.length < 2) continue;
    out.push({ type: part.includes('inset') ? 'INNER_SHADOW' : 'DROP_SHADOW', visible: true, color, offset: { x: nums[0]!, y: nums[1]! }, radius: nums[2] ?? 0, spread: nums[3] ?? 0 });
  }
  return out.length ? out : undefined;
}

const weightStyle = (w: number) => (w >= 700 ? 'Bold' : w >= 600 ? 'Semi Bold' : w >= 500 ? 'Medium' : 'Regular');
const firstFont = (f: string) => (f.split(',')[0] ?? 'Inter').replace(/["']/g, '').trim() || 'Inter';

function textNode(ids: Ids, text: string, s: Partial<SiteStyle>, x: number, y: number, w: number, h: number, tokens: Tokens, name = 'Label'): FigmaNode {
  const fontSize = s.fontSize ?? 14;
  return {
    id: ids.next(), name, type: 'TEXT', characters: text,
    absoluteBoundingBox: { x, y, width: w, height: h },
    fills: paint(s.color ?? 'rgb(0,0,0)', tokens),
    style: {
      fontFamily: firstFont(s.fontFamily ?? 'Inter'), fontStyle: weightStyle(s.fontWeight ?? 400), fontSize, fontWeight: s.fontWeight ?? 400,
      lineHeightPx: s.lineHeight && s.lineHeight > 0 ? s.lineHeight : Math.round(fontSize * 1.4), letterSpacing: s.letterSpacing ?? 0,
      ...(s.textTransform === 'uppercase' ? { textCase: 'UPPER' } : {}), ...(s.textDecoration?.startsWith('underline') ? { textDecoration: 'UNDERLINE' } : {}),
    },
    layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'HUG',
  };
}

function bindNumber(node: FigmaNode, key: string, value: number, prefix: 'radius' | 'space', tokens: Tokens) {
  const t = tokens.numbers.get(`${prefix}:${Math.round(value)}`);
  if (t) node.boundVariables = { ...(node.boundVariables ?? {}), [key]: { type: 'VARIABLE_ALIAS', id: `VariableID:${t.name}` } };
}

/** One variant as a COMPONENT: an auto-layout frame with the element's paint, padding and parts. */
function variantNode(ids: Ids, comp: SiteComponent, v: SiteVariant, x: number, y: number, tokens: Tokens, textProp: string | undefined): FigmaNode {
  const e = v.sample;
  const s = e.style;
  const name = Object.keys(v.props).length ? Object.entries(v.props).map(([k, val]) => `${k}=${val}`).join(', ') : 'Default';
  const [pt, pr, pb, pl] = s.padding;
  const hasBorder = s.border.some((b) => b > 0) && visible(parseColor(s.borderColor));
  const node: FigmaNode = {
    id: ids.next(), name, type: 'COMPONENT',
    absoluteBoundingBox: { x, y, width: e.w, height: e.h },
    fills: paint(s.bg, tokens), strokes: hasBorder ? paint(s.borderColor, tokens) : [],
    ...(hasBorder ? { strokeWeight: Math.max(...s.border), strokeAlign: 'INSIDE' as const } : {}),
    ...(hasBorder && new Set(s.border).size > 1 ? { individualStrokeWeights: { top: s.border[0], right: s.border[1], bottom: s.border[2], left: s.border[3] } } : {}),
    cornerRadius: s.radius,
    layoutMode: s.direction === 'column' || comp.kind === 'card' ? 'VERTICAL' : 'HORIZONTAL',
    paddingTop: pt, paddingRight: pr, paddingBottom: pb, paddingLeft: pl, itemSpacing: s.gap || (comp.kind === 'card' ? 8 : 6),
    primaryAxisAlignItems: comp.kind === 'button' || comp.kind === 'badge' ? 'CENTER' : 'MIN',
    counterAxisAlignItems: comp.kind === 'card' ? 'MIN' : 'CENTER',
    layoutSizingHorizontal: comp.kind === 'input' || comp.kind === 'select' || comp.kind === 'card' ? 'FIXED' : 'HUG',
    layoutSizingVertical: comp.kind === 'card' ? 'HUG' : 'FIXED',
    effects: shadowEffects(s.shadow),
    clipsContent: comp.kind === 'card' || comp.kind === 'avatar',
    children: [],
  };
  if (s.radius > 0) bindNumber(node, 'cornerRadius', s.radius, 'radius', tokens);
  for (const [k, val] of [['paddingTop', pt], ['paddingRight', pr], ['paddingBottom', pb], ['paddingLeft', pl]] as const) if (val > 0) bindNumber(node, k, val, 'space', tokens);
  let cx = x + pl;
  let cy = y + pt;
  let textDone = false;
  for (const part of e.parts.slice(0, 6)) {
    if (part.type === 'text' && part.text) {
      const t = textNode(ids, part.text, { ...s, ...part.style }, cx, cy, part.w, part.h, tokens, textDone ? 'Text' : (textProp ?? 'Label'));
      if (!textDone && textProp) t.componentPropertyReferences = { characters: textProp };
      textDone = true;
      node.children!.push(t);
    } else if (part.type === 'icon') {
      node.children!.push({ id: ids.next(), name: 'Icon', type: 'RECTANGLE', absoluteBoundingBox: { x: cx, y: cy, width: part.w, height: part.h }, fills: paint(s.color, tokens), cornerRadius: 2, layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED' });
    } else if (part.type === 'image') {
      node.children!.push({ id: ids.next(), name: 'Image', type: 'RECTANGLE', absoluteBoundingBox: { x: cx, y: cy, width: part.w, height: part.h }, fills: [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.92, a: 1 } }], layoutSizingHorizontal: comp.kind === 'card' ? 'FILL' : 'FIXED', layoutSizingVertical: 'FIXED' });
    }
    if (node.layoutMode === 'VERTICAL') cy += part.h + (node.itemSpacing ?? 0); else cx += part.w + (node.itemSpacing ?? 0);
  }
  // A field with nothing typed shows its placeholder; an empty control (a checkbox) has no text.
  if (!textDone && e.label && (comp.kind === 'input' || comp.kind === 'select')) {
    const t = textNode(ids, e.label, { ...s, color: s.color }, cx, cy, Math.max(20, e.w - pl - pr), Math.max(12, e.h - pt - pb), tokens, textProp ?? 'Placeholder');
    if (textProp) t.componentPropertyReferences = { characters: textProp };
    node.children!.push(t);
  }
  return node;
}

export interface SiteExport { zip: Buffer; components: SiteComponent[]; tokens: number; renders: number; summary: string }

/** The export: one page of component sets laid out in rows, the variables, and each variant's screenshot. */
export function siteExport(read: SiteRead, o: { exportedAt?: string } = {}): SiteExport {
  const components = groupComponents(read.elements);
  const tokens = siteTokens(read, components);
  const ids = new Ids();
  const pageId = '0:1';
  const host = (() => { try { return new URL(read.url).host; } catch { return read.url; } })();
  const manifestComponents: ExportManifest['components'] = {};
  const manifestSets: ExportManifest['componentSets'] = {};
  const png: string[] = [];
  const files: Record<string, string | Buffer> = {};
  const safe = (id: string) => id.replace(/:/g, '-').replace(/;/g, '_');
  let y = 0;
  const sets: FigmaNode[] = [];
  for (const comp of components) {
    const setId = ids.next();
    const hasText = comp.variants.some((v) => v.sample.parts.some((p) => p.type === 'text' && p.text) || (v.sample.label && (comp.kind === 'input' || comp.kind === 'select')));
    const textProp = hasText ? `${comp.kind === 'input' || comp.kind === 'select' ? 'Placeholder' : comp.kind === 'card' ? 'Title' : 'Label'}#${setId.replace(':', '')}` : undefined;
    let x = 0;
    let rowH = 0;
    const children: FigmaNode[] = [];
    for (const v of comp.variants) {
      const n = variantNode(ids, comp, v, x, y, tokens, textProp);
      children.push(n);
      manifestComponents[n.id] = { key: `site-${n.id}`, name: n.name, componentSetId: setId };
      if (v.sample.shot) { files[`png/${safe(n.id)}@2x.png`] = v.sample.shot; png.push(n.id); }
      x += v.sample.w + 24;
      rowH = Math.max(rowH, v.sample.h);
    }
    const defs: NonNullable<FigmaNode['componentPropertyDefinitions']> = {};
    for (const axis of ['Variant', 'Size']) {
      const opts = [...new Set(comp.variants.map((v) => v.props[axis]).filter((s): s is string => !!s))];
      if (opts.length) defs[axis] = { type: 'VARIANT', defaultValue: opts[0]!, variantOptions: opts };
    }
    if (textProp) {
      const first = comp.variants[0]!.sample;
      defs[textProp] = { type: 'TEXT', defaultValue: first.parts.find((p) => p.type === 'text' && p.text)?.text ?? first.label ?? comp.name };
    }
    const description = `Found on ${comp.pages.length} page${comp.pages.length === 1 ? '' : 's'} of ${host}: ${comp.variants.reduce((n, v) => n + v.count, 0)} uses, ${comp.variants.length} distinct look${comp.variants.length === 1 ? '' : 's'}.`;
    sets.push({ id: setId, name: comp.name, type: 'COMPONENT_SET', description, componentPropertyDefinitions: defs, absoluteBoundingBox: { x: 0, y, width: Math.max(1, x - 24), height: rowH }, fills: [], children });
    manifestSets[setId] = { key: `site-set-${setId}`, name: comp.name, description };
    y += rowH + 64;
  }
  files['pages/0.json'] = JSON.stringify({ id: pageId, name: `Components from ${host}`, type: 'CANVAS', children: sets });

  const collectionId = 'VariableCollectionId:website';
  const modeId = 'website:default';
  const variables: LocalVariablesResponse = { meta: { variables: {}, variableCollections: { [collectionId]: { id: collectionId, name: 'Website', modes: [{ modeId, name: 'Default' }] } } } };
  for (const { name, color } of tokens.colors.values()) variables.meta.variables[`VariableID:${name}`] = { id: `VariableID:${name}`, name, variableCollectionId: collectionId, resolvedType: 'COLOR', valuesByMode: { [modeId]: color } };
  for (const { name, value } of tokens.numbers.values()) variables.meta.variables[`VariableID:${name}`] = { id: `VariableID:${name}`, name, variableCollectionId: collectionId, resolvedType: 'FLOAT', valuesByMode: { [modeId]: value } };

  const manifest: ExportManifest = {
    format: EXPORT_FORMAT, plugin: 'ds-sync website reader', fileKey: websiteKey(read.url), fileName: read.title ? `${read.title} (${host})` : host,
    exportedAt: o.exportedAt ?? new Date().toISOString(),
    pages: [{ id: pageId, name: `Components from ${host}`, file: 'pages/0.json' }],
    components: manifestComponents, componentSets: manifestSets, styles: {}, styleNodes: {}, variables,
    renders: { svg: [], png: { scale: 2, ids: png } },
    warnings: [],
    website: { url: read.url, pages: read.pages },
  };
  files['export.json'] = JSON.stringify(manifest);
  const nVariants = components.reduce((n, c) => n + c.variants.length, 0);
  return {
    zip: zip(files, (name) => name.endsWith('.png')), components, tokens: tokens.colors.size + tokens.numbers.size, renders: png.length,
    summary: `${components.length} components (${nVariants} variants) and ${tokens.colors.size + tokens.numbers.size} tokens from ${read.pages.length} page${read.pages.length === 1 ? '' : 's'} of ${host}: ${components.map((c) => `${c.name} ${c.variants.length}`).join(', ') || 'none'}.`,
  };
}

/** The "file key" of a website export: not a Figma file, so links to Figma are not offered for it. */
export const websiteKey = (url: string) => `website-${(() => { try { return new URL(url).host; } catch { return url; } })().replace(/[^\w.-]+/g, '-')}`;
export const isWebsiteKey = (key: string | undefined) => !!key?.startsWith('website-');
