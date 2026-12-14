import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { ExportReader, EXPORT_FORMAT_2, readZip } from '../src/figma/export.ts';
import { buildConfig } from '../src/init.ts';
import { analyse, compose, decide, finishApply, ingest, loadExport, fingerprintsOf, prepareApply, readBaseline, recoverApplying, type ProjectRef } from '../src/studio/changesets.ts';
import { Store } from '../src/studio/store.ts';
import { designZip, type DesignOptions } from './fixtures/design-export.ts';

const stores: Store[] = [];
afterEach(() => { while (stores.length) stores.pop()!.close(); });

async function project(initial: DesignOptions = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ds-cs-'));
  writeFileSync(join(dir, 'ds-sync.config.json'), JSON.stringify(buildConfig({ fileKey: 'DESIGNKEY', fileName: 'Acme', targets: ['react'], dir: 'storybook', exportPath: 'figma-export.zip' })));
  writeFileSync(join(dir, 'figma-export.zip'), designZip(initial));
  const store = await Store.open(':memory:');
  stores.push(store);
  const row = store.addProject(dir, 'Acme');
  const p: ProjectRef = { id: row.id, dir };
  const upload = (o: DesignOptions, extra = {}) => { const f = join(mkdtempSync(join(tmpdir(), 'ds-up-')), 'e.zip'); writeFileSync(f, designZip(o, extra)); return f; };
  return { dir, store, p, upload };
}

const EDITED: DesignOptions = { buttonPadding: 24, buttonLarge: true, badgeFill: [1, 0.9, 0.8], chip: true, primary: { r: 0.4, g: 0.3, b: 0.9 } };
const log = () => {};

describe('change sets: what changed since the last sync', () => {
  it('takes the export the code came from as the first baseline, and lists one item per component and collection', async () => {
    const { store, p, upload, dir } = await project();
    const { changeSet } = ingest(store, p, upload(EDITED), 'app', 'Dana');
    expect(readBaseline(p)).toMatchObject({ adopted: true, fileName: 'Acme Design' });
    expect(existsSync(join(dir, '.ds-sync', 'baseline', 'export.zip'))).toBe(true);
    const items = await analyse(store, p, changeSet.id, log);
    const by = Object.fromEntries(items.map((i) => [i.name, i]));
    expect(Object.keys(by).sort()).toEqual(['Badge', 'Brand', 'Button', 'Chip']);
    expect(by.Button!.kinds).toEqual(expect.arrayContaining(['api', 'variants']));
    expect(by.Button!.lines.join(' ')).toMatch(/Large/);
    expect(by.Badge!.kinds).toEqual(['styles']);
    expect(by.Chip!.kinds).toEqual(['added']);
    expect(by.Brand).toMatchObject({ kind: 'collection', kinds: ['tokens'], lines: ['"color/primary": value changed.'] });
    expect(items.every((i) => i.status === 'pending')).toBe(true);
    expect(store.changeSetById(changeSet.id)!.status).toBe('open');
  });

  it('sees nothing when a set only moved on the canvas', async () => {
    const { store, p, upload } = await project();
    const { changeSet } = ingest(store, p, upload({ moveButton: 500 }), 'app', null);
    expect(await analyse(store, p, changeSet.id, log)).toEqual([]);
    expect(store.changeSetById(changeSet.id)!.note).toMatch(/Nothing changed/);
  });

  it('keeps a designer\'s approval from the plugin only where the set arrived as reviewed', async () => {
    const { store, p, upload } = await project();
    const next = loadExport(upload(EDITED));
    const fp = fingerprintsOf(next);
    const review = { items: [
      { set: '10:0', status: 'approved' as const, fingerprint: fp.sets['10:0']!.fp.hash, by: 'Dana (designer)' },
      { set: '20:0', status: 'approved' as const, fingerprint: 'an-older-fingerprint', by: 'Dana (designer)' },
      { set: 'collection:C:1', status: 'rejected' as const, fingerprint: fp.collections['C:1']!.fp.hash, by: 'Dana (designer)', note: 'Not this purple' },
    ] };
    const { changeSet } = ingest(store, p, upload(EDITED, { format: EXPORT_FORMAT_2, changeSet: review }), 'plugin', 'Dana (designer)');
    const items = Object.fromEntries((await analyse(store, p, changeSet.id, log)).map((i) => [i.name, i]));
    expect(items.Button).toMatchObject({ status: 'approved', decidedBy: 'Dana (designer)', source: 'plugin' });
    expect(items.Badge).toMatchObject({ status: 'pending', note: expect.stringMatching(/after the designer reviewed/) });
    expect(items.Brand).toMatchObject({ status: 'rejected', note: 'Not this purple' });
    expect(items.Chip!.status).toBe('pending');
  });
});

describe('change sets: applying only what was approved', () => {
  async function decided() {
    const t = await project();
    const { changeSet } = ingest(t.store, t.p, t.upload(EDITED), 'app', 'Dana');
    const items = Object.fromEntries((await analyse(t.store, t.p, changeSet.id, log)).map((i) => [i.name, i]));
    decide(t.store, t.p, changeSet.id, [items.Button!.id, items.Brand!.id], 'approved', 'Dana');
    decide(t.store, t.p, changeSet.id, [items.Badge!.id], 'rejected', 'Dana', 'Wrong orange');
    return { ...t, changeSet, items };
  }

  it('composes the new export with every item that is not approved put back as synced before', async () => {
    const { store, p, changeSet, dir } = await decided();
    const out = join(dir, 'composed.zip');
    const c = compose(store, p, changeSet.id, out);
    expect(c.reverted.sort()).toEqual(['20:0', '30:0']);
    const r = new ExportReader(out);
    expect(r.manifest.format).toBe('ds-sync/figma-export@1');
    const doc = (await r.fileWithIds()).document.children![0]!;
    const button = doc.children!.find((n) => n.id === '10:0')!;
    expect(button.children!.map((v) => v.name)).toContain('Size=Large, State=Default'); // approved: new
    expect(button.children![0]!.paddingLeft).toBe(24);
    const badge = doc.children!.find((n) => n.id === '20:0')!;
    expect(badge.children![0]!.fills![0]!.color).toMatchObject({ r: 0.9, g: 0.95, b: 1 }); // rejected: as before
    expect(doc.children!.some((n) => n.id === '30:0')).toBe(false); // pending and new: left out
    expect(Object.keys(r.manifest.componentSets).sort()).toEqual(['10:0', '20:0']);
    const files = readZip(readFileSync(out));
    expect(files.get('png/20-1@2x.png')!.toString()).toBe('png 20:1 pad=16 badge='); // the baseline's render
    expect(files.has('png/30-1@2x.png')).toBe(false);
    expect(files.get('png/10-3@2x.png')).toBeDefined();
    expect(r.manifest.renders.png.ids).not.toContain('30:1');
    expect((await r.localVariables()).meta.variables['V:1']!.valuesByMode.m1).toMatchObject({ r: 0.4 }); // approved
  });

  it('moves the baseline forward after a successful apply; the rest is still waiting next time', async () => {
    const { store, p, changeSet, upload, dir } = await decided();
    prepareApply(store, p, changeSet.id, log);
    expect(new ExportReader(join(dir, 'figma-export.zip')).manifest).toHaveProperty('composed');
    finishApply(store, p, changeSet.id, true, 'Dana');
    expect(store.changeSetById(changeSet.id)!.status).toBe('applied');
    expect(store.items(changeSet.id).map((i) => [i.name, i.status]).sort()).toEqual([['Badge', 'rejected'], ['Brand', 'applied'], ['Button', 'applied'], ['Chip', 'pending']]);
    expect(readBaseline(p)).toMatchObject({ changeSet: changeSet.id });
    // The same Figma file again: Button and Brand are synced; Badge and Chip still differ.
    const again = ingest(store, p, upload(EDITED), 'app', null).changeSet;
    const items = await analyse(store, p, again.id, log);
    expect(items.map((i) => i.name).sort()).toEqual(['Badge', 'Chip']);
    expect(items.find((i) => i.name === 'Badge')!.status).toBe('pending'); // the old decision was on an applied set
  });

  it('puts the previous export back when apply fails, and keeps the change set open', async () => {
    const { store, p, changeSet, dir } = await decided();
    const before = readFileSync(join(dir, 'figma-export.zip'));
    prepareApply(store, p, changeSet.id, log);
    finishApply(store, p, changeSet.id, false, 'Dana', 'exit code 1');
    expect(readFileSync(join(dir, 'figma-export.zip')).equals(before)).toBe(true);
    expect(store.changeSetById(changeSet.id)).toMatchObject({ status: 'open', note: expect.stringMatching(/exit code 1/) });
    expect(readBaseline(p)!.adopted).toBe(true);
  });

  it('never leaves a change set "applying": a cut-off apply is finished at start, as applied or reopened', async () => {
    // Cut off after the composed export was put in place (the job ran, recording the result did not): applied.
    const a = await decided();
    prepareApply(a.store, a.p, a.changeSet.id, log);
    expect(a.store.changeSetById(a.changeSet.id)!.status).toBe('applying');
    expect(recoverApplying(a.store, a.p)).toBe(1);
    expect(a.store.changeSetById(a.changeSet.id)!.status).toBe('applied');
    expect(readBaseline(a.p)).toMatchObject({ changeSet: a.changeSet.id });
    // Cut off before: the export is the old one again and the change set is open, with the reason.
    const b = await decided();
    const before = readFileSync(join(b.dir, 'figma-export.zip'));
    prepareApply(b.store, b.p, b.changeSet.id, log);
    writeFileSync(join(b.dir, 'figma-export.zip'), before);
    expect(recoverApplying(b.store, b.p)).toBe(1);
    expect(b.store.changeSetById(b.changeSet.id)).toMatchObject({ status: 'open', note: expect.stringMatching(/cut off/) });
    expect(recoverApplying(b.store, b.p)).toBe(0);
  });

  it('reopens the change set when recording a successful apply fails, instead of leaving it applying', async () => {
    const { store, p, changeSet, dir } = await decided();
    const before = readFileSync(join(dir, 'figma-export.zip'));
    prepareApply(store, p, changeSet.id, log);
    writeFileSync(join(dir, '.ds-sync', 'exports', `apply-${changeSet.id}.zip`), 'not a zip');
    finishApply(store, p, changeSet.id, true, 'Dana');
    expect(store.changeSetById(changeSet.id)).toMatchObject({ status: 'open', note: expect.stringMatching(/Apply failed/) });
    expect(readFileSync(join(dir, 'figma-export.zip')).equals(before)).toBe(true);
  });

  it('refuses decisions on a change set that is no longer open, and an apply with nothing approved', async () => {
    const { store, p, upload } = await project();
    const { changeSet } = ingest(store, p, upload(EDITED), 'app', null);
    const items = await analyse(store, p, changeSet.id, log);
    expect(() => prepareApply(store, p, changeSet.id, log)).toThrow(/Nothing is approved/);
    const next = ingest(store, p, upload({ ...EDITED, buttonPadding: 30 }), 'app', null);
    expect(store.changeSetById(changeSet.id)!.status).toBe('superseded');
    expect(() => decide(store, p, changeSet.id, [items[0]!.id], 'approved', 'Dana')).toThrow(/superseded/);
    expect(next.superseded).toEqual([changeSet.id]);
  });
});
