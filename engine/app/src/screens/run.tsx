// Running jobs. The long ones (Rebuild & check, reading a website or a screen again) are confirmed first, saying what
// they do, how long the last one took, whether they can spend money on Claude, and whether another job must end first. The short single steps (in the project's More menu) start at once.
import { Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { api, type JobRow, post, type ProjectState } from '../api.ts';
import { go, href } from '../router.ts';
import { useApp } from '../store.tsx';
import { Dialog, dur, type IconName, JOB_NAMES } from '../ui.tsx';

export const RUN_ALL_HELP = 'Regenerates the components and stories from the source, checks every layer against the design and fixes what differs, then runs the story tests, the visual check and the scores. Storybook stays open.';

export const STEPS: { job: string; label: string; icon: IconName; help: string }[] = [
  { job: 'generate', label: 'Rebuild code only', icon: 'code', help: 'Components and stories, no checks' },
  { job: 'tests', label: 'Story tests', icon: 'fact_check', help: 'Render, interactions and accessibility' },
  { job: 'visual', label: 'Visual check', icon: 'compare', help: 'Every variant\'s pixels against the design' },
  { job: 'quality', label: 'Refresh scores', icon: 'quality', help: 'From the last results, in seconds' },
];

type Toast = (t: string, a?: { label: string; run: () => void }) => void;

export async function runJob(id: string, job: string, options: Record<string, unknown>, toast: Toast) {
  try {
    await post(`/api/projects/${id}/run`, { job, options });
    toast(`${JOB_NAMES[job] ?? job}: started.`, { label: 'Watch', run: () => go(href(id, 'activity')) });
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/** A long job to confirm: which project, what it does, and what to start. */
export interface LongRun { projectId: string; projectName: string; job: string; options?: Record<string, unknown>; title: string; does: string[] }

let ask: ((r: LongRun) => void) | null = null;
/** Opens the confirmation for a long job (the host is in the app's frame). */
export const confirmRun = (r: LongRun) => ask?.(r);
/** Rebuild & check, confirmed. */
export const confirmRebuild = (projectId: string, projectName?: string) => confirmRun({
  projectId, projectName: projectName ?? '', job: 'check', title: projectName ? `Rebuild & check ${projectName}?` : 'Rebuild & check this project?',
  does: ['Regenerates the components and stories from the source', 'Checks every layer against the design and fixes what differs', 'Runs the story tests and the visual check, then refreshes the scores'],
});

/** The AI pass, confirmed: Rebuild & check with Claude for the differences the built-in fixer could not close. Each
 *  fix Claude proposes is kept only when the next measurement confirms it. */
export const confirmAiFix = (projectId: string, projectName?: string, open?: number) => confirmRun({
  projectId, projectName: projectName ?? '', job: 'check', options: { ai: true }, title: open ? `Let AI fix the ${open.toLocaleString()} open difference${open === 1 ? '' : 's'}?` : 'Let AI fix what is left?',
  does: [
    'Rebuilds and checks every layer against the design, as Rebuild & check does',
    'For each difference the built-in fixer could not close, Claude proposes a fix from Figma\'s values and what was measured',
    'A fix is kept only when the next measurement confirms it; one that changes nothing or breaks something is undone',
    'Differences that are the design\'s (not the code\'s) stay for you: accept them or fix them in Figma',
  ],
});

/** How long the last finished run of the same job took on this project, as "18 min"; with the rebuild that follows a
 *  read of a website or screen added in. Null when it never ran. */
function useLastDuration(r: LongRun | null): string | null | undefined {
  const [d, setD] = useState<string | null>();
  useEffect(() => {
    setD(undefined);
    if (!r) return;
    void api<JobRow[]>(`/api/projects/${r.projectId}/jobs`).then((rows) => {
      const took = (name: string) => { const j = rows.find((x) => x.name === name && x.status === 'done' && x.ended); return j ? j.ended! - j.started : null; };
      const own = took(r.job);
      const then = r.options?.everything === true ? took('check') : 0;
      setD(own === null || then === null ? null : dur(1, 1 + own + then));
    }).catch(() => setD(null));
  }, [r]);
  return d;
}

export function RunConfirmHost() {
  const { settings, job, jobProject, projects, toast } = useApp();
  const [r, setR] = useState<LongRun | null>(null);
  useEffect(() => { ask = setR; return () => { ask = null; }; }, []);
  const last = useLastDuration(r);
  if (!r) return null;
  const close = () => setR(null);
  const busy = job?.status === 'running' ? projects?.find((p) => p.id === jobProject)?.name ?? 'another project' : null;
  const usesFixer = r.job === 'check' || r.options?.everything === true;
  // This run's choice wins (Fix with AI); otherwise the setting in Settings → AI & spending.
  const ai = usesFixer && (r.options?.ai === true || (r.options?.ai === undefined && settings?.checkAi));
  const start = async () => { close(); await runJob(r.projectId, r.job, r.options ?? {}, toast); };
  return (
    <Dialog open onClose={close} headline={r.title} primary={{ label: 'Start', onClick: () => void start(), disabled: !!busy }}>
      <ul className="plain-list run-does">{r.does.map((x) => <li key={x}>{x}</li>)}</ul>
      <dl className="facts">
        <dt>Time</dt>
        <dd>{last === undefined ? '…' : last ? `About ${last}, going by the last run. You can keep working.` : 'Minutes for a few components, 20 minutes or more for a large design system. You can keep working.'}</dd>
        <dt>Cost</dt>
        <dd>{ai ? <>Uses Claude for what the built-in fixes leave open: <b>up to ${settings!.aiBudgetRun.toFixed(2)}</b> this run (at most ${settings!.aiBudgetCall.toFixed(2)} a component). <a href="#/settings/ai">Change the caps</a></> : <>Free: fixes are made without AI (<a href="#/settings/ai">Settings → AI &amp; spending</a>).</>}</dd>
        {busy && <><dt>Wait</dt><dd>A job is running for {busy}. Start this one when it ends (the top bar shows its progress).</dd></>}
      </dl>
      <Text size="small" secondary tagName="p">Nothing outside the project's folder changes. Activity shows each step as it runs.</Text>
    </Dialog>
  );
}

export type Targets = 'react' | 'web-components' | 'both';
/** The project's output, as the jobs that read a source again want it. */
export const targetsOf = (s: ProjectState): { targets: Targets; dir: string } => ({
  targets: s.config!.targets.length > 1 ? 'both' : (s.config!.targets[0]?.target as Targets | undefined) ?? 'react', dir: s.config!.targets[0]?.outDir ?? 'storybook',
});

/** "Get the latest from the source", per source: read the website or screen again (then rebuild), or upload a newer
 *  Figma export (then review what changed). Null until the project has a source. */
export function refreshAction(p: { id: string; name: string }, s: ProjectState | undefined, opts: { pages?: number; ai?: boolean; scope?: 'section' | 'site' } = {}):
  { label: string; icon: IconName; href?: string; run?: () => void } | null {
  const ex = s?.figma.export;
  if (!s?.config || !ex) return null;
  if (ex.website) {
    const url = ex.website.url;
    return { label: 'Read the website again', icon: 'refresh', run: () => confirmRun({
      projectId: p.id, projectName: p.name, job: 'from-website', title: `Read ${url.replace(/^https?:\/\//, '').replace(/\/$/, '')} again?`,
      options: { url, pages: opts.pages ?? (ex.website!.pages.length || 10), scope: opts.scope ?? (ex.website!.scope === '/' ? 'site' : 'section'), ai: opts.ai ?? false, budget: 0.5, ...targetsOf(s), everything: true },
      does: ['Takes new screenshots of the website and measures its components, colours, type and shadows again', ...(opts.ai ? ['Claude names and describes them (up to $0.50; free when the site has not changed since it last did)'] : []), 'Then rebuilds and checks the Storybook against them'],
    }) };
  }
  if (ex.screen) {
    const sc = ex.screen;
    return { label: 'Read the screen again', icon: 'refresh', run: () => confirmRun({
      projectId: p.id, projectName: p.name, job: 'from-screen', title: `Read "${sc.name}" again?`,
      options: { link: sc.link, ai: opts.ai ?? false, budget: 0.5, ...targetsOf(s), everything: true },
      does: ['Reads the Figma screen again: the components it uses and the parts it repeats', 'Then rebuilds and checks the Storybook against it', ...(opts.ai ? ['Claude names new parts (up to $0.50)'] : [])],
    }) };
  }
  if (s.config.files?.length) return null;
  return { label: 'Upload newer export', icon: 'upload', href: `${href(p.id, 'changes')}?upload=1` };
}
