// A project at a glance: sync status, changes waiting, the jobs (Build & verify…), the four quality gates, links.
import { post, type Gate, type ProjectState, type ProjectSummary } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, copyText, CS_STATUS, Empty, GATE_NAMES, GATE_STATUS, Icon, JOB_NAMES, JOB_STATUS, Loading, PageHeader, plural, PROJECT_STATUS, Status, when,
} from '../ui.tsx';

export async function runJob(id: string, job: string, options: Record<string, unknown>, toast: (t: string, a?: { label: string; run: () => void }) => void) {
  try {
    await post(`/api/projects/${id}/run`, { job, options });
    toast(`${JOB_NAMES[job] ?? job}: started.`, { label: 'View', run: () => go(href(id, 'jobs')) });
    return true;
  } catch (e) { toast((e as Error).message); return false; }
}

export function GateTile({ g, onClick }: { g: Gate; onClick?: () => void }) {
  const st = GATE_STATUS(g.status);
  const m = /^(\d+)\/(\d+)\s*(.*)$/.exec(g.value || '');
  return (
    <button type="button" className={`tile ${st.tone}`} onClick={onClick} title={(g.details ?? []).join('\n')}>
      <md-ripple />
      <span className="row"><span className="label-large grow">{GATE_NAMES[g.id] ?? g.title}</span><Status tone={st.tone} icon={st.icon}>{st.label}</Status></span>
      <span className="tile-value">{m ? `${m[1]}/${m[2]}` : g.value}</span>
      <span className="body-small muted">{m ? m[3] : ''}</span>
      {g.status !== 'pass' && g.open?.length ? <span className="body-small tile-open">{g.open.length} open: {g.open[0]!.length > 80 ? `${g.open[0]!.slice(0, 80)}…` : g.open[0]}</span> : null}
    </button>
  );
}

const JOBS: { job: string; label: string; help: string }[] = [
  { job: 'generate', label: 'Generate', help: 'Figma → Storybook only' },
  { job: 'tests', label: 'Story tests', help: 'Render, interactions, accessibility' },
  { job: 'visual', label: 'Visual check', help: 'Every variant against Figma' },
  { job: 'quality', label: 'Quality report', help: 'Recount the gates' },
  { job: 'storybook', label: 'Start Storybook', help: 'With its MCP server for agents' },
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
  return (
    <>
      <PageHeader
        title={s.project.name}
        subtitle={<span className="mono">{s.project.dir}</span>}
        actions={<>
          {s.storybook && <Button kind="tonal" icon="open_in_new" href={s.storybook} target="_blank">Storybook</Button>}
          <Button kind="outlined" icon="settings" href={href(id, 'setup')}>Project setup</Button>
        </>}
      />
      {!s.config ? (
        <Card>
          <Empty icon="link" title="Connect this project to its Figma file" action={<Button icon="upload" href={href(id, 'setup')}>Set up the project</Button>}>
            Upload the export the ds-sync plugin saves (or send it from the plugin after pairing). Nothing in the folder changes until you generate.
          </Empty>
        </Card>
      ) : (
        <div className="stack">
          <div className="grid three">
            <Card title="Status" icon="sync" actions={status && <Status tone={status.tone} icon={status.icon}>{status.label}</Status>}>
              <dl className="facts">
                <dt>Figma</dt><dd className="ellipsis">{s.figma.export?.fileName ?? s.config.fileKey}</dd>
                <dt>Last sync</dt><dd>{s.baseline ? `${ago(s.baseline.syncedAt)}${s.baseline.adopted ? ' (from the first export)' : ''}` : 'never'}</dd>
                <dt>Generated</dt><dd>{s.generated ? `${plural(s.generated.components, 'component')}${s.generated.version ? ` · version ${s.generated.version}` : ''}` : 'not yet'}</dd>
              </dl>
              <div className="row"><Button kind="text" href={href(id, 'sync')} icon="chevron_right" trailing>Versions and history</Button></div>
            </Card>
            <Card title="Changes from Figma" icon="changes" actions={s.changeSet && <Status {...CS_STATUS[s.changeSet.status]}>{CS_STATUS[s.changeSet.status].label}</Status>}>
              {s.changeSet ? (
                <>
                  <p className="display-number">{s.changeSet.pending}<span className="body-medium muted"> of {s.changeSet.items} waiting for a decision</span></p>
                  <div className="row"><Button icon="fact_check" href={href(id, 'changes', s.changeSet.id)}>Review</Button></div>
                </>
              ) : (
                <>
                  <p className="body-medium muted">Nothing waiting. Designers send reviewed changes from the plugin; you can also upload a newer export.</p>
                  <div className="row"><Button kind="tonal" icon="upload" href={href(id, 'changes')}>Upload export</Button></div>
                </>
              )}
            </Card>
            <Card title="Figma plugin" icon="plugin">
              <p className="body-medium">{s.pluginConnections.length ? `Paired with ${plural(s.pluginConnections.length, 'file')}.` : 'Not paired yet.'}</p>
              <p className="body-small muted">{s.pluginConnections[0]?.lastSeen ? `Last seen ${ago(s.pluginConnections[0].lastSeen)}.` : 'Pair it so designers can send reviews from Figma.'}</p>
              <div className="row"><Button kind="text" href={href(id, 'setup')} icon="chevron_right" trailing>{s.pluginConnections.length ? 'Manage' : 'Pair the plugin'}</Button></div>
            </Card>
          </div>

          <Card title="Build & verify" icon="build" subtitle="Generates the Storybook, then runs the story tests, the visual check against Figma and the quality report."
            actions={running && jobProject === id && <Button kind="text" href={href(id, 'jobs')} icon="jobs">Running: view</Button>}>
            <div className="row wrap">
              <Button icon="play" onClick={() => void runJob(id, 'build', {}, toast)} disabled={running}>Build & verify</Button>
              {JOBS.map((j) => <Button key={j.job} kind="outlined" onClick={() => void runJob(id, j.job, {}, toast)} disabled={running} title={j.help}>{j.label}</Button>)}
            </div>
            {sum?.lastJob && (
              <p className="body-small muted row">
                <Icon name="history" size={16} /> Last job: {JOB_NAMES[sum.lastJob.name] ?? sum.lastJob.name}, <Status tone={JOB_STATUS(sum.lastJob.status).tone}>{JOB_STATUS(sum.lastJob.status).label}</Status> {when(sum.lastJob.ended)}
              </p>
            )}
            {running && jobProject && jobProject !== id && <Banner tone="info">Another project's job is running; jobs run one at a time.</Banner>}
          </Card>

          <Card title="Quality" icon="quality" subtitle={gates.length ? `Checked against Figma${s.generated?.version ? ` version ${s.generated.version}` : ''}. A gate passes when every item in it does.` : 'Run Build & verify to see how closely the Storybook matches Figma.'}
            actions={<Button kind="text" href={href(id, 'quality')} icon="chevron_right" trailing>Details</Button>}>
            {gates.length > 0 && <div className="grid four">{gates.map((g) => <GateTile key={g.id} g={g} onClick={() => go(href(id, 'quality'))} />)}</div>}
            <div className="row wrap">
              {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Quality report page</Button>}
              {s.storybook && <Button kind="text" icon="copy" onClick={() => void copyText(`${s.storybook}/mcp`, toast)} title="Agents connect to this">Copy MCP URL</Button>}
              {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
            </div>
            {s.config.reactDir && s.generated && <p className="body-small muted">For agents: <code>{s.config.reactDir}/AGENTS.md</code>, <code>{s.config.reactDir}/contract.json</code></p>}
          </Card>
        </div>
      )}
    </>
  );
}
