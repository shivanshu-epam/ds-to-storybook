/**
 * Visual check: each Figma variant, rendered by Figma, against the same variant rendered by the
 * generated Storybook ("Figma Variants" story), pixel by pixel.
 *
 * Figma renders come from the file version the code was generated from (visual-manifest.json).
 * Storybook renders are element screenshots from a running Storybook, taken with the Playwright
 * install of the generated project, on a white page (a transparent page drops semi-transparent
 * elements in Chromium). Figma's transparent PNG is drawn on white too, then both are compared with pixelmatch.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

export interface VisualManifest {
  fileKey: string;
  version: string;
  components: { name: string; story: string; variants: { nodeId: string; name: string; width: number; height: number; paintBox?: [number, number, number, number] }[] }[];
  notCovered: string[];
}

export interface VisualSource {
  images(fileKey: string, ids: string[], format: 'svg' | 'png', version?: string, scale?: number): Promise<{ images: Record<string, string | null> }>;
  fetchBinary(url: string): Promise<Buffer>;
}

export interface VisualOptions {
  /** Generated React Storybook folder (holds visual-manifest.json and node_modules/playwright). */
  dir: string;
  /** Running Storybook, e.g. http://localhost:6006. */
  url: string;
  /** Where the report and images go. */
  outDir: string;
  scale?: number;
  /** Only these components. */
  only?: string[];
  log: (m: string) => void;
}

export interface VariantResult {
  component: string;
  nodeId: string;
  name: string;
  /** Percentage of pixels that differ (0-100). */
  diff: number;
  figmaSize: [number, number];
  codeSize: [number, number];
  files?: { figma: string; code: string; diff: string };
  error?: string;
  /** Why a variant that does not match differs, found from the two renders (see classify). */
  cause?: Cause;
  /** Detail for the cause: the size difference, the shift, or the two colours. */
  detail?: string;
}

/**
 * Why two renders differ, from the images alone:
 * - size: the rendered box is not Figma's size (±1px): a layout or sizing difference.
 * - anti-aliasing: nearly every differing pixel is on an edge (text, borders): Figma and Chrome rasterise edges and
 *   glyphs differently. Not a generator bug; accepted once per system.
 * - offset: moving the render by one or two pixels removes most of the difference: spacing, padding or a text baseline.
 * - colour: the differences fill flat areas: a fill, a token or a mode differs.
 * - other: none of these; a person looks at it.
 */
export type Cause = 'size' | 'anti-aliasing' | 'offset' | 'colour' | 'other';
export const CAUSES: Record<Cause, string> = {
  size: 'The rendered box is not Figma\'s size: to review',
  'anti-aliasing': 'Differences only on edges and text: Figma and Chrome draw them differently',
  offset: 'A shift of one or two pixels: text baseline or rounding',
  colour: 'A fill or text colour differs: to review',
  other: 'Not classified: to review',
};
/** Causes that come from the two renderers, not from the design or the code: explained without a person. Size and
 * colour describe what differs, not why: each one is a finding (a generator bug, a token, a design inconsistency)
 * until a person fixes or accepts it. */
export const RENDERER_CAUSES = new Set<Cause>(['anti-aliasing', 'offset']);

/**
 * Below 2% and the same size (±1px), the renders match (anti-aliasing and font hinting). Up to 10%, or a size
 * difference alone (a fixed-size Figma specimen frame around content that sizes itself), worth a look.
 * Above 10% of the pixels, a real difference.
 */
export const verdict = (r: VariantResult) => (r.error ? 'error' : r.diff <= 2 && sizeOk(r) ? 'match' : r.diff <= 10 ? 'check' : 'differs');
const sizeOk = (r: VariantResult) => Math.abs(r.figmaSize[0] - r.codeSize[0]) <= 1 && Math.abs(r.figmaSize[1] - r.codeSize[1]) <= 1;

/** Draws a PNG on white at the top left of a w×h canvas. */
function onWhite(img: PNG, w: number, h: number, dx = 0, dy = 0): PNG {
  const out = new PNG({ width: w, height: h });
  out.data.fill(255);
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      const i = (y * img.width + x) * 4;
      const o = (ty * w + tx) * 4;
      const a = img.data[i + 3]! / 255;
      for (let c = 0; c < 3; c++) out.data[o + c] = Math.round(img.data[i + c]! * a + 255 * (1 - a));
      out.data[o + 3] = 255;
    }
  }
  return out;
}

/** Device pixels: a render this thin is a hairline, whose sub-pixel position Figma and Chrome snap differently. */
const HAIRLINE = 4;

export function compare(figmaPng: Buffer, codePng: Buffer): { diff: number; diffPng: Buffer; figma: PNG; code: PNG; cause: { cause: Cause; detail?: string } } {
  const figma = PNG.sync.read(figmaPng);
  const code = PNG.sync.read(codePng);
  const w = Math.max(figma.width, code.width);
  const h = Math.max(figma.height, code.height);
  const a = onWhite(figma, w, h);
  const b = onWhite(code, w, h);
  const out = new PNG({ width: w, height: h });
  const n = pixelmatch(a.data, b.data, out.data, w, h, { threshold: 0.1 });
  return { diff: Math.round((n / (w * h)) * 10000) / 100, diffPng: PNG.sync.write(out), figma, code, cause: classifyPixels(a, b, out, n) };
}

const lum = (d: Buffer, i: number) => 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
const hex = (d: Buffer, i: number) => `#${[d[i]!, d[i + 1]!, d[i + 2]!].map((x) => x.toString(16).padStart(2, '0')).join('')}`;

/** Cause from the pixels (the size check comes first, in classify). out: pixelmatch's diff image, red where pixels differ. */
export function classifyPixels(a: PNG, b: PNG, out: PNG, n: number): { cause: Cause; detail?: string } {
  if (!n) return { cause: 'other' };
  const { width: w, height: h } = a;
  // A pixel is on an edge when a neighbour within 1px differs in brightness by more than a step, in either render.
  const edge = (img: PNG, x: number, y: number) => {
    const c = lum(img.data, (y * w + x) * 4);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < w && ny < h && Math.abs(lum(img.data, (ny * w + nx) * 4) - c) > 40) return true;
    }
    return false;
  };
  let onEdge = 0;
  const pairs = new Map<string, number>();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (!(out.data[i] === 255 && out.data[i + 1] === 0 && out.data[i + 2] === 0)) continue;
    if (edge(a, x, y) || edge(b, x, y)) { onEdge++; continue; }
    const k = `${hex(a.data, i)} → ${hex(b.data, i)}`;
    pairs.set(k, (pairs.get(k) ?? 0) + 1);
  }
  // First: a shift of one or two device pixels that removes most of the difference (a shifted shape also differs
  // only along its edges, so this comes before the edge test).
  let best: { dx: number; dy: number; n: number } | undefined;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
    const moved = new PNG({ width: w, height: h });
    moved.data.fill(255);
    PNG.bitblt(b, moved, Math.max(0, -dx), Math.max(0, -dy), w - Math.abs(dx), h - Math.abs(dy), Math.max(0, dx), Math.max(0, dy));
    const m = pixelmatch(a.data, moved.data, undefined, w, h, { threshold: 0.1 });
    if (!best || m < best.n) best = { dx, dy, n: m };
  }
  if (best && best.n <= n * 0.4) return { cause: 'offset', detail: `${best.dx ? `${best.dx > 0 ? '+' : ''}${best.dx} px across` : `${best.dy > 0 ? '+' : ''}${best.dy} px down`} (device pixels)` };
  // Not a shift, and on edges only: the two renderers draw text and edges differently.
  if (onEdge / n >= 0.8) return { cause: 'anti-aliasing', detail: `${Math.round((onEdge / n) * 100)}% of the differing pixels are on edges` };
  const flat = n - onEdge;
  const top = [...pairs.entries()].sort((x, y) => y[1] - x[1])[0];
  if (flat / n >= 0.5 && top && top[1] / flat >= 0.3) return { cause: 'colour', detail: `Figma ${top[0].split(' → ')[0]}, Storybook ${top[0].split(' → ')[1]}` };
  return { cause: 'other' };
}

/** The cause of a variant that does not match: its size first, then the pixels. */
export const classify = (r: VariantResult, pixels?: { cause: Cause; detail?: string }): { cause: Cause; detail?: string } | undefined => {
  if (r.error || verdict(r) === 'match') return undefined;
  if (!sizeOk(r)) return { cause: 'size', detail: `Figma ${r.figmaSize.join('×')}, Storybook ${r.codeSize.join('×')}` };
  return pixels;
};

/** Matched, or different only because Figma and Chrome render differently (anti-aliasing, a pixel of offset). */
export const explained = (r: VariantResult) => !r.error && (verdict(r) === 'match' || (r.cause !== undefined && RENDERER_CAUSES.has(r.cause)));

export async function runVisual(source: VisualSource, o: VisualOptions): Promise<{ results: VariantResult[]; report: string }> {
  const scale = o.scale ?? 2;
  const manifest = JSON.parse(readFileSync(join(o.dir, 'visual-manifest.json'), 'utf8')) as VisualManifest;
  const components = manifest.components.filter((c) => !o.only?.length || o.only.includes(c.name));
  if (!components.length) throw new Error(`No components to check${o.only?.length ? ` (asked for ${o.only.join(', ')})` : ''}. Run "ds-sync generate" first.`);

  // 1. Figma renders (cached), in batches.
  const ids = components.flatMap((c) => c.variants.map((v) => v.nodeId));
  const urls: Record<string, string | null> = {};
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50);
    Object.assign(urls, (await source.images(manifest.fileKey, batch, 'png', manifest.version, scale)).images);
    o.log(`Figma renders: ${Math.min(i + 50, ids.length)}/${ids.length}`);
  }

  // 2. Storybook renders, with the generated project's Playwright.
  let chromium: { launch: (o?: object) => Promise<any> };
  try {
    ({ chromium } = createRequire(join(o.dir, 'package.json'))('playwright') as { chromium: typeof chromium });
  } catch {
    throw new Error(`Playwright is not installed in ${o.dir}. Run "npm install" there first.`);
  }
  const browser = await chromium.launch();
  const results: VariantResult[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: scale });
    for (const c of components) {
      const storyUrl = `${o.url.replace(/\/$/, '')}/iframe.html?id=${c.story}&viewMode=story`;
      try {
        await page.goto(storyUrl, { waitUntil: 'networkidle' });
      } catch {
        throw new Error(`Cannot open ${storyUrl}. Start the Storybook first (npm run storybook in ${o.dir}) or pass --url.`);
      }
      try {
        // "attached", not "visible": a divider or a line is a Figma frame with no height, and still a rendered variant.
        await page.waitForSelector('[data-figma-variant]', { state: 'attached', timeout: 15000 });
      } catch {
        for (const v of c.variants) results.push({ component: c.name, nodeId: v.nodeId, name: v.name, diff: 100, figmaSize: [v.width, v.height], codeSize: [0, 0], error: 'Story did not render (regenerate, then restart Storybook).' });
        continue;
      }
      await page.evaluate('document.fonts.ready');
      await page.addStyleTag({ content: 'html, body { overflow-x: clip !important; } html, body, #storybook-root { background: #ffffff !important; } *, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' });
      const dir = join(o.outDir, c.name);
      mkdirSync(dir, { recursive: true });
      for (const v of c.variants) {
        const base: VariantResult = { component: c.name, nodeId: v.nodeId, name: v.name, diff: 100, figmaSize: [v.width, v.height], codeSize: [0, 0] };
        try {
          const url = urls[v.nodeId];
          if (!url) throw new Error('Figma did not render this variant.');
          const figmaPng = await source.fetchBinary(url);
          const el = page.locator(`[data-figma-variant="${v.nodeId}"] > *`).first();
          await el.scrollIntoViewIfNeeded();
          const box = (await el.boundingBox()) as { x: number; y: number; width: number; height: number } | null;
          if (!box) throw new Error('The variant has no box in the story (hidden or not rendered).');
          // Figma's PNG includes effects outside the frame (shadows, focus rings). Capture the same margin
          // around the element, assuming the effects spread evenly; the frame size is compared separately.
          // Figma's PNG includes effects outside the frame. Use Figma's exact render bounds when known
          // (a shadow falls downward), else assume the effects spread evenly.
          const fig = PNG.sync.read(figmaPng);
          // Figma's render bounds and its PNG export do not always agree: trust them only when the sizes match.
          const pb = v.paintBox && Math.abs(v.paintBox[2] - fig.width / scale) <= 0.5 && Math.abs(v.paintBox[3] - fig.height / scale) <= 0.5 ? v.paintBox : undefined;
          const dx = pb ? pb[0] : Math.max(0, (fig.width / scale - v.width) / 2);
          const dy = pb ? pb[1] : Math.max(0, (fig.height / scale - v.height) / 2);
          // Clip of the Figma frame's size on whole device pixels: a fractional position would smear edges over an extra pixel.
          // A code element larger or smaller than the frame shows up in the size check instead.
          // The exact device-pixel window of the Figma render. Playwright rounds a clip to whole CSS pixels, so capture
          // the enclosing whole-pixel area (at least one pixel) and crop it to the window on device pixels.
          const cx = Math.round((box.x - dx) * scale) / scale;
          const cy = Math.round((box.y - dy) * scale) / scale;
          // One CSS pixel of margin all round, so a hairline can be cropped one device pixel either side.
          const x0 = Math.floor(cx) - 1;
          const y0 = Math.floor(cy) - 1;
          const wide = Math.max(1, Math.ceil(cx + fig.width / scale) - x0) + 1;
          const high = Math.max(1, Math.ceil(cy + fig.height / scale) - y0) + 1;
          const raw = PNG.sync.read(await page.screenshot({ animations: 'disabled', clip: { x: x0, y: y0, width: wide, height: high } }));
          const ox = Math.round((cx - x0) * scale);
          const oy = Math.round((cy - y0) * scale);
          const crop = (sx: number, sy: number) => {
            const cut = new PNG({ width: Math.min(fig.width, raw.width - (ox + sx)), height: Math.min(fig.height, raw.height - (oy + sy)) });
            PNG.bitblt(raw, cut, ox + sx, oy + sy, cut.width, cut.height, 0, 0);
            return PNG.sync.write(cut);
          };
          // A hairline (a few device pixels across): Figma and Chrome may snap its sub-pixel position to different
          // pixel rows, so compare the window and the window one device pixel either side across the line, keep the best.
          const across = fig.height <= HAIRLINE ? 'y' : fig.width <= HAIRLINE ? 'x' : undefined;
          let codePng = crop(0, 0);
          let r = compare(figmaPng, codePng);
          for (const shift of across ? [-1, 1] : []) {
            const alt = crop(across === 'x' ? shift : 0, across === 'y' ? shift : 0);
            const ra = compare(figmaPng, alt);
            if (ra.diff < r.diff) { r = ra; codePng = alt; }
          }
          const file = v.nodeId.replace(/[^\w-]/g, '_');
          writeFileSync(join(dir, `${file}-figma.png`), figmaPng);
          writeFileSync(join(dir, `${file}-code.png`), codePng);
          writeFileSync(join(dir, `${file}-diff.png`), r.diffPng);
          const res: VariantResult = {
            ...base,
            diff: r.diff,
            figmaSize: [v.width, v.height],
            codeSize: [Math.round(box.width), Math.round(box.height)],
            files: { figma: `${c.name}/${file}-figma.png`, code: `${c.name}/${file}-code.png`, diff: `${c.name}/${file}-diff.png` },
          };
          const why = classify(res, r.cause);
          results.push(why ? { ...res, cause: why.cause, ...(why.detail ? { detail: why.detail } : {}) } : res);
        } catch (err) {
          results.push({ ...base, error: err instanceof Error ? err.message : String(err) });
        }
      }
      const mine = results.filter((r) => r.component === c.name);
      o.log(`${c.name}: ${mine.filter((r) => verdict(r) === 'match').length}/${mine.length} match, ${mine.filter(explained).length}/${mine.length} matched or explained, worst ${Math.max(...mine.map((r) => r.diff))}%`);
    }
  } finally {
    await browser.close();
  }

  const report = join(o.outDir, 'report.html');
  writeFileSync(report, reportHtml(manifest, results));
  const fresh = results.map(({ files: _f, ...r }) => ({ ...r, verdict: verdict(r), explained: explained(r) }));
  writeFileSync(join(o.outDir, 'summary.json'), JSON.stringify({ fileKey: manifest.fileKey, version: manifest.version, results: mergeSummary(join(o.outDir, 'summary.json'), manifest, fresh, o.only) }, null, 2) + '\n');
  o.log(`Report → ${relative(process.cwd(), report)}`);
  return { results, report };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function reportHtml(m: VisualManifest, results: VariantResult[]): string {
  const counts: Record<'match' | 'check' | 'differs' | 'error', number> = { match: 0, check: 0, differs: 0, error: 0 };
  for (const r of results) counts[verdict(r)]++;
  const byCause = (Object.keys(CAUSES) as Cause[]).map((k) => [k, results.filter((r) => r.cause === k).length] as const).filter(([, n]) => n);
  const ok = results.filter(explained).length;
  const byComponent = [...new Set(results.map((r) => r.component))].map((name) => {
    const rs = results.filter((r) => r.component === name).sort((a, b) => b.diff - a.diff);
    return { name, rs, worst: rs[0]?.diff ?? 0, matching: rs.filter((r) => verdict(r) === 'match').length };
  }).sort((a, b) => b.worst - a.worst);
  const row = (r: VariantResult) => `<tr class="${verdict(r)}">
  <td><b>${esc(r.name)}</b><br><code>${esc(r.nodeId)}</code></td>
  <td class="num">${r.error ? '—' : `${r.diff}%`}<br><span class="badge">${verdict(r)}</span>${r.cause ? `<br><span class="cause ${RENDERER_CAUSES.has(r.cause) ? '' : 'open'}">${esc(r.cause)}</span>${r.detail ? `<br><small>${esc(r.detail)}</small>` : ''}` : ''}</td>
  <td class="num">Figma ${r.figmaSize.join('×')}<br>Code ${r.codeSize.join('×')}</td>
  ${r.files ? `<td><img src="${r.files.figma}" alt="Figma render"></td><td><img src="${r.files.code}" alt="Storybook render"></td><td><img src="${r.files.diff}" alt="Difference"></td>` : `<td colspan="3">${esc(r.error ?? '')}</td>`}
</tr>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Visual check</title>
<style>
:root { color-scheme: light dark; --bg: #fff; --fg: #111; --muted: #666; --line: #ddd; --match: #1a7f37; --check: #9a6700; --differs: #cf222e; }
@media (prefers-color-scheme: dark) { :root { --bg: #111; --fg: #eee; --muted: #aaa; --line: #333; --match: #3fb950; --check: #d29922; --differs: #f85149; } }
body { margin: 0; padding: 24px 16px; font: 14px/1.5 system-ui, sans-serif; background: var(--bg); color: var(--fg); }
h1 { margin: 0 0 4px; } p { color: var(--muted); margin: 0 0 16px; }
.summary { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 24px; } .summary div { border: 1px solid var(--line); border-radius: 8px; padding: 8px 12px; }
details { border-top: 1px solid var(--line); padding: 8px 0; } summary { cursor: pointer; font-weight: 600; }
.wrap { overflow-x: auto; } table { border-collapse: collapse; margin-top: 8px; } td { border-top: 1px solid var(--line); padding: 8px; vertical-align: top; }
td img { max-width: 360px; background: #fff; border: 1px solid var(--line); } .num { white-space: nowrap; }
.badge { font-size: 12px; font-weight: 600; } .cause { font-size: 12px; } .cause.open { color: var(--differs); font-weight: 600; } .match .badge { color: var(--match); } .check .badge { color: var(--check); } .differs .badge, .error .badge { color: var(--differs); }
</style></head><body>
<h1>Visual check: Figma vs Storybook</h1>
<p>Figma file <code>${esc(m.fileKey)}</code>, version ${esc(m.version)}. Each Figma variant rendered by Figma (left) and by the generated React Storybook (middle), compared pixel by pixel (right: differences in red). <b>match</b> ≤ 2% and the same size (±1px); <b>check</b> ≤ 10% or a size difference only; <b>differs</b> above 10%. Not covered yet: ${m.notCovered.map(esc).join(', ') || 'none'}.</p>
<div class="summary"><div><b>${ok}/${results.length}</b> matched or explained (${results.length ? Math.round((ok / results.length) * 1000) / 10 : 0}%)</div><div><b>${results.length}</b> variants</div><div class="match"><b>${counts.match}</b> <span class="badge">match</span></div><div class="check"><b>${counts.check}</b> <span class="badge">check</span></div><div class="differs"><b>${counts.differs + counts.error}</b> <span class="badge">differ</span></div></div>
${byCause.length ? `<p>Why the others differ: ${byCause.map(([k, n]) => `<b>${n}</b> ${esc(k)} (${esc(CAUSES[k])})`).join('; ')}.</p>` : ''}
${byComponent.map((c) => `<details${c.worst > 10 ? ' open' : ''}><summary>${esc(c.name)}: ${c.matching}/${c.rs.length} match, worst ${c.worst}%</summary><div class="wrap"><table>${c.rs.map(row).join('')}</table></div></details>`).join('\n')}
</body></html>
`;
}

/** A run limited to some components (--only) updates their results and keeps the others from the last run of the
 * same Figma version, so the docs and scorecards of the other components keep their numbers. */
export function mergeSummary<T extends { component: string }>(file: string, m: { fileKey: string; version: string }, fresh: T[], only?: string[]): T[] {
  if (!only?.length || !existsSync(file)) return fresh;
  try {
    const prev = JSON.parse(readFileSync(file, 'utf8')) as { fileKey?: string; version?: string; results?: T[] };
    if (prev.fileKey !== m.fileKey || prev.version !== m.version || !Array.isArray(prev.results)) return fresh;
    const redone = new Set(fresh.map((r) => r.component).concat(only));
    return [...prev.results.filter((r) => !redone.has(r.component)), ...fresh];
  } catch {
    return fresh;
  }
}
