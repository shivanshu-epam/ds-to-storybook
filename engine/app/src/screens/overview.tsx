// A project at a glance: the way a change travels (Figma → review → last sync → code → Storybook), the numbers that
// matter, the four quality gates as rings, and the jobs to run.
import type { Gate, ProjectState, ProjectSummary } from '../api.ts';
import { post } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, copyText, Empty, folderName, GATE_NAMES, GATE_STATUS, Icon, IconButton, JOB_NAMES, Loading, MetaChip, PageHeader, plural, PROJECT_STATUS, Status,
} from '../ui.tsx';
import { GateRing, Pipeline, ratio, type Stage, Stat } from '../viz.tsx';
import { stagesOf } from './dashboard.tsx';

export async function runJob(id: string, job: string, options: Record<string, unknown>, toast: (t: string, a?: { label: string; run: () => void }) => void) {
  try {
    await post(`/api/projects/${id}/run`, { job, options });
    toast(`${JOB_NAMES[job] ?? job}: started.`, { label: 'View', run: () => go(href(id, 'jobs')) });
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

/** A gate: its ring, its name, how many pass, and the first open item. */
export function GateTile({ g, onClick, on }: { g: Gate; onClick?: () => void; on?: boolean }) {
  const st = GATE_STATUS(g.status);
  const r = ratio(g.value);
  const name = GATE_NAMES[g.id] ?? g.title;
  return (
    <button type="button" className={`gate ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on} title={(g.details ?? []).join('\n')}>
      <md-ripple />
      <GateRing status={g.status} value={g.value} label={name} size={60} />
      <span className="gate-text">
        <span className="title-small">{name}</span>
        <span className="body-small muted">{r ? `${r.n} of ${r.of} ${r.rest}`.trim() : g.value}</span>
        <Status tone={st.tone} icon={st.icon}>{g.status !== 'pass' && g.open?.length ? `${g.open.length} open` : st.label}</Status>
      </span>
    </button>
  );
}

const JOBS: { job: string; label: string; icon: 'code' | 'fact_check' | 'compare' | 'quality' | 'open_in_new' | 'build'; help: string }[] = [
  { job: 'check', label: 'Check & fix', icon: 'build', help: 'Every layer against Figma; restates Figma\'s values where the CSS differs' },
  { job: 'generate', label: 'Generate', icon: 'code', help: 'Figma → Storybook only' },
  { job: 'tests', label: 'Story tests', icon: 'fact_check', help: 'Render, interactions, accessibility' },
  { job: 'visual', label: 'Visual check', icon: 'compare', help: 'Every variant against Figma' },
  { job: 'quality', label: 'Quality report', icon: 'quality', help: 'Recount the gates' },
  { job: 'storybook', label: 'Start Storybook', icon: 'open_in_new', help: 'With its MCP server for agents' },
];

export function Overview({ id }: { id: string }) {
  const { job, jobProject, toast } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sum } = useApi<ProjectSummary>(`/api/projects/${id}/summary`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const running = job?.status === 'running';
  const status = sum ? PROJECT_STATUS[sum.status] : null;
  const gates = s.quality?.gates ?? [];
  const stages: Stage[] = sum ? stagesOf(sum) : [];
  if (stages.length) {
    stages[0]!.href = href(id, 'setup');
    stages[2]!.href = href(id, 'sync');
    stages.push({ icon: 'open_in_new', label: 'Storybook', value: s.storybook ? 'Running' : 'Not running', state: s.storybook ? 'done' : 'idle', href: s.storybook ?? undefined });
  }
  return (
    <>
      <PageHeader
        title={s.project.name}
        meta={<>
          {status && <Status tone={status.tone} icon={status.icon}>{status.label}</Status>}
          <MetaChip icon="folder" title={`${s.project.dir} (click to copy)`} onClick={() => void copyText(s.project.dir, toast)}>{folderName(s.project.dir)}</MetaChip>
          {s.figma.export?.fileName && <MetaChip icon="figma_file" title="The Figma file">{s.figma.export.fileName}</MetaChip>}
          <MetaChip icon={s.pluginConnections.length ? 'plugin' : 'link_off'} href={href(id, 'setup')} title={s.pluginConnections[0]?.lastSeen ? `Plugin last seen ${ago(s.pluginConnections[0].lastSeen)}` : 'Pair the Figma plugin'}>
            {s.pluginConnections.length ? `Plugin · ${plural(s.pluginConnections.length, 'file')}` : 'Plugin not paired'}
          </MetaChip>
        </>}
        actions={<>
          {s.storybook && <Button kind="tonal" icon="open_in_new" href={s.storybook} target="_blank">Storybook</Button>}
          <IconButton icon="settings" label="Project setup" href={href(id, 'setup')} />
        </>}
      />
      {!s.config ? (
        <Card>
          <Empty icon="link" title="Connect this project to its Figma file" action={<Button icon="upload" href={href(id, 'setup')}>Set up the project</Button>}>
            Upload the plugin's export, or send it from the plugin. Nothing in the folder changes until you generate.
          </Empty>
        </Card>
      ) : (
        <div className="stack">
          {sum?.failedJob && (
            <Banner tone="error" action={<Button kind="text" href={href(id, 'jobs')}>View</Button>}>
              <b>{JOB_NAMES[sum.failedJob.name] ?? sum.failedJob.name} failed</b> {ago(sum.failedJob.ended)}.
            </Banner>
          )}
          {stages.length > 0 && <Card><Pipeline stages={stages} label="Where this project stands" /></Card>}

          <div className="kpis">
            <Stat icon="pending" tone={s.changeSet?.pending ? 'warning' : 'neutral'} value={s.changeSet?.pending ?? 0} label="Waiting for review"
              hint={s.changeSet ? `of ${plural(s.changeSet.items, 'change')}` : 'Nothing from Figma'} href={href(id, 'changes', s.changeSet?.id)} />
            <Stat icon="components" tone="primary" value={s.generated?.components ?? 0} label="Components" hint={s.generated ? 'generated' : 'not generated yet'} href={href(id, 'components')} />
            <Stat icon="sync" tone={sum?.drift ? 'warning' : 'success'} value={sum?.drift ?? 0} label="Drift" hint={sum?.drift ? 'rejected, so Figma ≠ code' : 'Figma = code'} href={href(id, 'sync')} />
            <Stat icon="history" tone="neutral" value={s.baseline ? ago(s.baseline.syncedAt) : '—'} label="Last sync" hint={s.baseline?.adopted ? 'from the first export' : undefined} href={href(id, 'sync')} />
          </div>

          <Card title="Quality" icon="quality" tip="How closely the Storybook matches Figma. A gate passes only when every item in it does."
            actions={<Button kind="text" href={href(id, 'quality')} icon="chevron_right" trailing>Details</Button>}>
            {gates.length ? <div className="gates">{gates.map((g) => <GateTile key={g.id} g={g} onClick={() => go(href(id, 'quality'))} />)}</div>
              : <p className="body-medium muted row"><Icon name="info" size={18} /> No results yet: run Build & verify.</p>}
          </Card>

          <Card title="Run" icon="play" tip="Build & verify generates the Storybook, then runs the story tests, the visual check against Figma and the quality report. Jobs run one at a time."
            actions={running && jobProject === id ? <Button kind="text" href={href(id, 'jobs')} icon="jobs">Running: view</Button> : undefined}>
            <div className="row wrap">
              <Button icon="play" onClick={() => void runJob(id, 'build', {}, toast)} disabled={running}>Build & verify</Button>
              {JOBS.map((j) => <Button key={j.job} kind="outlined" icon={j.icon} onClick={() => void runJob(id, j.job, {}, toast)} disabled={running} title={j.help}>{j.label}</Button>)}
            </div>
            {running && jobProject && jobProject !== id && <p className="body-small muted row"><Icon name="info" size={16} /> Another project's job is running.</p>}
            <div className="row wrap">
              {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Quality report</Button>}
              {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
              {s.storybook && <Button kind="text" icon="copy" onClick={() => void copyText(`${s.storybook}/mcp`, toast)} title="Agents connect to this">Copy MCP URL</Button>}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
