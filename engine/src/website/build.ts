/**
 * A website's design system as a ds-sync Figma export.
 *
 * The crawler (crawl.ts) reads the site's components with their computed styles, real icons and a screenshot each,
 * and the text styles and shadows the pages use. This file, with no browser:
 * - groups the components into sets (one per kind) whose variants are the looks the site uses, by how they are
 *   painted (filled dark, accent, light, outlined, text only) rather than by exact colour, so near-identical looks are
 *   one variant (Variant: Primary / Secondary / Outline…, Size: Small / Medium / Large);
 * - finds the foundations: colours named by what they do (primary, text, surface, border) or by hue and shade, a type
 *   scale (Display, Headline, Title, Body, Label, Caption), elevation (shadows), radii and spacing;
 * - keeps the icons as icon components with their SVGs;
 * - describes each component (what it is for, and what the site uses it for);
 * - applies what Claude understood about the site (names, descriptions, which parts to keep), when it was asked;
 * and writes the same figma-export.zip the Figma plugin writes. The screenshots become the "Figma renders", so the
 * visual check compares the Storybook with the website.
 */
import { createHash } from 'node:crypto';

import { zip } from '../util/zip.ts';
import { EXPORT_FORMAT, type ExportManifest } from '../figma/export.ts';
import type { FigmaColor, FigmaNode, FigmaPaint, LocalVariablesResponse } from '../figma/types.ts';

export type SiteKind = 'button' | 'icon-button' | 'link' | 'chip' | 'tab' | 'badge' | 'input' | 'select' | 'checkbox' | 'radio' | 'switch' | 'avatar' | 'card';

export interface SiteStyle {
  bg: string; color: string; borderColor: string; border: [number, number, number, number]; radius: number;
  padding: [number, number, number, number]; fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number;
  letterSpacing: number; textTransform: string; textDecoration: string; gap: number; direction: 'row' | 'column';
  align: string; justify: string; shadow: string;
  /** Fully rounded ends (radius at least half the height). */
  pill?: boolean;
}

/** A part inside an element: its text, an icon (with its SVG when the page had one), an image. */
export interface SitePart {
  type: 'text' | 'icon' | 'image'; text?: string; w: number; h: number; style?: Partial<SiteStyle>;
  svg?: string; glyph?: string; font?: string; name?: string; color?: string;
}

export interface SiteElement {
  kind: SiteKind; page: string; text: string; w: number; h: number; style: SiteStyle; parts: SitePart[];
  /** Placeholder (fields), or the accessible name. */
  label?: string;
  /** checked / disabled / selected… as the page showed it. */
  state?: string[];
  /** PNG of the element at 2x, when it was screenshotted. */
  shot?: Buffer;
}

/** A text style as the pages use it: how many characters and texts are set in it, and where (h1, paragraph, button…). */
export interface SiteType {
  fontFamily: string; fontSize: number; fontWeight: number; lineHeight: number; letterSpacing: number; textTransform: string;
  color: string; chars: number; uses: number; roles: Record<string, number>; sample: string; pages?: number;
}
export interface SiteShadow { css: string; count: number }
/** A section of the first page (header, hero, a gallery, the footer) as the site shows it. */
export interface SiteSection { tag: string; hint: string; heading: string; h: number; shot?: Buffer }

export interface SiteRead {
  url: string; title: string; pages: string[]; elements: SiteElement[]; body: { bg: string; color: string; fontFamily: string };
  description?: string;
  /** The part of the site read ("/disco"; "/" for all of it). */
  scope?: string;
  types?: SiteType[];
  shadows?: SiteShadow[];
  /** The first page as a JPEG. */
  shot?: Buffer;
  /** The first page's sections, top to bottom. */
  sections?: SiteSection[];
}

/** What Claude understood about the site (understand.ts), applied over ds-sync's own rules. Every field is optional. */
export interface SiteUnderstanding {
  /** One or two sentences on what the site is, for the Storybook's Introduction. */
  summary?: string;
  components?: {
    kind: SiteKind; keep?: boolean; name?: string; description?: string;
    /** Variant names by look ("dark", "accent:blue", "tonal", "outline", "text"…). */
    variants?: Record<string, string>;
  }[];
  /** Colour names by hex ("#1f1f1f" → "color/text"). */
  colors?: Record<string, string>;
  /** Text style names by key (see typeKey). */
  types?: Record<string, string>;
  /** Page section names and what each is for, by position (0 = the top of the page). */
  sections?: Record<number, { name?: string; description?: string }>;
}

const KIND_NAME: Record<SiteKind, string> = {
  button: 'Button', 'icon-button': 'Icon button', link: 'Link', chip: 'Chip', tab: 'Tab', badge: 'Badge', input: 'Text field', select: 'Select',
  checkbox: 'Checkbox', radio: 'Radio', switch: 'Switch', avatar: 'Avatar', card: 'Card',
};
/** What each kind is for: the first line of its docs page. */
const KIND_PURPOSE: Record<SiteKind, string> = {
  button: 'Starts an action: send, continue, open, sign up.',
  'icon-button': 'An action shown only as an icon (next, previous, close, menu). It has a name for screen readers.',
  link: 'Takes the reader to another page, or to another place on this one.',
  chip: 'A compact choice, filter or shortcut, shown in a group with others.',
  tab: 'Switches between views of the same content; one tab is selected at a time.',
  badge: 'A short label on something else: its status, its kind, or that it is new.',
  input: 'Lets people type a short answer.',
  select: 'Lets people pick one option from a list.',
  checkbox: 'Turns an option on or off; several can be on at once.',
  radio: 'Picks one option from a few, all shown at once.',
  switch: 'Turns a setting on or off, taking effect at once.',
  avatar: 'A person or an organisation, as a picture.',
  card: 'Groups the content and actions about one thing.',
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
const near = (a: FigmaColor, b: FigmaColor, d = 4 / 255) => Math.abs(a.r - b.r) <= d && Math.abs(a.g - b.g) <= d && Math.abs(a.b - b.b) <= d && Math.abs(a.a - b.a) <= 0.04;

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
/** A hue and a shade, as colour scales name them: grey-100 (light) … grey-900 (dark). */
function shadeName(c: FigmaColor): string {
  const hue = hueName(c);
  if (hue === 'white' || hue === 'black') return hue;
  const shade = Math.min(900, Math.max(50, Math.round((1 - hsl(c).l) * 10) * 100 || 50));
  return `${hue}-${shade}`;
}

// ---- grouping into variants -----------------------------------------------------------------------------------------

const round = (n: number) => Math.round(n * 10) / 10;
const pageBg = { r: 1, g: 1, b: 1, a: 1 };

/**
 * How an element is painted, as a class: near-identical colours are one look (a hover caught mid-way, a slightly
 * different grey on another page). Links: by text colour and underline. Others: accent (saturated fill, by hue),
 * dark, tonal (light fill), fill (mid grey), outline, or text only.
 */
export function lookOf(kind: SiteKind, e: SiteElement, bg: FigmaColor = pageBg): string {
  const s = e.style;
  if (kind === 'link') {
    const c = parseColor(s.color);
    const cls = !c ? 'default' : saturated(c) ? `accent:${hueName(c)}` : hsl(c).l < 0.3 ? 'dark' : hsl(c).l > 0.8 ? 'light' : 'muted';
    return `${cls}${s.textDecoration?.startsWith('underline') ? '|underline' : ''}`;
  }
  if (kind === 'avatar') return 'default';
  const fill = parseColor(s.bg);
  const border = parseColor(s.borderColor);
  const hasBorder = visible(border) && s.border.some((b) => b > 0);
  if (visible(fill) && !near(fill!, bg, 6 / 255)) {
    if (saturated(fill!)) return `accent:${hueName(fill!)}`;
    const l = hsl(fill!).l;
    return l < 0.3 ? 'dark' : l > 0.8 ? 'tonal' : 'fill';
  }
  if (hasBorder) return 'outline';
  return 'text';
}

/** "Primary", "Secondary", "Outline"… for the looks of one component, the most used filled look first. */
function lookNames(kind: SiteKind, looks: { look: string; count: number }[]): Map<string, string> {
  const names = new Map<string, string>();
  const used = new Set<string>();
  const take = (look: string, name: string) => {
    let n = name;
    for (let i = 2; used.has(n); i++) n = `${name} ${i}`;
    used.add(n);
    names.set(look, n);
  };
  const sorted = [...looks].sort((a, b) => b.count - a.count);
  if (kind === 'link') {
    let first = true;
    for (const l of sorted) {
      const [cls, u] = l.look.split('|');
      const base = cls!.startsWith('accent:') ? (first ? 'Primary' : cap(cls!.slice(7))) : cls === 'dark' ? 'Default' : cls === 'muted' ? 'Subtle' : cls === 'light' ? 'Inverse' : 'Default';
      first = false;
      take(l.look, u ? `${base} underlined` : base);
    }
    return names;
  }
  // The most used strong look (an accent colour, or dark) is the primary one.
  const strong = sorted.find((l) => l.look.startsWith('accent:') || l.look === 'dark');
  for (const l of sorted) {
    if (l === strong) take(l.look, 'Primary');
    else if (l.look.startsWith('accent:')) { const hue = l.look.slice(7); take(l.look, hue === 'red' ? 'Danger' : hue === 'green' ? 'Success' : hue === 'orange' || hue === 'yellow' ? 'Warning' : cap(hue)); }
    else if (l.look === 'dark') take(l.look, 'Dark');
    else if (l.look === 'tonal') take(l.look, 'Secondary');
    else if (l.look === 'fill') take(l.look, 'Neutral');
    else if (l.look === 'outline') take(l.look, 'Outline');
    else take(l.look, kind === 'icon-button' || kind === 'button' ? 'Ghost' : kind === 'tab' ? 'Default' : 'Plain');
  }
  return names;
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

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

export interface SiteVariant { props: Record<string, string>; sample: SiteElement; count: number; look: string }
export interface SiteComponent { kind: SiteKind; name: string; variants: SiteVariant[]; pages: string[]; description?: string; texts?: string[] }

/** The site's components: one per kind seen at least `min` times, its variants the looks and sizes it uses. */
export function groupComponents(elements: SiteElement[], o: { min?: number; maxVariants?: number; bg?: FigmaColor } = {}): SiteComponent[] {
  const out: SiteComponent[] = [];
  const kinds = [...new Set(elements.map((e) => e.kind))];
  for (const kind of kinds) {
    const all = elements.filter((e) => e.kind === kind);
    if (all.length < (o.min ?? (kind === 'card' ? 2 : 1))) continue;
    const counts = new Map<string, number>();
    for (const e of all) { const l = lookOf(kind, e, o.bg); counts.set(l, (counts.get(l) ?? 0) + 1); }
    // At most 6 looks: on a busy site the rare ones (seen once) go first.
    const lookList = [...counts].map(([look, count]) => ({ look, count })).sort((a, b) => b.count - a.count).filter((l, i, arr) => i === 0 || arr.length <= 6 || l.count > 1).slice(0, 6);
    const names = lookNames(kind, lookList);
    const size = kind === 'card' || kind === 'link' ? () => undefined : sizeNames(all.map((e) => e.h));
    const variants = new Map<string, SiteVariant & { byLook: Map<string, number> }>();
    for (const e of all) {
      const look = lookOf(kind, e, o.bg);
      const v = names.get(look);
      if (!v) continue;
      const props: Record<string, string> = {};
      if (names.size > 1) props.Variant = v;
      const s = size(e.h);
      if (s) props.Size = s;
      const key = JSON.stringify(props);
      const cur = variants.get(key);
      if (!cur) variants.set(key, { props, sample: e, count: 1, look, byLook: new Map() });
      else {
        cur.count++;
        // The variant's sample: one with a screenshot, of the look most of its elements have.
        if (!cur.sample.shot && e.shot) cur.sample = e;
      }
    }
    const list = [...variants.values()].map(({ byLook: _b, ...v }) => v).sort((a, b) => b.count - a.count).slice(0, o.maxVariants ?? 24);
    if (!list.length) continue;
    const texts = [...new Set(all.map((e) => e.text || e.label || '').filter((t) => t && t.length <= 40))].slice(0, 8);
    out.push({ kind, name: KIND_NAME[kind], variants: list, pages: [...new Set(all.map((e) => e.page))], texts });
  }
  return out.sort((a, b) => Object.keys(KIND_NAME).indexOf(a.kind) - Object.keys(KIND_NAME).indexOf(b.kind));
}

// ---- foundations -----------------------------------------------------------------------------------------------------

interface Tokens { colors: Map<string, { name: string; color: FigmaColor }>; numbers: Map<string, { name: string; value: number }> }

/** The site's colours named by what they do (primary, text, surface, border) or by hue and shade; radii and spacing. */
export function siteTokens(read: SiteRead, components: SiteComponent[], named: Record<string, string> = {}): Tokens {
  const count: { c: FigmaColor; n: number; roles: Set<string> }[] = [];
  const add = (css: string, role: string, n = 1) => {
    const c = parseColor(css);
    if (!visible(c)) return;
    // Near-identical colours are one (#1a1a1a and #1c1b1f): the most used one names them.
    const cur = count.find((x) => near(x.c, c!, 6 / 255));
    if (cur) { cur.n += n; cur.roles.add(role); } else count.push({ c: c!, n, roles: new Set([role]) });
  };
  add(read.body.bg, 'surface', 5);
  // The text colour: the one most text is set in (the body's own colour is often not what the pages use).
  const mainText = [...(read.types ?? [])].sort((a, b) => b.chars - a.chars)[0]?.color ?? read.body.color;
  add(mainText, 'text', 5);
  const primary = components.find((c) => c.kind === 'button')?.variants.find((v) => v.props.Variant === 'Primary' || !v.props.Variant);
  // A button's label colour is its text's (often an inner span), not the button element's.
  const labelColor = (e: SiteElement) => e.parts.find((p) => p.type === 'text' && p.style?.color)?.style?.color ?? e.style.color;
  if (primary && visible(parseColor(primary.sample.style.bg))) { add(primary.sample.style.bg, 'primary', 3); add(labelColor(primary.sample), 'on-primary', 3); }
  for (const comp of components) for (const v of comp.variants) {
    const s = v.sample.style;
    add(s.bg, 'fill', v.count);
    add(labelColor(v.sample), 'label', v.count);
    if (s.border.some((b) => b > 0)) add(s.borderColor, 'border', v.count);
  }
  for (const t of read.types ?? []) add(t.color, t.fontSize >= 20 ? 'text' : 'text-body', Math.max(1, Math.round(t.chars / 200)));
  const byCount = [...count].sort((a, b) => b.n - a.n);
  const colors = new Map<string, { name: string; color: FigmaColor }>();
  const taken = new Set<string>();
  const name = (base: string) => { let n = base; for (let i = 2; taken.has(n); i++) n = `${base}-${i}`; taken.add(n); return n; };
  const set = (c: FigmaColor, label: string) => { const k = hexOf(c); if (!colors.has(k)) colors.set(k, { name: name(named[k] ?? label), color: c }); };
  // Named first by Claude, then by role: the page's own text and background, the primary button, its text, borders.
  for (const x of byCount) if (named[hexOf(x.c)]) set(x.c, named[hexOf(x.c)]!);
  const role = (r: string, label: string) => { const x = byCount.find((y) => y.roles.has(r) && !colors.has(hexOf(y.c))); if (x) set(x.c, label); };
  role('primary', 'color/primary');
  const bodyText = parseColor(mainText); if (visible(bodyText)) { const x = byCount.find((y) => near(y.c, bodyText!, 6 / 255) && !colors.has(hexOf(y.c))); if (x) set(x.c, 'color/text'); }
  const bodyBg = parseColor(read.body.bg); if (visible(bodyBg)) { const x = byCount.find((y) => near(y.c, bodyBg!)); if (x) set(x.c, 'color/surface'); }
  role('on-primary', 'color/on-primary');
  const muted = byCount.find((y) => (y.roles.has('text-body') || y.roles.has('text')) && !colors.has(hexOf(y.c)) && ['grey', 'black'].includes(hueName(y.c)) && hsl(y.c).l > 0.15);
  if (muted) set(muted.c, 'color/text-muted');
  role('border', 'color/border');
  for (const x of byCount) set(x.c, `color/${shadeName(x.c)}`);

  const numbers = new Map<string, { name: string; value: number }>();
  const all = components.flatMap((c) => c.variants.map((v) => v.sample.style));
  if (all.some((s) => s.pill)) numbers.set('radius:full', { name: 'radius/full', value: 9999 });
  const radii = [...new Set(all.filter((s) => !s.pill).map((s) => Math.round(s.radius)).filter((r) => r > 0 && r < 999))].sort((a, b) => a - b);
  const scale = ['small', 'medium', 'large', 'xlarge', '2xlarge'];
  radii.forEach((r, i) => numbers.set(`radius:${r}`, { name: `radius/${radii.length === 1 ? 'default' : scale[i] ?? `r${r}`}`, value: r }));
  const pads = [...new Set(all.flatMap((s) => [...s.padding, s.gap]).map(Math.round).filter((p) => p > 0 && p <= 96))].sort((a, b) => a - b).slice(0, 14);
  pads.forEach((p) => numbers.set(`space:${p}`, { name: `space/${p}`, value: p }));
  return { colors, numbers };
}

/** Key of a text style: what makes two texts look the same, colour aside. */
export const typeKey = (t: Pick<SiteType, 'fontFamily' | 'fontSize' | 'fontWeight' | 'lineHeight' | 'letterSpacing' | 'textTransform'>) =>
  `${firstFont(t.fontFamily)}/${round(t.fontSize)}/${t.fontWeight}/${round(t.lineHeight) || 'normal'}/${round(t.letterSpacing)}${t.textTransform === 'uppercase' ? '/upper' : ''}`;

const ROLE_ORDER = ['Display', 'Headline', 'Title', 'Body', 'Label', 'Caption'];
/** The role a text style plays, from its size and where the pages use it. */
function typeRole(t: SiteType): string {
  const top = Object.entries(t.roles).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'text';
  if (t.fontSize >= 40) return 'Display';
  if (t.fontSize >= 28 || top === 'h1' || top === 'h2') return 'Headline';
  if (t.fontSize >= 19 || /^h[3-6]$/.test(top)) return 'Title';
  if (top === 'button' || top === 'label' || t.textTransform === 'uppercase') return 'Label';
  if (t.fontSize < 13) return 'Caption';
  return 'Body';
}

export interface NamedType extends SiteType { key: string; name: string }

/** The type scale: the text styles the site uses enough to matter, named Display/Large … Caption/Small. */
export function siteTypes(read: SiteRead, named: Record<string, string> = {}): NamedType[] {
  const merged = new Map<string, SiteType>();
  for (const t of read.types ?? []) {
    const k = typeKey(t);
    const cur = merged.get(k);
    if (!cur) merged.set(k, { ...t, roles: { ...t.roles } });
    else { cur.chars += t.chars; cur.uses += t.uses; for (const [r, n] of Object.entries(t.roles)) cur.roles[r] = (cur.roles[r] ?? 0) + n; if (t.chars > cur.chars / 2) cur.color = cur.color ?? t.color; }
  }
  const kept = [...merged.entries()].filter(([, t]) => t.chars >= 24 || t.uses >= 3 || Object.keys(t.roles).some((r) => /^h[1-3]$/.test(r)));
  const byRole = new Map<string, [string, SiteType][]>();
  for (const e of kept) { const r = typeRole(e[1]); byRole.set(r, [...(byRole.get(r) ?? []), e]); }
  const out: NamedType[] = [];
  const sizeWords = (n: number) => (n === 1 ? ['Medium'] : n === 2 ? ['Large', 'Small'] : n === 3 ? ['Large', 'Medium', 'Small'] : ['XLarge', 'Large', 'Medium', 'Small']);
  for (const role of ROLE_ORDER) {
    // At most four per role: the ones most text is set in, then largest first.
    const list = (byRole.get(role) ?? []).sort((a, b) => b[1].chars - a[1].chars).slice(0, 4).sort((a, b) => b[1].fontSize - a[1].fontSize || b[1].fontWeight - a[1].fontWeight);
    const words = sizeWords(list.length);
    const used = new Set<string>();
    list.forEach(([k, t], i) => {
      let n = named[k] ?? `${role}/${words[i] ?? `Size ${i + 1}`}`;
      for (let j = 2; used.has(n); j++) n = `${role}/${words[i]} ${j}`;
      used.add(n);
      out.push({ ...t, key: k, name: n });
    });
  }
  return out.slice(0, 18);
}

// ---- Figma nodes -----------------------------------------------------------------------------------------------------

class Ids { private n = 0; next(prefix = '1') { return `${prefix}:${++this.n}`; } }

function paint(css: string, tokens: Tokens): FigmaPaint[] {
  const c = parseColor(css);
  if (!visible(c)) return [];
  const k = [...tokens.colors.keys()].find((x) => near(parseColor(`rgba(${parseInt(x.slice(1, 3), 16)},${parseInt(x.slice(3, 5), 16)},${parseInt(x.slice(5, 7), 16)},${x.length > 7 ? parseInt(x.slice(7, 9), 16) / 255 : 1})`)!, c!)) ?? hexOf(c!);
  const t = tokens.colors.get(k);
  const { a, ...rgb } = c!;
  return [{ type: 'SOLID', color: { ...rgb, a: 1 }, ...(a < 0.99 ? { opacity: round(a * 100) / 100 } : {}), ...(t ? { boundVariables: { color: { type: 'VARIABLE_ALIAS', id: `VariableID:${t.name}` } } } : {}) }];
}

export function shadowEffects(css: string): FigmaNode['effects'] {
  if (!css || css === 'none') return undefined;
  const out: NonNullable<FigmaNode['effects']> = [];
  for (const part of css.split(/,(?![^(]*\))/)) {
    const color = parseColor(/rgba?\([^)]*\)/.exec(part)?.[0] ?? '');
    const nums = part.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+px/g)?.map((n) => parseFloat(n)) ?? [];
    if (!color || nums.length < 2 || color.a < 0.01) continue;
    out.push({ type: part.includes('inset') ? 'INNER_SHADOW' : 'DROP_SHADOW', visible: true, color, offset: { x: nums[0]!, y: nums[1]! }, radius: nums[2] ?? 0, spread: nums[3] ?? 0 });
  }
  return out.length ? out : undefined;
}

const weightStyle = (w: number) => (w >= 700 ? 'Bold' : w >= 600 ? 'Semi Bold' : w >= 500 ? 'Medium' : 'Regular');
export const firstFont = (f: string) => (f.split(',')[0] ?? 'Inter').replace(/["']/g, '').trim() || 'Inter';

function textStyle(s: Partial<SiteStyle>): NonNullable<FigmaNode['style']> {
  const fontSize = s.fontSize ?? 14;
  return {
    fontFamily: firstFont(s.fontFamily ?? 'Inter'), fontStyle: weightStyle(s.fontWeight ?? 400), fontSize, fontWeight: s.fontWeight ?? 400,
    lineHeightPx: s.lineHeight && s.lineHeight > 0 ? s.lineHeight : Math.round(fontSize * 1.4), letterSpacing: s.letterSpacing ?? 0,
    ...(s.textTransform === 'uppercase' ? { textCase: 'UPPER' } : {}), ...(s.textDecoration?.startsWith('underline') ? { textDecoration: 'UNDERLINE' } : {}),
  } as NonNullable<FigmaNode['style']>;
}

function textNode(ids: Ids, text: string, s: Partial<SiteStyle>, x: number, y: number, w: number, h: number, tokens: Tokens, typeIds: Map<string, string>, name = 'Label'): FigmaNode {
  const style = textStyle(s);
  const typeId = typeIds.get(typeKey({ fontFamily: s.fontFamily ?? 'Inter', fontSize: s.fontSize ?? 14, fontWeight: s.fontWeight ?? 400, lineHeight: s.lineHeight ?? 0, letterSpacing: s.letterSpacing ?? 0, textTransform: s.textTransform ?? 'none' }));
  return {
    id: ids.next(), name, type: 'TEXT', characters: text,
    absoluteBoundingBox: { x, y, width: w, height: h },
    fills: paint(s.color ?? 'rgb(0,0,0)', tokens),
    style,
    ...(typeId ? { styles: { text: typeId } } : {}),
    layoutSizingHorizontal: 'HUG', layoutSizingVertical: 'HUG',
  };
}

function bindNumber(node: FigmaNode, key: string, value: number, prefix: 'radius' | 'space', tokens: Tokens) {
  const t = tokens.numbers.get(`${prefix}:${Math.round(value)}`);
  if (t) node.boundVariables = { ...(node.boundVariables ?? {}), [key]: { type: 'VARIABLE_ALIAS', id: `VariableID:${t.name}` } };
}

/** The site's icons, once each: a component per SVG, on an Icons page; parts point at them. */
class IconLibrary {
  readonly byMarkup = new Map<string, { id: string; name: string; svg: string; w: number; h: number }>();
  private names = new Set<string>();
  constructor(private ids: Ids) {}
  get(part: SitePart): { id: string; name: string } | undefined {
    if (!part.svg) return undefined;
    const hit = this.byMarkup.get(part.svg);
    if (hit) return hit;
    const base = (part.name || part.glyph || 'icon').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'icon';
    let n = base;
    for (let i = 2; this.names.has(n); i++) n = `${base}-${i}`;
    this.names.add(n);
    const icon = { id: this.ids.next('9'), name: `Icons/${n}`, svg: part.svg, w: part.w || 24, h: part.h || 24 };
    this.byMarkup.set(part.svg, icon);
    return icon;
  }
}

/** One variant as a COMPONENT: an auto-layout frame with the element's paint, padding and parts. */
function variantNode(ids: Ids, comp: SiteComponent, v: SiteVariant, x: number, y: number, tokens: Tokens, typeIds: Map<string, string>, icons: IconLibrary, textProp: string | undefined): FigmaNode {
  const e = v.sample;
  const s = e.style;
  const name = Object.keys(v.props).length ? Object.entries(v.props).map(([k, val]) => `${k}=${val}`).join(', ') : 'Default';
  const [pt, pr, pb, pl] = s.padding;
  const hasBorder = s.border.some((b) => b > 0) && visible(parseColor(s.borderColor));
  const vertical = s.direction === 'column' || comp.kind === 'card';
  const node: FigmaNode = {
    id: ids.next(), name, type: 'COMPONENT',
    absoluteBoundingBox: { x, y, width: e.w, height: e.h },
    fills: paint(s.bg, tokens), strokes: hasBorder ? paint(s.borderColor, tokens) : [],
    ...(hasBorder ? { strokeWeight: Math.max(...s.border), strokeAlign: 'INSIDE' as const } : {}),
    ...(hasBorder && new Set(s.border).size > 1 ? { individualStrokeWeights: { top: s.border[0], right: s.border[1], bottom: s.border[2], left: s.border[3] } } : {}),
    cornerRadius: s.radius,
    layoutMode: vertical ? 'VERTICAL' : 'HORIZONTAL',
    paddingTop: pt, paddingRight: pr, paddingBottom: pb, paddingLeft: pl, itemSpacing: s.gap || (comp.kind === 'card' ? 8 : 6),
    primaryAxisAlignItems: ['button', 'badge', 'chip', 'icon-button', 'tab'].includes(comp.kind) ? 'CENTER' : 'MIN',
    counterAxisAlignItems: comp.kind === 'card' ? 'MIN' : 'CENTER',
    layoutSizingHorizontal: comp.kind === 'input' || comp.kind === 'select' || comp.kind === 'card' || comp.kind === 'icon-button' ? 'FIXED' : 'HUG',
    layoutSizingVertical: comp.kind === 'card' ? 'HUG' : 'FIXED',
    effects: shadowEffects(s.shadow),
    clipsContent: comp.kind === 'card' || comp.kind === 'avatar',
    children: [],
  };
  if (s.pill) bindNumber(node, 'cornerRadius', 9999, 'radius', { ...tokens, numbers: new Map([[`radius:9999`, tokens.numbers.get('radius:full')!]].filter(([, t]) => t) as [string, { name: string; value: number }][]) });
  else if (s.radius > 0) bindNumber(node, 'cornerRadius', s.radius, 'radius', tokens);
  for (const [k, val] of [['paddingTop', pt], ['paddingRight', pr], ['paddingBottom', pb], ['paddingLeft', pl]] as const) if (val > 0) bindNumber(node, k, val, 'space', tokens);
  let cx = x + pl;
  let cy = y + pt;
  let textDone = false;
  for (const part of e.parts.slice(0, 6)) {
    if (part.type === 'text' && part.text) {
      const t = textNode(ids, part.text, { ...s, ...part.style }, cx, cy, part.w, part.h, tokens, typeIds, textDone ? 'Text' : (textProp ?? 'Label'));
      if (!textDone && textProp) t.componentPropertyReferences = { characters: textProp };
      textDone = true;
      node.children!.push(t);
    } else if (part.type === 'icon') {
      const icon = icons.get(part);
      const box = { x: cx, y: cy, width: part.w || 20, height: part.h || 20 };
      node.children!.push(icon
        ? { id: ids.next(), name: icon.name.replace(/^Icons\//, ''), type: 'INSTANCE', componentId: icon.id, absoluteBoundingBox: box, layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED', fills: paint(part.color ?? s.color, tokens) }
        : { id: ids.next(), name: 'Icon', type: 'RECTANGLE', absoluteBoundingBox: box, fills: paint(part.color ?? s.color, tokens), cornerRadius: 2, layoutSizingHorizontal: 'FIXED', layoutSizingVertical: 'FIXED' });
    } else if (part.type === 'image') {
      node.children!.push({ id: ids.next(), name: 'Image', type: 'RECTANGLE', absoluteBoundingBox: { x: cx, y: cy, width: part.w, height: part.h }, fills: [{ type: 'SOLID', color: { r: 0.9, g: 0.9, b: 0.92, a: 1 } }], layoutSizingHorizontal: comp.kind === 'card' ? 'FILL' : 'FIXED', layoutSizingVertical: 'FIXED' });
    }
    if (node.layoutMode === 'VERTICAL') cy += part.h + (node.itemSpacing ?? 0); else cx += part.w + (node.itemSpacing ?? 0);
  }
  // A field with nothing typed shows its placeholder; an empty control (a checkbox) has no text.
  if (!textDone && e.label && (comp.kind === 'input' || comp.kind === 'select')) {
    const t = textNode(ids, e.label, { ...s, color: s.color }, cx, cy, Math.max(20, e.w - pl - pr), Math.max(12, e.h - pt - pb), tokens, typeIds, textProp ?? 'Placeholder');
    if (textProp) t.componentPropertyReferences = { characters: textProp };
    node.children!.push(t);
  }
  return node;
}

/** What a component's docs page says first: what it is for, then what the site uses it for (its own words). */
function describe(comp: SiteComponent, host: string, said?: string): string {
  const uses = comp.variants.reduce((n, v) => n + v.count, 0);
  const examples = (comp.texts ?? [...new Set(comp.variants.map((v) => v.sample.text || v.sample.label || '').filter((t) => t && t.length <= 40))]).slice(0, 3);
  const evidence = `On ${host}: ${uses} use${uses === 1 ? '' : 's'} on ${comp.pages.length} page${comp.pages.length === 1 ? '' : 's'}${examples.length ? `, such as ${examples.map((t) => `“${t}”`).join(', ')}` : ''}.`;
  return `${said?.trim() || KIND_PURPOSE[comp.kind]} ${evidence}`;
}

export interface SiteExport { zip: Buffer; components: SiteComponent[]; tokens: number; renders: number; summary: string; types: NamedType[]; icons: number }

/** A short, stable hash of what was read: the same site read the same way reuses what Claude said about it. */
export const readHash = (read: SiteRead) => createHash('sha1').update(JSON.stringify({ e: read.elements.map((e) => [e.kind, e.text, e.style]), t: read.types?.map(typeKey) })).digest('hex').slice(0, 16);

/** The export: component sets laid out in rows, icons, text and effect styles, the variables, and each screenshot. */
export function siteExport(read: SiteRead, o: { exportedAt?: string; understanding?: SiteUnderstanding; named?: { by: 'rules' | 'claude'; cost?: number } } = {}): SiteExport {
  const u = o.understanding;
  const bg = parseColor(read.body.bg) ?? pageBg;
  let components = groupComponents(read.elements, { bg });
  // Claude's reading of the site: drop what is not a component, rename, describe, name the variants.
  if (u?.components?.length) {
    components = components.filter((c) => u.components!.find((x) => x.kind === c.kind)?.keep !== false).map((c) => {
      const said = u.components!.find((x) => x.kind === c.kind);
      if (!said) return c;
      const variants = c.variants.map((v) => {
        const vn = said.variants?.[v.look];
        return vn && v.props.Variant ? { ...v, props: { ...v.props, Variant: vn } } : v;
      });
      // Two looks given one name become one variant (the more used one).
      const seen = new Set<string>();
      const unique = variants.filter((v) => { const k = JSON.stringify(v.props); if (seen.has(k)) return false; seen.add(k); return true; });
      return { ...c, name: said.name?.trim() || c.name, ...(said.description ? { description: said.description } : {}), variants: unique };
    });
  }
  const tokens = siteTokens(read, components, u?.colors);
  const types = siteTypes(read, u?.types);
  const ids = new Ids();
  const icons = new IconLibrary(ids);
  const pageId = '0:1';
  const host = (() => { try { return new URL(read.url).host; } catch { return read.url; } })();
  const where = read.scope && read.scope !== '/' ? `${host}${read.scope}` : host;
  const manifestComponents: ExportManifest['components'] = {};
  const manifestSets: ExportManifest['componentSets'] = {};
  const png: string[] = [];
  const files: Record<string, string | Buffer> = {};
  const safe = (id: string) => id.replace(/:/g, '-').replace(/;/g, '_');

  // Text styles (Typography) and effect styles (Elevation), as the plugin exports them.
  const styles: ExportManifest['styles'] = {};
  const styleNodes: ExportManifest['styleNodes'] = {};
  const typeIds = new Map<string, string>();
  types.forEach((t, i) => {
    const id = `S:type${i + 1}`;
    typeIds.set(t.key, id);
    const top = Object.entries(t.roles).sort((a, b) => b[1] - a[1])[0]?.[0];
    styles[id] = { key: `site-type-${i + 1}`, name: t.name, styleType: 'TEXT', description: `Used for ${t.uses} text${t.uses === 1 ? '' : 's'}${top ? ` (mostly ${top === 'paragraph' ? 'paragraphs' : top === 'text' ? 'other text' : top === 'button' ? 'buttons' : top === 'link' ? 'links' : top === 'label' ? 'labels' : `${top} headings`})` : ''}, e.g. “${t.sample}”.` };
    styleNodes[id] = { id, name: t.name, type: 'TEXT', characters: t.sample, fills: paint(t.color, { colors: new Map(), numbers: new Map() }), style: textStyle({ ...t, textDecoration: 'none' }) };
  });
  const shadows = [...(read.shadows ?? [])].filter((s) => shadowEffects(s.css)).sort((a, b) => b.count - a.count).slice(0, 6)
    .map((s) => ({ ...s, blur: Math.max(...(shadowEffects(s.css) ?? []).map((e) => e.radius ?? 0)) })).sort((a, b) => a.blur - b.blur);
  shadows.forEach((s, i) => {
    const id = `S:shadow${i + 1}`;
    styles[id] = { key: `site-shadow-${i + 1}`, name: `Elevation/${i + 1}`, styleType: 'EFFECT', description: `Used on ${s.count} element${s.count === 1 ? '' : 's'}: ${s.css}` };
    styleNodes[id] = { id, name: `Elevation/${i + 1}`, type: 'RECTANGLE', effects: shadowEffects(s.css) };
  });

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
      const n = variantNode(ids, comp, v, x, y, tokens, typeIds, icons, textProp);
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
    const description = describe(comp, where, comp.description);
    sets.push({ id: setId, name: comp.name, type: 'COMPONENT_SET', description, componentPropertyDefinitions: defs, absoluteBoundingBox: { x: 0, y, width: Math.max(1, x - 24), height: rowH }, fills: [], children });
    manifestSets[setId] = { key: `site-set-${setId}`, name: comp.name, description };
    y += rowH + 64;
  }
  const pages: ExportManifest['pages'] = [{ id: pageId, name: `Components from ${where}`, file: 'pages/0.json' }];
  files['pages/0.json'] = JSON.stringify({ id: pageId, name: `Components from ${where}`, type: 'CANVAS', children: sets });
  // Icons: one component each, its SVG as its render.
  const iconList = [...icons.byMarkup.values()];
  if (iconList.length) {
    let ix = 0;
    const nodes: FigmaNode[] = iconList.map((ic) => {
      const n: FigmaNode = { id: ic.id, name: ic.name, type: 'COMPONENT', absoluteBoundingBox: { x: ix, y: 0, width: ic.w, height: ic.h }, fills: [], children: [] };
      ix += ic.w + 16;
      manifestComponents[ic.id] = { key: `site-icon-${ic.id}`, name: ic.name };
      files[`svg/${safe(ic.id)}.svg`] = ic.svg;
      return n;
    });
    pages.push({ id: '0:2', name: 'Icons', file: 'pages/1.json' });
    files['pages/1.json'] = JSON.stringify({ id: '0:2', name: 'Icons', type: 'CANVAS', children: nodes });
  }
  if (read.shot) files['site/page.jpg'] = read.shot;
  // The first page's sections, named by Claude or by their classes ("hero__title" → Hero).
  const sectionNames = new Set<string>();
  const sections = (read.sections ?? []).map((x, i) => {
    const said = u?.sections?.[i];
    const base = said?.name?.trim() || (x.tag === 'header' || x.hint.includes('header') ? 'Header' : x.tag === 'footer' || x.hint.includes('footer') ? 'Footer' : cap(x.hint.replace(/[-_]+/g, ' ')));
    let name = base;
    for (let n = 2; sectionNames.has(name); n++) name = `${base} ${n}`;
    sectionNames.add(name);
    const file = x.shot ? `site/section-${i + 1}.jpg` : undefined;
    if (file) files[file] = x.shot!;
    return { name, ...(x.heading ? { heading: x.heading } : {}), ...(file ? { file } : {}), ...(said?.description ? { description: said.description } : {}) };
  });

  const collectionId = 'VariableCollectionId:website';
  const modeId = 'website:default';
  const variables: LocalVariablesResponse = { meta: { variables: {}, variableCollections: { [collectionId]: { id: collectionId, name: 'Website', modes: [{ modeId, name: 'Default' }] } } } };
  for (const { name, color } of tokens.colors.values()) variables.meta.variables[`VariableID:${name}`] = { id: `VariableID:${name}`, name, variableCollectionId: collectionId, resolvedType: 'COLOR', valuesByMode: { [modeId]: color } };
  for (const { name, value } of tokens.numbers.values()) variables.meta.variables[`VariableID:${name}`] = { id: `VariableID:${name}`, name, variableCollectionId: collectionId, resolvedType: 'FLOAT', valuesByMode: { [modeId]: value } };

  const nVariants = components.reduce((n, c) => n + c.variants.length, 0);
  const manifest: ExportManifest = {
    format: EXPORT_FORMAT, plugin: 'ds-sync website reader', fileKey: websiteKey(read.url), fileName: read.title ? `${read.title} (${host})` : host,
    exportedAt: o.exportedAt ?? new Date().toISOString(),
    pages,
    components: manifestComponents, componentSets: manifestSets, styles, styleNodes, variables,
    renders: { svg: iconList.map((i) => i.id), png: { scale: 2, ids: png } },
    warnings: [],
    website: {
      url: read.url, pages: read.pages,
      ...(read.title ? { title: read.title } : {}), ...(read.description ? { description: read.description } : {}), ...(read.scope ? { scope: read.scope } : {}),
      ...(read.shot ? { shot: 'site/page.jpg' } : {}),
      ...(sections.length ? { sections } : {}),
      found: { components: components.length, variants: nVariants, colors: tokens.colors.size, textStyles: types.length, shadows: shadows.length, icons: iconList.length },
      named: { by: o.named?.by ?? 'rules', ...(o.named?.cost !== undefined ? { cost: o.named.cost } : {}), ...(u?.summary ? { summary: u.summary } : {}) },
    },
  };
  files['export.json'] = JSON.stringify(manifest);
  return {
    zip: zip(files, (name) => name.endsWith('.png') || name.endsWith('.jpg')), components, tokens: tokens.colors.size + tokens.numbers.size, renders: png.length, types, icons: iconList.length,
    summary: `${components.length} components (${nVariants} variants), ${tokens.colors.size} colours, ${types.length} text styles, ${shadows.length} shadows and ${iconList.length} icons from ${read.pages.length} page${read.pages.length === 1 ? '' : 's'} of ${where}: ${components.map((c) => `${c.name} ${c.variants.length}`).join(', ') || 'none'}.`,
  };
}

/** The "file key" of a website export: not a Figma file, so links to Figma are not offered for it. */
export const websiteKey = (url: string) => `website-${(() => { try { return new URL(url).host; } catch { return url; } })().replace(/[^\w.-]+/g, '-')}`;
export const isWebsiteKey = (key: string | undefined) => !!key?.startsWith('website-');
