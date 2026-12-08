/**
 * ds-sync drupal check: does Drupal render the design system the same as Storybook?
 *
 * For every state the showcase module renders (cases.json): the element upgraded (its custom element is defined and has
 * a shadow root), axe finds no violations on the page, and its pixels match the same state in the Web Components
 * Storybook (the Default story with the state's args in the URL), compared as the visual check compares Figma.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromiumOf, STILL_PAGE, type Page } from '../../visual/browser.ts';
import { compare, RENDERER_CAUSES, type Cause } from '../../visual/visual.ts';
import type { ShowcaseCase } from './index.ts';

export interface ParityResult {
  component: string;
  case: string;
  upgraded: boolean;
  /** Percent of pixels that differ from the Storybook render. */
  diff?: number;
  verdict: 'same' | 'close' | 'differs' | 'error';
  size?: { drupal: [number, number]; storybook: [number, number] };
  /** What the differing pixels look like (the visual check's classifier): anti-aliasing and offset are the renderer's. */
  cause?: string;
  error?: string;
}

export interface ParityReport { results: ParityResult[]; axe: { component: string; violations: { id: string; impact?: string; nodes: number }[] }[]; report: string }

/** Same: at most 2% of pixels, same size. Close: at most 10%, or pixels that differ only as two renders of the same
 * thing do (a pixel of offset, edges): a small icon one device pixel lower differs in many pixels, but not in design. */
export const verdictOf = (diff: number, sameSize: boolean, cause?: string): ParityResult['verdict'] =>
  diff <= 2 && sameSize ? 'same' : diff <= 10 || (sameSize && cause !== undefined && RENDERER_CAUSES.has(cause as Cause)) ? 'close' : 'differs';

/** The area the element paints: its own box, or (a host with display: contents) the union of what its shadow root
 * renders. */
const PAINTED = `(sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const rects = [];
  const walk = (n) => {
    const r = n.getBoundingClientRect();
    if (r.width >= 1 && r.height >= 1) { rects.push(r); return; }
    for (const c of [...(n.shadowRoot ? n.shadowRoot.children : []), ...n.children]) walk(c);
  };
  walk(el);
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.left)), y = Math.min(...rects.map((r) => r.top));
  const w = Math.max(...rects.map((r) => r.right)) - x, h = Math.max(...rects.map((r) => r.bottom)) - y;
  return { x: x + window.scrollX, y: y + window.scrollY, width: w, height: h };
}`;

/** The resting state on both pages: nothing focused (Storybook focuses its preview), the pointer away. */
const REST = `(() => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; if (a && a !== document.body && a.blur) a.blur(); document.activeElement?.blur?.(); })()`;

/** Only one state paints while it is captured: the showcase places states side by side, and an overlay (a tooltip's
 * body, a menu) reaches past its own box over its neighbours. Opacity, not visibility, so nothing inside can show. */
const ISOLATE = (id: string | null) => `document.querySelectorAll('[data-case]').forEach((e) => { e.style.opacity = ${id === null ? "''" : `e.dataset.case === ${JSON.stringify(id)} ? '' : '0'`}; })`;

async function shot(page: Page, selector: string): Promise<{ png: Buffer; w: number; h: number } | undefined> {
  await page.mouse.move(0, 0);
  await page.evaluate(REST);
  const box = await page.evaluate(`(${PAINTED})(${JSON.stringify(selector)})`) as { x: number; y: number; width: number; height: number } | null;
  if (!box) return undefined;
  const x0 = Math.floor(box.x), y0 = Math.floor(box.y);
  const clip = { x: x0, y: y0, width: Math.ceil(box.x + box.width) - x0, height: Math.ceil(box.y + box.height) - y0 };
  return { png: await page.screenshot({ clip, fullPage: true, animations: 'disabled' }) as Buffer, w: Math.round(box.width), h: Math.round(box.height) };
}

export async function drupalParity(o: {
  drupal: string; storybook: string; cases: ShowcaseCase[]; wcDir: string; outDir: string; only?: string[]; log: (m: string) => void;
}): Promise<ParityReport> {
  const chromium = chromiumOf(o.wcDir);
  let axeSource: string | undefined;
  try { axeSource = readFileSync(createRequire(join(o.wcDir, 'package.json')).resolve('axe-core/axe.min.js'), 'utf8'); } catch { /* no axe-core: skipped */ }
  const browser = await chromium.launch();
  const results: ParityResult[] = [];
  const axe: ParityReport['axe'] = [];
  mkdirSync(join(o.outDir, 'diff'), { recursive: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const drupal = await ctx.newPage();
    const sb = await ctx.newPage();
    const byComponent = new Map<string, ShowcaseCase[]>();
    for (const c of o.cases) if (!o.only || o.only.includes(c.component)) byComponent.set(c.machine, [...(byComponent.get(c.machine) ?? []), c]);
    let n = 0;
    for (const [machine, cases] of byComponent) {
      n++;
      const url = `${o.drupal.replace(/\/$/, '')}/ds-sync/showcase/${machine}`;
      try {
        const res = await drupal.goto(url, { waitUntil: 'networkidle' });
        if (!res || res.status() >= 400) throw new Error(`HTTP ${res?.status() ?? '?'} for ${url}`);
        await drupal.evaluate('document.fonts.ready');
        await drupal.addStyleTag({ content: STILL_PAGE });
      } catch (e) {
        for (const c of cases) results.push({ component: c.component, case: c.id, upgraded: false, verdict: 'error', error: (e as Error).message });
        continue;
      }
      if (axeSource) {
        await drupal.addScriptTag({ content: axeSource });
        const v = await drupal.evaluate(`axe.run(document.querySelector('.ds-showcase') ?? document, { resultTypes: ['violations'] }).then((r) => r.violations.map((x) => ({ id: x.id, impact: x.impact, nodes: x.nodes.length })))`) as { id: string; impact?: string; nodes: number }[];
        axe.push({ component: cases[0]!.component, violations: v });
      }
      for (const c of cases) {
        const sel = `[data-case="${c.id}"] > ${c.tag}`;
        const upgraded = await drupal.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && !!customElements.get(${JSON.stringify(c.tag)}) && !!el.shadowRoot; })()`) as boolean;
        if (!upgraded) { results.push({ component: c.component, case: c.id, upgraded, verdict: 'error', error: 'the element is not on the page, or did not upgrade (no definition or no shadow root)' }); continue; }
        try {
          await sb.goto(`${o.storybook.replace(/\/$/, '')}/iframe.html?id=${c.story}&viewMode=story${c.args ? `&args=${encodeURIComponent(c.args)}` : ''}`, { waitUntil: 'networkidle' });
          await sb.waitForSelector(`#storybook-root ${c.tag}`, { state: 'attached', timeout: 15000 });
          await sb.evaluate('document.fonts.ready');
          await sb.addStyleTag({ content: STILL_PAGE });
          const a = await shot(sb, `#storybook-root ${c.tag}`);
          await drupal.evaluate(ISOLATE(c.id));
          const b = await shot(drupal, sel);
          await drupal.evaluate(ISOLATE(null));
          if (!a || !b) { results.push({ component: c.component, case: c.id, upgraded, verdict: 'error', error: `nothing to compare (${!a ? 'Storybook' : 'Drupal'} renders it with no size)` }); continue; }
          const cmp = compare(a.png, b.png);
          const sameSize = Math.abs(a.w - b.w) <= 1 && Math.abs(a.h - b.h) <= 1;
          const verdict = verdictOf(cmp.diff, sameSize, cmp.cause.cause);
          if (verdict !== 'same') {
            writeFileSync(join(o.outDir, 'diff', `${c.id}.png`), cmp.diffPng);
            writeFileSync(join(o.outDir, 'diff', `${c.id}.storybook.png`), a.png);
            writeFileSync(join(o.outDir, 'diff', `${c.id}.drupal.png`), b.png);
          }
          results.push({ component: c.component, case: c.id, upgraded, diff: cmp.diff, verdict, ...(verdict !== 'same' ? { cause: cmp.cause.cause } : {}), ...(sameSize ? {} : { size: { drupal: [b.w, b.h], storybook: [a.w, a.h] } }) });
        } catch (e) {
          results.push({ component: c.component, case: c.id, upgraded, verdict: 'error', error: (e as Error).message.split('\n')[0] });
        }
      }
      if (n % 10 === 0) o.log(`Drupal parity: ${n}/${byComponent.size} components`);
    }
  } finally {
    await browser.close();
  }
  const report = parityMarkdown(results, axe, !!axeSource);
  writeFileSync(join(o.outDir, 'drupal-parity.json'), `${JSON.stringify({ results, axe }, null, 1)}\n`);
  writeFileSync(join(o.outDir, 'DRUPAL-PARITY.md'), report);
  return { results, axe, report };
}

export function parityMarkdown(results: ParityResult[], axe: ParityReport['axe'], axeRan: boolean): string {
  const count = (v: ParityResult['verdict']) => results.filter((r) => r.verdict === v).length;
  const comps = [...new Set(results.map((r) => r.component))];
  const allSame = comps.filter((c) => results.filter((r) => r.component === c).every((r) => r.verdict === 'same'));
  const violations = axe.filter((a) => a.violations.length);
  return [
    '# Drupal renders the design system as Storybook does',
    '',
    `Drupal renders **${count('same')} of ${results.length}** states the same as Storybook (at most 2% of pixels differ, same size); ${count('close')} close (at most 10%, or only a pixel of offset or anti-aliasing), ${count('differs')} differ, ${count('error')} could not be compared. ${allSame.length} of ${comps.length} components match in every state.`,
    '',
    `Elements that upgraded (defined, with a shadow root): ${results.filter((r) => r.upgraded).length} of ${results.length}.`,
    '',
    axeRan ? `Accessibility (axe, per component page): ${violations.length ? `${violations.length} component page(s) with violations: ${violations.map((a) => `${a.component} (${a.violations.map((v) => v.id).join(', ')})`).join('; ')}` : 'no violations'}.` : 'Accessibility: not run (no axe-core in the Web Components Storybook).',
    '',
    '| Component | State | Upgraded | Pixels differ | Verdict |',
    '| --- | --- | --- | --- | --- |',
    ...results.filter((r) => r.verdict !== 'same').map((r) => `| ${r.component} | ${r.case} | ${r.upgraded ? 'yes' : 'no'} | ${r.diff !== undefined ? `${r.diff}%` : ''}${r.size ? ` (Drupal ${r.size.drupal.join('×')}, Storybook ${r.size.storybook.join('×')})` : ''} | ${r.verdict}${r.cause ? ` (${r.cause})` : ''}${r.error ? `: ${r.error}` : ''} |`),
    '',
  ].join('\n');
}
