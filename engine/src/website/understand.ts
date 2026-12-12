/**
 * The optional AI step of website → design system: Claude reads what the browser measured (and a picture of the first
 * page) with the read-website skill, and answers names and words only: which parts are real components, their names,
 * descriptions and variant names, colour roles, the type scale. Values stay as measured; the visual check still
 * compares every component with the site.
 *
 * One call per reading, capped (--max-budget-usd). The answer is kept in .ds-sync/website/understanding.json with a
 * hash of the reading: the same site read the same way reuses it at no cost.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PLUGIN_DIR, type ClaudeRunner } from '../ai/interpret.ts';
import { groupComponents, hexOf, lookOf, parseColor, readHash, siteTokens, siteTypes, type SiteKind, type SiteRead, type SiteUnderstanding } from './build.ts';

export const WEBSITE_SCHEMA = join(PLUGIN_DIR, '..', 'schemas', 'website.schema.json');

/** The answer as the schema has it (arrays); SiteUnderstanding has the same as lookups. */
export interface WebsiteAnswer {
  summary: string;
  components: { kind: SiteKind; keep: boolean; name: string; description: string; variants?: { look: string; name: string }[] }[];
  colors?: { hex: string; name: string }[];
  textStyles?: { key: string; name: string }[];
  sections?: { index: number; name: string; description?: string }[];
}

const hex = (css: string) => { const c = parseColor(css); return c && c.a > 0.02 ? hexOf(c) : undefined; };

/** What the skill reads: the site, its components with their looks and texts, colours and text styles. */
export function websiteEvidence(read: SiteRead, picture?: string): Record<string, unknown> {
  const bg = parseColor(read.body.bg);
  const components = groupComponents(read.elements, bg ? { bg } : {});
  const tokens = siteTokens(read, components);
  const types = siteTypes(read);
  return {
    site: { url: read.url, title: read.title, description: read.description ?? '', partRead: read.scope ?? '/', pages: read.pages },
    ...(picture ? { picture } : {}),
    components: components.map((c) => ({
      kind: c.kind, name: c.name,
      uses: c.variants.reduce((n, v) => n + v.count, 0), pages: c.pages.length,
      variants: c.variants.map((v) => {
        const all = read.elements.filter((e) => e.kind === c.kind && lookOf(c.kind, e, bg) === v.look);
        const s = v.sample.style;
        return {
          look: v.look, name: v.props.Variant ?? 'Default', ...(v.props.Size ? { size: v.props.Size } : {}), uses: v.count,
          height: Math.round(v.sample.h), fill: hex(s.bg) ?? 'none', text: hex(s.color), ...(s.border.some((b) => b > 0) ? { border: hex(s.borderColor) } : {}),
          radius: s.pill ? 'full' : Math.round(s.radius), icons: v.sample.parts.filter((p) => p.type === 'icon').map((p) => p.name || p.glyph || 'icon'),
          texts: [...new Set(all.map((e) => e.text || e.label || '').filter(Boolean))].slice(0, 8),
        };
      }),
    })),
    colors: [...tokens.colors.entries()].map(([h, t]) => ({ hex: h, name: t.name })),
    pageSections: (read.sections ?? []).map((x, index) => ({ index, element: x.tag, classHint: x.hint, heading: x.heading, height: x.h })),
    textStyles: types.map((t) => ({
      key: t.key, name: t.name, font: t.fontFamily.split(',')[0]?.replace(/["']/g, '').trim(), size: t.fontSize, weight: t.fontWeight,
      lineHeight: t.lineHeight || 'normal', ...(t.textTransform === 'uppercase' ? { uppercase: true } : {}),
      usedFor: t.roles, characters: t.chars, sample: t.sample,
    })),
  };
}

/** The answer as lookups, with names cleaned: unknown kinds and empty names dropped, colour names under color/. */
export function toUnderstanding(a: WebsiteAnswer): SiteUnderstanding {
  const clean = (s: string | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  return {
    ...(a.summary ? { summary: clean(a.summary, 400) } : {}),
    components: (a.components ?? []).map((c) => ({
      kind: c.kind, keep: c.keep !== false,
      ...(clean(c.name, 40) ? { name: clean(c.name, 40).replace(/\s*component$/i, '') } : {}),
      ...(clean(c.description, 300) ? { description: clean(c.description, 300) } : {}),
      variants: Object.fromEntries((c.variants ?? []).filter((v) => clean(v.name, 30)).map((v) => [v.look, clean(v.name, 30)])),
    })),
    colors: Object.fromEntries((a.colors ?? []).filter((c) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c.hex) && clean(c.name, 40))
      .map((c) => [c.hex.toLowerCase(), `color/${clean(c.name, 40).toLowerCase().replace(/^colou?rs?\//, '').replace(/[^a-z0-9/-]+/g, '-').replace(/^-|-$/g, '')}`])),
    types: Object.fromEntries((a.textStyles ?? []).filter((t) => t.key && clean(t.name, 40)).map((t) => [t.key, clean(t.name, 40)])),
    sections: Object.fromEntries((a.sections ?? []).filter((x) => Number.isInteger(x.index) && clean(x.name, 40)).map((x) => [x.index, { name: clean(x.name, 40), ...(clean(x.description, 200) ? { description: clean(x.description, 200) } : {}) }])),
  };
}

export function websiteArgs(file: string, o: { budget: number; model?: string; extraArgs?: string[] }): string[] {
  const { $schema: _s, $id: _i, title: _t, description: _d, ...schema } = JSON.parse(readFileSync(WEBSITE_SCHEMA, 'utf8')) as Record<string, unknown>;
  return [
    '-p', `/ds-sync:read-website ${file}`,
    '--plugin-dir', PLUGIN_DIR,
    '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    // The evidence file and the picture are all the skill reads: no shell, no edits, no network.
    '--allowedTools', 'Read',
    '--permission-mode', 'dontAsk',
    '--max-turns', '6',
    '--max-budget-usd', String(o.budget),
    ...(o.model ? ['--model', o.model] : []),
    ...(o.extraArgs ?? []),
  ];
}

export interface UnderstandResult { understanding?: SiteUnderstanding; cost: number; cached?: boolean; error?: string }

/** Asks Claude once (or reuses the saved answer for the same reading). Never throws: without an answer, ds-sync's own
 *  rules name everything. */
export async function understandSite(o: { read: SiteRead; dir: string; runner: ClaudeRunner; cwd: string; budget: number; model?: string; extraArgs?: string[]; log: (m: string) => void; fresh?: boolean }): Promise<UnderstandResult> {
  mkdirSync(o.dir, { recursive: true });
  const hash = readHash(o.read);
  const saved = join(o.dir, 'understanding.json');
  if (!o.fresh && existsSync(saved)) {
    try {
      const s = JSON.parse(readFileSync(saved, 'utf8')) as { hash?: string; answer?: WebsiteAnswer };
      if (s.hash === hash && s.answer) { o.log('Naming: reusing what Claude said about this site last time (no cost).'); return { understanding: toUnderstanding(s.answer), cost: 0, cached: true }; }
    } catch { /* ask again */ }
  }
  let picture: string | undefined;
  if (o.read.shot) { picture = join(o.dir, 'page.jpg'); writeFileSync(picture, o.read.shot); }
  const file = join(o.dir, 'evidence.json');
  writeFileSync(file, JSON.stringify(websiteEvidence(o.read, picture), null, 2) + '\n');
  o.log(`Naming: asking Claude to read the site's components, colours and type (at most $${o.budget.toFixed(2)})…`);
  const res = await o.runner(websiteArgs(file, o), o.cwd);
  let out: { structured_output?: WebsiteAnswer; total_cost_usd?: number; result?: string } | undefined;
  try { out = JSON.parse(res.stdout) as typeof out; } catch { /* below */ }
  const cost = out?.total_cost_usd ?? 0;
  if (res.code !== 0 || !out?.structured_output) {
    const error = (out?.result ?? (res.stderr || `exit ${res.code}`)).split('\n')[0]!.slice(0, 240);
    o.log(`Naming: Claude did not answer (${error}); ds-sync's own names are used.`);
    return { cost, error };
  }
  writeFileSync(saved, JSON.stringify({ hash, at: new Date().toISOString(), cost, ...(o.model ? { model: o.model } : {}), answer: out.structured_output }, null, 2) + '\n');
  o.log(`Naming: Claude named ${out.structured_output.components?.length ?? 0} components, ${out.structured_output.colors?.length ?? 0} colours and ${out.structured_output.textStyles?.length ?? 0} text styles ($${cost.toFixed(2)}).`);
  return { understanding: toUnderstanding(out.structured_output), cost };
}
