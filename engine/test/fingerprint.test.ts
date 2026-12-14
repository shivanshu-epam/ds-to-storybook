import { readFileSync } from 'node:fs';
import vm from 'node:vm';

import { describe, expect, it } from 'vitest';

import * as ts from '../src/studio/fingerprint.ts';
import { design, type DesignOptions } from './fixtures/design-export.ts';

/** The plugin's copy of the algorithm: the code between the <fingerprint> markers in plugin/code.js, run on its own. */
function pluginTwin(): Pick<typeof ts, 'fpHash' | 'fpCanon' | 'fingerprintSet' | 'fingerprintCollection' | 'iconLike' | 'FP_VERSION' | 'summarizeSet' | 'diffSummary'> {
  const code = readFileSync(new URL('../../plugin/code.js', import.meta.url), 'utf8');
  const m = /\/\/ <fingerprint>[^\n]*\n([\s\S]*?)\/\/ <\/fingerprint>/.exec(code);
  if (!m) throw new Error('plugin/code.js: the <fingerprint> markers are missing');
  return vm.runInNewContext(`${m[1]}\n({ fpHash, fpCanon, fingerprintSet, fingerprintCollection, iconLike, FP_VERSION, summarizeSet, diffSummary })`, {}) as ReturnType<typeof pluginTwin>;
}
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const sets = (o: DesignOptions = {}) => {
  const { manifest, pages } = design(o);
  return { file: ts.fingerprintFile(pages as ts.FpNode[], manifest.variables!.meta as unknown as ts.VariablesMeta), pages: pages as ts.FpNode[], meta: manifest.variables!.meta as unknown as ts.VariablesMeta };
};

describe('fingerprints: the plugin and the app agree', () => {
  it('a set\'s readable values are the same in both, and a change shows as before → now', () => {
    const twin = pluginTwin();
    const before = ts.reviewable(sets().pages[0]!);
    const after = ts.reviewable(sets({ buttonLarge: true }).pages[0]!);
    for (const n of [...before, ...after]) expect(plain(twin.summarizeSet(n))).toEqual(ts.summarizeSet(n));
    const b = ts.summarizeSet(before[0]!);
    expect(Object.keys(b).some((k) => / › .*: font$/.test(k) || /: fill$/.test(k))).toBe(true);
    const d = ts.diffSummary(b, ts.summarizeSet(after[0]!));
    expect(d.length).toBeGreaterThan(0);
    expect(plain(twin.diffSummary(b, ts.summarizeSet(after[0]!)))).toEqual(d);
    expect(ts.diffSummary(b, b)).toEqual([]);
  });

  const twin = pluginTwin();

  it('hashes and canonical JSON are the same in both', () => {
    expect(twin.FP_VERSION).toBe(ts.FP_VERSION);
    for (const s of ['', 'a', 'Button', 'Größe ✓ 🎨', 'x'.repeat(10_000)]) expect(twin.fpHash(s)).toBe(ts.fpHash(s));
    for (const v of [null, undefined, 0, -1.5, 'a"b', [1, undefined, { b: 2, a: [null] }], { z: 1, a: undefined, m: { y: [], x: {} } }]) expect(twin.fpCanon(v)).toBe(ts.fpCanon(v));
    expect(ts.fpCanon({ b: 1, a: 2 })).toBe(ts.fpCanon({ a: 2, b: 1 }));
  });

  it('component sets and variable collections fingerprint the same in both', () => {
    const { pages, meta } = sets({ chip: true, buttonLarge: true });
    const nodes = ts.reviewable(pages[0]!);
    expect(nodes.map((n) => n.name)).toEqual(['Button', 'Badge', 'Chip']);
    for (const n of nodes) expect(plain(twin.fingerprintSet(n))).toEqual(ts.fingerprintSet(n));
    expect(plain(twin.fingerprintCollection(meta, 'C:1'))).toEqual(ts.fingerprintCollection(meta, 'C:1'));
    for (const n of [{ id: '1', name: 'icons/add', type: 'COMPONENT' }, { id: '2', name: 'Chip', type: 'COMPONENT', absoluteBoundingBox: { x: 0, y: 0, width: 24, height: 24 } }, { id: '3', name: 'Card', type: 'COMPONENT', absoluteBoundingBox: { x: 0, y: 0, width: 320, height: 200 } }] as ts.FpNode[]) {
      expect(twin.iconLike(n)).toBe(ts.iconLike(n));
    }
  });
});

describe('fingerprints: what counts as a change', () => {
  const base = sets();

  it('moving a set on the canvas changes nothing', () => {
    expect(sets({ moveButton: 500 }).file.sets['10:0']!.fp).toEqual(base.file.sets['10:0']!.fp);
  });

  it('padding changes the look only; a new variant changes variants, API, look and its text', () => {
    expect(ts.changedParts(base.file.sets['10:0']!.fp, sets({ buttonPadding: 24 }).file.sets['10:0']!.fp)).toEqual(['styles']);
    expect(ts.changedParts(base.file.sets['10:0']!.fp, sets({ buttonLarge: true }).file.sets['10:0']!.fp)).toEqual(['api', 'variants', 'styles', 'content']);
    expect(ts.changedParts(base.file.sets['20:0']!.fp, sets({ buttonPadding: 24 }).file.sets['20:0']!.fp)).toEqual([]);
  });

  it('renaming a property changes the API; a new or removed set is added or removed', () => {
    const { pages } = design();
    const button = structuredClone(pages[0]!.children![0]!) as ts.FpNode & { componentPropertyDefinitions: Record<string, unknown> };
    const { State, ...rest } = button.componentPropertyDefinitions;
    button.componentPropertyDefinitions = { ...rest, Status: State };
    expect(ts.changedParts(ts.fingerprintSet(pages[0]!.children![0] as ts.FpNode), ts.fingerprintSet(button))).toEqual(['api']);
    expect(ts.changedParts(undefined, base.file.sets['10:0']!.fp)).toEqual(['added']);
    expect(ts.changedParts(base.file.sets['10:0']!.fp, undefined)).toEqual(['removed']);
  });

  it('a variable value changes the collection\'s values, not its modes', () => {
    const a = base.file.collections['C:1']!.fp;
    const b = sets({ primary: { r: 1, g: 0, b: 0 } }).file.collections['C:1']!.fp;
    expect(b.parts.head).toBe(a.parts.head);
    expect(b.parts.values).not.toBe(a.parts.values);
  });
});
