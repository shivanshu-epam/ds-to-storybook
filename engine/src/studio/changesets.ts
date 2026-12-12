/**
 * Change sets: what changed in Figma since the last sync, reviewed per component, and applied only as far as it was
 * approved (production-platform ADR-006/007).
 *
 * 1. ingest   a new export (uploaded in the app, or sent by the plugin with the designer's review) is stored, and an
 *             earlier open change set of the project is superseded.
 * 2. analyse  the engine reads the baseline and the new export (discover + extractIR) and diffIR says what changed:
 *             one item per generated component, one per changed variable collection. Approvals the designer made in
 *             the plugin are kept only where the set arrived exactly as reviewed (same fingerprint).
 * 3. decide   approve or reject items in the app (who, when, and the fingerprints approved).
 * 4. compose  the effective export: the new export with every item that is not approved put back as the baseline
 *             has it (its sets and documentation frames, their renders, a collection's variables).
 * 5. apply    the effective export becomes the project's figma.export, generate runs, and on success it becomes the
 *             new baseline (ds-sync.baseline.json in the project, the export in .ds-sync/baseline/).
 *
 * Icons and nodes no component uses follow the latest export; they are not reviewed.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { diffIR } from '../changes/changes.ts';
import { loadConfig, type LoadedConfig } from '../config.ts';
import { discover, targetsFromDiscovery, type Discovery } from '../discover/discover.ts';
import { EXPORT_FORMAT, ExportReader, readZip, type ExportManifest, type ExportReviewItem } from '../figma/export.ts';
import { extractIR } from '../ir/extract.ts';
import type { FigmaIR } from '../ir/types.ts';
import { writeJson } from '../util/core.ts';
import { zip } from '../util/zip.ts';
import { fingerprintFile, type FileFingerprints, type FpNode, type VariablesMeta } from './fingerprint.ts';
import type { ChangeSetRow, ItemRow, Store } from './store.ts';

export const BASELINE_FILE = 'ds-sync.baseline.json';
const OUT = '.ds-sync';

/** ds-sync.baseline.json: the fingerprints of the last applied Figma state (small; meant to be committed). */
export interface BaselineFile {
  format: 'ds-sync.baseline/1';
  /** The baseline export's version (ExportReader.version). */
  version: string;
  fileName: string;
  syncedAt: string;
  changeSet?: string;
  /** True when the export the project already had was taken as the first baseline. */
  adopted?: boolean;
  sets: Record<string, { name: string; page: string; type: string; hash: string; parts: Record<string, string> }>;
  collections: Record<string, { name: string; hash: string; parts: Record<string, string> }>;
}

export interface ProjectRef { id: string; dir: string }

const paths = (p: ProjectRef) => ({
  out: join(p.dir, OUT),
  exports: join(p.dir, OUT, 'exports'),
  baselineZip: join(p.dir, OUT, 'baseline', 'export.zip'),
  baselineJson: join(p.dir, BASELINE_FILE),
  config: join(p.dir, 'ds-sync.config.json'),
});

// ---- reading exports ------------------------------------------------------------------------------------------------

export interface LoadedExport {
  file: string;
  files: Map<string, Buffer>;
  manifest: ExportManifest;
  pages: FpNode[];
  version: string;
}

export function loadExport(file: string): LoadedExport {
  const reader = new ExportReader(file); // validates the format and gives the version
  const files = readZip(readFileSync(file));
  const pages = reader.manifest.pages.map((pg) => JSON.parse(files.get(pg.file)!.toString('utf8')) as FpNode);
  return { file, files, manifest: reader.manifest, pages, version: reader.version };
}

export const fingerprintsOf = (e: LoadedExport): FileFingerprints => fingerprintFile(e.pages, e.manifest.variables?.meta as VariablesMeta | undefined);

export function readBaseline(p: ProjectRef): BaselineFile | undefined {
  const f = paths(p).baselineJson;
  try { return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as BaselineFile) : undefined; } catch { return undefined; }
}

export const baselineExport = (p: ProjectRef): string | undefined => (existsSync(paths(p).baselineZip) ? paths(p).baselineZip : undefined);

/**
 * The export a render comes from: "current" (what the code is generated from), "baseline" (the last sync; before the
 * first review, the current export), "cs:<id>" (what a change set brought from Figma) or "before:<id>" (what that change set
 * was compared with).
 */
export function exportFor(store: Store, p: ProjectRef, from: string): string | undefined {
  const [, which, csId] = /^(cs|before):(.+)$/.exec(from) ?? [];
  const cs = csId ? store.changeSetById(csId) : undefined;
  if (csId && cs?.projectId !== p.id) return undefined;
  const file = which === 'cs' ? join(paths(p).out, cs!.exportFile)
    : which === 'before' ? beforeOf(p, cs!.baselineVersion)
    : from === 'baseline' ? baselineExport(p) ?? currentExport(p)
    : from === 'current' ? currentExport(p) : undefined;
  return file && existsSync(file) ? file : undefined;
}

/** What a change set was compared with: the baseline of that time (the current one, or an export kept from then). */
function beforeOf(p: ProjectRef, version: string | null): string | undefined {
  if (!version || !/^[\w.-]+$/.test(version)) return undefined;
  if (readBaseline(p)?.version === version) return baselineExport(p);
  const kept = join(paths(p).exports, `${version}.zip`);
  return existsSync(kept) ? kept : undefined;
}

/** The fingerprints as the baseline file keeps them. */
const fingerprintTables = (fp: FileFingerprints): Pick<BaselineFile, 'sets' | 'collections'> => ({
  sets: Object.fromEntries(Object.entries(fp.sets).map(([id, s]) => [id, { name: s.name, page: s.page, type: s.type, hash: s.fp.hash, parts: s.fp.parts }])),
  collections: Object.fromEntries(Object.entries(fp.collections).map(([id, c]) => [id, { name: c.name, hash: c.fp.hash, parts: c.fp.parts }])),
});

/** Makes an export the project's baseline: its zip in .ds-sync/baseline/, its fingerprints in ds-sync.baseline.json. */
export function writeBaseline(p: ProjectRef, file: string, extra: { changeSet?: string; adopted?: boolean } = {}): BaselineFile {
  const e = loadExport(file);
  const fp = fingerprintsOf(e);
  const target = paths(p).baselineZip;
  mkdirSync(join(target, '..'), { recursive: true });
  if (resolve(file) !== resolve(target)) copyFileSync(file, target);
  const b: BaselineFile = {
    // An adopted baseline (the export the code already came from) dates from that export, as the plugin shows it.
    format: 'ds-sync.baseline/1', version: e.version, fileName: e.manifest.fileName, syncedAt: (extra.adopted && e.manifest.exportedAt) || new Date().toISOString(), ...extra,
    ...fingerprintTables(fp),
  };
  writeFileSync(paths(p).baselineJson, JSON.stringify(b, null, 2) + '\n');
  return b;
}

// ---- 1. ingest -------------------------------------------------------------------------------------------------------

export interface IngestResult { changeSet: ChangeSetRow; superseded: string[] }

/**
 * Stores a new export as a change set (status "analysing"). The first time, the export the project already has (what
 * its code was generated from) becomes the baseline.
 */
export function ingest(store: Store, p: ProjectRef, file: string, source: 'app' | 'plugin', by: string | null): IngestResult {
  const e = loadExport(file);
  const ps = paths(p);
  mkdirSync(ps.exports, { recursive: true });
  const stored = join(ps.exports, `${e.version}.zip`);
  if (resolve(file) !== resolve(stored)) copyFileSync(file, stored);

  if (!baselineExport(p)) {
    const current = currentExport(p);
    if (current && existsSync(current)) {
      try {
        if (new ExportReader(current).version !== e.version) writeBaseline(p, current, { adopted: true });
      } catch { /* the configured export is unreadable: no baseline, every component is new */ }
    }
  }
  const superseded: string[] = [];
  for (const c of store.changeSets(p.id)) {
    if (c.status === 'open' || c.status === 'analysing') { store.setChangeSetStatus(c.id, 'superseded', 'A newer export arrived.'); superseded.push(c.id); }
  }
  const baseline = readBaseline(p);
  const changeSet = store.addChangeSet({
    projectId: p.id, source, status: 'analysing', exportFile: relative(ps.out, stored), exportVersion: e.version,
    baselineVersion: baseline?.version ?? null, fileName: e.manifest.fileName, createdBy: by,
  });
  store.event(p.id, by ?? (source === 'plugin' ? 'Figma plugin' : 'app'), 'changeset.created', `Figma export from "${e.manifest.fileName}" received (${source === 'plugin' ? 'sent from the plugin' : 'uploaded'}).`, changeSet.id);
  return { changeSet, superseded };
}

/** The project's configured figma.export (absolute), if any. */
export function currentExport(p: ProjectRef): string | undefined {
  const f = paths(p).config;
  if (!existsSync(f)) return undefined;
  try {
    const c = JSON.parse(readFileSync(f, 'utf8')) as { figma?: { export?: string } };
    return c.figma?.export ? resolve(p.dir, c.figma.export) : undefined;
  } catch { return undefined; }
}

// ---- 2. analyse ------------------------------------------------------------------------------------------------------

interface Read { ir: FigmaIR; discovery: Discovery; names: Record<string, string> }

async function readIR(file: string, config: LoadedConfig, log: (m: string) => void): Promise<Read> {
  const reader = new ExportReader(file);
  const discovery = await discover(reader, config.figma.fileKey, config.generate?.overrides ?? {}, () => {});
  const ir = await extractIR(reader, { ...config, components: targetsFromDiscovery(discovery) }, () => {});
  log(`Read "${reader.manifest.fileName}" (${reader.version}): ${discovery.proposals.length} components, ${ir.components.length} component sets.`);
  const names = Object.fromEntries(discovery.proposals.flatMap((x) => Object.values(x.sets).map((id) => [id, x.name])));
  return { ir, discovery, names };
}

const emptyIR = (fileKey: string, fileName: string): FigmaIR => ({ irVersion: 1, fileKey, fileName, version: 'none', lastModified: '', variables: { source: 'none', byId: {}, byName: {} }, components: [], missing: [] });

function variableLines(base: VariablesMeta | undefined, next: VariablesMeta | undefined, collectionId: string): string[] {
  const of = (m: VariablesMeta | undefined) => new Map(Object.values(m?.variables ?? {}).filter((v) => v.variableCollectionId === collectionId).map((v) => [v.id, v]));
  const a = of(base);
  const b = of(next);
  const lines: string[] = [];
  for (const [id, v] of b) {
    const old = a.get(id);
    if (!old) lines.push(`Added "${v.name}".`);
    else {
      if (old.name !== v.name) lines.push(`Renamed "${old.name}" → "${v.name}".`);
      if (JSON.stringify(old.valuesByMode) !== JSON.stringify(v.valuesByMode)) lines.push(`"${v.name}": value changed.`);
      if (old.resolvedType !== v.resolvedType) lines.push(`"${v.name}": type ${old.resolvedType} → ${v.resolvedType}.`);
    }
  }
  for (const [id, v] of a) if (!b.has(id)) lines.push(`Removed "${v.name}".`);
  return lines.length > 30 ? [...lines.slice(0, 30), `…and ${lines.length - 30} more.`] : lines;
}

/** The plugin's review, keyed by set id (or "collection:<id>"). */
const reviewOf = (m: ExportManifest) => new Map((m.changeSet?.items ?? []).map((i) => [i.set, i] as [string, ExportReviewItem]));

/**
 * Reads both exports with the engine and records the items. Runs as a job step (a large file takes a while).
 * `read` is replaceable for tests.
 */
export async function analyse(store: Store, p: ProjectRef, changeSetId: string, log: (m: string) => void, read: typeof readIR = readIR): Promise<ItemRow[]> {
  const cs = store.changeSetById(changeSetId);
  if (!cs) throw new Error(`No change set ${changeSetId}.`);
  try {
    const ps = paths(p);
    const config = loadConfig(ps.config);
    const nextFile = join(ps.out, cs.exportFile);
    const next = loadExport(nextFile);
    const baseFile = baselineExport(p);
    const base = baseFile ? loadExport(baseFile) : undefined;
    log(base ? `Comparing with the baseline synced ${readBaseline(p)?.syncedAt ?? ''} (${base.version}).` : 'No baseline yet: every component is new.');

    const after = await read(nextFile, config, log);
    const before = base ? await read(base.file, config, log) : { ir: emptyIR(config.figma.fileKey, next.manifest.fileName), discovery: undefined, names: {} as Record<string, string> };
    const names = { ...before.names, ...after.names };
    const diff = diffIR(before.ir, after.ir, names);

    const fpNext = fingerprintsOf(next);
    const fpBase = base ? fingerprintsOf(base) : { sets: {}, collections: {} } as FileFingerprints;
    // Each component's Figma nodes: its sets and documentation frames, in either version.
    const nodesOf = new Map<string, Set<string>>();
    for (const d of [before.discovery, after.discovery]) for (const prop of d?.proposals ?? []) {
      const s = nodesOf.get(prop.name) ?? new Set<string>();
      for (const id of [...Object.values(prop.sets), ...prop.docFrames]) s.add(id);
      nodesOf.set(prop.name, s);
    }
    const setIds = new Set([...before.ir.components, ...after.ir.components].map((s) => s.nodeId));
    const review = reviewOf(next.manifest);
    const previous = store.changeSets(p.id).find((c) => c.id !== cs.id && c.status === 'superseded' && c.created <= cs.created);
    const carried = new Map((previous ? store.items(previous.id) : []).filter((i) => i.status !== 'pending').map((i) => [i.name, i]));

    const items: ItemRow[] = [];
    const record = (kind: ItemRow['kind'], name: string, kinds: string[], lines: string[], nodeIds: string[], fingerprints: ItemRow['fingerprints'], reviewKeys: string[]) => {
      // The designer's review in the plugin counts only where what arrived is what they reviewed.
      let status: ItemRow['status'] = 'pending';
      let note: string | null = null;
      let by: string | null = null;
      const changedKeys = reviewKeys.filter((k) => fingerprints[k.replace(/^collection:/, '')]?.before !== fingerprints[k.replace(/^collection:/, '')]?.after);
      const decisions = changedKeys.map((k) => review.get(k));
      if (changedKeys.length && decisions.every(Boolean)) {
        const stale = changedKeys.filter((k, i) => decisions[i]!.fingerprint !== (fingerprints[k.replace(/^collection:/, '')]?.after ?? '')); // a removal is reviewed as ''
        if (stale.length) note = 'Changed in Figma after the designer reviewed it: review again.';
        else if (decisions.some((d) => d!.status === 'rejected')) { status = 'rejected'; by = decisions.find((d) => d!.status === 'rejected')!.by ?? 'designer'; note = decisions.find((d) => d!.status === 'rejected')!.note ?? null; }
        else if (decisions.every((d) => d!.status === 'approved')) { status = 'approved'; by = decisions[0]!.by ?? 'designer'; }
      }
      // A decision on the same content in the change set this one replaced still holds.
      const prev = carried.get(name);
      if (status === 'pending' && !note && prev && JSON.stringify(prev.fingerprints) === JSON.stringify(fingerprints)) { status = prev.status === 'applied' ? 'approved' : prev.status; by = prev.decidedBy; note = 'Decision kept from the previous change set (same content).'; }
      const item = store.addItem({ changeSetId: cs.id, projectId: p.id, kind, name, kinds, lines, nodeIds, fingerprints, status, note });
      if (status !== 'pending') {
        store.setItemStatus(item.id, status, by, prev && note?.startsWith('Decision kept') ? 'carried' : 'plugin', note);
        store.addApproval({ itemId: item.id, changeSetId: cs.id, decision: status, by: by ?? 'designer', source: note?.startsWith('Decision kept') ? 'carried' : 'plugin', note, fingerprints: Object.fromEntries(Object.entries(fingerprints).map(([k, v]) => [k, v.after ?? ''])) });
      }
      items.push(store.itemById(item.id)!);
    };

    for (const c of diff.components) {
      const nodeIds = [...(nodesOf.get(c.component) ?? new Set<string>())];
      const sets = nodeIds.filter((id) => setIds.has(id) || fpNext.sets[id] || fpBase.sets[id]);
      const fingerprints = Object.fromEntries(sets.map((id) => [id, { ...(fpBase.sets[id] ? { before: fpBase.sets[id]!.fp.hash } : {}), ...(fpNext.sets[id] ? { after: fpNext.sets[id]!.fp.hash } : {}) }]));
      record('component', c.component, c.kinds, c.lines, nodeIds, fingerprints, sets);
    }
    for (const id of new Set([...Object.keys(fpBase.collections), ...Object.keys(fpNext.collections)])) {
      const a = fpBase.collections[id];
      const b = fpNext.collections[id];
      if (a?.fp.hash === b?.fp.hash) continue;
      const lines = !a ? [`New variable collection "${b!.name}".`] : !b ? [`Variable collection "${a.name}" removed.`] : variableLines(base?.manifest.variables?.meta as VariablesMeta | undefined, next.manifest.variables?.meta as VariablesMeta | undefined, id);
      record('collection', (b ?? a)!.name, [!a ? 'added' : !b ? 'removed' : 'tokens'], lines, [id], { [id]: { ...(a ? { before: a.fp.hash } : {}), ...(b ? { after: b.fp.hash } : {}) } }, [`collection:${id}`]);
    }
    store.setChangeSetStatus(cs.id, 'open', items.length ? null : 'Nothing changed in the components ds-sync generates.');
    const decided = items.filter((i) => i.status !== 'pending').length;
    log(`${plural(items.length, 'change')}: ${items.map((i) => i.name).join(', ') || 'none'}${decided ? ` (${decided} already reviewed in Figma)` : ''}.`);
    store.event(p.id, 'ds-sync', 'changeset.analysed', `${plural(items.length, 'change')} to review in "${cs.fileName}"${decided ? `, ${decided} reviewed by the designer` : ''}.`, cs.id);
    return items;
  } catch (err) {
    store.setChangeSetStatus(cs.id, 'failed', err instanceof Error ? err.message : String(err));
    throw err;
  }
}

// ---- 3. decide -------------------------------------------------------------------------------------------------------

export function decide(store: Store, p: ProjectRef, changeSetId: string, itemIds: string[], decision: 'approved' | 'rejected' | 'pending', by: string, note?: string): ItemRow[] {
  const cs = store.changeSetById(changeSetId);
  if (!cs || cs.projectId !== p.id) throw new Error('No such change set.');
  if (cs.status !== 'open') throw new Error(`This change set is ${cs.status}: decisions can no longer change.`);
  const out: ItemRow[] = [];
  for (const id of itemIds) {
    const item = store.itemById(id);
    if (!item || item.changeSetId !== cs.id) throw new Error(`No item ${id} in this change set.`);
    store.setItemStatus(id, decision, decision === 'pending' ? null : by, decision === 'pending' ? null : 'app', note ?? null);
    store.addApproval({ itemId: id, changeSetId: cs.id, decision, by, source: 'app', note: note ?? null, fingerprints: Object.fromEntries(Object.entries(item.fingerprints).map(([k, v]) => [k, v.after ?? ''])) });
    out.push(store.itemById(id)!);
  }
  const verb = decision === 'approved' ? 'approved' : decision === 'rejected' ? 'rejected' : 'reopened';
  store.event(p.id, by, `item.${decision}`, `${by} ${verb} ${out.map((i) => i.name).join(', ')}.`, cs.id);
  return out;
}

// ---- 4. compose ------------------------------------------------------------------------------------------------------

interface Where { node: FpNode; parent: FpNode; index: number; page: FpNode }

function indexOf(pages: FpNode[]): Map<string, Where> {
  const m = new Map<string, Where>();
  const walk = (n: FpNode, page: FpNode) => n.children?.forEach((c, index) => { m.set(c.id, { node: c, parent: n, index, page }); walk(c, page); });
  for (const p of pages) walk(p, p);
  return m;
}
const idsIn = (n: FpNode, out = new Set<string>()) => { out.add(n.id); n.children?.forEach((c) => idsIn(c, out)); return out; };
const safe = (id: string) => id.replace(/:/g, '-').replace(/;/g, '_');

export interface Composed { file: string; taken: string[]; reverted: string[]; version: string }

/**
 * The effective export: the change set's export with every node of an item that is not approved put back as the
 * baseline has it (no baseline: removed). A node shared by several items is taken only when all of them are approved.
 */
export function compose(store: Store, p: ProjectRef, changeSetId: string, outFile: string): Composed {
  const cs = store.changeSetById(changeSetId);
  if (!cs) throw new Error(`No change set ${changeSetId}.`);
  const ps = paths(p);
  const next = loadExport(join(ps.out, cs.exportFile));
  const baseFile = baselineExport(p);
  const base = baseFile ? loadExport(baseFile) : undefined;
  const items = store.items(cs.id);

  const approvedBy = new Map<string, boolean>();
  for (const i of items.filter((x) => x.kind === 'component')) for (const id of i.nodeIds) approvedBy.set(id, (approvedBy.get(id) ?? true) && i.status === 'approved');
  const revert = [...approvedBy].filter(([, ok]) => !ok).map(([id]) => id);
  const taken = [...approvedBy].filter(([, ok]) => ok).map(([id]) => id);

  const pages = structuredClone(next.pages);
  const idxNew = indexOf(pages);
  const idxBase = base ? indexOf(base.pages) : new Map<string, Where>();
  const dropped = new Set<string>(); // node ids of the new export no longer in the result
  const restored = new Set<string>(); // node ids of the baseline now in the result
  for (const id of revert) {
    if (dropped.has(id) || restored.has(id)) continue; // inside a subtree already put back
    const n = idxNew.get(id);
    const b = idxBase.get(id);
    if (n) {
      for (const x of idsIn(n.node)) dropped.add(x);
      const at = n.parent.children!.indexOf(n.node);
      if (b) { const copy = structuredClone(b.node); n.parent.children!.splice(at, 1, copy); for (const x of idsIn(copy)) restored.add(x); }
      else n.parent.children!.splice(at, 1);
    } else if (b) {
      const parent = idxNew.get(b.parent.id)?.node ?? pages.find((pg) => pg.id === b.page.id) ?? pages[0];
      if (!parent) continue;
      const copy = structuredClone(b.node);
      parent.children = parent.children ?? [];
      parent.children.splice(Math.min(b.index, parent.children.length), 0, copy);
      for (const x of idsIn(copy)) restored.add(x);
    }
  }

  const manifest: ExportManifest & { composed?: unknown } = structuredClone(next.manifest);
  const files: Record<string, Buffer | string> = {};
  for (const [name, data] of next.files) if (name !== 'export.json' && !name.startsWith('pages/')) files[name] = data;

  // Component and set maps, and renders, follow the nodes.
  const fromBase = <T,>(map: Record<string, T> | undefined, baseMap: Record<string, T> | undefined) => {
    const out: Record<string, T> = {};
    for (const [id, v] of Object.entries(map ?? {})) if (!dropped.has(id) || restored.has(id)) out[id] = v;
    for (const [id, v] of Object.entries(baseMap ?? {})) if (restored.has(id)) out[id] = v;
    return out;
  };
  manifest.components = fromBase(next.manifest.components, base?.manifest.components);
  manifest.componentSets = fromBase(next.manifest.componentSets, base?.manifest.componentSets);
  const scale = next.manifest.renders.png.scale;
  const sameScale = base?.manifest.renders.png.scale === scale;
  const svg = new Set(next.manifest.renders.svg.filter((id) => !dropped.has(id)));
  const png = new Set(next.manifest.renders.png.ids.filter((id) => !dropped.has(id)));
  for (const id of next.manifest.renders.svg) if (dropped.has(id)) delete files[`svg/${safe(id)}.svg`];
  for (const id of next.manifest.renders.png.ids) if (dropped.has(id)) delete files[`png/${safe(id)}@${scale}x.png`];
  for (const id of base?.manifest.renders.svg ?? []) {
    const f = base!.files.get(`svg/${safe(id)}.svg`);
    if (restored.has(id) && f) { svg.add(id); files[`svg/${safe(id)}.svg`] = f; }
  }
  if (sameScale) for (const id of base?.manifest.renders.png.ids ?? []) {
    const f = base!.files.get(`png/${safe(id)}@${scale}x.png`);
    if (restored.has(id) && f) { png.add(id); files[`png/${safe(id)}@${scale}x.png`] = f; }
  }
  manifest.renders = { svg: [...svg], png: { scale, ids: [...png] } };

  // Variable collections that are not approved keep the baseline's variables.
  const collections = items.filter((i) => i.kind === 'collection' && i.status !== 'approved').flatMap((i) => i.nodeIds);
  if (collections.length && manifest.variables) {
    const meta = manifest.variables.meta as unknown as VariablesMeta;
    const baseMeta = base?.manifest.variables?.meta as unknown as VariablesMeta | undefined;
    for (const cid of collections) {
      delete meta.variableCollections[cid];
      for (const [vid, v] of Object.entries(meta.variables)) if (v.variableCollectionId === cid) delete meta.variables[vid];
      if (baseMeta?.variableCollections[cid]) meta.variableCollections[cid] = baseMeta.variableCollections[cid]!;
      for (const [vid, v] of Object.entries(baseMeta?.variables ?? {})) if (v.variableCollectionId === cid) meta.variables[vid] = v;
    }
  }

  // An @1 export (what the engine reads); where it came from is noted for people.
  manifest.format = EXPORT_FORMAT;
  delete manifest.binding; delete manifest.changeSet; delete manifest.scope; delete manifest.baseline;
  manifest.composed = { changeSet: cs.id, from: next.version, baseline: base?.version ?? null, reverted: revert.length };
  manifest.pages.forEach((pg, i) => { files[pg.file] = JSON.stringify(pages[i]); });
  files['export.json'] = JSON.stringify(manifest);
  mkdirSync(join(outFile, '..'), { recursive: true });
  const tmp = `${outFile}.tmp`;
  writeFileSync(tmp, zip(files, (name) => name.endsWith('.png')));
  renameSync(tmp, outFile);
  return { file: outFile, taken, reverted: revert, version: new ExportReader(outFile).version };
}

// ---- 5. apply --------------------------------------------------------------------------------------------------------

export interface ApplyFiles { composed: string; target: string; backup: string }

export function applyFiles(p: ProjectRef, changeSetId: string): ApplyFiles {
  const ps = paths(p);
  const target = currentExport(p) ?? join(p.dir, 'figma-export.zip');
  if (relative(p.dir, target).startsWith('..')) throw new Error('figma.export in the config points outside the project.');
  return { composed: join(ps.exports, `apply-${changeSetId}.zip`), target, backup: join(ps.exports, `before-${changeSetId}.zip`) };
}

/** Step 1 of an apply job: compose, keep the current export aside, and put the composed one in its place. */
export function prepareApply(store: Store, p: ProjectRef, changeSetId: string, log: (m: string) => void): Composed {
  const cs = store.changeSetById(changeSetId);
  if (!cs || cs.status !== 'open') throw new Error(`This change set is ${cs?.status ?? 'unknown'}: only an open change set can be applied.`);
  const items = store.items(cs.id);
  if (!items.some((i) => i.status === 'approved')) throw new Error('Nothing is approved yet.');
  store.setChangeSetStatus(cs.id, 'applying');
  try {
    const f = applyFiles(p, changeSetId);
    const c = compose(store, p, changeSetId, f.composed);
    if (existsSync(f.target)) copyFileSync(f.target, f.backup);
    copyFileSync(f.composed, f.target);
    ensureExportConfigured(p, f.target);
    log(`Composed ${relative(p.dir, f.target)}: ${plural(items.filter((i) => i.status === 'approved').length, 'approved change')} applied, ${items.filter((i) => i.status !== 'approved').length} kept as synced before (${plural(c.reverted.length, 'Figma node')} put back).`);
    return c;
  } catch (err) {
    store.setChangeSetStatus(cs.id, 'open', `Apply failed: ${err instanceof Error ? err.message : String(err)}`);
    throw err;
  }
}

function ensureExportConfigured(p: ProjectRef, target: string) {
  const f = paths(p).config;
  const c = JSON.parse(readFileSync(f, 'utf8')) as { figma: { export?: string } };
  const rel = relative(p.dir, target).split('\\').join('/');
  if (c.figma.export !== rel) { c.figma.export = rel; writeJson(f, c); }
}

/** After the apply job: on success the composed export is the new baseline; on failure the previous export is back. */
export function finishApply(store: Store, p: ProjectRef, changeSetId: string, ok: boolean, by: string, error?: string): void {
  const cs = store.changeSetById(changeSetId);
  if (!cs) return;
  let f: ReturnType<typeof applyFiles> | undefined;
  try {
    f = applyFiles(p, changeSetId);
    if (ok && existsSync(f.composed)) {
      writeBaseline(p, f.composed, { changeSet: cs.id });
      for (const i of store.items(cs.id)) if (i.status === 'approved') store.setItemStatus(i.id, 'applied', i.decidedBy, i.source, i.note);
      store.setChangeSetStatus(cs.id, 'applied');
      store.event(p.id, by, 'changeset.applied', `Applied ${plural(store.items(cs.id).filter((i) => i.status === 'applied').length, 'approved change')}; the last sync moved forward.`, cs.id);
      rmSync(f.backup, { force: true });
      return;
    }
  } catch (err) {
    // Recording the result failed (a full disk, too many open files…): never leave the change set "applying".
    error = `${error ? `${error}; ` : ''}${err instanceof Error ? err.message : String(err)}`;
  }
  try { if (f && existsSync(f.backup)) copyFileSync(f.backup, f.target); } catch { /* the reason below still says it failed */ }
  store.setChangeSetStatus(cs.id, 'open', `Apply failed${error ? `: ${error}` : ''}. The previous export is back; apply again when ready.`);
  store.event(p.id, by, 'changeset.apply-failed', `Applying the change set failed${error ? `: ${error}` : ''}.`, cs.id);
  if (f) rmSync(f.backup, { force: true });
}

/**
 * At start, no job runs: a change set still "applying" was cut off (the app stopped, or recording the result failed).
 * If the composed export is in place, the apply went through, so it is finished as applied; otherwise the previous
 * export is put back and the change set reopens. Returns how many it repaired.
 */
export function recoverApplying(store: Store, p: ProjectRef, by = 'ds-sync'): number {
  let n = 0;
  for (const cs of store.changeSets(p.id, 20)) {
    if (cs.status !== 'applying') continue;
    let inPlace = false;
    try {
      const f = applyFiles(p, cs.id);
      inPlace = existsSync(f.composed) && existsSync(f.target) && readFileSync(f.composed).equals(readFileSync(f.target));
    } catch { /* not in place */ }
    finishApply(store, p, cs.id, inPlace, by, inPlace ? undefined : 'it was cut off before it finished');
    n++;
  }
  return n;
}

/** Plugin-facing baseline: fingerprints only (the plugin compares its scan with them). */
type PluginBaseline = { version: string | null; syncedAt: string | null; adopted?: boolean; sets: BaselineFile['sets']; collections: BaselineFile['collections'] };
let adoptedCache: { key: string; value: PluginBaseline } | undefined;

/**
 * The last sync, for the plugin. Before the first review there is no baseline file yet; the export the code was
 * generated from counts as the last sync then (ingest adopts it the same way), computed here without writing anything.
 */
export function pluginBaseline(p: ProjectRef): PluginBaseline {
  const b = readBaseline(p);
  if (b) return { version: b.version, syncedAt: b.syncedAt, sets: b.sets, collections: b.collections };
  const current = currentExport(p);
  if (current && existsSync(current)) {
    const st = statSync(current);
    const key = `${current}:${st.size}:${st.mtimeMs}`;
    if (adoptedCache?.key === key) return adoptedCache.value;
    try {
      const e = loadExport(current);
      const value: PluginBaseline = { version: e.version, syncedAt: e.manifest.exportedAt ?? null, adopted: true, ...fingerprintTables(fingerprintsOf(e)) };
      adoptedCache = { key, value };
      return value;
    } catch { /* unreadable: every component counts as new */ }
  }
  return { version: null, syncedAt: null, sets: {}, collections: {} };
}

/** "1 change", "2 changes". */
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Size of a file, for display. */
export const sizeOf = (f: string) => (existsSync(f) ? statSync(f).size : 0);
