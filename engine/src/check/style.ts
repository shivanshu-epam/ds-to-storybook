/**
 * The style check: opens each component's "Figma Variants" story in the generated Storybook and measures, in one pass
 * per component, every layer the component renders (data-layer), then compares each with the check manifest.
 */
import { chromiumOf, openVariants } from '../visual/browser.ts';
import { comparedKey, compareTokens, compareVariant, stretchVariant, type MeasuredLayer, type VariantStats } from './compare.ts';
import { fromDifference, type StyleRun } from './findings.ts';
import type { CheckManifest } from './manifest.ts';

/**
 * Runs in the page (a string, so no build step can wrap it). For each variant: its root (the cell's first element) and
 * every data-layer element that belongs to the component itself (not inside a nested component's wrapper), with its
 * box relative to the root and the computed values the check compares. Also: which of the fonts the browser lacks.
 *
 * Then two passes on the same page, each undone before the next:
 *   the token probe   every token (a.tokens) takes another value of its own kind at once, on each variant's cell; a
 *                     value that stays the same is set by a fixed value in the CSS ("fixed" per layer)
 *   longer text       every text of the component's own says three times as much; each layer's box and each text's
 *                     ink (the box its text draws) are measured again ("long" per variant); the cell lets go of
 *                     the sizes the component hugs (a.hug per variant), so only the component can hold it back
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
  // The token probe's value for a token: of the token's own kind. A length, with a unit or a bare 0 (Ant's
  // paddingBlockSM is "0": without one its padding read as a fixed value); a colour.
  function sentinelFor(v, i) {
    if (/^-?[\\d.]+(px|rem|em)$|^0$/.test(v)) return (9000 + i) + 'px';
    if (/^(#|rgba?\\(|hsla?\\(|oklch\\(|oklab\\(|lab\\(|lch\\(|color\\(|transparent$|[a-z]+$)/i.test(v)) return 'rgb(3, ' + ((i >> 8) & 255) + ', ' + (i & 255) + ')';
    return undefined;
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
  function stackOf(el) { return getComputedStyle(el).fontFamily.split(',').map(function (x) { return x.trim().replace(/^["']|["']$/g, ''); }).filter(Boolean); }
  // The family the browser draws with: the first of the stack it has; none when it falls back to a generic family.
  // (Fontsource's variable fonts load as "<family> Variable": a stack that names both draws with the second.)
  function drawn(stack) { for (var i = 0; i < stack.length; i++) { if (GENERIC.test(stack[i].toLowerCase())) return undefined; if (!lacking(stack[i])) return stack[i]; } return undefined; }
  function hasText(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true; return false; }
  var seenMissing = {};
  // A font the browser lacks, used by text in this element or inside it: the text falls back to a generic family.
  function missingIn(el) {
    var all = [el].concat(Array.prototype.slice.call(el.querySelectorAll('*')));
    for (var i = 0; i < all.length; i++) {
      if (!hasText(all[i])) continue;
      var st = stackOf(all[i]), f = st[0];
      if (f && !GENERIC.test(f.toLowerCase()) && !drawn(st)) { seenMissing[f] = true; return f; }
    }
    return undefined;
  }
  // A family Figma uses is missing when a text that asks for it falls back to a generic family.
  var asked = {};
  var texts0 = document.querySelectorAll('[data-figma-variant] *');
  for (var t0 = 0; t0 < texts0.length; t0++) { if (!hasText(texts0[t0])) continue; var st0 = stackOf(texts0[t0]); if (st0[0] && !(st0[0] in asked)) asked[st0[0]] = st0; }
  var missing = a.fonts.filter(function (f) { return asked[f] ? !drawn(asked[f]) : lacking(f) && lacking(f + ' Variable'); });
  function inkOf(el, r0) {
    var rg = document.createRange(); rg.selectNodeContents(el);
    var r = rg.getBoundingClientRect();
    return r.width || r.height ? [r.x - r0.x, r.y - r0.y, r.width, r.height] : undefined;
  }
  function clipsText(el) { var cs = getComputedStyle(el); return cs.textOverflow === 'ellipsis' || cs.overflowX === 'hidden' || cs.overflowX === 'clip' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none'); }
  var elsOf = {};
  var out = {};
  for (var j = 0; j < a.ids.length; j++) {
    var id = a.ids[j];
    var cell = document.querySelector('[data-figma-variant="' + CSS.escape(id) + '"]');
    var root = cell && cell.firstElementChild;
    if (!root) { out[id] = { error: 'The variant is not in the story.' }; continue; }
    var r0 = root.getBoundingClientRect();
    var box = function (el) { var r = el.getBoundingClientRect(); return [r.x - r0.x, r.y - r0.y, r.width, r.height]; };
    var layer = function (role, el) { var l = { role: role, visible: el.getClientRects().length > 0, box: box(el), styles: read(el) }; var f = missingIn(el); if (f) l.font = f; if (el.hasAttribute('data-copy')) l.copy = Number(el.getAttribute('data-copy')); if (hasText(el)) { var ik = inkOf(el, r0); if (ik) l.ink = ik; if (clipsText(el)) l.clips = true; } return l; };
    var layers = [layer('root', root)];
    var mine = [root];
    var els = root.querySelectorAll('[data-layer]');
    for (var k = 0; k < els.length; k++) {
      var el = els[k], own = true;
      for (var p = el.parentElement; p && p !== root; p = p.parentElement) {
        if (p.hasAttribute('data-layer') && nested.has(p.getAttribute('data-layer'))) { own = false; break; }
      }
      if (own) { layers.push(layer(el.getAttribute('data-layer'), el)); mine.push(el); }
    }
    out[id] = { layers: layers };
    elsOf[id] = { cell: cell, els: mine };
  }
  var ids = Object.keys(elsOf);
  // No transitions while values change: a transition would still show the old value when it is read.
  var still = document.createElement('style');
  still.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }';
  document.head.appendChild(still);

  // The token probe. A sentinel of the token's own kind (a colour for a colour, a length for a length): another kind
  // makes the declaration invalid, and an invalid value can equal the old one.
  var tokens = a.tokens || [];
  if (tokens.length && ids.length) {
    var cs0 = getComputedStyle(elsOf[ids[0]].cell), sentinel = {};
    tokens.forEach(function (t, i) {
      var v = cs0.getPropertyValue(t).trim();
      var s = v ? sentinelFor(v, i) : undefined;
      if (s) sentinel[t] = s;
    });
    var names = Object.keys(sentinel);
    ids.forEach(function (id) { names.forEach(function (n) { elsOf[id].cell.style.setProperty(n, sentinel[n]); }); });
    ids.forEach(function (id) {
      var ls = out[id].layers;
      elsOf[id].els.forEach(function (el, q) {
        var after = read(el), before = ls[q].styles, same = [];
        for (var key in before) if (before[key] === after[key]) same.push(key);
        ls[q].fixed = same;
      });
    });
    ids.forEach(function (id) { names.forEach(function (n) { elsOf[id].cell.style.removeProperty(n); }); });
  }

  // Longer text: every text node of the component's own layers, three times as long; measured, then put back.
  // The story's cell is as large as the Figma frame; on an axis where the component hugs, it gets room to grow
  // (in use, nothing that size holds it), so the test finds what the component itself keeps from growing.
  var freed = [];
  ids.forEach(function (id) {
    var h = (a.hug || {})[id], cell = elsOf[id].cell;
    if (!h || !(h[0] || h[1])) return;
    freed.push([cell, cell.getAttribute('style')]);
    cell.style.flexShrink = '0';
    if (h[0]) { cell.style.width = 'max-content'; cell.style.minWidth = 'max-content'; cell.style.maxWidth = 'none'; }
    if (h[1]) { cell.style.height = 'max-content'; cell.style.minHeight = 'max-content'; cell.style.maxHeight = 'none'; }
  });
  var changed = [];
  ids.forEach(function (id) {
    elsOf[id].els.forEach(function (el) {
      for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) { changed.push([n, n.nodeValue]); n.nodeValue = n.nodeValue + ' ' + n.nodeValue.trim() + ' ' + n.nodeValue.trim(); }
    });
  });
  if (changed.length) {
    ids.forEach(function (id) {
      var list = elsOf[id].els, r1 = list[0].getBoundingClientRect();
      out[id].long = list.map(function (el, q) {
        var r = el.getBoundingClientRect(), l = { role: out[id].layers[q].role, visible: el.getClientRects().length > 0, box: [r.x - r1.x, r.y - r1.y, r.width, r.height], styles: {} };
        if (out[id].layers[q].copy !== undefined) l.copy = out[id].layers[q].copy;
        if (hasText(el)) { var ik = inkOf(el, r1); if (ik) l.ink = ik; if (clipsText(el)) l.clips = true; }
        return l;
      });
    });
    changed.forEach(function (c) { c[0].nodeValue = c[1]; });
  }
  freed.forEach(function (f) { if (f[1] === null) f[0].removeAttribute('style'); else f[0].setAttribute('style', f[1]); });
  still.remove();
  for (var f in seenMissing) if (missing.indexOf(f) < 0) missing.push(f);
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

/**
 * The roles whose element is a nested component's wrapper: a data-layer inside one belongs to that component, not to
 * this one. A layer that paints itself (an instance, an icon, a Figma shape) but holds layers of the component's own
 * is not one: Blade draws its icons in a boolean shape ("Union") that holds the icon instance, and the generated
 * component renders that icon itself, inside the shape's element.
 */
export function boundaryRoles(variants: { layers: { role: string; parent: string; nested?: true }[] }[]): string[] {
  const holds = new Set(variants.flatMap((v) => v.layers.map((l) => l.parent)));
  return [...new Set(variants.flatMap((v) => v.layers.filter((l) => l.nested && !holds.has(l.role)).map((l) => l.role)))];
}

/** Per variant: whether its root hugs its content across and down, in Figma. */
const hugOf = (vs: { nodeId: string; layers: { role: string; sizing: [string, string] }[] }[]) =>
  Object.fromEntries(vs.map((v) => { const r = v.layers.find((l) => l.role === 'root'); return [v.nodeId, [r?.sizing[0] === 'HUG', r?.sizing[1] === 'HUG']]; }));

const zero = (): VariantStats => ({ layers: 0, layersMatching: 0, boxes: 0, boxesMatching: 0, values: 0, valuesMatching: 0, tokens: 0, tokensMatching: 0, flex: 0, flexMatching: 0 });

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
      const nested = boundaryRoles(c.variants);
      const res = (await page.evaluate(`(${MEASURE})(${JSON.stringify({ ids: c.variants.map((v) => v.nodeId), nested, fonts: c.fonts, tokens: o.manifest.tokens ?? [], hug: hugOf(c.variants) })})`)) as { variants: Record<string, { error?: string; layers?: MeasuredLayer[]; long?: MeasuredLayer[] }>; missing: string[] };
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
        for (const k of Object.keys(s) as (keyof VariantStats)[]) stats[k] = (stats[k] ?? 0) + (s[k] ?? 0);
        const measuredVariant = { nodeId: v.nodeId, layers: got.layers, ...(got.long ? { long: got.long } : {}) };
        const tok = compareTokens(v, measuredVariant);
        const flex = stretchVariant(v, measuredVariant);
        stats.tokens! += tok.checked;
        stats.tokensMatching! += tok.matching;
        stats.flex! += flex.checked;
        stats.flexMatching! += flex.matching;
        for (const d of [...differences, ...tok.differences, ...flex.differences]) run.findings.push(fromDifference(d, { component: c.name, set: c.set, variant: v.name, nodeId: v.nodeId, values: v.values }));
      }
      run.components.push({ name: c.name, set: c.set, variants: c.variants.length, measured, fontsMissing: res.missing, stats });
      const open = run.findings.filter((f) => f.component === c.name && f.status === 'open').length;
      o.log(`${c.name}: ${stats.layersMatching}/${stats.layers} layers, ${stats.boxesMatching}/${stats.boxes} sizes and positions, ${stats.valuesMatching}/${stats.values} values match, ${stats.tokensMatching}/${stats.tokens} follow their token, ${stats.flexMatching}/${stats.flex} hold longer text${open ? `; ${open} open` : ''}${res.missing.length ? ` (fonts not in the browser: ${res.missing.join(', ')})` : ''}`);
    }
  } finally {
    await browser.close();
  }
  return run;
}
