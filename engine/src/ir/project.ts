/**
 * A project of several Figma files, one design system (figma.files): each file is read exactly as a single file is
 * (discover, extractIR, its own export or the REST API), then the project view presents them to the generator as one
 * IR:
 *
 *   component sets   in build order (foundations, components, icons, patterns), each tagged with its file
 *   duplicates       a component name in two files stops the run (duplicates: error, the default), or the first
 *                    file's is kept (prefer-first); either way it is reported
 *   variables        merged by name, the first file in precedence order winning; a name two files define
 *                    differently is reported as a conflict (with the values when the files' variables are read)
 *   library use      an instance whose main component lives in another file (remote) is pointed at that file's
 *                    variant, found by the component key (node ids differ per file; keys do not)
 *   snapshot         the version of every file read, kept with the IR (ir.files) and in .ds-sync/project.json
 *
 * ProjectReader sends each Figma call to the file that owns the node, so renders, icons and variables come from the
 * right file without the rest of ds-sync knowing there are several.
 */
import type { FigmaFileRef } from '../config.ts';
import type { Discovery } from '../discover/discover.ts';
import { FILE_ROLES } from '../config.ts';
import type { FigmaReader, FigmaRenderer } from '../figma/client.ts';
import type { FileResponse, LocalVariablesResponse, NodesResponse, StyleMeta } from '../figma/types.ts';
import type { FigmaIR, IRComponentSet, IRVariable } from './types.ts';

export interface FileIR { ref: FigmaFileRef; ir: FigmaIR }

export interface ProjectConflict {
  kind: 'duplicate' | 'token' | 'node-id';
  /** The component, token or node. */
  name: string;
  /** File ids involved, the one that won first. */
  files: string[];
  detail: string;
}

export interface ProjectView {
  ir: FigmaIR;
  /** File id → version read. */
  snapshot: Record<string, string>;
  conflicts: ProjectConflict[];
  /** Library instances: found in another file by key, or not found (rendered as a plain box, like a missing set). */
  library: { resolved: number; unresolved: { file: string; set: string; layer: string; instanceOf?: string }[] };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** File ids in token precedence: the configured list first, then build order. */
export function precedence(files: FigmaFileRef[], tokenPrecedence: string[] = []): string[] {
  const order = files.map((f, i) => ({ f, i })).sort((a, b) => FILE_ROLES.indexOf(a.f.role) - FILE_ROLES.indexOf(b.f.role) || a.i - b.i).map(({ f }) => f.id);
  return [...tokenPrecedence.filter((id) => order.includes(id)), ...order.filter((id) => !tokenPrecedence.includes(id))];
}

export class DuplicateComponentsError extends Error {
  constructor(public conflicts: ProjectConflict[]) {
    super(`Two Figma files define a component of the same name: ${conflicts.map((c) => `"${c.name}" (${c.files.join(', ')})`).join('; ')}. Rename one in Figma, exclude one (generate.overrides.sets), or set "figma.duplicates": "prefer-first" to keep the first file's.`);
  }
}

export function projectView(input: FileIR[], o: { tokenPrecedence?: string[]; duplicates?: 'error' | 'prefer-first' } = {}): ProjectView {
  if (!input.length) throw new Error('No Figma files to read.');
  const files = input.map((x) => x.ref);
  const byId = new Map(input.map((x) => [x.ref.id, x]));
  const order = precedence(files);
  const ordered = order.map((id) => byId.get(id)!);
  const primary = ordered.find((x) => x.ref.role === 'components') ?? ordered[0]!;
  const conflicts: ProjectConflict[] = [];

  // Component sets, in build order; duplicates by name.
  const components: IRComponentSet[] = [];
  const owner = new Map<string, string>(); // normalised name → file id
  const dupes: ProjectConflict[] = [];
  for (const { ref, ir } of ordered) {
    for (const set of ir.components) {
      const n = norm(set.name);
      const first = owner.get(n);
      if (first) {
        const c: ProjectConflict = { kind: 'duplicate', name: set.name, files: [first, ref.id], detail: o.duplicates === 'prefer-first' ? `kept ${first}'s; ${ref.id}'s is not generated` : 'both files define it' };
        dupes.push(c);
        continue;
      }
      owner.set(n, ref.id);
      components.push({ ...set, fileKey: ref.fileKey });
    }
  }
  if (dupes.length && o.duplicates !== 'prefer-first') throw new DuplicateComponentsError(dupes);
  conflicts.push(...dupes);

  // The same node id in two files: Figma ids are per file, so this happens; renders go to the first file's.
  const nodeFile = new Map<string, string>();
  for (const set of components) {
    const ref = files.find((f) => f.fileKey === set.fileKey)!;
    {
      for (const id of [set.nodeId, ...set.variants.map((v) => v.nodeId)]) {
        const was = nodeFile.get(id);
        if (was && was !== ref.id) conflicts.push({ kind: 'node-id', name: id, files: [was, ref.id], detail: `node ${id} is in both files; renders of it come from ${was}` });
        else nodeFile.set(id, ref.id);
      }
    }
  }

  // Library instances: the variant with that key, in whichever file defines it.
  const byKey = new Map<string, { nodeId: string; set: string }>();
  for (const set of components) for (const v of set.variants) if (v.key && !byKey.has(v.key)) byKey.set(v.key, { nodeId: v.nodeId, set: set.name });
  const library: ProjectView['library'] = { resolved: 0, unresolved: [] };
  const fileOfSet = new Map(components.map((s) => [s, files.find((f) => f.fileKey === s.fileKey)!.id]));
  const out = components.map((set) => {
    const local = new Set(set.variants.map((v) => v.nodeId));
    let changed = false;
    const variants = set.variants.map((v) => ({
      ...v,
      parts: v.parts.map((p) => {
        if (p.type !== 'INSTANCE' || !p.remote || p.icon || !p.instanceKey || local.has(p.instanceComponentId ?? '')) return p;
        const hit = byKey.get(p.instanceKey);
        if (!hit) {
          if (!library.unresolved.some((u) => u.set === set.name && u.layer === p.path)) library.unresolved.push({ file: fileOfSet.get(set)!, set: set.name, layer: p.path, ...(p.instanceOf ? { instanceOf: p.instanceOf } : {}) });
          return p;
        }
        library.resolved++;
        changed = true;
        return { ...p, instanceComponentId: hit.nodeId };
      }),
    }));
    return changed ? { ...set, variants } : set;
  });

  // Variables, by name: the first file in precedence order wins; a different definition is a conflict.
  const tokenOrder = precedence(files, o.tokenPrecedence).map((id) => byId.get(id)!);
  const vByName: Record<string, IRVariable> = {};
  const vById: Record<string, IRVariable> = {};
  const from = new Map<string, string>();
  for (const { ref, ir } of tokenOrder) {
    for (const [name, v] of Object.entries(ir.variables.byName)) {
      const was = vByName[name];
      if (!was) { vByName[name] = v; from.set(name, ref.id); continue; }
      if (was.cssVar !== v.cssVar || was.collection !== v.collection) {
        conflicts.push({ kind: 'token', name, files: [from.get(name)!, ref.id], detail: `${from.get(name)} has ${was.collection}${was.cssVar ? ` (${was.cssVar})` : ''}, ${ref.id} has ${v.collection}${v.cssVar ? ` (${v.cssVar})` : ''}; ${from.get(name)}'s is used` });
      }
    }
    for (const [id, v] of Object.entries(ir.variables.byId)) vById[id] ??= v;
  }
  const sources = new Set(input.map((x) => x.ir.variables.source));
  const notes = input.map((x) => x.ir.variables.note && `${x.ref.id}: ${x.ir.variables.note}`).filter(Boolean);

  const styles = new Map<string, NonNullable<FigmaIR['styles']>[number]>();
  for (const { ir } of ordered) for (const st of ir.styles ?? []) if (!styles.has(st.id)) styles.set(st.id, st);

  const snapshot = Object.fromEntries(ordered.map(({ ref, ir }) => [ref.id, ir.version]));
  return {
    ir: {
      irVersion: 1,
      fileKey: primary.ir.fileKey,
      fileName: primary.ir.fileName,
      version: primary.ir.version,
      lastModified: ordered.map((x) => x.ir.lastModified).sort().at(-1) ?? primary.ir.lastModified,
      variables: {
        source: sources.has('rest') ? 'rest' : sources.has('export') ? 'export' : 'none',
        ...(notes.length ? { note: notes.join(' ') } : {}),
        byId: vById, byName: vByName,
      },
      components: out,
      ...(styles.size ? { styles: [...styles.values()] } : {}),
      missing: ordered.flatMap(({ ref, ir }) => ir.missing.map((m) => ({ ...m, reason: `${ref.id}: ${m.reason}` }))),
      files: ordered.map(({ ref, ir }) => ({ id: ref.id, role: ref.role, fileKey: ref.fileKey, fileName: ir.fileName, version: ir.version })),
    },
    snapshot,
    conflicts,
    library,
  };
}

type Variables = LocalVariablesResponse['meta'];

/** The files' variables as one response, by precedence: a variable (collection/name) the first file defines wins; a
 * later file's different values are a conflict. Collections merge by name (modes from the first). */
export function mergeLocalVariables(list: { id: string; res: LocalVariablesResponse }[]): { res: LocalVariablesResponse; conflicts: ProjectConflict[] } {
  const meta: Variables = { variables: {}, variableCollections: {} };
  const conflicts: ProjectConflict[] = [];
  const collByName = new Map<string, string>(); // collection name → kept collection id
  const seen = new Map<string, { file: string; values: string }>(); // collection/name → first
  for (const { id, res } of list) {
    const remap = new Map<string, string>();
    for (const [cid, c] of Object.entries(res.meta.variableCollections)) {
      const kept = collByName.get(c.name);
      if (kept) { remap.set(cid, kept); continue; }
      collByName.set(c.name, cid);
      meta.variableCollections[cid] = c;
    }
    for (const [vid, v] of Object.entries(res.meta.variables)) {
      const coll = res.meta.variableCollections[v.variableCollectionId]?.name ?? '';
      const key = `${coll}/${v.name}`;
      const values = JSON.stringify(Object.values(v.valuesByMode));
      const was = seen.get(key);
      if (was) {
        if (was.values !== values) conflicts.push({ kind: 'token', name: key, files: [was.file, id], detail: `${id}'s values differ from ${was.file}'s; ${was.file}'s are used` });
        continue;
      }
      seen.set(key, { file: id, values });
      if (meta.variables[vid]) continue; // an id two files share: the first file's
      const cid = remap.get(v.variableCollectionId) ?? v.variableCollectionId;
      meta.variables[vid] = { ...v, variableCollectionId: cid };
      const c = meta.variableCollections[cid] as (Variables['variableCollections'][string] & { variableIds?: string[] }) | undefined;
      if (c && remap.has(v.variableCollectionId) && Array.isArray(c.variableIds)) c.variableIds = [...c.variableIds, vid];
    }
  }
  return { res: { meta } as LocalVariablesResponse, conflicts };
}

type Reader = FigmaReader & Partial<FigmaRenderer>;

/**
 * One Figma reader over several files. Calls go to the file that owns the node (learnt from the project's IR);
 * a node no file is known to own goes to the file the caller named. Variables of the primary file are the merged
 * variables of all of them.
 */
export class ProjectReader implements FigmaReader, FigmaRenderer {
  private owner = new Map<string, string>(); // node id → file id
  private versions: Record<string, string> = {};
  private urls = new Map<string, string>(); // render URL → file id
  readonly conflicts: ProjectConflict[] = [];

  constructor(readonly files: { ref: FigmaFileRef; reader: Reader }[], private o: { tokenPrecedence?: string[] } = {}) {}

  get primary() { return this.files.find((f) => f.ref.role === 'components') ?? this.files[0]!; }

  /** Nodes a file owns that the IR does not list (discovery's frames: example screens). */
  learnNodes(fileId: string, ids: string[]): void { for (const id of ids) if (!this.owner.has(id)) this.owner.set(id, fileId); }

  /** Which file owns which node, from the project's IR (and the version of each file). */
  learn(ir: FigmaIR): void {
    for (const f of ir.files ?? []) this.versions[f.id] = f.version;
    for (const set of ir.components) {
      const file = this.files.find((f) => f.ref.fileKey === (set.fileKey ?? ir.fileKey))?.ref.id;
      if (!file) continue;
      const own = (id?: string) => { if (id && !this.owner.has(id)) this.owner.set(id, file); };
      own(set.nodeId);
      for (const d of set.docFrames) own(d.nodeId);
      for (const v of set.variants) {
        own(v.nodeId);
        for (const p of v.parts) {
          own(p.nodeId);
          // A library instance resolved to another file's variant is owned there (learnt with that set).
          if (p.icon || !p.remote) own(p.instanceComponentId);
        }
      }
    }
  }

  private byKey(fileKey: string) { return this.files.find((f) => f.ref.fileKey === fileKey) ?? this.primary; }
  private versionOf(f: { ref: FigmaFileRef }, fileKey: string, version?: string) { return f.ref.fileKey === fileKey && version ? version : this.versions[f.ref.id]; }

  /** Splits ids by the file that owns them (unknown ids: the file named). */
  private split(fileKey: string, ids: string[]) {
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const f = this.owner.get(id) ?? this.byKey(fileKey).ref.id;
      groups.set(f, [...(groups.get(f) ?? []), id]);
    }
    return [...groups].map(([id, list]) => ({ f: this.files.find((x) => x.ref.id === id)!, ids: list }));
  }

  file(fileKey: string, depth?: number, version?: string): Promise<FileResponse> { return this.byKey(fileKey).reader.file(this.byKey(fileKey).ref.fileKey, depth, version); }
  fileWithIds(fileKey: string, ids: string[], version?: string): Promise<FileResponse> { return this.byKey(fileKey).reader.fileWithIds(this.byKey(fileKey).ref.fileKey, ids, version); }

  async nodes(fileKey: string, ids: string[], version?: string, depth?: number): Promise<NodesResponse> {
    const groups = this.split(fileKey, ids);
    if (!groups.length) return this.byKey(fileKey).reader.nodes(fileKey, [], version, depth);
    const parts = await Promise.all(groups.map(({ f, ids: list }) => f.reader.nodes(f.ref.fileKey, list, this.versionOf(f, fileKey, version), depth)));
    const base = parts[groups.findIndex((g) => g.f.ref.fileKey === fileKey)] ?? parts[0]!;
    return { ...base, nodes: Object.assign({}, ...parts.map((p) => p.nodes)) as NodesResponse['nodes'] };
  }

  async localVariables(fileKey: string): Promise<LocalVariablesResponse> {
    if (fileKey !== this.primary.ref.fileKey) return this.byKey(fileKey).reader.localVariables(fileKey);
    const order = precedence(this.files.map((f) => f.ref), this.o.tokenPrecedence);
    const list: { id: string; res: LocalVariablesResponse }[] = [];
    for (const id of order) {
      const f = this.files.find((x) => x.ref.id === id)!;
      try { list.push({ id, res: await f.reader.localVariables(f.ref.fileKey) }); } catch { /* a file without variables (or without access): the others' */ }
    }
    if (!list.length) throw new Error('No Figma file of the project has variables that can be read.');
    const { res, conflicts } = mergeLocalVariables(list);
    this.conflicts.push(...conflicts.filter((c) => !this.conflicts.some((x) => x.name === c.name && x.kind === c.kind)));
    return res;
  }

  seenStyles(): Record<string, StyleMeta> {
    return Object.assign({}, ...[...this.files].reverse().map((f) => f.reader.seenStyles?.() ?? {})) as Record<string, StyleMeta>;
  }

  async images(fileKey: string, ids: string[], format: 'svg' | 'png', version?: string, scale?: number): Promise<{ images: Record<string, string | null> }> {
    const images: Record<string, string | null> = {};
    for (const { f, ids: list } of this.split(fileKey, ids)) {
      if (!f.reader.images) { for (const id of list) images[id] = null; continue; }
      const got = (await f.reader.images(f.ref.fileKey, list, format, this.versionOf(f, fileKey, version), scale)).images;
      for (const [id, url] of Object.entries(got)) {
        if (!url) { images[id] = null; continue; }
        // Two exports name their renders alike: the URL carries its file.
        const tagged = `ds-sync-file:${f.ref.id}|${url}`;
        this.urls.set(tagged, f.ref.id);
        images[id] = tagged;
      }
    }
    return { images };
  }

  private route(url: string): { reader: Reader; url: string } {
    const m = /^ds-sync-file:([^|]+)\|(.*)$/s.exec(url);
    const f = m ? this.files.find((x) => x.ref.id === m[1]) : undefined;
    return f ? { reader: f.reader, url: m![2]! } : { reader: this.primary.reader, url };
  }

  fetchText(url: string): Promise<string> { const r = this.route(url); return r.reader.fetchText!(r.url); }
  fetchBinary(url: string): Promise<Buffer> { const r = this.route(url); return r.reader.fetchBinary!(r.url); }
}

/** The files' discoveries as one, for reports and later commands (review, eval, agent-test): a non-primary file's set
 * ids carry its prefix ("patterns.12:34"), as its targets do (auto.patterns.12:34); frame and page ids stay Figma's. */
export function mergeDiscoveries(list: { ref: FigmaFileRef; d: Discovery; prefix: string }[], keep: (targetId: string) => boolean = () => true): Discovery {
  const first = list.find((x) => x.prefix === '') ?? list[0]!;
  const id = (prefix: string, x: string) => `${prefix}${x}`;
  return {
    fileKey: first.d.fileKey,
    fileName: first.d.fileName,
    version: first.d.version,
    pages: list.flatMap(({ ref, d, prefix }) => d.pages.map((p) => ({ ...p, name: prefix ? `${ref.id}: ${p.name}` : p.name }))),
    sets: list.flatMap(({ d, prefix }) => d.sets.filter((s) => keep(`auto.${id(prefix, s.id)}`)).map((s) => ({ ...s, id: id(prefix, s.id) }))),
    frames: list.flatMap(({ d }) => d.frames),
    proposals: list.flatMap(({ d, prefix }) => d.proposals
      .map((p) => ({ ...p, sets: Object.fromEntries(Object.entries(p.sets).map(([role, s]) => [role, id(prefix, s)])) }))
      .filter((p) => Object.values(p.sets).every((s) => keep(`auto.${s}`)))),
    review: list.flatMap(({ ref, d, prefix }) => d.review.map((r) => (prefix ? { ...r, item: `${ref.id}: ${r.item}` } : r))),
  };
}

/** What ds-sync writes to .ds-sync/project.json: the versions read, what conflicted, the library links, and which
 * file owns the frames discovery found (so later commands render them from the right file). */
export interface ProjectRecord {
  snapshot: Record<string, string>;
  files: NonNullable<FigmaIR['files']>;
  conflicts: ProjectConflict[];
  library: ProjectView['library'];
  frames: Record<string, string[]>;
}
