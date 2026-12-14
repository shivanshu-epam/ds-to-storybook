// The studio's API (engine/src/studio/server.ts), its types, and the session token.
//
// The token comes in the link `ds-sync studio` printed (http://127.0.0.1:4600/#t=…). It is kept for reloads of this
// tab (sessionStorage) and removed from the address bar. Every /api call sends it in a header; the event stream, which
// cannot send headers, takes it in the query.

const KEY = 'ds-sync-token';
let token = '';

export function initToken(): void {
  const t = /(?:^#|&)t=([^&]+)/.exec(location.hash)?.[1];
  if (t) {
    token = decodeURIComponent(t);
    sessionStorage.setItem(KEY, token);
    history.replaceState(null, '', `${location.pathname}#/`);
  } else token = sessionStorage.getItem(KEY) ?? '';
  // A new link pasted into this tab: take its token and start again.
  window.addEventListener('hashchange', () => {
    const n = /(?:^#|&)t=([^&]+)/.exec(location.hash)?.[1];
    if (n) { sessionStorage.setItem(KEY, decodeURIComponent(n)); location.replace(`${location.pathname}#/`); location.reload(); }
  });
}
export const hasToken = () => !!token;
export const eventsUrl = () => `/api/events?t=${encodeURIComponent(token)}`;

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function api<T = unknown>(path: string, o: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { 'x-ds-sync-token': token };
  if (o.body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(path, { method: o.method ?? (o.body === undefined ? 'GET' : 'POST'), headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), credentials: 'same-origin' });
  const data = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new ApiError(data.error ?? `HTTP ${r.status}`, r.status);
  return data as T;
}
export const post = <T = unknown>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });

/** Uploads a zip with progress (fetch has no upload progress). */
export function uploadZip<T = unknown>(path: string, file: File, progress: (fraction: number) => void): Promise<T> {
  return new Promise((ok, fail) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) progress(e.loaded / e.total); };
    xhr.onload = () => {
      let d: { error?: string } = {};
      try { d = JSON.parse(xhr.responseText) as { error?: string }; } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) ok(d as T);
      else fail(new ApiError(d.error ?? `Upload failed (HTTP ${xhr.status})`, xhr.status));
    };
    xhr.onerror = () => fail(new ApiError('Upload failed: the app did not answer.', 0));
    xhr.open('POST', path);
    xhr.setRequestHeader('x-ds-sync-token', token);
    xhr.setRequestHeader('content-type', 'application/zip');
    xhr.send(file);
  });
}

/** A project's picture (chosen in the app, else a render from its design), for <img>; 404 when it has none. */
const coverSeen = new Map<string, number>();
export const coverUrl = (id: string) => `/render/p/${encodeURIComponent(id)}/cover${coverSeen.has(id) ? `?v=${coverSeen.get(id)}` : ''}`;
/** Sets a project's picture (PNG, JPEG, WebP or GIF, at most 4 MB), or with null goes back to the design's render. */
export async function setCover(id: string, file: File | null): Promise<void> {
  const r = await fetch(`/api/projects/${encodeURIComponent(id)}/cover`, { method: 'POST', headers: { 'x-ds-sync-token': token, 'content-type': file?.type || 'application/octet-stream' }, body: file ?? new Blob([]) });
  if (!r.ok) { let m = `Could not save the picture (HTTP ${r.status})`; try { m = ((await r.json()) as { error?: string }).error ?? m; } catch { /* not JSON */ } throw new ApiError(m, r.status); }
  coverSeen.set(id, Date.now());
}

// ---- types (as the server sends them) ----------------------------------------------------------------------------

export type ProjectStatus = 'not-set-up' | 'working' | 'changes-pending' | 'failing' | 'not-generated' | 'drift' | 'in-sync';
export interface Gate { id: string; title: string; status: string; value: string; details?: string[]; open?: string[]; groups?: GateGroup[] }
/** One kind of open item in a check, counted in full (engine/src/quality/quality.ts). */
export interface GateGroup { kind: string; count: number; componentCount: number; components: string[]; example?: string }

export interface ProjectSummary {
  id: string; name: string; dir: string; status: ProjectStatus; fileName: string | null; website?: boolean; screen?: boolean; components: number;
  gates: Gate[]; failing: string[]; pending: number; drift: number;
  changeSet: ({ id: string; status: ChangeSetStatus } & Counts) | null;
  lastJob: { name: string; status: string; ended: number | null } | null;
  failedJob: { id: number; name: string; ended: number | null } | null; baseline: string | null; plugin: number;
}

export interface Proposal {
  set: string; status?: string; by?: string; confidence?: number; description?: string; questions: string[];
  props: { figma: string; name?: string; description?: string; revision: boolean; ai?: { name?: string }; status?: string; confidence?: number }[];
  usage: boolean; code: boolean;
}

export interface ExportInfo {
  file: string; fileName: string; exportedAt: string; plugin: string; size: number; variables: boolean; renders: number;
  version?: string; composed?: unknown; error?: string;
  /** Read from a website instead of Figma. */
  website?: {
    url: string; pages: string[]; title?: string; scope?: string;
    found?: { components: number; variants: number; colors: number; textStyles: number; shadows: number; icons: number };
    named?: { by: 'rules' | 'claude'; cost?: number; summary?: string };
    sections?: { name: string }[];
  } | null;
  screen?: { nodeId: string; name: string; link: string; used: { name: string; uses: number; remote: boolean }[]; newParts: string[]; aiCost: number } | null;
}

export interface ProjectState {
  version: string; cwd: string; project: { id: string; name: string; dir: string };
  /** Whether a picture was chosen for the project in the app (otherwise its card shows a render from the design). */
  picture?: boolean;
  config: {
    fileKey: string; export?: string; targets: { target: string; outDir: string }[]; reactDir?: string;
    files?: { id: string; role: string; fileKey: string; export?: string; exportFound: boolean }[];
    project?: { snapshot: Record<string, string>; files: { id: string; fileName: string; version: string }[]; conflicts: { kind: string; name: string; files: string[]; detail: string }[]; library: { resolved: number; unresolved: { file: string; set: string; layer: string; instanceOf?: string }[] } } | null;
  } | null;
  figma: { source: 'export' | 'api' | 'none'; export: ExportInfo | null };
  keys: { figma: boolean; anthropic: boolean }; claude: boolean | null;
  /** Why the last AI run stopped (signed out, no credit), or null. */
  aiProblem?: string | null;
  /** Claude answered: a connection test passed, or the last AI step finished. */
  aiReady?: boolean;
  generated: { name?: string; components: number; version?: string } | null;
  quality: { gates: Gate[] } | null; tests: unknown; visual: boolean;
  /** Each generated package: name, version, whether npm would publish it, built, and its last release. */
  packages?: PackageInfo[];
  /** Files developers changed or added in the generated code, which the last build kept (per target). */
  handEdits?: { target: string; outDir: string; date: string; edits: HandEdit[] }[];
  changes: { from: string; to: string; components: { component: string; kinds: string[]; lines: string[] }[] } | null;
  triage: { level: 'auto' | 'review' | 'breaking'; reasons: string[] } | null;
  agents: { date?: string; model?: string; results?: { mode: string; written?: boolean; typeErrors?: unknown[]; offSystem?: unknown[]; a11y?: unknown[]; look?: { verdict: string }; costUsd?: number }[] } | null;
  agentReport: boolean; proposals: Proposal[]; lessons: number; storybook: string | null; job: JobSnapshot | null;
  plugin: string | null;
  baseline: { version: string; syncedAt: string; adopted: boolean; changeSet: string | null; sets: number } | null;
  changeSet: { id: string; status: ChangeSetStatus; items: number; pending: number } | null;
  pending: number; pluginConnections: PluginConnection[]; queued: number; jobProject: string | null;
}

export interface HandEdit { path: string; kind: 'kept' | 'merged' | 'conflict' | 'added' | 'orphan'; component?: string; what: string[] }

export interface PackageInfo {
  target: string; name: string; version: string; private: boolean; built: boolean;
  release: { version: string; date: string; changes: { kind: string; text: string; breaking?: boolean }[] } | null;
}

export interface PluginConnection { fileName: string | null; created: number; lastSeen: number | null }

export interface Counts { total: number; pending: number; approved: number; rejected: number }
export type ChangeSetStatus = 'analysing' | 'open' | 'applying' | 'applied' | 'failed' | 'superseded' | 'discarded';
export interface ChangeSet {
  id: string; projectId: string; source: 'app' | 'plugin'; status: ChangeSetStatus; exportFile: string; exportVersion: string;
  baselineVersion: string | null; fileName: string; createdBy: string | null; created: number; applied: number | null; note: string | null;
  counts?: Counts;
}
export type ItemStatus = 'pending' | 'approved' | 'rejected' | 'applied';
export interface Item {
  id: string; changeSetId: string; kind: 'component' | 'collection'; name: string; kinds: string[]; lines: string[]; nodeIds: string[];
  fingerprints: Record<string, { before?: string; after?: string }>; status: ItemStatus; note: string | null;
  decidedBy: string | null; decidedAt: number | null; source: string | null;
}
export interface Approval { id: number; itemId: string; decision: string; by: string; source: string; at: number; note: string | null }

export interface StepState { title: string; status: 'waiting' | 'running' | 'done' | 'warning' | 'failed' | 'skipped' | 'cancelled'; started?: number; ended?: number; note?: string }
export interface JobSnapshot { id: number; name: string; status: 'running' | 'done' | 'failed' | 'stopped'; started: number; ended?: number; steps: StepState[] }
export interface JobRow { id: number; projectId: string | null; name: string; status: string; started: number; ended: number | null; steps: StepState[] }
export interface EventRow { id: number; projectId: string | null; at: number; actor: string; type: string; message: string; ref: string | null; project?: string | null }
export interface QualityRow { id: number; at: number; version: string | null; gates: Gate[] }

export interface RegistryRow {
  name: string; title: string | null; buildingBlock: boolean; description: string; props: number; variants: number;
  figma: { id: string; name: string | null; page: string | null }[]; complete: boolean | null; knownIssues: number;
  status: 'synced' | 'change-pending' | 'drift' | 'approved'; open: number; storybook: string | null;
}
export interface ComponentDetail {
  name: string; title?: string; import?: string; buildingBlock?: boolean; description?: string;
  usage?: { status?: string; whenToUse?: string[]; whenNotToUse?: string[] };
  props?: { name: string; figma?: string; type?: string; description?: string }[];
  figma?: { fileKey?: string; nodeIds?: string[] }; complete?: boolean; knownIssues?: string[];
  sets: { id: string; name: string; page: string; variants: string[]; properties: { name: string; type: string }[] }[];
  open: { gate: string; text: string }[];
  history: (Item & { changeSet: { id: string; created: number; status: string } })[];
  storybook: string | null; figmaUrl: string | null;
}
export interface SyncInfo {
  export: { fileName: string | null; version: string | null; exportedAt: string | null; composed: unknown } | null;
  baseline: { version: string; syncedAt: string; adopted: boolean; changeSet: string | null } | null;
  generated: { version: string | null; at: number | null } | null;
  changeSets: (ChangeSet & { items: { name: string; status: ItemStatus; kinds: string[] }[] })[];
  jobs: JobRow[]; quality: QualityRow[];
}
export interface Settings {
  name: string; seed: string; theme: 'light' | 'dark' | 'system'; version: string;
  /** The app build the server started with (see server.ts appBuildAtStart); missing from servers older than this check. */
  app?: string | null;
  // The profile: who you are and Check & fix's defaults (kept in ~/.ds-sync/studio.db; the CLI reads the same).
  role: string; roles?: { id: string; label: string }[];
  aiBudgetCall: number; aiBudgetRun: number; checkAi: boolean; aiVerdicts: boolean; aiAutoAccept: boolean; checkRounds: number; shareLearning: boolean;
}

// ---- ds-sync check: the accuracy account ----------------------------------------------------------------------------

/** unmeasured: this computer's browser cannot compare it (text in a platform font such as Apple's SF Pro): neither a match nor open. */
export type FindingStatus = 'open' | 'fixed' | 'explained' | 'accepted' | 'unmeasured';
export type FindingClass = 'generator' | 'design' | 'renderer' | 'setup' | 'needs-decision';
export interface Finding {
  id: string; dimension: string; component: string; set?: string; variant?: string; layer?: string; property: string;
  nodeId?: string; values?: Record<string, string>; copy?: number; type?: string;
  expected?: string; actual?: string; class: FindingClass; fix: 'override' | 'none'; status: FindingStatus; reason: string;
  /** The font the browser lacks that explains it (class "setup"). */
  font?: string;
  /** It matches only because a fix pins a size Figma works out from the content: open until the generator gets it right. */
  debt?: 'pinned';
}
export interface Verdict { verdict: 'accept' | 'fix-code' | 'fix-figma'; confidence: number; reason: string; findings: string[]; by: string; date: string }
/** The visual check, every variant (Quality > Visual report). */
export interface VisualRow {
  component: string; nodeId: string | null; name: string; diff: number; cause: string | null; detail: string | null;
  result: 'match' | 'explained' | 'accepted' | 'differs' | 'error'; ok: boolean; error: string | null;
  figmaSize: [number, number] | null; codeSize: [number, number] | null; figma: string | null; code: string | null; diffImage: string | null;
}
export interface VisualInfo { version: string | null; outOfDate: boolean; results: VisualRow[]; report: string | null }
export interface DimensionCount { checked: number; matching: number; fixed: number; explained: number; accepted: number; open: number; unmeasured?: number; run: boolean }
export interface StyleFixRow {
  id: string; set: string; component: string; layer: string; type?: string; when: Record<string, string>; property: string; value: string;
  figma: number | string; was?: string; findings: string[]; status: 'auto' | 'accepted' | 'rejected'; reason: string; by?: string; date: string;
  arm?: string; copy?: number;
}
export interface AcceptedRow { set: string; component: string; finding: string; reason: string; summary?: string; by?: string; date: string }
export interface FindingsInfo {
  accuracy: { figma: { fileKey: string; version: string }; date: string; accurate: boolean; dimensions: Record<string, DimensionCount>; findings: Finding[]; notChecked: { name: string; reason: string }[] } | null;
  /** Per Figma variant (node id): the visual check's renders, when it ran with Figma's renders. */
  renders?: Record<string, { figma?: string; code?: string; diff?: string; pct?: number }>;
  /** Font families the browser did not have in the last layer check. */
  fonts?: string[];
  /** The AI's suggestion per variant (component|nodeId), while its differences are still the ones it judged. */
  verdicts?: Record<string, Verdict>;
  /** Whether the AI suggests after each check, and whether Claude Code is there (null: not known yet). */
  ai?: { verdicts: boolean; claude: boolean | null; problem?: string };
  fixes: StyleFixRow[];
  accepted: AcceptedRow[];
  run: { date: string | null; rounds: { round: number; open: number; fixable: number; added: number; removed: number }[]; stopped: string | null; added: number; removed: number } | null;
  report: boolean;
}
