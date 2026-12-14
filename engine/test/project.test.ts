// Several Figma files, one design system: the config, the project view (order, duplicates, tokens, library instances
// by key), the reader that sends each call to the file owning the node, and generate end to end on three exports.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { figmaFiles, loadConfig, type FigmaFileRef } from '../src/config.ts';
import type { ExportManifest } from '../src/figma/export.ts';
import type { FigmaNode, LocalVariablesResponse } from '../src/figma/types.ts';
import { buildConfig } from '../src/init.ts';
import { DuplicateComponentsError, mergeLocalVariables, ProjectReader, projectView, type FileIR, type ProjectRecord } from '../src/ir/project.ts';
import type { FigmaIR, IRComponentSet, IRPart, IRVariable } from '../src/ir/types.ts';
import { designZip } from './fixtures/design-export.ts';
import { zip } from './fixtures/zip.ts';

const ENGINE = resolve(import.meta.dirname, '..');
const style = { fills: [], strokes: [] };
const part = (p: Partial<IRPart> & { path: string }): IRPart => ({ parent: '', name: p.path, type: 'FRAME', style, ...p });
const set = (name: string, nodeId: string, variants: { nodeId: string; key?: string; parts?: IRPart[] }[]): IRComponentSet => ({
  targetId: `auto.${nodeId}`, nodeId, name, description: '', page: 'Components', properties: [], docFrames: [], notes: [], hash: '',
  variants: variants.map((v) => ({ nodeId: v.nodeId, name: 'Default', values: {}, style, parts: v.parts ?? [], ...(v.key ? { key: v.key } : {}) })),
});
const vars = (rows: [string, string, string?][]): FigmaIR['variables'] => {
  const byName: Record<string, IRVariable> = {};
  for (const [name, collection, cssVar] of rows) byName[name] = { name, collection, ...(cssVar ? { cssVar } : {}) };
  return { source: 'export', byId: Object.fromEntries(Object.values(byName).map((v, i) => [`V:${name(v)}${i}`, v])), byName };
};
const name = (v: IRVariable) => v.name.replace(/\W/g, '');
const ir = (fileKey: string, components: IRComponentSet[], variables = vars([])): FigmaIR => ({ irVersion: 1, fileKey, fileName: `${fileKey} file`, version: `v-${fileKey}`, lastModified: '2026-12-08T00:00:00Z', variables, components, missing: [] });
const ref = (id: string, role: FigmaFileRef['role'], fileKey: string): FigmaFileRef => ({ id, role, fileKey });

// Three files: foundations (tokens only), core (Button), patterns (Card, which places core's Button as a library instance).
const button = set('Button', '10:0', [{ nodeId: '10:1', key: 'k-button-primary' }, { nodeId: '10:2', key: 'k-button-ghost' }]);
const card = set('Card', '50:0', [{ nodeId: '50:1', key: 'k-card', parts: [
  part({ path: 'Action', type: 'INSTANCE', instanceComponentId: 'R:1', instanceKey: 'k-button-ghost', remote: true, instanceOf: 'Variant=Ghost' }),
  part({ path: 'Close', type: 'INSTANCE', instanceComponentId: 'R:7', instanceKey: 'k-unknown', remote: true, instanceOf: 'Dismiss' }),
  part({ path: 'Icon', type: 'INSTANCE', instanceComponentId: 'R:9', instanceKey: 'k-icon', remote: true, icon: true }),
] }]);
const files = (): FileIR[] => [
  { ref: ref('patterns', 'patterns', 'PATTKEY'), ir: ir('PATTKEY', [card], vars([['color/primary', 'Brand', '--brand-color-primary-x']])) },
  { ref: ref('core', 'components', 'COREKEY'), ir: ir('COREKEY', [button], vars([['color/primary', 'Brand', '--brand-color-primary']])) },
  { ref: ref('found', 'foundations', 'FOUNDKEY'), ir: ir('FOUNDKEY', [], vars([['color/primary', 'Brand', '--brand-color-primary'], ['space/md', 'Spacing', '--spacing-space-md']])) },
];

describe('config: figma.files', () => {
  const write = (figma: unknown) => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-files-'));
    writeFileSync(join(dir, 'ds-sync.config.json'), JSON.stringify({ figma }));
    return join(dir, 'ds-sync.config.json');
  };
  it('lists the files in build order; one file is the only components file; the primary names the Storybook', () => {
    const c = loadConfig(write({ files: [ref('pat', 'patterns', 'PATTKEY'), ref('core', 'components', 'COREKEY'), ref('found', 'foundations', 'FOUNDKEY')] }));
    expect(figmaFiles(c).map((f) => f.id)).toEqual(['found', 'core', 'pat']);
    expect(c.figma.fileKey).toBe('COREKEY');
    expect(figmaFiles({ figma: { fileKey: 'ONEKEY', export: 'x.zip' } })).toEqual([{ id: 'main', role: 'components', fileKey: 'ONEKEY', export: 'x.zip' }]);
  });
  it('refuses a bad list', () => {
    expect(() => loadConfig(write({ files: [ref('a', 'components', 'K1'), ref('a', 'patterns', 'K2')] }))).toThrow(/used twice/);
    expect(() => loadConfig(write({ files: [{ id: 'a', role: 'screens', fileKey: 'K1' }] }))).toThrow(/role must be one of/);
    expect(() => loadConfig(write({ files: [ref('a', 'components', 'K1'), ref('b', 'patterns', 'K1')] }))).toThrow(/one Figma file twice/);
    expect(() => loadConfig(write({ files: [ref('a', 'components', 'K1')], tokenPrecedence: ['zz'] }))).toThrow(/not in figma.files/);
    expect(() => loadConfig(write({ files: [ref('a', 'components', 'K1')], duplicates: 'merge' }))).toThrow(/error" or "prefer-first/);
  });
});

describe('the project view', () => {
  it('orders the sets by role, tags each with its file, and keeps every file\'s version', () => {
    const v = projectView(files());
    expect(v.ir.components.map((c) => [c.name, c.fileKey])).toEqual([['Button', 'COREKEY'], ['Card', 'PATTKEY']]);
    expect(v.ir.fileKey).toBe('COREKEY');
    expect(v.ir.version).toBe('v-COREKEY');
    expect(v.snapshot).toEqual({ found: 'v-FOUNDKEY', core: 'v-COREKEY', patterns: 'v-PATTKEY' });
    expect(v.ir.files!.map((f) => f.id)).toEqual(['found', 'core', 'patterns']);
  });

  it('points a library instance at the other file\'s variant by its key; reports what no file has; leaves icons', () => {
    const v = projectView(files());
    const parts = v.ir.components.find((c) => c.name === 'Card')!.variants[0]!.parts;
    expect(parts.find((p) => p.path === 'Action')!.instanceComponentId).toBe('10:2'); // core's Ghost button
    expect(parts.find((p) => p.path === 'Close')!.instanceComponentId).toBe('R:7');
    expect(parts.find((p) => p.path === 'Icon')!.instanceComponentId).toBe('R:9');
    expect(v.library).toEqual({ resolved: 1, unresolved: [{ file: 'patterns', set: 'Card', layer: 'Close', instanceOf: 'Dismiss' }] });
    expect(files()[0]!.ir.components[0]!.variants[0]!.parts[0]!.instanceComponentId).toBe('R:1'); // the file's own IR is not changed
  });

  it('merges tokens by precedence (foundations first, or as configured) and reports a different definition', () => {
    const v = projectView(files());
    expect(v.ir.variables.byName['color/primary']!.cssVar).toBe('--brand-color-primary');
    expect(v.ir.variables.byName['space/md']).toBeDefined();
    expect(v.conflicts).toEqual([expect.objectContaining({ kind: 'token', name: 'color/primary', files: ['found', 'patterns'] })]);
    const flipped = projectView(files(), { tokenPrecedence: ['patterns'] });
    expect(flipped.ir.variables.byName['color/primary']!.cssVar).toBe('--brand-color-primary-x');
  });

  it('stops on a component two files define, unless the first is preferred; a shared node id is reported', () => {
    const twice = [...files(), { ref: ref('extra', 'patterns', 'EXTRAKEY'), ir: ir('EXTRAKEY', [set('Button', '10:0', [{ nodeId: '10:1' }])]) }];
    expect(() => projectView(twice)).toThrow(DuplicateComponentsError);
    expect(() => projectView(twice)).toThrow(/"Button" \(core, extra\).*prefer-first/);
    const v = projectView(twice, { duplicates: 'prefer-first' });
    expect(v.ir.components.map((c) => c.name)).toEqual(['Button', 'Card']);
    expect(v.conflicts.map((c) => c.kind).sort()).toEqual(['duplicate', 'token']);
    const clash = projectView([...files(), { ref: ref('other', 'patterns', 'OTHERKEY'), ir: ir('OTHERKEY', [set('Tag', '10:1', [{ nodeId: '60:1' }])]) }]);
    expect(clash.conflicts).toContainEqual(expect.objectContaining({ kind: 'node-id', name: '10:1', files: ['core', 'other'] }));
  });

  it('merges the files\' variables: collections by name, the first file\'s values, a conflict for different values', () => {
    const resp = (coll: string, cid: string, vs: [string, string, unknown][]): LocalVariablesResponse => ({ meta: {
      variableCollections: { [cid]: { id: cid, name: coll, modes: [{ modeId: 'm', name: 'Light' }], variableIds: vs.map(([id]) => id) } as LocalVariablesResponse['meta']['variableCollections'][string] },
      variables: Object.fromEntries(vs.map(([id, n, value]) => [id, { id, name: n, variableCollectionId: cid, resolvedType: 'COLOR', valuesByMode: { m: value } }])),
    } });
    const { res, conflicts } = mergeLocalVariables([
      { id: 'found', res: resp('Brand', 'C:1', [['V:1', 'color/primary', '#0f62fe'], ['V:2', 'color/on', '#fff']]) },
      { id: 'core', res: resp('Brand', 'C:9', [['V:8', 'color/primary', '#ff0000'], ['V:9', 'color/accent', '#00f']]) },
    ]);
    expect(Object.keys(res.meta.variableCollections)).toEqual(['C:1']);
    expect(Object.values(res.meta.variables).map((v) => [v.name, v.valuesByMode.m, v.variableCollectionId])).toEqual([['color/primary', '#0f62fe', 'C:1'], ['color/on', '#fff', 'C:1'], ['color/accent', '#00f', 'C:1']]);
    expect((res.meta.variableCollections['C:1'] as unknown as { variableIds: string[] }).variableIds).toEqual(['V:1', 'V:2', 'V:9']);
    expect(conflicts).toEqual([expect.objectContaining({ kind: 'token', name: 'Brand/color/primary', files: ['found', 'core'] })]);
  });
});

describe('ProjectReader', () => {
  it('sends renders and nodes to the file that owns them, and reads each render back from that file', async () => {
    const calls: string[] = [];
    const fake = (id: string) => ({
      file: async () => ({ name: id, version: `v-${id}`, lastModified: '', document: { id: '0:0', name: 'Document', type: 'DOCUMENT' } as FigmaNode }),
      fileWithIds: async () => ({ name: id, version: `v-${id}`, lastModified: '', document: { id: '0:0', name: 'Document', type: 'DOCUMENT' } as FigmaNode }),
      nodes: async (_k: string, ids: string[], version?: string) => { calls.push(`${id} nodes ${ids.join(',')} @${version}`); return { name: id, version: '', lastModified: '', nodes: Object.fromEntries(ids.map((x) => [x, { document: { id: x, name: x, type: 'FRAME' } as FigmaNode }])) }; },
      localVariables: async () => { throw new Error('none'); },
      images: async (_k: string, ids: string[], _f: 'svg' | 'png', version?: string) => { calls.push(`${id} images ${ids.join(',')} @${version}`); return { images: Object.fromEntries(ids.map((x) => [x, `export:png/${x}`])) }; },
      fetchText: async (url: string) => `${id}:${url}`,
      fetchBinary: async (url: string) => Buffer.from(`${id}:${url}`),
    });
    const r = new ProjectReader([{ ref: ref('found', 'foundations', 'FOUNDKEY'), reader: fake('found') }, { ref: ref('core', 'components', 'COREKEY'), reader: fake('core') }, { ref: ref('patterns', 'patterns', 'PATTKEY'), reader: fake('patterns') }]);
    const view = projectView(files());
    r.learn(view.ir);
    r.learnNodes('patterns', ['70:1']);
    const { images } = await r.images('COREKEY', ['10:1', '50:1', '70:1', '99:9'], 'png', 'v-COREKEY');
    expect(calls).toEqual(['core images 10:1,99:9 @v-COREKEY', 'patterns images 50:1,70:1 @v-PATTKEY']);
    expect((await r.fetchBinary(images['50:1']!)).toString()).toBe('patterns:export:png/50:1');
    expect(await r.fetchText(images['10:1']!)).toBe('core:export:png/10:1');
    calls.length = 0;
    const res = await r.nodes('COREKEY', ['10:2', '50:0']);
    expect(Object.keys(res.nodes).sort()).toEqual(['10:2', '50:0']);
    expect(calls.sort()).toEqual(['core nodes 10:2 @v-COREKEY', 'patterns nodes 50:0 @v-PATTKEY']);
    await expect(r.localVariables('COREKEY')).rejects.toThrow(/No Figma file of the project has variables/);
  });
});

// ---- generate end to end: three plugin exports ----------------------------------------------------------------------

function exportZip(manifest: Partial<ExportManifest> & Pick<ExportManifest, 'fileKey' | 'fileName'>, page: FigmaNode, png: string[] = []): Buffer {
  const m: ExportManifest = {
    format: 'ds-sync/figma-export@1', plugin: '0.5.0', exportedAt: '2026-12-08T10:00:00Z', pages: [{ id: page.id, name: page.name, file: 'pages/0.json' }],
    components: {}, componentSets: {}, styles: {}, styleNodes: {}, renders: { svg: [], png: { scale: 2, ids: png } }, ...manifest,
  };
  return zip({ 'export.json': JSON.stringify(m), 'pages/0.json': JSON.stringify(page), ...Object.fromEntries(png.map((id) => [`png/${id.replace(/:/g, '-')}@2x.png`, Buffer.from(`png ${id}`)])) });
}

function foundationsZip(): Buffer {
  const page = { id: '1:0', name: 'Foundations', type: 'CANVAS', children: [{ id: '1:1', name: 'Colours', type: 'FRAME', absoluteBoundingBox: { x: 0, y: 0, width: 100, height: 100 }, children: [] }] } as unknown as FigmaNode;
  return exportZip({ fileKey: 'FOUNDKEY', fileName: 'Acme Foundations', variables: { meta: {
    variableCollections: { 'C:5': { id: 'C:5', name: 'Spacing', modes: [{ modeId: 's1', name: 'Default' }], defaultModeId: 's1', variableIds: ['V:5'] } },
    variables: { 'V:5': { id: 'V:5', name: 'space/md', variableCollectionId: 'C:5', resolvedType: 'FLOAT', valuesByMode: { s1: 12 }, codeSyntax: {}, scopes: ['ALL_SCOPES'] } },
  } } as unknown as ExportManifest['variables'] }, page);
}

/** A Card set whose variant places the components file's Button (Size=Small, State=Default: key k10:1) from the library. */
function patternsZip(): Buffer {
  const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
  const solid = { type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 } };
  const libButton = {
    id: 'I50:1;R:1', name: 'Button', type: 'INSTANCE', componentId: 'R:1', absoluteBoundingBox: box(16, 56, 100, 40), layoutMode: 'HORIZONTAL',
    paddingLeft: 16, paddingRight: 16, paddingTop: 10, paddingBottom: 10, fills: [{ type: 'SOLID', color: { r: 0.06, g: 0.38, b: 1, a: 1 } }], strokes: [],
    children: [{ id: 'I50:1;R:1-t', name: 'Label', type: 'TEXT', characters: 'Open', absoluteBoundingBox: box(32, 66, 60, 20), style: { fontFamily: 'Inter', fontWeight: 500, fontSize: 14, lineHeightPx: 20 }, fills: [solid] }],
  };
  const variant = (id: string, nameOf: string, y: number) => ({
    id, name: nameOf, type: 'COMPONENT', absoluteBoundingBox: box(0, y, 240, 112), layoutMode: 'VERTICAL', itemSpacing: 16,
    paddingLeft: 16, paddingRight: 16, paddingTop: 16, paddingBottom: 16, cornerRadius: 12, fills: [solid], strokes: [],
    children: [
      { id: `${id}-t`, name: 'Title', type: 'TEXT', characters: 'Card title', absoluteBoundingBox: box(16, y + 16, 200, 24), style: { fontFamily: 'Inter', fontWeight: 600, fontSize: 16, lineHeightPx: 24 }, fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 } }] },
      { ...libButton, id: `I${id};R:1`, absoluteBoundingBox: box(16, y + 56, 100, 40) },
    ],
  });
  const cardSet = {
    id: '50:0', name: 'Card', type: 'COMPONENT_SET', absoluteBoundingBox: box(0, 0, 600, 300), description: 'A surface for one subject.',
    componentPropertyDefinitions: { Elevated: { type: 'VARIANT', defaultValue: 'False', variantOptions: ['False', 'True'] } },
    children: [variant('50:1', 'Elevated=False', 0), variant('50:2', 'Elevated=True', 150)],
  };
  const page = { id: '2:0', name: 'Patterns', type: 'CANVAS', children: [cardSet] } as unknown as FigmaNode;
  return exportZip({
    fileKey: 'PATTKEY', fileName: 'Acme Patterns',
    components: { '50:1': { key: 'k50:1', name: 'Elevated=False', componentSetId: '50:0' }, '50:2': { key: 'k50:2', name: 'Elevated=True', componentSetId: '50:0' }, 'R:1': { key: 'k10:1', name: 'Size=Small, State=Default', componentSetId: 'R:0', remote: true } },
    componentSets: { '50:0': { key: 'k50:0', name: 'Card' }, 'R:0': { key: 'k10:0', name: 'Button', remote: true } },
  }, page, ['50:1', '50:2']);
}

describe('generate: three Figma files, one Storybook', () => {
  it('reads each export, generates every file\'s components, and renders the library Button inside Card as Button', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-project-'));
    mkdirSync(join(dir, 'exports'));
    writeFileSync(join(dir, 'exports', 'found.zip'), foundationsZip());
    writeFileSync(join(dir, 'exports', 'core.zip'), designZip());
    writeFileSync(join(dir, 'exports', 'patterns.zip'), patternsZip());
    const config = JSON.parse(JSON.stringify(buildConfig({ fileKey: 'DESIGNKEY', fileName: 'Acme', targets: ['react'], dir: 'storybook' }))) as { figma: Record<string, unknown> };
    config.figma = { fileKey: '', files: [{ id: 'patterns', role: 'patterns', fileKey: 'PATTKEY', export: 'exports/patterns.zip' }, { id: 'core', role: 'components', fileKey: 'DESIGNKEY', export: 'exports/core.zip' }, { id: 'found', role: 'foundations', fileKey: 'FOUNDKEY', export: 'exports/found.zip' }] };
    writeFileSync(join(dir, 'ds-sync.config.json'), JSON.stringify(config));

    const run = spawnSync(join(ENGINE, 'node_modules', '.bin', 'tsx'), [join(ENGINE, 'src', 'cli.ts'), 'generate'], { cwd: dir, encoding: 'utf8', env: { ...process.env, FIGMA_TOKEN: '' } });
    expect(run.status, run.stderr + run.stdout).toBe(0);
    const out = run.stderr + run.stdout;
    expect(out).toMatch(/Project: found@export-\w+, core@export-\w+, patterns@export-\w+; 3 component set\(s\); library instances: 2 found by key/);

    const rec = JSON.parse(readFileSync(join(dir, '.ds-sync', 'project.json'), 'utf8')) as ProjectRecord;
    expect(rec.files.map((f) => [f.id, f.role, f.fileName])).toEqual([['found', 'foundations', 'Acme Foundations'], ['core', 'components', 'Acme Design'], ['patterns', 'patterns', 'Acme Patterns']]);
    expect(rec.library).toEqual({ resolved: 2, unresolved: [] });

    const sb = join(dir, 'storybook');
    for (const c of ['Button', 'Badge', 'Card']) expect(existsSync(join(sb, 'src', 'components', c, `${c}.tsx`)), c).toBe(true);
    const cardTsx = readFileSync(join(sb, 'src', 'components', 'Card', 'Card.tsx'), 'utf8');
    expect(cardTsx).toMatch(/import \{ Button \} from '\.\.\/Button\/Button'/);
    expect(cardTsx).toMatch(/<Button\b/);
    const contract = JSON.parse(readFileSync(join(sb, 'contract.json'), 'utf8')) as { components: { name: string; figma: { fileKey: string } }[] };
    expect(Object.fromEntries(contract.components.map((c) => [c.name, c.figma.fileKey]))).toMatchObject({ Button: 'DESIGNKEY', Card: 'PATTKEY' });
    const tokens = readFileSync(join(sb, 'src', 'tokens', 'tokens.css'), 'utf8');
    expect(tokens).toMatch(/space-md: 12px/); // from the foundations file
    expect(tokens).toMatch(/color-primary/); // from the components file
    // The story-test report ds-sync reads, written by the project's own reporter (Vitest's JSON fails on large systems).
    const pkg = JSON.parse(readFileSync(join(sb, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts['test:report']).toBe('vitest run --reporter=default --reporter=./.storybook/test-report.ts');
    const reporter = readFileSync(join(sb, '.storybook', 'test-report.ts'), 'utf8');
    expect(reporter).toContain('const MAX = 8000;');
    expect(reporter).toContain("writeSync(fd, '{\"testResults\":[');");
  }, 120_000);
});

describe('one export: status and changes read the version generated from it', () => {
  it('sees export-<hash> in the report, so status says nothing changed and changes compares with the kept IR', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-export-version-'));
    writeFileSync(join(dir, 'figma-export.zip'), designZip());
    const config = JSON.parse(JSON.stringify(buildConfig({ fileKey: 'DESIGNKEY', fileName: 'Acme', targets: ['react'], dir: 'storybook' }))) as { figma: Record<string, unknown> };
    config.figma = { fileKey: 'DESIGNKEY', export: 'figma-export.zip' };
    writeFileSync(join(dir, 'ds-sync.config.json'), JSON.stringify(config));
    const cli = (...args: string[]) => spawnSync(join(ENGINE, 'node_modules', '.bin', 'tsx'), [join(ENGINE, 'src', 'cli.ts'), ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, FIGMA_TOKEN: '' } });

    const gen = cli('generate');
    expect(gen.status, gen.stderr + gen.stdout).toBe(0);
    expect(readFileSync(join(dir, 'storybook', 'GENERATION-REPORT.md'), 'utf8')).toMatch(/version export-[0-9a-f]+/);

    const status = cli('status');
    expect(status.status, status.stderr + status.stdout).toBe(0);
    expect(status.stdout).toMatch(/generated_version=export-[0-9a-f]+\nchanged=false/);

    const changes = cli('changes');
    expect(changes.status, changes.stderr + changes.stdout).toBe(0);
    expect(changes.stderr + changes.stdout).not.toMatch(/no generated output to read it from/);
  }, 120_000);
});
