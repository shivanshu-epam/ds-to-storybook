// Sync: where Figma and the code stand (the latest from Figma → the last approved sync → the generated code), the
// history of change sets and jobs, what changed in Figma, and whether an update may merge on its own.
import type { ProjectState, ProjectSummary, SyncInfo } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, CS_STATUS, Icon, ITEM_STATUS, JOB_NAMES, JOB_STATUS, Loading, PageHeader, plural, Status, when } from '../ui.tsx';
import { ChangeLine, KindChip, Pipeline, type Stage } from '../viz.tsx';
import { ReviewBar } from './changes.tsx';
import { runJob } from './overview.tsx';

export function SyncScreen({ id }: { id: string }) {
  const { toast, job } = useApp();
  const { data, error } = useApi<SyncInfo>(`/api/projects/${id}/sync`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sum } = useApi<ProjectSummary>(`/api/projects/${id}/summary`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data || !s) return <Loading />;
  const events = [
    ...data.changeSets.map((c) => ({ at: c.created, kind: 'cs' as const, c })),
    ...data.jobs.map((j) => ({ at: j.started, kind: 'job' as const, j })),
  ].sort((a, b) => b.at - a.at).slice(0, 40);
  const t = s.triage;
  // The newest version received from Figma is the latest change set's export; after an apply, the project's own export
  // is the composed one (approved changes only), so it is not what Figma has.
  const latest = data.changeSets[0];
  const fromFigma = latest && latest.exportVersion !== data.export?.version ? latest : null;
  const waiting = latest?.status === 'open' ? latest.items.filter((i) => i.status === 'pending').length : 0;
  const drift = sum?.drift ?? 0;
  const ready = latest?.status === 'open' && !waiting && latest.items.some((i) => i.status === 'approved');
  const figmaAt = fromFigma ? fromFigma.created : data.export?.exportedAt;
  const stages: Stage[] = [
    { icon: 'figma_file', label: 'Latest from Figma', value: figmaAt ? ago(figmaAt) : '—', hint: fromFigma?.fileName ?? data.export?.fileName ?? undefined, state: figmaAt ? 'done' : 'idle' },
    {
      icon: 'fact_check', label: 'Review', href: latest ? href(id, 'changes', latest.id) : undefined,
      value: waiting ? `${waiting} waiting` : ready ? 'Ready to apply' : drift ? `${drift} rejected` : 'Nothing waiting',
      state: waiting || ready || drift ? 'attention' : latest ? 'done' : 'idle',
    },
    {
      icon: 'check_circle', label: 'Last sync', value: data.baseline ? ago(data.baseline.syncedAt) : 'Never', state: data.baseline ? 'done' : 'idle',
      hint: data.baseline?.adopted ? 'from the first export' : data.export?.composed && data.baseline?.version === data.export.version ? 'approved changes only' : undefined,
      href: data.baseline?.changeSet ? href(id, 'changes', data.baseline.changeSet) : undefined,
    },
    { icon: 'code', label: 'Generated code', value: data.generated?.at ? ago(data.generated.at) : 'Not yet', state: data.generated?.at ? 'done' : 'idle', hint: data.generated?.version && data.generated.version === data.baseline?.version ? 'matches the last sync' : data.generated?.version ? 'from another version' : undefined },
  ];
  return (
    <>
      <PageHeader title="Sync" tip="Approving changes moves the last sync forward only once they are applied and the code is generated." />
      <Card><Pipeline stages={stages} label="Versions" /></Card>

      <div className="columns">
        <Card title="History" icon="history">
          {events.length === 0 ? <p className="body-medium muted">No change sets or jobs yet.</p> : (
            <ol className="timeline">
              {events.map((e) => e.kind === 'cs' ? (
                <li key={`c${e.c.id}`}>
                  <span className={`dot ${CS_STATUS[e.c.status].tone}`} aria-hidden="true" />
                  <div className="stack tight">
                    <p className="body-medium row wrap"><Icon name={e.c.source === 'plugin' ? 'plugin' : 'upload'} size={16} /><a href={href(id, 'changes', e.c.id)}>{e.c.fileName}</a> <Status {...CS_STATUS[e.c.status]}>{CS_STATUS[e.c.status].label}</Status></p>
                    {e.c.items.length > 0 && (
                      <div style={{ maxWidth: 360 }}>
                        <ReviewBar c={{ total: e.c.items.length, approved: e.c.items.filter((i) => i.status === 'approved' || i.status === 'applied').length, rejected: e.c.items.filter((i) => i.status === 'rejected').length, pending: e.c.items.filter((i) => i.status === 'pending').length }} />
                      </div>
                    )}
                    <p className="body-small muted" title={e.c.items.map((i) => `${i.name}: ${ITEM_STATUS[i.status].label}`).join('\n')}>{plural(e.c.items.length, 'change')}{e.c.createdBy ? ` · ${e.c.createdBy}` : ''} · {when(e.at)}</p>
                  </div>
                </li>
              ) : (
                <li key={`j${e.j.id}`}>
                  <span className={`dot ${JOB_STATUS(e.j.status).tone}`} aria-hidden="true" />
                  <div>
                    <p className="body-medium row wrap">{JOB_NAMES[e.j.name] ?? e.j.name} <span className={`dot-label ${JOB_STATUS(e.j.status).tone} body-small muted`}>{JOB_STATUS(e.j.status).label}</span></p>
                    <p className="body-small muted">{when(e.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <div className="stack">
          <Card title="What changed in Figma" icon="changes" tip="The engine's comparison of the export with what the code was last generated from."
            actions={<Button kind="tonal" icon="refresh" onClick={() => void runJob(id, 'changes', {}, toast)} disabled={job?.status === 'running' || !s.generated}>Compare</Button>}>
            {s.changes ? (
              s.changes.components.length === 0 ? <p className="body-medium muted row"><Icon name="check_circle" size={18} /> No changes since the code was generated.</p> : (
                <div className="stack tight">
                  {s.changes.components.slice(0, 20).map((c) => (
                    <details key={c.component} className="more">
                      <summary className="row wrap"><b>{c.component}</b> {c.kinds.map((k) => <KindChip key={k} kind={k} />)}</summary>
                      <ul className="change-lines">{c.lines.slice(0, 8).map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>
                    </details>
                  ))}
                  {s.changes.components.length > 20 && <p className="body-small muted">and {s.changes.components.length - 20} more.</p>}
                </div>
              )
            ) : <p className="body-medium muted">Not compared yet.</p>}
          </Card>
          {t && (
            <Card title="Can it merge on its own?" icon="fact_check">
              <Banner tone={t.level === 'auto' ? 'success' : t.level === 'breaking' ? 'error' : 'warning'}>
                <b>{t.level === 'auto' ? 'Yes' : t.level === 'breaking' ? 'No: a breaking change' : 'No: needs a person'}</b>
                <ul className="body-small">{t.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </Banner>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
