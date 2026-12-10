/**
 * A Storybook of the components one Figma screen uses.
 *
 * Paste a screen's link (figma.com/design/<file>?node-id=<screen>): ds-sync reads that screen through the Figma API and
 * finds what it is built from:
 *  - the components its instances use, with their whole component sets (every variant) and the components those use
 *    in turn (icons…), exactly as the file defines them;
 *  - parts the screen repeats that are not components yet (the same layer structure two or more times), grouped into
 *    variants by look and size, the same way the plugin's Components tab does.
 * Claude (optional, capped) then looks at the list: names the new parts, drops what is not a component (a table row
 * that is just layout), and describes each. The result is the same figma-export.zip the plugin writes, with Figma's own
 * renders, so everything after it (generate, tests, check & fix, visual) is unchanged.
 */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ClaudeRunner } from '../ai/interpret.ts';
import type { FigmaReader, FigmaRenderer } from '../figma/client.ts';
import { EXPORT_FORMAT, type ExportManifest } from '../figma/export.ts';
import type { FigmaColor, FigmaNode, LocalVariablesResponse } from '../figma/types.ts';
import { zip } from '../util/zip.ts';

const SHAPES = new Set(['VECTOR', 'BOOLEAN_OPERATION', 'ELLIPSE', 'LINE', 'STAR', 'REGULAR_POLYGON', 'POLYGON']);
const GENERIC = /^(frame|group|rectangle|auto ?layout|container|wrapper|div|layer|vector|copy|instance)\s*\d*$/i;

/** figma.com/design/<key>/…?node-id=1-2 → { fileKey, nodeId: "1:2" }. */
export function parseScreenLink(link: string): { fileKey: string; nodeId: string } | undefined {
  try {
    const u = new URL(link.trim());
    if (!/(^|\.)figma\.com$/.test(u.hostname)) return undefined;
    const m = /\/(?:design|file|proto)\/([A-Za-z0-9]+)(?:\/branch\/([A-Za-z0-9]+))?/.exec(u.pathname);
    const node = u.searchParams.get('node-id');
    if (!m || !node) return undefined;
    return { fileKey: m[2] ?? m[1]!, nodeId: node.replace(/-/g, ':') };
  } catch { return undefined; }
}

// ---- what the screen is built from ---------------------------------------------------------------------------------

type Meta = { components: NonNullable<ExportManifest['components']>; componentSets: NonNullable<ExportManifest['componentSets']> };

export interface UsedSet { id: string; name: string; uses: number; remote: boolean; standalone: boolean }

/** The components the screen's instances use, by component set (or the component, when it has no set). */
export function usedComponents(root: FigmaNode, meta: Meta): UsedSet[] {
  const used = new Map<string, UsedSet>();
  const walk = (n: FigmaNode, insideInstance: boolean) => {
    if (n.visible === false) return;
    if (n.type === 'INSTANCE' && n.componentId && !insideInstance) {
      const c = meta.components[n.componentId];
      const setId = c?.componentSetId;
      const id = setId ?? n.componentId;
      const name = setId ? meta.componentSets[setId]?.name ?? c?.name ?? id : c?.name ?? n.name;
      const u = used.get(id) ?? { id, name, uses: 0, remote: !!(setId ? meta.componentSets[setId]?.remote : c?.remote), standalone: !setId };
      u.uses++;
      used.set(id, u);
    }
    // Instances inside instances belong to the outer component: its set brings them along.
    for (const ch of n.children ?? []) walk(ch, insideInstance || n.type === 'INSTANCE');
  };
  walk(root, false);
  return [...used.values()].sort((a, b) => b.uses - a.uses);
}

function solid(paints: FigmaNode['fills']): FigmaColor | undefined {
  const p = (paints ?? []).find((f) => f.visible !== false && f.type === 'SOLID' && f.color);
  return p ? { ...p.color!, a: (p.color!.a ?? 1) * (p.opacity ?? 1) } : undefined;
}
const hex = (c?: FigmaColor) => (c ? `#${[c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}` : 'none');
const stroked = (n: FigmaNode) => (n.strokes ?? []).some((s) => s.visible !== false) && (n.strokeWeight ?? 0) > 0;
const texts = (n: FigmaNode): FigmaNode[] => (n.type === 'TEXT' ? [n] : (n.children ?? []).filter((c) => c.visible !== false).flatMap(texts));
const box = (n: FigmaNode) => n.absoluteBoundingBox ?? { x: 0, y: 0, width: 0, height: 0 };
const countLayers = (n: FigmaNode): number => 1 + (n.children ?? []).reduce((k, c) => k + countLayers(c), 0);
function hsl(c: FigmaColor) {
  const max = Math.max(c.r, c.g, c.b); const min = Math.min(c.r, c.g, c.b); const l = (max + min) / 2; const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === c.r ? ((c.g - c.b) / d + 6) % 6 : max === c.g ? (c.b - c.r) / d + 2 : (c.r - c.g) / d + 4;
  return { h: h * 60, s, l };
}
function structure(n: FigmaNode, depth: number): string {
  if (n.type === 'TEXT') return 'T';
  if (SHAPES.has(n.type)) return 'V';
  if (n.type === 'RECTANGLE') return (n.fills ?? []).some((f) => f.type === 'IMAGE') ? 'I' : 'R';
  if (n.type === 'INSTANCE') return `C${n.componentId ?? ''}`;
  if (!n.children) return n.type.slice(0, 2);
  if (depth > 5) return 'F';
  return `${n.type === 'GROUP' ? 'G' : 'F'}${n.layoutMode && n.layoutMode !== 'NONE' ? n.layoutMode[0] : ''}[${n.children.filter((c) => c.visible !== false).map((c) => structure(c, depth + 1)).join(',')}]`;
}
const painted = (n: FigmaNode) => !!solid(n.fills) || stroked(n) || (n.effects ?? []).some((e) => e.visible !== false);

function guessName(n: FigmaNode): string | undefined {
  const t = texts(n); const b = box(n); const fill = solid(n.fills); const stroke = stroked(n); const radius = n.cornerRadius ?? 0;
  const img = (function find(x: FigmaNode): boolean { return (x.fills ?? []).some((f) => f.type === 'IMAGE') || (x.children ?? []).some(find); })(n);
  if (img && b.width <= 96 && Math.abs(b.width - b.height) < 2) return 'Avatar';
  if (img && t.length) return 'Card';
  if (t.length === 1 && b.height <= 30 && (fill || stroke) && radius > 0 && b.width < 200) return 'Badge';
  if (t.length <= 2 && b.height <= 64 && b.height >= 24 && fill && fill.a > 0.5 && b.width < 360) return 'Button';
  if (t.length <= 2 && b.height <= 64 && b.height >= 28 && stroke && !fill && b.width >= 140) return 'Text field';
  if (t.length >= 2 && b.height >= 80) return 'Card';
  if (t.length >= 1 && b.height <= 72 && b.width >= 240) return 'List item';
  return undefined;
}

export interface NewVariant { props: Record<string, string>; name: string; sample: FigmaNode; count: number }
export interface NewPart { key: string; name: string; guessed: boolean; count: number; variants: NewVariant[]; texts: string[]; layerNames: string[]; size: [number, number] }

function variantsOf(nodes: FigmaNode[]): NewVariant[] {
  const lookKey = (n: FigmaNode) => [hex(solid(n.fills)), hex(solid(texts(n)[0]?.fills)), stroked(n) ? hex(solid(n.strokes)) : 'none'].join('|');
  const looks = new Map<string, FigmaNode[]>();
  for (const n of nodes) looks.set(lookKey(n), [...(looks.get(lookKey(n)) ?? []), n]);
  const sorted = [...looks.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 6);
  const used = new Set<string>();
  const names = new Map<string, string>();
  let primary = false;
  for (const [k, ns] of sorted) {
    const fill = solid(ns[0]!.fills);
    let name = !fill || fill.a < 0.05 ? (stroked(ns[0]!) ? 'Outline' : 'Ghost') : hsl(fill).s > 0.25 && hsl(fill).l > 0.12 && hsl(fill).l < 0.9 ? (primary ? 'Accent' : 'Primary') : hsl(fill).l < 0.25 ? 'Dark' : 'Secondary';
    if (name === 'Primary') primary = true;
    let x = name; for (let i = 2; used.has(x); i++) x = `${name} ${i}`;
    used.add(x); names.set(k, x);
  }
  const heights = [...new Set(nodes.map((n) => Math.round(box(n).height)))].sort((a, b) => a - b);
  const buckets: number[][] = [];
  for (const h of heights) { const last = buckets.at(-1); if (last && h - last[0]! <= 3) last.push(h); else buckets.push([h]); }
  const kept = buckets.slice(0, 5);
  const SIZES: Record<number, string[]> = { 2: ['Small', 'Large'], 3: ['Small', 'Medium', 'Large'], 4: ['XSmall', 'Small', 'Medium', 'Large'], 5: ['XSmall', 'Small', 'Medium', 'Large', 'XLarge'] };
  const size = (h: number) => { if (kept.length < 2) return undefined; const i = kept.findIndex((b) => Math.round(h) >= b[0]! - 1 && Math.round(h) <= b.at(-1)! + 1); return i >= 0 ? SIZES[kept.length]![i] : undefined; };
  const out = new Map<string, NewVariant>();
  for (const [k, ns] of sorted) for (const n of ns) {
    const props: Record<string, string> = {};
    if (sorted.length > 1) props.Variant = names.get(k)!;
    const s = size(box(n).height); if (s) props.Size = s;
    const key = JSON.stringify(props);
    const v = out.get(key) ?? { props, name: Object.keys(props).length ? Object.entries(props).map(([a, b]) => `${a}=${b}`).join(', ') : 'Default', sample: n, count: 0 };
    v.count++;
    out.set(key, v);
  }
  return [...out.values()];
}

/** Parts the screen repeats that are not components yet: two or more layers with the same structure. */
export function repeatedParts(root: FigmaNode): NewPart[] {
  const groups = new Map<string, FigmaNode[]>();
  const walk = (n: FigmaNode, depth: number) => {
    if (n.visible === false || n.type === 'INSTANCE' || n.type === 'COMPONENT' || n.type === 'COMPONENT_SET') return;
    const b = box(n);
    if (depth > 0 && (n.type === 'FRAME' || n.type === 'GROUP') && b.width >= 8 && b.height >= 8 && b.width <= 900 && b.height <= 700) {
      const layers = countLayers(n);
      if (layers >= 2 && layers <= 60 && (painted(n) || (n.layoutMode && n.layoutMode !== 'NONE')) && texts(n).length) {
        const k = structure(n, 0);
        groups.set(k, [...(groups.get(k) ?? []), n]);
      }
    }
    if (depth < 14) for (const c of n.children ?? []) walk(c, depth + 1);
  };
  walk(root, 0);
  let i = 0;
  return [...groups.entries()].filter(([, ns]) => ns.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 30).map(([k, ns]) => {
    const names = ns.map((n) => n.name.trim()).filter((x) => !GENERIC.test(x));
    const named = names.length ? [...names.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1])[0]![0] : undefined;
    const guess = named ?? guessName(ns[0]!);
    return {
      key: `p${++i}`, name: guess ?? `Component ${i}`, guessed: !named, count: ns.length, variants: variantsOf(ns),
      texts: [...new Set(ns.flatMap((n) => texts(n).map((t) => t.characters ?? '')).filter(Boolean))].slice(0, 6),
      layerNames: [...new Set(ns.map((n) => n.name))].slice(0, 4), size: [Math.round(box(ns[0]!).width), Math.round(box(ns[0]!).height)],
    } satisfies NewPart;
  });
}

// ---- Claude: which parts are components, and their names -------------------------------------------------------------

export const SCREEN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['parts'],
  properties: {
    parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'keep', 'name'], properties: {
      key: { type: 'string' }, keep: { type: 'boolean' }, name: { type: 'string', maxLength: 60 }, description: { type: 'string', maxLength: 300 }, reason: { type: 'string', maxLength: 200 },
    } } },
  },
} as const;

export interface AiNaming { parts: { key: string; keep: boolean; name: string; description?: string; reason?: string }[] }

export async function nameParts(o: { screen: string; used: UsedSet[]; parts: NewPart[]; runner: ClaudeRunner; cwd: string; budget: number; model?: string; log: (m: string) => void }): Promise<{ naming?: AiNaming; cost: number; error?: string }> {
  if (!o.parts.length) return { cost: 0 };
  const evidence = {
    screen: o.screen,
    componentsAlreadyUsed: o.used.map((u) => ({ name: u.name, uses: u.uses })),
    repeatedParts: o.parts.map((p) => ({ key: p.key, guess: p.name, uses: p.count, size: p.size, layerNames: p.layerNames, texts: p.texts, variants: p.variants.map((v) => v.name) })),
  };
  const dir = mkdtempSync(join(tmpdir(), 'ds-screen-'));
  const file = join(dir, 'screen.json');
  writeFileSync(file, JSON.stringify(evidence, null, 2));
  const prompt = [
    `You are helping turn one Figma screen ("${o.screen}") into a design system. ${file} lists the components the screen already uses, and parts it repeats that are not components yet.`,
    'For each repeated part, decide whether it is a reusable UI component (button, field, card, list item, badge, nav item, tab…) or only layout (a row of a table, a column, a section wrapper).',
    'Keep the components; drop layout and parts that are the same as a component the screen already uses. Give each kept part a short, conventional component name (Title Case, no "Component"), and one sentence on what it is for, from its texts and layer names.',
    'Answer with JSON only, matching the schema.',
  ].join(' ');
  const args = ['-p', prompt, '--output-format', 'json', '--json-schema', JSON.stringify(SCREEN_SCHEMA), '--allowedTools', 'Read', '--permission-mode', 'dontAsk', '--max-turns', '4',
    '--max-budget-usd', String(o.budget), ...(o.model ? ['--model', o.model] : []), '--add-dir', dir];
  o.log(`Asking Claude which of ${o.parts.length} repeated parts are components (at most $${o.budget.toFixed(2)})…`);
  const res = await o.runner(args, o.cwd);
  let out: { structured_output?: AiNaming; total_cost_usd?: number; result?: string } | undefined;
  try { out = JSON.parse(res.stdout); } catch { /* below */ }
  const cost = out?.total_cost_usd ?? 0;
  if (res.code !== 0 || !out?.structured_output) return { cost, error: (out?.result ?? res.stderr ?? 'no answer').split('\n')[0]!.slice(0, 200) };
  return { naming: out.structured_output, cost };
}

// ---- the export ----------------------------------------------------------------------------------------------------

export interface ScreenExportResult { zip: Buffer; summary: string; used: UsedSet[]; parts: NewPart[]; kept: string[]; cost: number; fileName: string }

/** Every component and instance inside a tree, for the renders the export carries (as the plugin picks them). */
function renderIds(nodes: FigmaNode[], meta: Meta): { png: Set<string>; svg: Set<string> } {
  const png = new Set<string>(); const svg = new Set<string>();
  const walk = (n: FigmaNode, inComponent: boolean) => {
    if (n.type === 'COMPONENT') {
      png.add(n.id);
      const b = n.absoluteBoundingBox;
      if (/^icons?\//i.test(n.name) || (b && b.width <= 48 && b.height <= 48 && Math.abs(b.width - b.height) <= 1)) svg.add(n.id);
    }
    if (n.type === 'INSTANCE' && n.componentId && meta.components[n.componentId]) {
      const c = meta.components[n.componentId]!;
      const b = n.absoluteBoundingBox;
      if (/^icons?\//i.test(c.name) || (b && b.width <= 48 && b.height <= 48 && Math.abs(b.width - b.height) <= 1)) svg.add(n.componentId);
    }
    if (inComponent && SHAPES.has(n.type)) svg.add(n.id);
    for (const c of n.children ?? []) walk(c, inComponent || n.type === 'COMPONENT');
  };
  for (const n of nodes) walk(n, false);
  return { png, svg };
}

export async function screenExport(o: {
  fileKey: string; nodeId: string; reader: FigmaReader & FigmaRenderer; log: (m: string) => void;
  ai?: { runner: ClaudeRunner; cwd: string; budget: number; model?: string };
  maxRenders?: number; exportedAt?: string;
}): Promise<ScreenExportResult> {
  const { fileKey, nodeId, reader, log } = o;
  const res = await reader.nodes(fileKey, [nodeId]);
  const entry = res.nodes[nodeId];
  if (!entry) throw new Error(`Figma has no layer ${nodeId} in that file (or the token cannot open it). Copy the link again with the screen selected.`);
  const screen = entry.document;
  const meta: Meta = { components: { ...(entry.components ?? {}) }, componentSets: { ...(entry.componentSets ?? {}) } };
  log(`Screen "${screen.name}" in "${res.name}".`);

  // 1. Components the screen uses: their sets, and what those use in turn (local ones; library ones are noted).
  const used = usedComponents(screen, meta);
  const local = used.filter((u) => !u.remote);
  log(`Uses ${used.length} component${used.length === 1 ? '' : 's'}${used.length ? `: ${used.slice(0, 12).map((u) => `${u.name} ×${u.uses}`).join(', ')}${used.length > 12 ? '…' : ''}` : ''}.${used.length - local.length ? ` ${used.length - local.length} come from a library file and are left out (add that file to read them).` : ''}`);
  const defs = new Map<string, FigmaNode>();
  let want = local.map((u) => u.id);
  for (let round = 0; want.length && round < 4; round++) {
    for (let i = 0; i < want.length; i += 40) {
      const r = await reader.nodes(fileKey, want.slice(i, i + 40));
      for (const [id, e] of Object.entries(r.nodes)) {
        if (!e) continue;
        defs.set(id, e.document);
        Object.assign(meta.components, e.components ?? {});
        Object.assign(meta.componentSets, e.componentSets ?? {});
      }
    }
    // Components the definitions place inside themselves (icons, nested parts) that are not in yet.
    const inner = new Set<string>();
    const walk = (n: FigmaNode) => { if (n.type === 'INSTANCE' && n.componentId) { const c = meta.components[n.componentId]; if (c && !c.remote) inner.add(c.componentSetId ?? n.componentId); } n.children?.forEach(walk); };
    for (const d of defs.values()) walk(d);
    want = [...inner].filter((id) => !defs.has(id) && !(meta.components[id]?.componentSetId && defs.has(meta.components[id]!.componentSetId!)));
  }

  // 2. Parts it repeats that are not components; Claude decides which are, and names them.
  const parts = repeatedParts(screen);
  let naming: AiNaming | undefined;
  let cost = 0;
  if (o.ai && parts.length) {
    const r = await nameParts({ screen: screen.name, used, parts, ...o.ai, log });
    cost = r.cost;
    if (r.naming) naming = r.naming; else log(`Claude did not answer (${r.error}); the parts keep their guessed names.`);
  }
  const decided = new Map((naming?.parts ?? []).map((p) => [p.key, p]));
  const kept = parts.filter((p) => decided.get(p.key)?.keep ?? (!p.guessed || /^(Button|Badge|Card|Text field|Avatar|List item)$/.test(p.name)));
  for (const p of kept) { const d = decided.get(p.key); if (d?.name) { p.name = d.name; p.guessed = false; } }
  log(`${parts.length} repeated part${parts.length === 1 ? '' : 's'}; ${kept.length} kept as new components${kept.length ? `: ${kept.map((p) => `${p.name} (${p.variants.length} variant${p.variants.length === 1 ? '' : 's'})`).join(', ')}` : ''}.`);

  // 3. The page: the used definitions as they are, then the new parts as component sets (copies of their layers).
  const children: FigmaNode[] = [...defs.values()];
  let seq = 0;
  const copy = (n: FigmaNode, prefix: string): FigmaNode => ({ ...n, id: `${prefix}${n.id}`, children: n.children?.map((c) => copy(c, prefix)) });
  for (const p of kept) {
    const setId = `${nodeId.replace(':', '-')}-new:${++seq}`;
    const variants = p.variants.map((v, i) => {
      const c = copy(v.sample, `n${seq}-${i}-`);
      c.type = 'COMPONENT';
      c.name = v.name;
      meta.components[c.id] = { key: `screen-${c.id}`, name: c.name, componentSetId: setId };
      return c;
    });
    const textProp = `Label#${seq}`;
    const firstText = (n: FigmaNode) => texts(n)[0];
    if (variants.every((v) => firstText(v))) for (const v of variants) firstText(v)!.componentPropertyReferences = { characters: textProp };
    const defsProps: NonNullable<FigmaNode['componentPropertyDefinitions']> = {};
    for (const axis of ['Variant', 'Size']) {
      const opts = [...new Set(p.variants.map((v) => v.props[axis]).filter((x): x is string => !!x))];
      if (opts.length) defsProps[axis] = { type: 'VARIANT', defaultValue: opts[0]!, variantOptions: opts };
    }
    if (variants.every((v) => firstText(v))) defsProps[textProp] = { type: 'TEXT', defaultValue: firstText(variants[0]!)!.characters ?? p.name };
    const description = decided.get(p.key)?.description ?? `Found ${p.count} times on the screen "${screen.name}".`;
    children.push({ id: setId, name: p.name, type: 'COMPONENT_SET', description, componentPropertyDefinitions: defsProps, children: variants, absoluteBoundingBox: variants[0]!.absoluteBoundingBox });
    meta.componentSets[setId] = { key: `screen-set-${setId}`, name: p.name, description };
  }
  if (!children.length) throw new Error(`"${screen.name}" uses no components from this file and repeats nothing: there is nothing to build. Pick a screen with buttons, fields, cards…`);

  // 4. Renders: Figma's own, for the visual check and the icons (from the original layers for the new parts).
  const max = o.maxRenders ?? 400;
  const { png, svg } = renderIds([...defs.values()], meta);
  const files: Record<string, string | Buffer> = {};
  const safe = (id: string) => id.replace(/:/g, '-').replace(/;/g, '_');
  const renders = { svg: [] as string[], png: { scale: 2, ids: [] as string[] } };
  const fetchAll = async (ids: string[], format: 'png' | 'svg', name: (id: string) => string, alias: (id: string) => string = (x) => x) => {
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      let images: Record<string, string | null> = {};
      try { images = (await reader.images(fileKey, chunk, format, undefined, format === 'png' ? 2 : undefined)).images; } catch (err) { log(`Some ${format.toUpperCase()} renders failed: ${(err as Error).message.split('\n')[0]}`); continue; }
      for (const id of chunk) {
        const url = images[id];
        if (!url) continue;
        try {
          files[name(alias(id))] = await reader.fetchBinary(url);
          (format === 'png' ? renders.png.ids : renders.svg).push(alias(id));
        } catch { /* one failed render: no render for it */ }
      }
    }
  };
  log(`Rendering ${Math.min(png.size, max)} variants and ${Math.min(svg.size, max)} icons in Figma…`);
  await fetchAll([...svg].slice(0, max), 'svg', (id) => `svg/${safe(id)}.svg`);
  await fetchAll([...png].slice(0, max), 'png', (id) => `png/${safe(id)}@2x.png`);
  // New parts: render the original layer, saved under the new component's id.
  const newIds = new Map<string, string>();
  seq = 0;
  for (const p of kept) { seq++; p.variants.forEach((v, i) => newIds.set(v.sample.id, `n${seq}-${i}-${v.sample.id}`)); }
  await fetchAll([...newIds.keys()], 'png', (id) => `png/${safe(id)}@2x.png`, (id) => newIds.get(id)!);

  let variables: LocalVariablesResponse | undefined;
  try { variables = await reader.localVariables(fileKey); } catch { /* the Variables API needs Enterprise: colours stay as values */ }
  const pageId = `${nodeId}-page`;
  files['pages/0.json'] = JSON.stringify({ id: pageId, name: `Components of ${screen.name}`, type: 'CANVAS', children });
  const fileName = `${screen.name} (${res.name})`;
  const manifest: ExportManifest = {
    format: EXPORT_FORMAT, plugin: 'ds-sync screen reader', fileKey, fileName, exportedAt: o.exportedAt ?? new Date().toISOString(),
    pages: [{ id: pageId, name: `Components of ${screen.name}`, file: 'pages/0.json' }],
    components: meta.components, componentSets: meta.componentSets, styles: { ...(entry.styles ?? {}) }, styleNodes: {}, ...(variables ? { variables } : {}), renders, warnings: [],
    screen: { nodeId, name: screen.name, link: `https://www.figma.com/design/${fileKey}/?node-id=${nodeId.replace(':', '-')}`, used: used.map((u) => ({ name: u.name, uses: u.uses, remote: u.remote })), newParts: kept.map((p) => p.name), aiCost: cost },
  };
  files['export.json'] = JSON.stringify(manifest);
  const summary = `${defs.size} component${defs.size === 1 ? '' : 's'} the screen uses (with what they use) and ${kept.length} new from its repeated parts, ${renders.png.ids.length} renders${cost ? `; Claude: $${cost.toFixed(2)}` : ''}.`;
  return { zip: zip(files, (n) => n.endsWith('.png')), summary, used, parts, kept: kept.map((p) => p.name), cost, fileName };
}
