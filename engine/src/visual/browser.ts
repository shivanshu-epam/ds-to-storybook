/**
 * The browser the checks use: Chromium from the generated project's own Playwright install, and a component's
 * "Figma Variants" story opened on a plain white page with transitions and animations off.
 */
import { createRequire } from 'node:module';
import { join } from 'node:path';

// Playwright's types are not a dependency of the engine: the browser is the generated project's.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Page = any;
export type Browser = any;

export function chromiumOf(dir: string): { launch: (o?: object) => Promise<Browser> } {
  try {
    return (createRequire(join(dir, 'package.json'))('playwright') as { chromium: { launch: (o?: object) => Promise<Browser> } }).chromium;
  } catch {
    throw new Error(`Playwright is not installed in ${dir}. Run "npm install" there first.`);
  }
}

export const STILL_PAGE = 'html, body { overflow-x: clip !important; } html, body, #storybook-root { background: #ffffff !important; } *, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }';

/** Opens a component's Figma Variants story. False when the story does not render its variants (regenerated since
 * Storybook started); throws when Storybook cannot be reached. */
export async function openVariants(page: Page, url: string, story: string, dir: string): Promise<boolean> {
  const storyUrl = `${url.replace(/\/$/, '')}/iframe.html?id=${story}&viewMode=story`;
  // A large Storybook's first story compiles every dependency in the dev server (Carbon: well over the browser's 30s
  // on a cold start), so a slow first load is waited for; only a Storybook that does not answer asks to be started.
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(storyUrl, { waitUntil: 'networkidle', timeout: attempt ? 240_000 : 90_000 });
      break;
    } catch (e) {
      const why = String((e as Error)?.message ?? e).split('\n')[0]!;
      if (!/timeout/i.test(why) || attempt >= 1) {
        throw new Error(/timeout/i.test(why)
          ? `Storybook at ${url} answers, but ${story} did not finish loading in 5 minutes. Open it once in a browser, then check again.`
          : `Cannot open ${storyUrl}. Start the Storybook first (npm run storybook in ${dir}) or pass --url.`);
      }
    }
  }
  try {
    // "attached", not "visible": a divider or a line is a Figma frame with no height, and still a rendered variant.
    await page.waitForSelector('[data-figma-variant]', { state: 'attached', timeout: 15000 });
  } catch {
    return false;
  }
  await page.evaluate('document.fonts.ready');
  // A browser downloads a font only for text it draws: when every text in a family is hidden (a layer Figma keeps
  // hidden), the family never loads and would read as missing. Load each family the variants name, then measure.
  await page.evaluate(`(async () => {
    const fams = new Set();
    for (const el of document.querySelectorAll('[data-figma-variant], [data-figma-variant] *'))
      for (const f of getComputedStyle(el).fontFamily.split(',')) { const n = f.trim().replace(/^["']|["']$/g, ''); if (n) fams.add(n); }
    await Promise.all([...fams].map((f) => document.fonts.load('16px "' + f + '"').catch(() => [])));
    await document.fonts.ready;
  })()`);
  await page.addStyleTag({ content: STILL_PAGE });
  return true;
}
