/**
 * Reads a website's components in a real browser: the URL and up to N linked pages on the same site (public pages only;
 * nothing is submitted, nothing is clicked). On each page it finds buttons, links, fields, selects, checkboxes, radios,
 * switches, badges, cards and avatars, reads their computed styles and parts, and screenshots one of each distinct look.
 */
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { SiteElement, SiteRead } from './build.ts';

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

/** Runs in the page: marks and describes the candidate elements. Kept as plain JS (it is sent to the browser as is). */
const EXTRACT = String.raw`(() => {
  const out = [];
  const seen = new Set();
  const cs = (el) => getComputedStyle(el);
  const px = (v) => parseFloat(v) || 0;
  const transparent = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);
  const shown = (el) => { const r = el.getBoundingClientRect(); const s = cs(el); return r.width >= 4 && r.height >= 4 && s.visibility !== 'hidden' && s.display !== 'none' && px(s.opacity) > 0.1; };
  const text = (el) => (el.innerText || el.value || '').replace(/\s+/g, ' ').trim();
  const style = (el) => { const s = cs(el); return {
    bg: s.backgroundColor, color: s.color, borderColor: s.borderTopColor,
    border: [px(s.borderTopWidth), px(s.borderRightWidth), px(s.borderBottomWidth), px(s.borderLeftWidth)],
    radius: Math.min(px(s.borderTopLeftRadius), Math.ceil(el.getBoundingClientRect().height / 2)),
    padding: [px(s.paddingTop), px(s.paddingRight), px(s.paddingBottom), px(s.paddingLeft)],
    fontFamily: s.fontFamily, fontSize: px(s.fontSize), fontWeight: Number(s.fontWeight) || 400, lineHeight: px(s.lineHeight),
    letterSpacing: px(s.letterSpacing), textTransform: s.textTransform, textDecoration: s.textDecorationLine || s.textDecoration,
    gap: px(s.columnGap) || px(s.gap), direction: s.flexDirection && s.flexDirection.startsWith('column') ? 'column' : 'row',
    align: s.alignItems, justify: s.justifyContent, shadow: s.boxShadow };
  };
  const parts = (el, deep) => {
    const list = [];
    const walk = (n, depth) => {
      for (const c of n.childNodes) {
        if (list.length >= 6) return;
        if (c.nodeType === 3) {
          const t = c.textContent.replace(/\s+/g, ' ').trim();
          if (!t) continue;
          const range = document.createRange(); range.selectNodeContents(c); const r = range.getBoundingClientRect();
          const p = c.parentElement; const s = cs(p);
          list.push({ type: 'text', text: t.slice(0, 80), w: Math.round(r.width), h: Math.round(r.height), style: { color: s.color, fontSize: px(s.fontSize), fontWeight: Number(s.fontWeight) || 400, fontFamily: s.fontFamily, lineHeight: px(s.lineHeight), letterSpacing: px(s.letterSpacing), textTransform: s.textTransform, textDecoration: s.textDecorationLine } });
        } else if (c.nodeType === 1 && shown(c)) {
          const r = c.getBoundingClientRect();
          const tag = c.tagName.toLowerCase();
          if (tag === 'svg' || (tag === 'i' && !text(c)) || (tag === 'span' && !text(c) && r.width <= 32 && r.height <= 32)) list.push({ type: 'icon', w: Math.round(r.width), h: Math.round(r.height) });
          else if (tag === 'img' || tag === 'picture' || tag === 'video') list.push({ type: 'image', w: Math.round(r.width), h: Math.round(r.height) });
          else if (depth < (deep ? 4 : 2)) walk(c, depth + 1);
        }
      }
    };
    walk(el, 0);
    return list;
  };
  const add = (el, kind, extra) => {
    if (seen.has(el) || !shown(el)) return;
    seen.add(el);
    const r = el.getBoundingClientRect();
    const id = String(out.length);
    el.setAttribute('data-ds-sync-el', id);
    out.push(Object.assign({ id, kind, text: text(el).slice(0, 80), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, style: style(el), parts: parts(el, kind === 'card') }, extra || {}));
  };
  const painted = (el) => { const s = cs(el); return !transparent(s.backgroundColor) || (px(s.borderTopWidth) > 0 && !transparent(s.borderTopColor)) || (s.boxShadow && s.boxShadow !== 'none'); };
  const state = (el) => [el.disabled || el.getAttribute('aria-disabled') === 'true' ? 'disabled' : '', el.checked || el.getAttribute('aria-checked') === 'true' ? 'checked' : ''].filter(Boolean);

  for (const el of document.querySelectorAll('[role=switch]')) add(el, 'switch', { state: state(el), label: el.getAttribute('aria-label') || '' });
  for (const el of document.querySelectorAll('input[type=checkbox], [role=checkbox]')) add(el, 'checkbox', { state: state(el) });
  for (const el of document.querySelectorAll('input[type=radio], [role=radio]')) add(el, 'radio', { state: state(el) });
  for (const el of document.querySelectorAll('select, [role=combobox]:not(input)')) add(el, 'select', { label: text(el).slice(0, 40) });
  for (const el of document.querySelectorAll('input:not([type]), input[type=text], input[type=email], input[type=search], input[type=password], input[type=tel], input[type=url], input[type=number], textarea'))
    add(el, 'input', { label: el.getAttribute('placeholder') || el.getAttribute('aria-label') || '', state: state(el) });
  for (const el of document.querySelectorAll('button, [role=button], input[type=submit], input[type=button], a')) {
    const r = el.getBoundingClientRect(); const t = text(el);
    const isLink = el.tagName === 'A' && !el.getAttribute('role');
    if (isLink && !painted(el)) { if (t && t.length <= 60 && r.height <= 40) add(el, 'link'); continue; }
    if (r.height < 16 || r.height > 80 || t.length > 40) continue;
    add(el, 'button', { state: state(el), label: el.getAttribute('aria-label') || '' });
  }
  for (const el of document.querySelectorAll('img')) {
    const r = el.getBoundingClientRect(); const s = cs(el);
    if (r.width <= 96 && Math.abs(r.width - r.height) < 2 && px(s.borderTopLeftRadius) >= r.width / 2 - 1) add(el, 'avatar');
  }
  for (const el of document.querySelectorAll('span, div, small, mark, li')) {
    const r = el.getBoundingClientRect(); const s = cs(el); const t = text(el);
    if (seen.has(el) || !t || t.length > 24 || r.height > 32 || r.height < 14 || r.width > 200 || el.children.length > 2) continue;
    if (!s.display.startsWith('inline') && s.display !== 'flex' && s.display !== 'inline-flex') continue;
    if (painted(el) && px(s.borderTopLeftRadius) > 0) add(el, 'badge');
  }
  // Cards: painted blocks of text and more, repeated as siblings with the same classes (a grid or list of them).
  for (const el of document.querySelectorAll('article, li, div, a, section')) {
    const r = el.getBoundingClientRect();
    if (seen.has(el) || r.width < 140 || r.width > 640 || r.height < 80 || r.height > 720 || !painted(el) || !text(el)) continue;
    const p = el.parentElement; if (!p) continue;
    const twins = [...p.children].filter((c) => c !== el && c.tagName === el.tagName && c.className === el.className);
    if (!twins.length || el.querySelectorAll('*').length < 2) continue;
    add(el, 'card');
  }
  const links = [...document.querySelectorAll('a[href]')].map((a) => a.href);
  const body = cs(document.body);
  const bg = transparent(body.backgroundColor) ? cs(document.documentElement).backgroundColor : body.backgroundColor;
  return { elements: out, links, title: document.title, body: { bg: transparent(bg) ? 'rgb(255, 255, 255)' : bg, color: body.color, fontFamily: body.fontFamily } };
})()`;

export interface CrawlOptions { url: string; pages?: number; browserDirs?: string[]; log?: (m: string) => void; signal?: AbortSignal; shotsPerPage?: number }

const sameSite = (a: URL, b: URL) => a.host === b.host;
const skipLink = (u: URL) => /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp4|mp3|xml|json|txt)$/i.test(u.pathname) || /logout|signout|sign-out|log-out|delete|unsubscribe/i.test(u.pathname);

export async function crawlSite(o: CrawlOptions): Promise<SiteRead> {
  const log = o.log ?? (() => {});
  const start = new URL(o.url);
  if (!/^https?:$/.test(start.protocol)) throw new Error('Give a web address that starts with http:// or https://.');
  const max = Math.max(1, Math.min(o.pages ?? 10, 30));
  const browser = await siteBrowser(o.browserDirs ?? []).launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Macintosh) ds-sync website reader', locale: 'en-US' });
  const page = await ctx.newPage();
  const queue = [start.href];
  const visited = new Set<string>();
  const elements: SiteElement[] = [];
  let title = '';
  let body = { bg: 'rgb(255, 255, 255)', color: 'rgb(0, 0, 0)', fontFamily: 'sans-serif' };
  const looksShot = new Set<string>();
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
      await page.evaluate('(async () => { for (let y = 0; y < document.body.scrollHeight && y < 8000; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); } window.scrollTo(0, 0); })()').catch(() => {});
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' }).catch(() => {});
      const r = await page.evaluate(EXTRACT) as { elements: (SiteElement & { id: string })[]; links: string[]; title: string; body: typeof body };
      if (visited.size === 1) { title = r.title; body = r.body; }
      let shots = 0;
      for (const e of r.elements) {
        const el: SiteElement = { ...e, page: key };
        delete (el as { id?: string }).id;
        // One screenshot per distinct look and size: the variant's "render".
        const look = `${e.kind}|${e.style.bg}|${e.style.color}|${e.style.borderColor}|${e.style.border.join(',')}|${Math.round(e.h)}`;
        if (!looksShot.has(look) && shots < (o.shotsPerPage ?? 60)) {
          try {
            el.shot = await page.locator(`[data-ds-sync-el="${e.id}"]`).first().screenshot({ timeout: 4000, animations: 'disabled' });
            looksShot.add(look);
            shots++;
          } catch { /* off-screen or covered: no render for this one */ }
        }
        elements.push(el);
      }
      log(`  ${r.elements.length} elements, ${shots} new looks`);
      for (const l of r.links) {
        try {
          const u = new URL(l, key);
          if (!sameSite(u, start) || skipLink(u)) continue;
          const k = u.href.replace(/#.*$/, '');
          if (!visited.has(k) && !queue.includes(k)) queue.push(k);
        } catch { /* not a URL */ }
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
  return { url: start.href, title, pages: [...visited], elements, body };
}
