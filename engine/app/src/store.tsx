// App-wide state: settings (name, theme), the project list, the running job and its log (from the event stream), and
// a `tick` that changes whenever the server says something changed, so screens refetch.
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';

import { api, ApiError, eventsUrl, hasToken, type JobSnapshot, type ProjectSummary, type Settings } from './api.ts';
import { applyTheme } from './theme/runtime.ts';
import { DEFAULT_SEED } from './theme/scheme.ts';

interface Snack { id: number; text: string; action?: { label: string; run: () => void } }

interface App {
  settings: Settings | null;
  saveSettings: (s: Partial<Settings>) => Promise<void>;
  projects: ProjectSummary[] | null;
  home: string | null;
  job: JobSnapshot | null;
  jobProject: string | null;
  queued: number;
  log: string[];
  tick: number;
  refresh: () => void;
  toast: (text: string, action?: Snack['action']) => void;
  snack: Snack | null;
  connected: boolean;
}

const Ctx = createContext<App | null>(null);
export const useApp = (): App => useContext(Ctx)!;

const LOG_MAX = 4000;

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [home, setHome] = useState<string | null>(null);
  const [job, setJob] = useState<JobSnapshot | null>(null);
  const [jobProject, setJobProject] = useState<string | null>(null);
  const [queued, setQueued] = useState(0);
  const [log, setLog] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const [snack, setSnack] = useState<Snack | null>(null);
  const [connected, setConnected] = useState(true);
  const lastJob = useRef(0);

  const toast = useCallback((text: string, action?: Snack['action']) => setSnack({ id: Date.now(), text, action }), []);
  useEffect(() => {
    if (!snack) return;
    const t = setTimeout(() => setSnack(null), snack.action ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [snack]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!hasToken()) return;
    api<Settings>('/api/settings').then((s) => { setSettings(s); applyTheme(s.seed, s.theme); }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!hasToken()) return;
    api<{ home: string; projects: ProjectSummary[] }>('/api/projects').then((r) => { setProjects(r.projects); setHome(r.home); }).catch((e: ApiError) => toast(e.message));
    api<{ current: JobSnapshot | null; jobProject: string | null; queued: number }>('/api/jobs').then((r) => { setJob(r.current); setJobProject(r.jobProject); setQueued(r.queued); }).catch(() => {});
  }, [tick, toast]);

  useEffect(() => {
    if (!hasToken()) return;
    const es = new EventSource(eventsUrl());
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('job', (e) => {
      const j = JSON.parse((e as MessageEvent<string>).data) as JobSnapshot;
      if (j.id !== lastJob.current) { lastJob.current = j.id; setLog([]); }
      setJob(j);
      if (j.status !== 'running') setTick((t) => t + 1);
      else api<{ jobProject: string | null; queued: number }>('/api/jobs').then((r) => { setJobProject(r.jobProject); setQueued(r.queued); }).catch(() => {});
    });
    es.addEventListener('step', (e) => {
      const s = JSON.parse((e as MessageEvent<string>).data) as { index: number } & JobSnapshot['steps'][number];
      setJob((j) => (j ? { ...j, steps: j.steps.map((x, i) => (i === s.index ? { ...x, ...s } : x)) } : j));
    });
    es.addEventListener('log', (e) => {
      const line = JSON.parse((e as MessageEvent<string>).data) as string;
      setLog((l) => (l.length >= LOG_MAX ? [...l.slice(-LOG_MAX / 2), line] : [...l, line]));
    });
    es.addEventListener('state', () => setTick((t) => t + 1));
    return () => es.close();
  }, []);

  const saveSettings = useCallback(async (s: Partial<Settings>) => {
    await api('/api/settings', { method: 'POST', body: s });
    setSettings((old) => {
      const next = { ...(old ?? { name: '', seed: DEFAULT_SEED, theme: 'system', version: '', role: '', aiBudgetCall: 0.3, aiBudgetRun: 2, checkAi: false, checkRounds: 3, shareLearning: false }), ...s } as Settings;
      applyTheme(next.seed, next.theme);
      return next;
    });
  }, []);

  return (
    <Ctx.Provider value={{ settings, saveSettings, projects, home, job, jobProject, queued, log, tick, refresh, toast, snack, connected }}>
      {children}
    </Ctx.Provider>
  );
}

/** Fetches a path, again whenever the server reports a change (tick) or `deps` change. */
export function useApi<T>(path: string | null): { data: T | undefined; error: string | undefined; reload: () => void } {
  const { tick } = useApp();
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();
  const [local, setLocal] = useState(0);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    if (shown.current !== path) { setData(undefined); setError(undefined); shown.current = path; }
    api<T>(path).then((d) => { if (live) { setData(d); setError(undefined); } }).catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [path, tick, local]);
  return { data, error, reload: useCallback(() => setLocal((n) => n + 1), []) };
}
