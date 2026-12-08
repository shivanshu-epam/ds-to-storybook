/**
 * The style check: opens each component's "Figma Variants" story in the generated Storybook and measures, in one pass
 * per component, every layer the component renders (data-layer), then compares each with the check manifest.
 */
import { chromiumOf, openVariants } from '../visual/browser.ts';
import { comparedKey, compareVariant, type MeasuredLayer, type VariantStats } from './compare.ts';
import { fromDifference, type StyleRun } from './findings.ts';
import type { CheckManifest } from './manifest.ts';

/**
 * Runs in the page (a string, so no build step can wrap it). For each variant: its root (the cell's first element) and
 * every data-layer element that belongs to the component itself (not inside a nested component's wrapper), with its
 * box relative to the root and the computed values the check compares. Also: which of the fonts the browser lacks.
 */
export const MEASURE = `(function (a) {
  var PROPS = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'column-gap', 'row-gap', 'opacity', 'background-color', 'color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'];
  var nested = new Set(a.nested);
  function read(el) {
    var cs = getComputedStyle(el), o = {};
    for (var i = 0; i < PROPS.length; i++) o[PROPS[i]] = cs.getPropertyValue(PROPS[i]);
    o['border-radius'] = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].join('|');
    var e = edge(cs);
    o.stroke = e.stroke;
    o.shadow = e.shadow;
    return o;
  }
  // The same rule as edgeOf in manifest.ts: borders, and box-shadows without blur, draw the edge; blurred ones are shadows.
  function hex(c) {
    var m = /rgba?\\(([^)]+)\\)/.exec(c);
    if (!m) return (c || '').toLowerCase();
    var p = m[1].split(/[\\s,\\/]+/).filter(Boolean).map(Number);
    var h = function (n) { return ('0' + Math.round(n).toString(16)).slice(-2); };
    var al = p.length > 3 ? p[3] : 1;
    return '#' + h(p[0]) + h(p[1]) + h(p[2]) + (al < 1 ? h(al * 255) : '');
  }
  function r2(n) { return Math.round(n * 100) / 100; }
  function edge(cs) {
    var w = [0, 0, 0, 0], col = '', effects = [];
    ['top', 'right', 'bottom', 'left'].forEach(function (side, i) {
      var st = cs.getPropertyValue('border-' + side + '-style');
      var bw = parseFloat(cs.getPropertyValue('border-' + side + '-width')) || 0;
      if (st !== 'none' && st !== 'hidden' && bw) { w[i] += bw; if (!col) col = hex(cs.getPropertyValue('border-' + side + '-color')); }
    });
    var v = cs.boxShadow;
    if (v && v !== 'none') v.split(/,(?![^(]*\\))/).forEach(function (s) {
      var c = (/(rgba?\\([^)]*\\)|#[0-9a-fA-F]+)/.exec(s) || [])[1] || '';
      var n = (s.replace(c, '').match(/-?[\\d.]+(?=px)/g) || []).map(parseFloat);
      var p = { x: n[0] || 0, y: n[1] || 0, blur: n[2] || 0, spread: n[3] || 0, color: hex(c), inset: /inset/.test(s) };
      if (/^#[0-9a-f]{6}00$/.test(p.color)) return;
      if (p.blur > 0 || (!p.inset && (p.x || p.y))) { effects.push(r2(p.x) + ' ' + r2(p.y) + ' ' + r2(p.blur) + ' ' + r2(p.spread) + ' ' + p.color + (p.inset ? ' inset' : '')); return; }
      if (p.inset && (p.x || p.y)) { if (p.y > 0) w[0] += p.y; if (p.x < 0) w[1] += -p.x; if (p.y < 0) w[2] += -p.y; if (p.x > 0) w[3] += p.x; }
      else for (var i = 0; i < 4; i++) w[i] += p.spread;
      if (!col) col = p.color;
    });
    return { stroke: w.map(r2).join(' ') + ' ' + (col || 'none'), shadow: effects.length ? effects.join(' | ') : 'none' };
  }
  var ctx = document.createElement('canvas').getContext('2d');
  function width(font) { ctx.font = font; return ctx.measureText('mmmmmmmmmmlli1WQ@#').width; }
  var lacks = {};
  function lacking(f) {
    if (!(f in lacks)) lacks[f] = ['monospace', 'serif', 'sans-serif'].every(function (g) { return width('72px "' + f + '", ' + g) === width('72px ' + g); });
    return lacks[f];
  }
  var GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|inherit|initial)$/;
  function family(el) { return (getComputedStyle(el).fontFamily.split(',')[0] || '').trim().replace(/^["']|["']$/g, ''); }
  function hasText(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true; return false; }
  // A font the browser lacks, used by text in this element or inside it.
  function missingIn(el) {
    var all = [el].concat(Array.prototype.slice.call(el.querySelectorAll('*')));
    for (var i = 0; i < all.length; i++) {
      if (!hasText(all[i])) continue;
      var f = family(all[i]);
      if (f && !GENERIC.test(f.toLowerCase()) && lacking(f)) return f;
    }
    return undefined;
  }
  var missing = a.fonts.filter(lacking);
  var out = {};
  for (var j = 0; j < a.ids.length; j++) {
    var id = a.ids[j];
    var cell = document.querySelector('[data-figma-variant="' + CSS.escape(id) + '"]');
    var root = cell && cell.firstElementChild;
    if (!root) { out[id] = { error: 'The variant is not in the story.' }; continue; }
    var r0 = root.getBoundingClientRect();
    var box = function (el) { var r = el.getBoundingClientRect(); return [r.x - r0.x, r.y - r0.y, r.width, r.height]; };
    var layer = function (role, el) { var l = { role: role, visible: el.getClientRects().length > 0, box: box(el), styles: read(el) }; var f = missingIn(el); if (f) l.font = f; if (el.hasAttribute('data-copy')) l.copy = Number(el.getAttribute('data-copy')); return l; };
    var layers = [layer('root', root)];
    var els = root.querySelectorAll('[data-layer]');
    for (var k = 0; k < els.length; k++) {
      var el = els[k], own = true;
      for (var p = el.parentElement; p && p !== root; p = p.parentElement) {
        if (p.hasAttribute('data-layer') && nested.has(p.getAttribute('data-layer'))) { own = false; break; }
      }
      if (own) layers.push(layer(el.getAttribute('data-layer'), el));
    }
    out[id] = { layers: layers };
  }
  for (var f in lacks) if (lacks[f] && missing.indexOf(f) < 0) missing.push(f);
  return { variants: out, missing: missing };
})`;

export interface StyleCheckOptions {
  /** The generated React Storybook folder (its Playwright is used). */
  dir: string;
  /** The running Storybook. */
  url: string;
  manifest: CheckManifest;
  /** Only these components. */
  only?: string[];
  date: string;
  log: (m: string) => void;
}

const zero = (): VariantStats => ({ layers: 0, layersMatching: 0, boxes: 0, boxesMatching: 0, values: 0, valuesMatching: 0 });

export async function runStyleCheck(o: StyleCheckOptions): Promise<StyleRun> {
  const comps = o.manifest.components.filter((c) => !o.only?.length || o.only.includes(c.name));
  const run: StyleRun = { fileKey: o.manifest.fileKey, version: o.manifest.version, date: o.date, components: [], findings: [] };
  if (!comps.length) return run;
  const browser = await chromiumOf(o.dir).launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
    for (const c of comps) {
      const stats = zero();
      if (!(await openVariants(page, o.url, c.story, o.dir))) {
        run.components.push({ name: c.name, set: c.set, variants: c.variants.length, measured: 0, fontsMissing: [], stats, error: 'The story did not render its variants (regenerate, then restart Storybook).' });
        o.log(`${c.name}: the story did not render`);
        continue;
      }
      const nested = [...new Set(c.variants.flatMap((v) => v.layers.filter((l) => l.nested).map((l) => l.role)))];
      const res = (await page.evaluate(`(${MEASURE})(${JSON.stringify({ ids: c.variants.map((v) => v.nodeId), nested, fonts: c.fonts })})`)) as { variants: Record<string, { error?: string; layers?: MeasuredLayer[] }>; missing: string[] };
      const missing = new Set(res.missing.map((f) => f.toLowerCase()));
      let measured = 0;
      for (const v of c.variants) {
        const got = res.variants[v.nodeId];
        if (!got?.layers) continue;
        measured++;
        const { differences, stats: s, compared } = compareVariant(v, { nodeId: v.nodeId, layers: got.layers }, missing);
        const layerOf = new Map(v.layers.map((e) => [`${e.role}#${e.copy}`, e]));
        const keys = ((run.compared ??= {})[c.name] ??= []);
        for (const k of compared) {
          const [rc = '', prop = ''] = k.split('|');
          const e = layerOf.get(rc);
          if (e) keys.push(comparedKey({ nodeId: v.nodeId, layer: e.layer, copy: e.copy, property: prop }));
        }
        for (const k of Object.keys(stats) as (keyof VariantStats)[]) stats[k] += s[k];
        for (const d of differences) run.findings.push(fromDifference(d, { component: c.name, set: c.set, variant: v.name, nodeId: v.nodeId, values: v.values }));
      }
      run.components.push({ name: c.name, set: c.set, variants: c.variants.length, measured, fontsMissing: res.missing, stats });
      const open = run.findings.filter((f) => f.component === c.name && f.status === 'open').length;
      o.log(`${c.name}: ${stats.layersMatching}/${stats.layers} layers, ${stats.boxesMatching}/${stats.boxes} sizes and positions, ${stats.valuesMatching}/${stats.values} values match${open ? `; ${open} open` : ''}${res.missing.length ? ` (fonts not in the browser: ${res.missing.join(', ')})` : ''}`);
    }
  } finally {
    await browser.close();
  }
  return run;
}
