import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { ExportReader } from '../src/figma/export.ts';
import { type FpNode, fingerprintFile, type VariablesMeta } from '../src/studio/fingerprint.ts';

type Posted = { type: string; name?: string; text?: string; bytes?: Uint8Array; message?: string; summary?: Record<string, number>; [k: string]: unknown };
interface FakeOptions { padding?: number; moveX?: number; propName?: string; background?: Record<string, number>; storage?: Record<string, string>; shared?: Record<string, string> }
interface Plugin {
  posted: Posted[]; notes: string[]; viewed: string[][]; send: (m: unknown) => Promise<void>;
  figma: { currentPage: { id: string; selection: { id: string }[] } };
  state: () => { storage: Record<string, string>; shared: Record<string, string> };
}
const CODE = new URL('../../plugin/code.js', import.meta.url);
const fixture = async () => (await import('./fixtures/fake-figma.mjs' as string)) as { runPlugin: (code: URL, o?: FakeOptions) => Promise<Posted[]>; loadPlugin: (code: URL, o?: FakeOptions) => Promise<Plugin> };

/** Runs the Figma plugin (plugin/code.js) against a fake Figma file (test/fixtures/fake-figma.mjs). */
async function runPlugin(): Promise<Posted[]> {
  return (await fixture()).runPlugin(CODE);
}
const loadPlugin = async (o: FakeOptions = {}) => (await fixture()).loadPlugin(CODE, o);
const last = (p: Plugin, type: string) => p.posted.filter((m) => m.type === type).at(-1) as Posted & Record<string, any>;
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T; // objects from the plugin's realm, compared as data
async function scan(o: FakeOptions = {}) {
  const p = await loadPlugin(o);
  await p.send({ type: 'scan' });
  return plain(last(p, 'scan-result')) as unknown as { pages: string[]; sets: { id: string; name: string; page: string; type: string; fp: { hash: string; parts: Record<string, string> } }[]; collections: { id: string; name: string; fp: { hash: string; parts: Record<string, string> } }[]; warnings: number };
}
const exported = (posted: Posted[]) => ({
  manifest: JSON.parse(posted.find((m) => m.name === 'export.json')!.text!) as Record<string, any>,
  pages: posted.filter((m) => /^pages\/\d+\.json$/.test(m.name ?? '')).map((m) => JSON.parse(m.text!) as FpNode),
});

function zip(entries: { name: string; data: Buffer }[]): Buffer {
  const parts: Buffer[] = []; const central: Buffer[] = []; let offset = 0;
  for (const e of entries) {
    const d = deflateRawSync(e.data); const n = Buffer.from(e.name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(e.data), 14); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(e.data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(h, n, d); central.push(c, n); offset += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(central); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

describe('Figma plugin export (plugin/code.js)', () => {
  it('finishes when a component set is broken in Figma, and lists what it skipped', async () => {
    const posted = await runPlugin();
    expect(posted.find((m) => m.type === 'error')).toBeUndefined();
    const manifest = JSON.parse(posted.find((m) => m.name === 'export.json')!.text!) as { warnings: { name: string; what: string; error: string }[] };
    expect(manifest.warnings).toEqual([expect.objectContaining({ name: 'broken', what: 'componentProperties', error: expect.stringMatching(/existing errors/) })]);
  });

  it('keeps what ds-sync reads inside components, and instances elsewhere without their contents', async () => {
    const posted = await runPlugin();
    const page = (n: number) => JSON.parse(posted.find((m) => m.name === `pages/${n}.json`)!.text!);
    const v = page(0).children[0].children[0];
    expect(v).toMatchObject({ layoutMode: 'HORIZONTAL', paddingLeft: 16, fills: [{ type: 'SOLID', color: { r: 0.06, g: 0.38, b: 1, a: 1 } }] });
    expect(v.children[0]).toMatchObject({ type: 'INSTANCE', componentId: '9:1', children: [{ type: 'VECTOR' }] });
    expect(v.children[1].style).toMatchObject({ fontFamily: 'IBM Plex Sans', fontWeight: 400, fontSize: 14, lineHeightPx: 18, letterSpacing: 0.14 });
    expect(page(1).children[0]).toMatchObject({ type: 'INSTANCE', componentId: '2:1', componentProperties: { Size: { type: 'VARIANT', value: 'Small' } } });
    expect(page(1).children[0].children).toBeUndefined();
  });

  it('writes an export ds-sync reads: pages, components, styles, variables and renders', async () => {
    const posted = await runPlugin();
    const file = join(mkdtempSync(join(tmpdir(), 'ds-plugin-')), 'figma-export.zip');
    writeFileSync(file, zip(posted.filter((m) => m.type === 'entry').map((m) => ({ name: m.name!, data: m.text !== undefined ? Buffer.from(m.text) : Buffer.from(m.bytes!) }))));
    const r = new ExportReader(file);
    expect(r.manifest.fileKey).toBe('CARBONKEY');
    expect((await r.file('K', 1)).document.children!.map((p) => p.name)).toEqual(['Button', 'Docs']);
    expect((await r.nodes('K', ['2:0'])).nodes['2:0']!.document.componentPropertyDefinitions).toHaveProperty('Size');
    expect(Object.values(r.seenStyles()).map((s) => s.name)).toEqual(['Brand/Blue', 'Body/Regular']);
    expect(Object.keys((await r.localVariables()).meta.variables)).toEqual(['V:1']);
    expect((await r.images('K', ['9:1'], 'svg')).images['9:1']).toBe('export:svg/9-1.svg');
  });
});

describe('Figma plugin review (plugin/code.js): scan, pairing, the @2 export', () => {
  it('starts with the file, its pages, the person, and no pairing', async () => {
    const p = await loadPlugin();
    expect(plain(last(p, 'ready'))).toMatchObject({ fileName: 'Carbon test', fileKey: 'CARBONKEY', user: 'Dana Designer', pages: [{ id: '1:0', name: 'Button' }, { id: '6:0', name: 'Docs' }], binding: null, token: null, reviewKey: 'file:CARBONKEY', review: {}, baseline: null });
  });

  it('scans what a designer reviews, with the fingerprints the app computes from an export of the same file', async () => {
    const p = await loadPlugin();
    await p.send({ type: 'scan' });
    const r = plain(last(p, 'scan-result'));
    expect(p.posted.filter((m) => m.type === 'scan-progress').map((m) => m.text)).toEqual(['Page 1 of 2 (Button)', 'Page 2 of 2 (Docs)', 'Reading variables']);
    // The set, not its variants, the icon, or the instances on the doc page.
    expect(r.sets.map((s: { id: string; name: string; page: string; type: string }) => [s.id, s.name, s.page, s.type])).toEqual([['2:0', 'Button', 'Button', 'COMPONENT_SET']]);
    expect(r.collections.map((c: { id: string; name: string }) => [c.id, c.name])).toEqual([['C:1', 'Theme']]);
    await p.send({ type: 'export', options: { renders: false } });
    const { manifest, pages } = exported(p.posted);
    const fp = fingerprintFile(pages, manifest.variables.meta as VariablesMeta);
    expect(r.sets[0].fp).toEqual(fp.sets['2:0']!.fp);
    expect(r.collections[0].fp).toEqual(fp.collections['C:1']!.fp);
  });

  it('a move on the canvas is no change; padding changes the look, a renamed property the API, a value the variables', async () => {
    const [base, moved, padded, renamed, recoloured] = await Promise.all([scan(), scan({ moveX: 300 }), scan({ padding: 24 }), scan({ propName: 'Scale' }), scan({ background: { r: 0, g: 0, b: 0, a: 1 } })]);
    const set = (r: typeof base) => r.sets[0]!.fp;
    expect(set(moved)).toEqual(set(base));
    const diff = (a: typeof base, b: typeof base) => Object.keys(set(a).parts).filter((k) => set(a).parts[k] !== set(b).parts[k]);
    expect(diff(base, padded)).toEqual(['look']);
    expect(diff(base, renamed)).toEqual(['api', 'variants']);
    expect(set(recoloured)).toEqual(set(base));
    expect(recoloured.collections[0]!.fp.parts.head).toBe(base.collections[0]!.fp.parts.head);
    expect(recoloured.collections[0]!.fp.parts.values).not.toBe(base.collections[0]!.fp.parts.values);
  });

  it('stops a scan when asked', async () => {
    const p = await loadPlugin();
    const running = p.send({ type: 'scan' });
    await p.send({ type: 'cancel' });
    await running;
    expect(last(p, 'scan-result')).toBeUndefined();
    expect(plain(last(p, 'error'))).toMatchObject({ message: 'Scan cancelled.', during: 'scan' });
  });

  it('pairs: the project goes in the file (for teammates), the token stays on this computer', async () => {
    const p = await loadPlugin();
    await p.send({ type: 'pair', binding: { projectId: 'p1', projectName: 'Acme' }, token: 'secret-1' });
    expect(plain(last(p, 'ready'))).toMatchObject({ binding: { projectId: 'p1', projectName: 'Acme' }, token: 'secret-1', reviewKey: 'p1' });
    const { storage, shared } = p.state();
    expect(JSON.parse(shared['dssync:binding']!)).toMatchObject({ projectId: 'p1', projectName: 'Acme' });
    expect(JSON.stringify(shared)).not.toContain('secret-1');
    expect(JSON.parse(storage.tokens!)).toEqual({ p1: 'secret-1' });
    // A teammate opens the same file on another computer: paired project, no token.
    expect(plain(last(await loadPlugin({ shared }), 'ready'))).toMatchObject({ binding: { projectId: 'p1' }, token: null });
    // Unpair: the file forgets the project, this computer the token.
    const again = await loadPlugin({ shared, storage });
    expect(last(again, 'ready').token).toBe('secret-1');
    await again.send({ type: 'unpair' });
    expect(plain(last(again, 'ready'))).toMatchObject({ binding: null, token: null });
    expect(JSON.parse(again.state().storage.tokens!)).toEqual({});
  });

  it('keeps the last sync in the file in chunks under Figma\'s 100 kB limit, and reads it back', async () => {
    const p = await loadPlugin();
    const sets = Object.fromEntries(Array.from({ length: 2500 }, (_, i) => [`${i}:0`, { name: `Component ${i}`, page: 'Components', type: 'COMPONENT_SET', hash: 'a'.repeat(14), parts: { api: 'b'.repeat(14), variants: 'c'.repeat(14), look: 'd'.repeat(14), content: 'e'.repeat(14), docs: 'f'.repeat(14) } }]));
    const baseline = { version: 'v1', syncedAt: '2026-12-07T10:00:00Z', sets, collections: {} };
    await p.send({ type: 'cache-baseline', baseline });
    const { shared } = p.state();
    expect(Number(shared['dssync:baseline.count'])).toBeGreaterThan(2);
    expect(last(await loadPlugin({ shared }), 'ready').baseline).toEqual(baseline);
    // A smaller one later clears the chunks it no longer needs.
    const p2 = await loadPlugin({ shared });
    await p2.send({ type: 'cache-baseline', baseline: { version: 'v2', sets: {}, collections: {} } });
    const after = p2.state().shared;
    expect(after['dssync:baseline.count']).toBe('1');
    expect(after['dssync:baseline.1']).toBe('');
    expect(plain(last(await loadPlugin({ shared: after }), 'ready').baseline)).toEqual({ version: 'v2', sets: {}, collections: {} });
  });

  it('keeps a review on this computer until it is sent', async () => {
    const p = await loadPlugin();
    const review = { '2:0': { status: 'approved', fingerprint: 'abc', by: 'Dana Designer', at: '2026-12-07T10:00:00Z' } };
    await p.send({ type: 'save-review', key: 'file:CARBONKEY', review });
    expect(plain(last(await loadPlugin({ storage: p.state().storage }), 'ready').review)).toEqual(review);
  });

  it('sends a review as an @2 export with the pairing and the decisions, which the engine reads', async () => {
    const p = await loadPlugin();
    await p.send({ type: 'pair', binding: { projectId: 'p1', projectName: 'Acme' }, token: 't' });
    const items = [{ set: '2:0', name: 'Button', status: 'approved', fingerprint: 'abc', by: 'Dana Designer', at: '2026-12-07T10:00:00Z' }];
    await p.send({ type: 'export', options: { renders: false, review: { baseline: { version: 'v1' }, items }, purpose: 'send' } });
    expect(last(p, 'done').purpose).toBe('send');
    const { manifest } = exported(p.posted);
    expect(manifest).toMatchObject({ format: 'ds-sync/figma-export@2', binding: { projectId: 'p1' }, scope: 'full', baseline: { version: 'v1' }, changeSet: { items } });
    const file = join(mkdtempSync(join(tmpdir(), 'ds-plugin-')), 'figma-export.zip');
    writeFileSync(file, zip(p.posted.filter((m) => m.type === 'entry').map((m) => ({ name: m.name!, data: m.text !== undefined ? Buffer.from(m.text) : Buffer.from(m.bytes!) }))));
    const r = new ExportReader(file);
    expect(r.manifest.changeSet!.items).toEqual(items);
    expect((await r.nodes('K', ['2:0'])).nodes['2:0']).toBeDefined();
  });

  it('shows a component on the canvas, and says so when it is gone', async () => {
    const p = await loadPlugin();
    await p.send({ type: 'select', id: '2:0' });
    expect(p.figma.currentPage.id).toBe('1:0');
    expect(p.figma.currentPage.selection.map((n) => n.id)).toEqual(['2:0']);
    expect(p.viewed).toEqual([['2:0']]);
    await p.send({ type: 'select', id: '99:0' });
    expect(p.notes.at(-1)).toMatch(/no longer in the file/);
  });
});
