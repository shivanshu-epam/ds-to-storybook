// A platform font no Storybook may ship (Apple's SF Pro): the check's browser draws a stand-in, so text in it cannot be
// measured here. Those differences are "not measured here" (status "unmeasured"), with the font named: neither a match
// nor an open difference in the generated code, and out of what was checked. A real difference beside them stays open.
import { describe, expect, it } from 'vitest';

import type { Difference } from '../src/check/compare.ts';
import { accuracy, accuracyMarkdown, fromDifference, visualFindings, type StyleRun } from '../src/check/findings.ts';
import type { CheckManifest } from '../src/check/manifest.ts';
import { platformFont } from '../src/generate/fonts.ts';

const at = { component: 'Card', set: 'Card', variant: 'Size=Small', nodeId: 'C:1', values: { Size: 'Small' } };
const textWidth = (font?: string): Difference => ({ dimension: 'layout', role: 'title', layer: 'Title', copy: 0, type: 'TEXT', property: 'height', expected: '52px (hug)', actual: '48px', ...(font ? { font } : {}) });
const stats = { layers: 4, layersMatching: 4, boxes: 10, boxesMatching: 9, values: 20, valuesMatching: 20, tokens: 0, tokensMatching: 0, flex: 0, flexMatching: 0 };
const manifest: CheckManifest = { note: '', fileKey: 'F', version: '1', components: [], notChecked: [] };
const run = (fontsMissing: string[], findings: StyleRun['findings']): StyleRun => ({ fileKey: 'F', version: '1', date: 'today', components: [{ name: 'Card', set: 'Card', variants: 2, measured: 2, fontsMissing, stats }], findings });

describe('a platform font the check cannot draw', () => {
  it('knows the fonts no Storybook may ship, and who makes them', () => {
    expect(platformFont('SF Pro Text')).toEqual({ maker: 'Apple', get: 'developer.apple.com/fonts' });
    expect(platformFont('"SF Pro Display"')?.maker).toBe('Apple');
    expect(platformFont('Segoe UI')?.maker).toBe('Microsoft');
    expect(platformFont('Inter')).toBeUndefined();
    expect(platformFont('IBM Plex Sans')).toBeUndefined();
  });

  it('leaves a size SF Pro Text explains unmeasured, with its cause; a loadable font stays open until it loads', () => {
    const sf = fromDifference(textWidth('SF Pro Text'), at);
    expect([sf.class, sf.status, sf.font]).toEqual(['setup', 'unmeasured', 'SF Pro Text']);
    expect(sf.reason).toMatch(/Not measured here: SF Pro Text is Apple's font, which no Storybook may ship/);
    expect(sf.reason).toMatch(/Not a difference in the generated code/);
    const lato = fromDifference(textWidth('Lato'), at);
    expect([lato.class, lato.status]).toEqual(['setup', 'open']);
    expect(lato.reason).toMatch(/Load the font/);
    // No font: the generated code's, as before.
    expect(fromDifference(textWidth(), at).class).toBe('generator');
  });

  it('does not let the font hide a real difference in the same variant\'s picture', () => {
    const pictures = { version: '1', results: [
      { component: 'Card', nodeId: 'C:1', name: 'Size=Small', verdict: 'differs', diff: 6, cause: 'other' },
      { component: 'Card', nodeId: 'C:2', name: 'Size=Large', verdict: 'differs', diff: 6, cause: 'other' },
    ] };
    // Size=Small also has a padding the generated code gets wrong; Size=Large only the font's text.
    const padding = fromDifference({ dimension: 'style', role: 'root', layer: '', copy: 0, type: 'FRAME', property: 'padding-left', expected: '16px', actual: '12px', figma: 16 }, at);
    const v = visualFindings(pictures, run(['SF Pro Text'], [padding]));
    const by = Object.fromEntries(v.findings.map((f) => [f.nodeId, `${f.class}/${f.status}`]));
    expect(by).toEqual({ 'C:1': 'generator/open', 'C:2': 'setup/unmeasured' });
    expect(v.findings.find((f) => f.nodeId === 'C:2')!.font).toBe('SF Pro Text');
  });

  it('counts it neither as matching nor as open, takes it out of what was checked, and names it in ACCURACY.md', () => {
    const a = accuracy({ manifest, style: run(['SF Pro Text'], [fromDifference(textWidth('SF Pro Text'), at)]), date: 'today' });
    expect(a.dimensions.layout).toMatchObject({ checked: 9, matching: 9, open: 0, unmeasured: 1 });
    expect(a.accurate).toBe(true);
    const md = accuracyMarkdown(a);
    expect(md).toMatch(/\*\*Accurate\*\*: every finding is fixed or explained\. 1 more is not measured here: text in SF Pro Text/);
    expect(md).toMatch(/## Not measured here \(1\)/);
    expect(md).toMatch(/\*\*SF Pro Text\*\* \(Apple's font\): 1 difference in 1 component/);
    expect(md).toMatch(/install SF Pro Text on this computer \(developer\.apple\.com\/fonts\)/);
    // A loadable font is still open: not accurate until it loads.
    const lato = accuracy({ manifest, style: run(['Lato'], [fromDifference(textWidth('Lato'), at)]), date: 'today' });
    expect(lato.dimensions.layout).toMatchObject({ checked: 10, open: 1, unmeasured: 0 });
    expect(lato.accurate).toBe(false);
  });
});
