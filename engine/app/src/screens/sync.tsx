// Sync: the three versions (the latest Figma export, the last approved sync, the generated code) and the history of
// change sets and jobs; plus "What changed in Figma" and whether an update may merge on its own.
import type { ProjectState, SyncInfo } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, CS_STATUS, Icon, Inline, ITEM_STATUS, JOB_NAMES, JOB_STATUS, Loading, PageHeader, Status, Tag, when } from '../ui.tsx';
import { runJob } from './overview.tsx';

function Version({ icon, title, version, at, children }: { icon: 'plugin' | 'check_circle' | 'code'; title: string; version?: string | null; at?: string | number | null; children?: React.ReactNode }) {
  return (
    <Card icon={icon} title={title}>
      <p className="title-large mono ellipsis" title={version ?? ''}>{version ?? '—'}</p>
      <p className="body-small muted">{at ? `${when(at)} (${ago(at)})` : 'not yet'}</p>
      {children}
    </Card>
  );
}

export function SyncScreen({ id }: { id: string }) {
  const { toast, job } = useApp();
  const { data, error } = useApi<SyncInfo>(`/api/projects/${id}/sync`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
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
  const left = latest?.status === 'applied' ? latest.items.filter((i) => i.status !== 'applied') : [];
  const waiting = latest?.status === 'open' ? latest.items.filter((i) => i.status === 'pending').length : 0;
  return (
    <>
      <PageHeader title="Sync" subtitle="Where Figma and the code stand, and how they got there." />
      <div className="grid three">
        <Version icon="plugin" title="Latest from Figma" version={fromFigma ? fromFigma.exportVersion : data.export?.version} at={fromFigma ? fromFigma.created : data.export?.exportedAt}>
          <p className="body-small">{fromFigma ? fromFigma.fileName : data.export?.fileName ?? ''}</p>
          {left.length > 0 && <Status tone="warning" icon="info">{left.length} not in code: {left.map((i) => `${i.name} (${ITEM_STATUS[i.status].label.toLowerCase()})`).join(', ')}</Status>}
          {waiting > 0 && <Button kind="text" href={href(id, 'changes', latest.id)}>{waiting} to review</Button>}
        </Version>
        <Version icon="check_circle" title="Last sync (approved)" version={data.baseline?.version} at={data.baseline?.syncedAt}>
          {data.export?.composed && data.baseline?.version === data.export.version ? <p className="body-small muted">Composed from the approved changes only.</p> : null}
          {data.baseline?.adopted && <p className="body-small muted">Taken from the first export (the code was generated from it).</p>}
          {data.baseline?.changeSet && <Button kind="text" href={href(id, 'changes', data.baseline.changeSet)}>Its change set</Button>}
        </Version>
        <Version icon="code" title="Generated code" version={data.generated?.version} at={data.generated?.at} />
      </div>

      <div className="columns">
        <Card title="History" icon="history" variant="outlined">
          {events.length === 0 ? <p className="body-medium muted">No change sets or jobs yet.</p> : (
            <ol className="timeline">
              {events.map((e) => e.kind === 'cs' ? (
                <li key={`c${e.c.id}`}>
                  <span className="dot primary" aria-hidden="true" />
                  <div>
                    <p className="body-medium row wrap"><a href={href(id, 'changes', e.c.id)}>Change set from {e.c.fileName}</a> <Status {...CS_STATUS[e.c.status]}>{CS_STATUS[e.c.status].label}</Status></p>
                    <p className="body-small muted">{e.c.source === 'plugin' ? 'From the plugin' : 'Uploaded'}{e.c.createdBy ? ` by ${e.c.createdBy}` : ''} · {when(e.at)}</p>
                    {e.c.items.length > 0 && <div className="row wrap">{e.c.items.slice(0, 12).map((i) => <Tag key={i.name} title={ITEM_STATUS[i.status].label}>{i.status === 'applied' || i.status === 'approved' ? '✓ ' : i.status === 'rejected' ? '✕ ' : ''}{i.name}</Tag>)}{e.c.items.length > 12 && <Tag>+{e.c.items.length - 12}</Tag>}</div>}
                  </div>
                </li>
              ) : (
                <li key={`j${e.j.id}`}>
                  <span className="dot" aria-hidden="true" />
                  <div>
                    <p className="body-medium row wrap">{JOB_NAMES[e.j.name] ?? e.j.name} <Status tone={JOB_STATUS(e.j.status).tone} icon={JOB_STATUS(e.j.status).icon}>{JOB_STATUS(e.j.status).label}</Status></p>
                    <p className="body-small muted">{when(e.at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <div className="stack">
          <Card title="What changed in Figma" icon="changes" subtitle="The engine's comparison of the export with what was last generated."
            actions={<Button kind="tonal" icon="refresh" onClick={() => void runJob(id, 'changes', {}, toast)} disabled={job?.status === 'running' || !s.generated}>Compare</Button>}>
            {s.changes ? (
              <>
                <p className="body-small muted">{s.changes.from || '…'} → {s.changes.to}</p>
                {s.changes.components.length === 0 ? <p className="body-medium muted">No changes since the last generation.</p> : (
                  <div className="stack tight">
                    {s.changes.components.slice(0, 20).map((c) => (
                      <details key={c.component} className="more">
                        <summary><b>{c.component}</b> {c.kinds.map((k) => <Tag key={k}>{k}</Tag>)}</summary>
                        <ul className="body-small">{c.lines.slice(0, 8).map((l, i) => <li key={i}><Inline text={l} /></li>)}</ul>
                      </details>
                    ))}
                    {s.changes.components.length > 20 && <p className="body-small muted">and {s.changes.components.length - 20} more.</p>}
                  </div>
                )}
              </>
            ) : <p className="body-medium muted">Not compared yet.</p>}
          </Card>
          {t && (
            <Card title="May this update merge on its own?" icon="fact_check">
              <Banner tone={t.level === 'auto' ? 'success' : t.level === 'breaking' ? 'error' : 'warning'}>
                <b>{t.level === 'auto' ? 'Yes' : t.level === 'breaking' ? 'No: breaking change' : 'No: needs a person'}</b>
                <ul className="body-small">{t.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </Banner>
            </Card>
          )}
          <p className="body-small muted"><Icon name="info" size={16} /> Approving changes moves the last sync forward only when they are applied and generated.</p>
        </div>
      </div>
    </>
  );
}
