/**
 * Fingerprints of component sets and variable collections: what the Figma plugin uses to see what changed since the
 * last sync, and what the app uses to check that what a designer approved is what arrived.
 *
 * The plugin computes them inside Figma from the same JSON its export writes (plugin/code.js, between the
 * `<fingerprint>` markers); this file is the same algorithm for the app. A test runs both on the same nodes.
 * They are hints, not proof: the engine's diffIR says what changed; a fingerprint says "this is what was reviewed".
 *
 * A set's fingerprint has five parts, so the plugin can say what kind of change it sees without the engine:
 * api (property definitions), variants (variant names), look (everything else, positions relative to the set),
 * content (texts) and docs (description). Moving a set on the canvas changes nothing.
 */

export const FP_VERSION = 1;

export interface SetFingerprint {
  v: number;
  hash: string;
  parts: { api: string; variants: string; look: string; content: string; docs: string };
}

export interface CollectionFingerprint {
  v: number;
  hash: string;
  parts: { head: string; values: string };
}

/** A node as the plugin export writes it (REST shapes). */
export interface FpNode {
  id: string;
  name: string;
  type: string;
  children?: FpNode[];
  characters?: string;
  description?: string;
  componentPropertyDefinitions?: unknown;
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number } | null;
  [k: string]: unknown;
}

/** cyrb53: a fast 53-bit string hash (the plugin's sandbox has no Web Crypto). 14 hex digits. */
export function fpHash(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** JSON with sorted keys and undefined left out, as JSON.parse(JSON.stringify(x)) would see it. */
export function fpCanon(v: unknown): string {
  if (v === null || v === undefined || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : fpCanon(x))).join(',') + ']';
  const o = v as Record<string, unknown>;
  return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + fpCanon(o[k])).join(',') + '}';
}

const fpRound = (n: number) => Math.round(n * 100) / 100;

const LOOK_SKIP = new Set(['id', 'name', 'characters', 'description', 'componentPropertyDefinitions']);

function fpLook(node: Record<string, unknown>, ox: number, oy: number): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(node)) {
    if (LOOK_SKIP.has(k)) continue;
    const v = node[k];
    if (k === 'children' && Array.isArray(v)) out.children = v.map((c) => fpLook(c as Record<string, unknown>, ox, oy));
    else if ((k === 'absoluteBoundingBox' || k === 'absoluteRenderBounds') && v && typeof v === 'object') {
      const b = v as { x: number; y: number; width: number; height: number };
      out[k] = { x: fpRound(b.x - ox), y: fpRound(b.y - oy), width: b.width, height: b.height };
    } else out[k] = v;
  }
  return out;
}

function fpTexts(node: FpNode, out: string[]): string[] {
  if (typeof node.characters === 'string') out.push(node.characters);
  if (node.children) for (const c of node.children) fpTexts(c, out);
  return out;
}

export function fingerprintSet(node: FpNode): SetFingerprint {
  const box = node.absoluteBoundingBox ?? { x: 0, y: 0 };
  const variants = node.type === 'COMPONENT_SET' && node.children ? node.children.filter((c) => c.type === 'COMPONENT').map((c) => c.name).sort() : [];
  const parts = {
    api: fpHash(fpCanon(node.componentPropertyDefinitions ?? null)),
    variants: fpHash(fpCanon(variants)),
    look: fpHash(fpCanon(fpLook(node, box.x, box.y))),
    content: fpHash(fpCanon(fpTexts(node, []))),
    docs: fpHash(fpCanon(node.description ?? '')),
  };
  return { v: FP_VERSION, hash: fpHash(parts.api + parts.variants + parts.look + parts.content + parts.docs), parts };
}

/** The variables REST shape the export carries (meta.variables / meta.variableCollections). */
export interface VariablesMeta {
  variables: Record<string, { id: string; name: string; variableCollectionId: string; resolvedType?: string; valuesByMode?: unknown; codeSyntax?: unknown; scopes?: unknown }>;
  variableCollections: Record<string, { id: string; name: string; modes?: unknown }>;
}

export function fingerprintCollection(meta: VariablesMeta, collectionId: string): CollectionFingerprint {
  const c = meta.variableCollections[collectionId];
  const vars = Object.values(meta.variables)
    .filter((v) => v.variableCollectionId === collectionId)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((v) => ({ id: v.id, name: v.name, type: v.resolvedType, values: v.valuesByMode, codeSyntax: v.codeSyntax, scopes: v.scopes }));
  const head = c ? { name: c.name, modes: c.modes } : null;
  const parts = { head: fpHash(fpCanon(head)), values: fpHash(fpCanon(vars)) };
  return { v: FP_VERSION, hash: fpHash(parts.head + parts.values), parts };
}

/** Icons are not reviewed (they follow the latest export): small square components, or ones named icon/… */
export function iconLike(node: FpNode): boolean {
  const b = node.absoluteBoundingBox;
  return /^icons?\//i.test(node.name) || (!!b && b.width <= 48 && b.height <= 48 && Math.abs(b.width - b.height) <= 1);
}

/** The reviewable nodes of a page: component sets and stand-alone components (not icons), not inside instances or
 * other components. The plugin picks the same ones in Figma. */
export function reviewable(page: FpNode): FpNode[] {
  const out: FpNode[] = [];
  const walk = (n: FpNode) => {
    for (const c of n.children ?? []) {
      if (c.type === 'COMPONENT_SET') out.push(c);
      else if (c.type === 'COMPONENT') { if (!iconLike(c)) out.push(c); }
      else if (c.type !== 'INSTANCE') walk(c);
    }
  };
  walk(page);
  return out;
}

export interface FileFingerprints {
  sets: Record<string, { name: string; page: string; type: string; fp: SetFingerprint }>;
  collections: Record<string, { name: string; fp: CollectionFingerprint }>;
}

/** Fingerprints of everything reviewable in an export's pages and variables. */
export function fingerprintFile(pages: FpNode[], variables?: VariablesMeta): FileFingerprints {
  const sets: FileFingerprints['sets'] = {};
  for (const page of pages) for (const n of reviewable(page)) sets[n.id] = { name: n.name, page: page.name, type: n.type, fp: fingerprintSet(n) };
  const collections: FileFingerprints['collections'] = {};
  for (const id of Object.keys(variables?.variableCollections ?? {})) collections[id] = { name: variables!.variableCollections[id]!.name, fp: fingerprintCollection(variables!, id) };
  return { sets, collections };
}

/** Which parts differ between two set fingerprints, as change kinds the plugin shows. */
export function changedParts(before: SetFingerprint | undefined, after: SetFingerprint | undefined): string[] {
  if (!before) return ['added'];
  if (!after) return ['removed'];
  if (before.hash === after.hash) return [];
  const names: Record<keyof SetFingerprint['parts'], string> = { api: 'api', variants: 'variants', look: 'styles', content: 'content', docs: 'docs' };
  return (Object.keys(names) as (keyof SetFingerprint['parts'])[]).filter((k) => before.parts[k] !== after.parts[k]).map((k) => names[k]);
}

// ---- What a set looks like, as readable values: what the plugin shows as "before → now" for a changed set. -----------
// The plugin has the same function (between the <fingerprint> markers); a test runs both on the same nodes.

type SumNode = FpNode & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function sumHex(c: { r: number; g: number; b: number; a?: number }, opacity?: number): string {
  const h = '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const a = (c.a === undefined ? 1 : c.a) * (opacity === undefined ? 1 : opacity);
  return a < 1 ? `${h} ${Math.round(a * 100)}%` : h;
}

function sumPaint(paints: unknown): string | undefined {
  if (!Array.isArray(paints)) return undefined;
  const p = paints.find((x) => x && x.visible !== false);
  if (!p) return undefined;
  if (p.type === 'SOLID' && p.color) return sumHex(p.color, p.opacity);
  if (p.type === 'IMAGE') return 'image';
  return String(p.type).toLowerCase().replace(/_/g, ' ');
}

const sumN = (n: unknown) => (typeof n === 'number' ? String(Math.round(n * 100) / 100) : undefined);

/** One layer's readable values. */
function sumLayer(n: SumNode): Record<string, string> {
  const o: Record<string, string> = {};
  if (n.visible === false) { o.visible = 'hidden'; return o; }
  const b = n.absoluteBoundingBox;
  if (b) o.size = `${sumN(b.width)} × ${sumN(b.height)}`;
  const fill = sumPaint(n.fills); if (fill) o.fill = fill;
  const stroke = sumPaint(n.strokes);
  if (stroke && typeof n.strokeWeight === 'number' && n.strokeWeight > 0) o.stroke = `${stroke}, ${sumN(n.strokeWeight)} px`;
  if (Array.isArray(n.rectangleCornerRadii)) o.radius = n.rectangleCornerRadii.map(sumN).join(' ');
  else if (typeof n.cornerRadius === 'number' && n.cornerRadius) o.radius = sumN(n.cornerRadius)!;
  if (n.layoutMode && n.layoutMode !== 'NONE') {
    o.layout = String(n.layoutMode).toLowerCase();
    o.padding = [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft].map((x) => sumN(x) || '0').join(' ');
    if (typeof n.itemSpacing === 'number') o.gap = sumN(n.itemSpacing)!;
  }
  if (typeof n.opacity === 'number' && n.opacity < 1) o.opacity = `${Math.round(n.opacity * 100)}%`;
  if (Array.isArray(n.effects)) {
    const fx = n.effects.filter((e: any) => e && e.visible !== false).map((e: any) => (e.type === 'DROP_SHADOW' || e.type === 'INNER_SHADOW') && e.offset // eslint-disable-line @typescript-eslint/no-explicit-any
      ? `${e.type === 'INNER_SHADOW' ? 'inner ' : ''}${sumN(e.offset.x)} ${sumN(e.offset.y)} ${sumN(e.radius)} ${e.color ? sumHex(e.color) : ''}`.trim()
      : String(e.type).toLowerCase().replace(/_/g, ' '));
    if (fx.length) o.effects = fx.join(', ');
  }
  if (n.type === 'TEXT') {
    if (typeof n.characters === 'string') o.text = n.characters.length > 60 ? n.characters.slice(0, 57) + '…' : n.characters;
    const s = n.style;
    if (s) o.font = `${s.fontFamily || ''} ${s.fontWeight || ''} ${sumN(s.fontSize) || ''}${s.lineHeightPx ? '/' + sumN(s.lineHeightPx) : ''}`.replace(/\s+/g, ' ').trim();
  }
  return o;
}

/** A set's values as "<variant> › <layer path>: <property>" → value, plus its properties and description. */
export function summarizeSet(node: FpNode): Record<string, string> {
  const out: Record<string, string> = {};
  const defs = (node as SumNode).componentPropertyDefinitions as Record<string, any> | undefined; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (defs && typeof defs === 'object') {
    for (const k of Object.keys(defs).sort()) {
      const d = defs[k];
      const name = k.replace(/#[^#]*$/, '');
      out[`Property ${name}`] = d.type === 'VARIANT' ? `${(d.variantOptions || []).join(' / ')} (default ${d.defaultValue})` : `${String(d.type).toLowerCase()}, default ${JSON.stringify(d.defaultValue)}`;
    }
  }
  if (node.description) out.Description = node.description.length > 80 ? node.description.slice(0, 77) + '…' : node.description;
  const variants = node.type === 'COMPONENT_SET' ? (node.children || []).filter((c) => c.type === 'COMPONENT') : [node];
  for (const v of variants) {
    const walk = (n: SumNode, path: string) => {
      const vals = sumLayer(n);
      for (const k of Object.keys(vals)) out[`${path}: ${k}`] = vals[k]!;
      if (n.visible === false || n.type === 'INSTANCE') return;
      const seen: Record<string, number> = {};
      for (const c of (n.children || []) as SumNode[]) {
        seen[c.name] = (seen[c.name] || 0) + 1;
        walk(c, `${path} › ${c.name}${seen[c.name]! > 1 ? ` #${seen[c.name]}` : ''}`);
      }
    };
    walk(v as SumNode, node.type === 'COMPONENT_SET' ? v.name : 'Component');
  }
  return out;
}

/** What differs between two summaries: before → now, per key (missing on one side: "—"). */
export function diffSummary(before: Record<string, string>, now: Record<string, string>): { key: string; before: string; now: string }[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
  const out: { key: string; before: string; now: string }[] = [];
  for (const k of keys) if (before[k] !== now[k]) out.push({ key: k, before: before[k] ?? '—', now: now[k] ?? '—' });
  return out;
}
