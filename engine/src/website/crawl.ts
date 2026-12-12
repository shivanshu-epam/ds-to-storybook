/**
 * Reads a website's design system in a real browser: the URL and up to N linked pages in the same part of the site
 * (labs.google/disco reads /disco and the pages under it, not the rest of labs.google; --scope site reads the whole
 * host). Public pages only: nothing is submitted, nothing is clicked.
 *
 * On each page it finds the components (buttons, icon buttons, links, chips, tabs, badges, fields, selects, checks,
 * radios, switches, avatars, cards) with their computed styles, their parts (text, real SVG icons, images) and a
 * screenshot of each distinct look; and the page's foundations as it uses them: every text style (family, size,
 * weight, line height…) with how often and where, and every shadow. The first page is also kept as a picture.
 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { SiteElement, SiteRead, SiteSection, SiteShadow, SiteType } from './build.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Chromium = { launch: (o?: object) => Promise<any> };

/** Playwright from the first place that has it: the project, ds-sync's own browser folder, or ds-sync itself. */
export function siteBrowser(dirs: string[]): Chromium {
  for (const d of dirs) {
    if (!existsSync(join(d, 'node_modules', 'playwright'))) continue;
    try { return (createRequire(join(d, 'package.json'))('playwright') as { chromium: Chromium }).chromium; } catch { /* next */ }
  }
  try { return (createRequire(import.meta.url)('playwright') as { chromium: Chromium }).chromium; } catch { /* below */ }
  throw new Error('Reading a website needs a browser: run "npm install playwright && npx playwright install chromium" in ~/.ds-sync/browser (the app does this for you).');
}

/** Runs in the page: marks and describes the candidate elements, the text styles and the shadows. Plain JS (it is
 *  sent to the browser as is). */
export const EXTRACT = String.raw`(() => {
  const out = [];
  const seen = new Set();
  const cs = (el) => getComputedStyle(el);
  const px = (v) => parseFloat(v) || 0;
  const transparent = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = cs(el); return r.width >= 4 && r.height >= 4 && s.visibility !== 'hidden' && s.display !== 'none' && px(s.opacity) > 0.1; };
  // Icon fonts (Material Symbols, Material Icons, Font Awesome…): their text is the icon's name, not a label.
  const ICON_FONT = /material|symbols|icons?\b|fontawesome|font awesome|glyph/i;
  const glyph = (el) => el.nodeType === 1 && ICON_FONT.test(cs(el).fontFamily) && /^[a-z0-9_]{2,40}$/.test((el.textContent || '').trim());
  // Every match, inside open shadow roots too (web components: Lit, Material, Swiper…).
  const all = (sel, root = document, out = []) => {
    out.push(...root.querySelectorAll(sel));
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) all(sel, el.shadowRoot, out);
    return out;
  };
  const painted0 = (el) => { const s = cs(el); return !transparent(s.backgroundColor) || (px(s.borderTopWidth) > 0 && !transparent(s.borderTopColor)); };
  // A painted thing pinned on top of another (a "New" sticker on a button): its own component, not part of the label.
  const decoration = (el) => { const p = cs(el).position; return (p === 'absolute' || p === 'fixed') && painted0(el) && (el.innerText || '').trim().length <= 24; };
  const text = (el) => {
    let t = el.innerText || el.value || '';
    if (el.children.length && el.querySelectorAll('*').length < 40) for (const g of el.querySelectorAll('*')) {
      if (glyph(g)) t = t.replace(g.textContent.trim(), ' ');
      else if (decoration(g) && g.innerText) t = t.replace(g.innerText.trim(), ' ');
    }
    if (glyph(el)) t = '';
    return t.replace(/\s+/g, ' ').trim();
  };
  const style = (el) => { const s = cs(el); const r = el.getBoundingClientRect(); return {
    bg: s.backgroundColor, color: s.color, borderColor: s.borderTopColor,
    border: [px(s.borderTopWidth), px(s.borderRightWidth), px(s.borderBottomWidth), px(s.borderLeftWidth)],
    radius: Math.min(px(s.borderTopLeftRadius), Math.ceil(r.height / 2)),
    pill: px(s.borderTopLeftRadius) >= r.height / 2 - 1,
    padding: [px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom), px(s.paddingLeft)],
    fontFamily: s.fontFamily, fontSize: px(s.fontSize), fontWeight: Number(s.fontWeight) || 400, lineHeight: px(s.lineHeight),
    letterSpacing: px(s.letterSpacing), textTransform: s.textTransform, textDecoration: s.textDecorationLine || s.textDecoration,
    gap: px(s.columnGap) || px(s.gap), direction: s.flexDirection && s.flexDirection.startsWith('column') ? 'column' : 'row',
    align: s.alignItems, justify: s.justifyContent, shadow: s.boxShadow };
  };
  // An inline SVG as a file: <use> references inlined, its size and colour kept (currentColor where it follows the text).
  const svgOf = (svg) => {
    try {
      const r = svg.getBoundingClientRect();
      const c = svg.cloneNode(true);
      for (const u of c.querySelectorAll('use')) {
        const id = (u.getAttribute('href') || u.getAttribute('xlink:href') || '').replace(/^[^#]*#/, '');
        const ref = id && document.getElementById(id);
        if (!ref) continue;
        const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        g.innerHTML = ref.innerHTML;
        if (!c.getAttribute('viewBox') && ref.getAttribute('viewBox')) c.setAttribute('viewBox', ref.getAttribute('viewBox'));
        u.replaceWith(g);
      }
      if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', '0 0 ' + Math.round(r.width) + ' ' + Math.round(r.height));
      c.setAttribute('width', String(Math.round(r.width)));
      c.setAttribute('height', String(Math.round(r.height)));
      c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const s = cs(svg);
      if (s.fill && s.fill !== 'none' && !c.getAttribute('fill')) c.setAttribute('fill', s.fill === s.color ? 'currentColor' : s.fill);
      if (s.stroke && s.stroke !== 'none' && !c.getAttribute('stroke')) c.setAttribute('stroke', s.stroke === s.color ? 'currentColor' : s.stroke);
      for (const n of [c, ...c.querySelectorAll('*')]) { n.removeAttribute('class'); n.removeAttribute('style'); n.removeAttribute('aria-hidden'); n.removeAttribute('focusable'); }
      const markup = new XMLSerializer().serializeToString(c);
      return markup.length <= 12000 && !/<(script|foreignObject|image)\b/i.test(markup) ? markup : undefined;
    } catch { return undefined; }
  };
  const iconName = (el) => {
    const n = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('data-icon') || el.getAttribute('title') || (el.querySelector && el.querySelector('title') && el.querySelector('title').textContent));
    if (n) return n.trim().slice(0, 40);
    const cls = typeof el.className === 'string' ? el.className : (el.className && el.className.baseVal) || '';
    const m = /(?:^|\s)(?:icon|ic|i)[-_]([a-z0-9-]+)/i.exec(cls);
    return m ? m[1] : '';
  };
  const parts = (el, deep) => {
    const list = [];
    const walk = (n, depth) => {
      for (const c of n.childNodes) {
        if (list.length >= 6) return;
        if (c.nodeType === 3) {
          const t = c.textContent.replace(/\s+/g, ' ').trim();
          if (!t) continue;
          const p = c.parentElement;
          if (glyph(p)) continue;
          const range = document.createRange(); range.selectNodeContents(c); const r = range.getBoundingClientRect();
          const s = cs(p);
          list.push({ type: 'text', text: t.slice(0, 80), w: Math.round(r.width), h: Math.round(r.height), style: { color: s.color, fontSize: px(s.fontSize), fontWeight: Number(s.fontWeight) || 400, fontFamily: s.fontFamily, lineHeight: px(s.lineHeight), letterSpacing: px(s.letterSpacing), textTransform: s.textTransform, textDecoration: s.textDecorationLine } });
        } else if (c.nodeType === 1 && shown(c) && !decoration(c)) {
          const r = c.getBoundingClientRect();
          const tag = c.tagName.toLowerCase();
          if (tag === 'svg') list.push({ type: 'icon', w: Math.round(r.width), h: Math.round(r.height), svg: svgOf(c), name: iconName(c) || iconName(el), color: cs(c).color });
          else if (glyph(c)) list.push({ type: 'icon', w: Math.round(r.width), h: Math.round(r.height), glyph: c.textContent.trim(), font: cs(c).fontFamily, name: c.textContent.trim(), color: cs(c).color });
          else if ((tag === 'i' && !text(c)) || (tag === 'span' && !text(c) && r.width <= 32 && r.height <= 32 && !c.querySelector('img'))) list.push({ type: 'icon', w: Math.round(r.width), h: Math.round(r.height), name: iconName(c), color: cs(c).color });
          else if (tag === 'img' || tag === 'picture' || tag === 'video') list.push({ type: 'image', w: Math.round(r.width), h: Math.round(r.height) });
          else if (depth < (deep ? 4 : 3)) walk(c, depth + 1);
        }
      }
    };
    walk(el, 0);
    return list;
  };
  const add = (el, kind, extra, nested) => {
    if ((seen.has(el) && !nested) || !shown(el) || el.hasAttribute('data-ds-sync-el')) return;
    seen.add(el);
    for (const d of el.querySelectorAll('*')) seen.add(d);
    const r = el.getBoundingClientRect();
    const id = String(out.length);
    el.setAttribute('data-ds-sync-el', id);
    el.setAttribute('data-ds-sync-kind', kind);
    // Its own size, before any transform (a "New" sticker turned 10° is still 41 px wide, not its turned box).
    const w = el.offsetWidth || r.width; const h = el.offsetHeight || r.height;
    out.push(Object.assign({ id, kind, text: text(el).slice(0, 80), w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10, style: style(el), parts: parts(el, kind === 'card') }, extra || {}));
  };
  const painted = (el) => { const s = cs(el); return !transparent(s.backgroundColor) || (px(s.borderTopWidth) > 0 && !transparent(s.borderTopColor)) || (s.boxShadow && s.boxShadow !== 'none'); };
  const state = (el) => [el.disabled || el.getAttribute('aria-disabled') === 'true' ? 'disabled' : '', el.checked || el.getAttribute('aria-checked') === 'true' ? 'checked' : '', el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-current') ? 'selected' : ''].filter(Boolean);
  const label = (el) => el.getAttribute('aria-label') || el.getAttribute('title') || '';
  // Its siblings with the same tag and classes: a group of chips, tabs or cards.
  const twins = (el) => { const p = el.parentElement; return p ? [...p.children].filter((c) => c !== el && c.tagName === el.tagName && c.className === el.className).length : 0; };
  const hasIcon = (el) => !!el.querySelector('svg') || [...el.querySelectorAll('*')].some(glyph) || glyph(el);

  for (const el of all('[role=switch]')) add(el, 'switch', { state: state(el), label: label(el) });
  for (const el of all('input[type=checkbox], [role=checkbox]')) add(el, 'checkbox', { state: state(el) });
  for (const el of all('input[type=radio], [role=radio]')) add(el, 'radio', { state: state(el) });
  for (const el of all('select, [role=combobox]:not(input)')) add(el, 'select', { label: text(el).slice(0, 40) });
  for (const el of all('input:not([type]), input[type=text], input[type=email], input[type=search], input[type=password], input[type=tel], input[type=url], input[type=number], textarea'))
    add(el, 'input', { label: el.getAttribute('placeholder') || label(el), state: state(el) });
  for (const el of all('[role=tab]')) add(el, 'tab', { state: state(el), label: label(el) });
  for (const el of all('button, [role=button], input[type=submit], input[type=button], a')) {
    if (seen.has(el)) continue;
    const r = el.getBoundingClientRect(); const t = text(el); const s = cs(el);
    // Only an icon (an arrow, a close, a menu): an icon button, named by its accessible name.
    if (!t && hasIcon(el) && r.width >= 16 && r.width <= 72 && r.height >= 16 && r.height <= 72) { add(el, 'icon-button', { state: state(el), label: label(el) }); continue; }
    const isLink = el.tagName === 'A' && !el.getAttribute('role');
    if (isLink && !painted(el)) { if (t && t.length <= 60 && r.height <= 40) add(el, 'link', { state: state(el) }); continue; }
    if (r.height < 16 || r.height > 80 || !t || t.length > 40) continue;
    // A small, light or outlined pill in a group of them: a chip (a filter, a shortcut, a choice).
    const bg = s.backgroundColor;
    const dark = (() => { const m = /rgba?\(([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(bg); return m ? (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3 < 90 : false; })();
    if (r.height <= 40 && t.length <= 30 && twins(el) >= 1 && !dark && px(s.borderTopLeftRadius) >= 6) { add(el, 'chip', { state: state(el), label: label(el) }); continue; }
    add(el, 'button', { state: state(el), label: label(el) });
  }
  for (const el of all('img')) {
    const r = el.getBoundingClientRect(); const s = cs(el);
    if (r.width <= 96 && Math.abs(r.width - r.height) < 2 && px(s.borderTopLeftRadius) >= r.width / 2 - 1) add(el, 'avatar');
  }
  // Badges: a short label in a painted or outlined box, not something to click ("New", "Beta", "Experiment").
  // A badge inside another component counts when it is pinned on it (a "New" sticker) or painted apart from it.
  for (const el of all('span, div, small, mark, li, p, strong, em, label, sup')) {
    const host = el.parentElement && el.parentElement.closest('[data-ds-sync-el]');
    const nested = !!host && seen.has(el) && (decoration(el) || (painted0(el) && cs(el).backgroundColor !== cs(host).backgroundColor && text(el).length < text(host).length));
    if ((seen.has(el) || host) && !nested) continue;
    const r = el.getBoundingClientRect(); const s = cs(el); const t = (el.innerText || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 24 || r.height > 40 || r.height < 12 || r.width > 200 || el.children.length > 2) continue;
    const parentW = el.parentElement ? el.parentElement.getBoundingClientRect().width : 9999;
    if (!nested && !s.display.startsWith('inline') && s.display !== 'flex' && r.width > parentW * 0.8) continue;
    if (painted(el) && (px(s.borderTopLeftRadius) > 0 || s.textTransform === 'uppercase')) add(el, 'badge', undefined, nested);
  }
  // Cards: painted blocks of text and more, repeated as siblings with the same classes (a grid or list of them).
  for (const el of all('article, li, div, a, section')) {
    const r = el.getBoundingClientRect();
    if (seen.has(el) || r.width < 140 || r.width > 640 || r.height < 80 || r.height > 720 || !painted(el) || !text(el)) continue;
    if (!twins(el) || el.querySelectorAll('*').length < 2) continue;
    add(el, 'card');
  }

  // Foundations as the page uses them: every text style (by characters set in it) and every shadow.
  const types = new Map();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n = 0;
  for (let t = walker.nextNode(); t && n < 4000; t = walker.nextNode()) {
    const chars = t.textContent.replace(/\s+/g, ' ').trim();
    const p = t.parentElement;
    if (!chars || !p || glyph(p) || /^(script|style|noscript|template)$/i.test(p.tagName) || !shown(p)) continue;
    n++;
    const s = cs(p);
    const size = px(s.fontSize);
    if (size < 8) continue;
    const key = [s.fontFamily, size, s.fontWeight, px(s.lineHeight) || 'normal', px(s.letterSpacing), s.textTransform].join('|');
    const h = p.closest('h1,h2,h3,h4,h5,h6');
    // Text in something found as a button, chip, tab or badge (a link painted as a button too) is a label.
    const kindOf = (p.closest('[data-ds-sync-kind]') || { getAttribute: () => '' }).getAttribute('data-ds-sync-kind');
    const role = h ? h.tagName.toLowerCase() : p.closest('button,[role=button]') || /^(button|icon-button|chip|tab|badge)$/.test(kindOf) ? 'button' : p.closest('a') ? 'link' : p.closest('label') ? 'label' : p.closest('p,li,dd,blockquote') ? 'paragraph' : 'text';
    const cur = types.get(key) || { fontFamily: s.fontFamily, fontSize: size, fontWeight: Number(s.fontWeight) || 400, lineHeight: px(s.lineHeight), letterSpacing: px(s.letterSpacing), textTransform: s.textTransform, color: s.color, chars: 0, uses: 0, roles: {}, sample: chars.slice(0, 60) };
    cur.chars += chars.length; cur.uses++; cur.roles[role] = (cur.roles[role] || 0) + 1;
    types.set(key, cur);
  }
  const shadows = new Map();
  for (const el of all('*')) {
    const s = cs(el);
    if (!s.boxShadow || s.boxShadow === 'none' || !shown(el)) continue;
    shadows.set(s.boxShadow, (shadows.get(s.boxShadow) || 0) + 1);
  }
  const links = [...document.querySelectorAll('a[href]')].map((a) => a.href);
  const body = cs(document.body);
  const bg = transparent(body.backgroundColor) ? cs(document.documentElement).backgroundColor : body.backgroundColor;
  return {
    elements: out, links, title: document.title,
    description: (document.querySelector('meta[name=description]') || {}).content || '',
    types: [...types.values()], shadows: [...shadows.entries()].map(([css, count]) => ({ css, count })),
    body: { bg: transparent(bg) ? 'rgb(255, 255, 255)' : bg, color: body.color, fontFamily: body.fontFamily },
  };
})()`;

/** Runs in the page: its sections from top to bottom (header, the blocks of the main content, footer), each with its
 *  heading and a name hint from its classes ("hero__title" → hero), as boxes in page coordinates. */
export const SECTIONS = String.raw`(() => {
  const cs = (el) => getComputedStyle(el);
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; };
  const vw = document.documentElement.clientWidth;
  const big = (el) => { const b = box(el); return b.h >= 60 && b.w >= vw * 0.6 && cs(el).display !== 'none' && cs(el).visibility !== 'hidden'; };
  // The content's top-level blocks: go down while there is one block, then take its children.
  let root = document.querySelector('main') || document.body;
  for (let i = 0; i < 6; i++) { const kids = [...root.children].filter(big); if (kids.length === 1 && kids[0].children.length) root = kids[0]; else break; }
  const blocks = [...root.children].filter(big);
  const outside = root === document.body ? [] : [...document.querySelectorAll('body > header, body > footer, header[role=banner], [role=banner], footer, [role=contentinfo]')].filter((el) => big(el) && !root.contains(el) && !el.contains(root));
  const seen = new Set();
  const list = [...outside, ...blocks].filter((el) => { if (seen.has(el)) return false; seen.add(el); return true; });
  const hint = (el) => {
    for (const c of [el, ...el.querySelectorAll('*')].slice(0, 30)) {
      const cls = typeof c.className === 'string' ? c.className : '';
      const m = /(?:^|\s)([a-z][a-z0-9-]{2,30})(?:__|--|\s|$)/i.exec(cls);
      if (m && !/^(container|wrapper|inner|content|row|col|grid|flex|section|block|mx|my|px|py|w|h)(-|$)/i.test(m[1])) return m[1].toLowerCase();
    }
    return el.tagName.toLowerCase();
  };
  return list.map((el) => {
    const h = el.querySelector('h1, h2, h3, [role=heading]');
    return { tag: el.tagName.toLowerCase(), hint: hint(el), heading: h ? ((t) => t.length <= 80 ? t : t.slice(0, 80).replace(/\s+\S*$/, '') + '…')((h.innerText || '').replace(/\s+/g, ' ').trim()) : '', ...box(el) };
  }).sort((a, b) => a.y - b.y).slice(0, 12);
})()`;

/** section: the start URL's folder and the pages under it (labs.google/disco → /disco, /disco/…); site: the whole host. */
export type CrawlScope = 'section' | 'site';
export interface CrawlOptions { url: string; pages?: number; scope?: CrawlScope; browserDirs?: string[]; log?: (m: string) => void; signal?: AbortSignal; shotsPerPage?: number }

const skipLink = (u: URL) => /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|xml|json|txt)$/i.test(u.pathname) || /logout|signout|sign-out|log-out|delete|unsubscribe/i.test(u.pathname);

/** The part of the site a crawl stays in: "/disco" for labs.google/disco and labs.google/disco/, "/" for the home page. */
export function scopeOf(start: URL, scope: CrawlScope = 'section'): string {
  if (scope === 'site') return '/';
  const path = start.pathname.replace(/\/[^/]*\.[a-z0-9]+$/i, '/'); // a file (index.html) → its folder
  const trimmed = path.replace(/\/+$/, '');
  return trimmed || '/';
}
export function inScope(u: URL, start: URL, prefix: string): boolean {
  if (u.host !== start.host) return false;
  if (prefix === '/') return true;
  const p = u.pathname.replace(/\/+$/, '');
  return p === prefix || p.startsWith(`${prefix}/`);
}

/** Material Symbols / Material Icons glyphs: the same icon as an SVG, from Google's icon files. */
async function glyphSvg(name: string, font: string): Promise<string | undefined> {
  if (!/material/i.test(font)) return undefined;
  const style = /rounded/i.test(font) ? 'materialsymbolsrounded' : /sharp/i.test(font) ? 'materialsymbolssharp' : 'materialsymbolsoutlined';
  try {
    const r = await fetch(`https://fonts.gstatic.com/s/i/short-term/release/${style}/${encodeURIComponent(name)}/default/24px.svg`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return undefined;
    const svg = await r.text();
    return /^<svg[\s\S]*<\/svg>\s*$/.test(svg.trim()) ? svg.trim().replace('<svg ', '<svg fill="currentColor" ') : undefined;
  } catch { return undefined; }
}

export async function crawlSite(o: CrawlOptions): Promise<SiteRead> {
  const log = o.log ?? (() => {});
  const start = new URL(o.url);
  if (!/^https?:$/.test(start.protocol)) throw new Error('Give a web address that starts with http:// or https://.');
  const max = Math.max(1, Math.min(o.pages ?? 10, 30));
  const prefix = scopeOf(start, o.scope);
  log(`Reading ${start.host}${prefix === '/' ? ' (the whole site)' : `${prefix} and the pages under it`}, up to ${max} page${max === 1 ? '' : 's'}`);
  const browser = await siteBrowser(o.browserDirs ?? []).launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Macintosh) ds-sync website reader', locale: 'en-US' });
  const page = await ctx.newPage();
  const queue = [start.href];
  const visited = new Set<string>();
  const elements: SiteElement[] = [];
  const types = new Map<string, SiteType>();
  const shadows = new Map<string, SiteShadow>();
  let title = '';
  let description = '';
  let shot: Buffer | undefined;
  let body = { bg: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)', fontFamily: 'sans-serif' };
  const sections: SiteSection[] = [];
  const looksShot = new Set<string>();
  const glyphs = new Map<string, Promise<string | undefined>>();
  try {
    while (queue.length && visited.size < max) {
      if (o.signal?.aborted) throw new Error('Stopped.');
      const href = queue.shift()!;
      const key = href.replace(/#.*$/, '');
      if (visited.has(key)) continue;
      visited.add(key);
      log(`Page ${visited.size} of up to ${max}: ${key}`);
      try {
        await page.goto(key, { waitUntil: 'networkidle', timeout: 30000 });
      } catch {
        try { await page.goto(key, { waitUntil: 'load', timeout: 30000 }); } catch (err) { log(`  skipped: ${(err as Error).message.split('\n')[0]}`); continue; }
      }
      await page.evaluate('document.fonts && document.fonts.ready').catch(() => {});
      // Lazy content: scroll down once, then back.
      await page.evaluate('(async () => { for (let y = 0; y < document.body.scrollHeight && y < 12000; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 80)); } window.scrollTo(0, 0); })()').catch(() => {});
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' }).catch(() => {});
      if (visited.size === 1) {
        // The first page as a picture (for the Storybook's Introduction): the top of it, at 1x.
        try { shot = await page.screenshot({ type: 'jpeg', quality: 72, scale: 'css', fullPage: true, clip: { x: 0, y: 0, width: 1280, height: 2400 } }); } catch { /* none */ }
        // And each of its sections (for the Patterns page): how the site puts its components together.
        try {
          const boxes = await page.evaluate(SECTIONS) as (Omit<SiteSection, 'shot'> & { x: number; y: number; w: number })[];
          for (const b of boxes) {
            const height = Math.min(Math.round(b.h), 1600);
            let pic: Buffer | undefined;
            try { pic = await page.screenshot({ type: 'jpeg', quality: 70, scale: 'css', fullPage: true, clip: { x: 0, y: Math.max(0, Math.round(b.y)), width: 1280, height } }); } catch { /* none */ }
            sections.push({ tag: b.tag, hint: b.hint, heading: b.heading, h: height, ...(pic ? { shot: pic } : {}) });
          }
          if (sections.length) log(`  ${sections.length} page sections: ${sections.map((x) => x.heading || x.hint).join(' · ')}`);
        } catch { /* no sections */ }
      }
      const r = await page.evaluate(EXTRACT) as { elements: (SiteElement & { id: string })[]; links: string[]; title: string; description: string; types: SiteType[]; shadows: SiteShadow[]; body: typeof body };
      if (visited.size === 1) { title = r.title; description = r.description; body = r.body; }
      for (const t of r.types) {
        const k = [t.fontFamily, t.fontSize, t.fontWeight, t.lineHeight, t.letterSpacing, t.textTransform].join('|');
        const cur = types.get(k);
        if (!cur) types.set(k, { ...t, pages: 1 });
        else { cur.chars += t.chars; cur.uses += t.uses; cur.pages = (cur.pages ?? 1) + 1; for (const [role, c] of Object.entries(t.roles)) cur.roles[role] = (cur.roles[role] ?? 0) + c; }
      }
      for (const s of r.shadows) { const cur = shadows.get(s.css); if (cur) cur.count += s.count; else shadows.set(s.css, { ...s }); }
      let shots = 0;
      for (const e of r.elements) {
        const el: SiteElement = { ...e, page: key };
        delete (el as { id?: string }).id;
        // Icons drawn with a Material font: the same icon as an SVG.
        for (const p of el.parts) {
          if (p.type !== 'icon' || p.svg || !p.glyph || !p.font) continue;
          const gk = `${p.font}|${p.glyph}`;
          if (!glyphs.has(gk)) glyphs.set(gk, glyphSvg(p.glyph, p.font));
          p.svg = await glyphs.get(gk);
        }
        // One screenshot per distinct look and size: the variant's "render".
        const look = `${e.kind}|${e.style.bg}|${e.style.color}|${e.style.borderColor}|${e.style.border.join(',')}|${Math.round(e.h)}`;
        if (!looksShot.has(look) && shots < (o.shotsPerPage ?? 60)) {
          try {
            const loc = page.locator(`[data-ds-sync-el="${e.id}"]`).first();
            // A turned element (a "New" sticker at 10°) is shot upright: the turn is where the page puts it, not the
            // component. Put back after.
            const turned = await loc.evaluate((n: any) => {
              const m = /^matrix\(([^)]+)\)$/.exec((globalThis as any).getComputedStyle(n).transform);
              const [, b, c] = m ? m[1]!.split(',').map(Number) : [];
              if (!b && !c) return false;
              n.dataset.dsSyncTransform = n.style.transform;
              n.style.setProperty('transform', 'none', 'important');
              return true;
            }).catch(() => false);
            el.shot = await loc.screenshot({ timeout: 4000, animations: 'disabled' });
            if (turned) await loc.evaluate((n: any) => { n.style.transform = n.dataset.dsSyncTransform ?? ''; }).catch(() => {});
            looksShot.add(look);
            shots++;
          } catch { /* off-screen or covered: no render for this one */ }
        }
        elements.push(el);
      }
      const kinds = [...new Set(r.elements.map((e) => e.kind))];
      log(`  ${r.elements.length} elements (${kinds.join(', ') || 'none'}), ${r.types.length} text styles, ${shots} new looks`);
      for (const l of r.links) {
        try {
          const u = new URL(l, key);
          if (!inScope(u, start, prefix) || skipLink(u)) continue;
          const k = u.href.replace(/#.*$/, '');
          if (!visited.has(k) && !queue.includes(k)) queue.push(k);
        } catch { /* not a URL */ }
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return { url: start.href, title, description, pages: [...visited], scope: prefix, elements, types: [...types.values()], shadows: [...shadows.values()], body, sections, ...(shot ? { shot } : {}) };
}
