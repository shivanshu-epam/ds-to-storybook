// Figma's own renders of each variant (png/<id>@2x.png in an export), for the app's thumbnails, variant galleries and
// before/after views. Exports are read once and kept (a few at a time): a component grid asks for hundreds of images.
import { readFileSync, statSync } from 'node:fs';

import { readZip, safe } from '../figma/export.ts';

interface Loaded { files: Map<string, Buffer>; scale: number; bySet: Map<string, { id: string; name: string }[]> }

const cache = new Map<string, { key: string; z: Loaded }>();
const KEEP = 4;

function load(file: string): Loaded {
  const st = statSync(file);
  const key = `${st.size}:${st.mtimeMs}`;
  const hit = cache.get(file);
  if (hit?.key === key) {
    cache.delete(file); // most recently used last
    cache.set(file, hit);
    return hit.z;
  }
  const files = readZip(readFileSync(file));
  const m = JSON.parse(files.get('export.json')?.toString('utf8') ?? '{}') as {
    components?: Record<string, { name: string; componentSetId?: string | null }>; renders?: { png?: { scale?: number } };
  };
  const bySet = new Map<string, { id: string; name: string }[]>();
  for (const [id, c] of Object.entries(m.components ?? {})) {
    const set = c.componentSetId || id; // a lone component is its own "set"
    const list = bySet.get(set) ?? [];
    list.push({ id, name: c.name });
    bySet.set(set, list);
  }
  const z = { files, scale: m.renders?.png?.scale ?? 2, bySet };
  cache.set(file, { key, z });
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return z;
}

/** A picture for the project's card when nobody chose one: the export's largest render (a whole screen or the
 *  richest component tends to be the largest), or undefined when the export has no renders. */
export function coverOf(file: string): Buffer | undefined {
  const z = load(file);
  let best: Buffer | undefined;
  for (const [name, b] of z.files) if (name.startsWith('png/') && (!best || b.length > best.length)) best = b;
  return best;
}

/**
 * The render of a component set: the variant asked for (by name or id) when it has one, else its first variant that
 * has a render. Undefined when the export has none (renders are optional in an export).
 */
export function renderOf(file: string, set: string, variant?: string): Buffer | undefined {
  const z = load(file);
  const png = (id: string) => z.files.get(`png/${safe(id)}@${z.scale}x.png`);
  const variants = z.bySet.get(set) ?? [];
  const asked = variant ? variants.find((v) => v.name === variant || v.id === variant) : undefined;
  for (const v of asked ? [asked, ...variants] : variants) {
    const b = png(v.id);
    if (b) return b;
  }
  return png(set);
}
