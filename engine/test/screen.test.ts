import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { FigmaReader, FigmaRenderer } from '../src/figma/client.ts';
import { ExportReader } from '../src/figma/export.ts';
import type { FigmaNode } from '../src/figma/types.ts';
import { parseScreenLink, repeatedParts, screenExport, usedComponents } from '../src/fromscreen/screen.ts';
import type { ClaudeRunner } from '../src/ai/interpret.ts';

const bb = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const text = (id: string, characters: string): FigmaNode => ({ id, name: characters, type: 'TEXT', characters, fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } }], absoluteBoundingBox: bb(0, 0, 40, 16) });
const chip = (id: string, label: string, fill: { r: number; g: number; b: number }): FigmaNode => ({
  id, name: 'Frame 7', type: 'FRAME', layoutMode: 'HORIZONTAL', cornerRadius: 12, fills: [{ type: 'SOLID', color: { ...fill, a: 1 } }], absoluteBoundingBox: bb(0, 0, 80, 24), children: [text(`${id}t`, label)],
});
const BLUE = { r: 0.1, g: 0.3, b: 0.9 };
const GREY = { r: 0.9, g: 0.9, b: 0.9 };

const screen: FigmaNode = {
  id: '9:1', name: 'Checkout', type: 'FRAME', absoluteBoundingBox: bb(0, 0, 1200, 800), children: [
    { id: '9:2', name: 'Pay', type: 'INSTANCE', componentId: '1:1', absoluteBoundingBox: bb(0, 0, 100, 40), children: [{ id: 'I9:2;5:1', name: 'Icon', type: 'INSTANCE', componentId: '5:1' }] },
    { id: '9:3', name: 'Back', type: 'INSTANCE', componentId: '1:2', absoluteBoundingBox: bb(0, 0, 100, 40) },
    { id: '9:4', name: 'Lib', type: 'INSTANCE', componentId: '7:7', absoluteBoundingBox: bb(0, 0, 100, 40) },
    chip('9:10', 'New', BLUE), chip('9:11', 'Sale', BLUE), chip('9:12', 'Old', GREY),
    { id: '9:20', name: 'hidden', type: 'INSTANCE', componentId: '1:1', visible: false },
  ],
};
const meta = {
  components: { '1:1': { key: 'k1', name: 'Kind=Primary', componentSetId: '1:0' }, '1:2': { key: 'k2', name: 'Kind=Secondary', componentSetId: '1:0' }, '5:1': { key: 'k5', name: 'icon/arrow' }, '7:7': { key: 'k7', name: 'Remote', remote: true } },
  componentSets: { '1:0': { key: 's1', name: 'Button' } },
};
const buttonSet: FigmaNode = { id: '1:0', name: 'Button', type: 'COMPONENT_SET', children: [
  { id: '1:1', name: 'Kind=Primary', type: 'COMPONENT', absoluteBoundingBox: bb(0, 0, 100, 40), children: [{ id: '1:5', name: 'Icon', type: 'INSTANCE', componentId: '5:1' }] },
  { id: '1:2', name: 'Kind=Secondary', type: 'COMPONENT', absoluteBoundingBox: bb(0, 0, 100, 40) },
] };
const icon: FigmaNode = { id: '5:1', name: 'icon/arrow', type: 'COMPONENT', absoluteBoundingBox: bb(0, 0, 16, 16), children: [{ id: '5:2', name: 'v', type: 'VECTOR' }] };

function fakeReader(): FigmaReader & FigmaRenderer & { asked: string[][] } {
  const byId: Record<string, FigmaNode> = { '9:1': screen, '1:0': buttonSet, '5:1': icon };
  const asked: string[][] = [];
  return {
    asked,
    file: async () => { throw new Error('not used'); },
    fileWithIds: async () => { throw new Error('not used'); },
    nodes: async (_k, ids) => { asked.push(ids); return { name: 'Shop', lastModified: '', version: '1', nodes: Object.fromEntries(ids.map((id) => [id, byId[id] ? { document: byId[id]!, components: meta.components, componentSets: meta.componentSets, styles: {} } : null])) } as never; },
    localVariables: async () => { throw Object.assign(new Error('403'), { status: 403 }); },
    images: async (_k, ids) => ({ images: Object.fromEntries(ids.map((id) => [id, `u:${id}`])) }),
    fetchText: async () => '<svg/>',
    fetchBinary: async () => Buffer.from('png'),
  };
}

describe('from a Figma screen', () => {
  it('reads the file and the screen from a link', () => {
    expect(parseScreenLink('https://www.figma.com/design/AbC123/Shop?node-id=11283-214274&t=x')).toEqual({ fileKey: 'AbC123', nodeId: '11283:214274' });
    expect(parseScreenLink('https://www.figma.com/design/AbC123/branch/Br9/Shop?node-id=1-2')).toEqual({ fileKey: 'Br9', nodeId: '1:2' });
    expect(parseScreenLink('https://www.figma.com/design/AbC123/Shop')).toBeUndefined();
    expect(parseScreenLink('https://evil.test/design/AbC123/x?node-id=1-2')).toBeUndefined();
  });

  it('counts the component sets the screen uses; hidden layers and nested instances do not count', () => {
    const used = usedComponents(screen, meta);
    expect(used.map((u) => [u.name, u.uses, u.remote])).toEqual([['Button', 2, false], ['Remote', 1, true]]);
  });

  it('finds parts the screen repeats, with a variant per look', () => {
    const [part] = repeatedParts(screen);
    expect(part!.count).toBe(3);
    expect(part!.name).toBe('Badge');
    expect(part!.variants.map((v) => v.props.Variant).sort()).toEqual(['Primary', 'Secondary']);
  });

  it('writes an export with the used sets, what they use, and the new parts; library components are left out', async () => {
    const reader = fakeReader();
    const r = await screenExport({ fileKey: 'AbC123', nodeId: '9:1', reader, log: () => {}, exportedAt: '2026-12-10T00:00:00Z' });
    expect(reader.asked.flat()).not.toContain('7:7');
    const file = join(mkdtempSync(join(tmpdir(), 'screen-')), 'screen-export.zip');
    writeFileSync(file, r.zip);
    const ex = new ExportReader(file);
    const page = (await ex.file("AbC123", undefined)).document.children![0]!;
    expect(page.children!.map((c) => [c.name, c.type])).toEqual([['Button', 'COMPONENT_SET'], ['icon/arrow', 'COMPONENT'], ['Badge', 'COMPONENT_SET']]);
    const badge = page.children![2]!;
    expect(Object.keys(badge.componentPropertyDefinitions ?? {})).toEqual(['Variant', 'Label#1']);
    expect(ex.manifest.screen).toMatchObject({ name: 'Checkout', newParts: ['Badge'], used: [{ name: 'Button', uses: 2, remote: false }, { name: 'Remote', uses: 1, remote: true }] });
    expect(ex.manifest.renders.svg).toContain('5:1');
    expect(ex.manifest.renders.png.ids.length).toBeGreaterThanOrEqual(4);
  });

  it('Claude decides which parts to keep and names them (capped); a failed call keeps the guesses', async () => {
    let args: string[] = [];
    const runner: ClaudeRunner = async (a) => { args = a; return { code: 0, stderr: '', stdout: JSON.stringify({ total_cost_usd: 0.03, structured_output: { parts: [{ key: 'p1', keep: true, name: 'Promo tag', description: 'Marks offers.' }] } }) }; };
    const r = await screenExport({ fileKey: 'AbC123', nodeId: '9:1', reader: fakeReader(), log: () => {}, ai: { runner, cwd: '.', budget: 0.25 } });
    expect(args).toContain('--max-budget-usd');
    expect(args[args.indexOf('--max-budget-usd') + 1]).toBe('0.25');
    expect(r.kept).toEqual(['Promo tag']);
    expect(r.cost).toBe(0.03);
    const failed = await screenExport({ fileKey: 'AbC123', nodeId: '9:1', reader: fakeReader(), log: () => {}, ai: { runner: async () => ({ code: 1, stdout: '', stderr: 'not logged in' }), cwd: '.', budget: 0.25 } });
    expect(failed.kept).toEqual(['Badge']);
  });

  it('says so when the link points at nothing', async () => {
    await expect(screenExport({ fileKey: 'AbC123', nodeId: '404:1', reader: fakeReader(), log: () => {} })).rejects.toThrow(/no layer 404:1/);
  });
});
