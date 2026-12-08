import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';

import { storyId } from '../src/generate/index.ts';
import { classify, classifyPixels, compare, explained, mergeSummary, runVisual, verdict } from '../src/visual/visual.ts';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const png = (w: number, h: number, rgba: [number, number, number, number]) => {
  const p = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) p.data.set(rgba, i * 4);
  return PNG.sync.write(p);
};

describe('visual check', () => {
  it('builds Storybook story ids', () => {
    expect(storyId('Components/Radio/RadioControl', 'FigmaVariants')).toBe('components-radio-radiocontrol--figma-variants');
    expect(storyId('Components/Date Picker/DatePicker', 'FigmaVariants')).toBe('components-date-picker-datepicker--figma-variants');
  });

  it('treats transparent pixels as white, so backgrounds do not count as differences', () => {
    expect(compare(png(10, 10, [0, 0, 0, 0]), png(10, 10, [255, 255, 255, 255])).diff).toBe(0);
  });

  it('counts different pixels, including size differences', () => {
    expect(compare(png(10, 10, [255, 0, 0, 255]), png(10, 10, [0, 0, 255, 255])).diff).toBe(100);
    expect(compare(png(10, 10, [255, 0, 0, 255]), png(10, 5, [255, 0, 0, 255])).diff).toBe(50);
  });

  it('grades results', () => {
    const r = { component: 'X', nodeId: '1', name: 'n', figmaSize: [10, 10] as [number, number], codeSize: [10, 10] as [number, number] };
    expect(verdict({ ...r, diff: 1 })).toBe('match');
    expect(verdict({ ...r, diff: 5 })).toBe('check');
    expect(verdict({ ...r, diff: 1, codeSize: [12, 10] })).toBe('check');
    expect(verdict({ ...r, diff: 30 })).toBe('differs');
  });
  it('gives each difference a cause: colour, offset, edges only, size', () => {
    // A 40×40 render: white, with a filled square.
    const draw = (w: number, h: number, fill: (x: number, y: number) => [number, number, number]) => {
      const p = new PNG({ width: w, height: h });
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set([...fill(x, y), 255], (y * w + x) * 4);
      return PNG.sync.write(p);
    };
    const square = (c: [number, number, number], at = 10) => (x: number, y: number): [number, number, number] => (x >= at && x < at + 20 && y >= 10 && y < 30 ? c : [255, 255, 255]);
    expect(compare(draw(40, 40, square([0, 0, 200])), draw(40, 40, square([200, 0, 0]))).cause).toEqual({ cause: 'colour', detail: 'Figma #0000c8, Storybook #c80000' });
    expect(compare(draw(40, 40, square([0, 0, 200])), draw(40, 40, square([0, 0, 200], 12))).cause).toMatchObject({ cause: 'offset', detail: '-2 px across (device pixels)' });
    // Differences only along the square's edge (as text and borders rasterise): edges, not a shift.
    const sq = PNG.sync.read(draw(40, 40, square([0, 0, 0])));
    const mask = new PNG({ width: 40, height: 40 });
    for (let y = 10; y < 30; y++) mask.data.set([255, 0, 0, 255], (y * 40 + 10) * 4);
    expect(classifyPixels(sq, sq, mask, 20)).toEqual({ cause: 'anti-aliasing', detail: '100% of the differing pixels are on edges' });
    const r = { component: 'X', nodeId: '1', name: 'n', figmaSize: [10, 10] as [number, number], codeSize: [10, 10] as [number, number] };
    expect(classify({ ...r, diff: 5, codeSize: [14, 10] })).toEqual({ cause: 'size', detail: 'Figma 10×10, Storybook 14×10' });
    expect(classify({ ...r, diff: 1 })).toBeUndefined();
    expect(explained({ ...r, diff: 5, cause: 'offset' })).toBe(true);
    expect(explained({ ...r, diff: 5, cause: 'other' })).toBe(false);
    // Size and colour say what differs, not why: findings for a person, not explained.
    expect(explained({ ...r, diff: 5, cause: 'size' })).toBe(false);
    expect(explained({ ...r, diff: 5, cause: 'colour' })).toBe(false);
    expect(explained({ ...r, diff: 1 })).toBe(true);
  });

  it('keeps the other components when a run is limited to some (--only), for the same Figma version only', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'ds-vis-')), 'summary.json');
    const m = { fileKey: 'F', version: '1' };
    writeFileSync(file, JSON.stringify({ ...m, results: [{ component: 'A', diff: 1 }, { component: 'B', diff: 9 }] }));
    expect(mergeSummary(file, m, [{ component: 'B', diff: 2 }], ['B'])).toEqual([{ component: 'A', diff: 1 }, { component: 'B', diff: 2 }]);
    expect(mergeSummary(file, { ...m, version: '2' }, [{ component: 'B', diff: 2 }], ['B'])).toEqual([{ component: 'B', diff: 2 }]);
    expect(mergeSummary(file, m, [{ component: 'B', diff: 2 }])).toEqual([{ component: 'B', diff: 2 }]);
  });

  it('stops, instead of reporting every variant as different, when Figma has no render at all', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-visual-'));
    const variants = [{ nodeId: '1:2', name: 'A', width: 10, height: 10 }, { nodeId: '1:3', name: 'B', width: 10, height: 10 }];
    writeFileSync(join(dir, 'visual-manifest.json'), JSON.stringify({ fileKey: 'K', version: '1', components: [{ name: 'Tag', story: 'tag--variants', variants }], notCovered: [] }));
    const none = { images: async (_k: string, ids: string[]) => ({ images: Object.fromEntries(ids.map((id) => [id, null])) }), fetchBinary: async () => Buffer.alloc(0) };
    await expect(runVisual(none, { dir, url: 'http://localhost:1', outDir: join(dir, 'out'), log: () => {} })).rejects.toThrow(/no render of any of the 2 variants.*Include variant renders/);
  });
});
