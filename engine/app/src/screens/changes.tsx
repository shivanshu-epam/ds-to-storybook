// Changes: updates from Figma as change sets, reviewed per component. Each change shows Figma's render before and after
// and what changed, drawn. Only approved items reach code when applied; the rest stays as in the last sync.
import { useMemo, useState } from 'react';

import { post, type Approval, type ChangeSet, type Counts, type Item, type ItemStatus, type ProjectState, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, CS_STATUS, Dialog, Empty, Icon, ITEM_STATUS, Loading, MetaChip, PageHeader, plural, Status, Switch, TextField, when,
} from '../ui.tsx';
import { ChangeLine, Compare, KindChip, renderUrl, StackBar, Thumb, variantOf } from '../viz.tsx';
import { DropZone } from './setup.tsx';

function Upload({ id, onDone }: { id: string; onDone: (cs: string) => void }) {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const upload = async (f: File) => {
    if (!/\.zip$/i.test(f.name)) { toast('Choose the .zip the ds-sync plugin saved.'); return; }
    setBusy(true);
    try {
      const r = await uploadZip<{ changeSet: string }>(`/api/projects/${id}/changesets`, f, setProgress);
      toast('Uploaded. Comparing it with the last sync…');
      onDone(r.changeSet);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); setProgress(undefined); }
  };
  return <DropZone title="Drop a newer figma-export.zip" hint="It becomes a change set to review. Nothing reaches code until you apply it." onFile={(f) => void upload(f)} busy={busy} progress={progress} />;
}

/** Approved, rejected and waiting, as one bar. */
export const ReviewBar = ({ c, legend = false, height = 8 }: { c: Counts; legend?: boolean; height?: number }) => (
  <StackBar label="Review" legend={legend} height={height} parts={[
    { value: c.approved, label: 'Approved', tone: 'success' }, { value: c.rejected, label: 'Rejected', tone: 'error' }, { value: c.pending, label: 'Waiting', tone: 'neutral' },
  ]} />
);

function List({ id }: { id: string }) {
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sets, error } = useApi<ChangeSet[]>(`/api/projects/${id}/changesets`);
  const [uploading, setUploading] = useState(false);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!sets || !s) return <Loading />;
  return (
    <>
      <PageHeader title="Changes" tip="Updates from Figma, reviewed per component. Only approved changes reach code; the rest stays as in the last sync."
        actions={s.config && <Button icon="upload" kind={sets.length ? 'tonal' : 'filled'} onClick={() => setUploading((u) => !u)}>Upload export</Button>} />
      {!s.config ? (
        <Banner tone="info" action={<Button kind="text" href={href(id, 'setup')}>Set up</Button>}>Set the project up first: its first export is what changes are compared with.</Banner>
      ) : (
        <div className="stack">
          {(uploading || !sets.length) && <Upload id={id} onDone={(cs) => go(href(id, 'changes', cs))} />}
          {sets.length === 0 ? (
            <Empty icon="changes" title="No change sets yet">Designers send reviewed changes from the Figma plugin, or upload a newer export above.</Empty>
          ) : (
            <Card className="flush">
              {sets.map((c) => {
                const st = CS_STATUS[c.status];
                return (
                  <a key={c.id} className="cs-row" href={href(id, 'changes', c.id)}>
                    <md-ripple />
                    <span className="lead"><Icon name={c.source === 'plugin' ? 'plugin' : 'upload'} /></span>
                    <span className="min0">
                      <span className="title-small ellipsis" style={{ display: 'block' }}>{c.fileName}</span>
                      <span className="body-small muted">{ago(c.created)}{c.createdBy ? ` · ${c.createdBy}` : ''} · {c.source === 'plugin' ? 'from the plugin' : 'uploaded'}</span>
                    </span>
                    <span>{c.counts?.total ? <><ReviewBar c={c.counts} /><span className="body-small muted">{plural(c.counts.total, 'change')}</span></> : <span className="body-small muted">No changes</span>}</span>
                    <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
                  </a>
                );
              })}
            </Card>
          )}
        </div>
      )}
    </>
  );
}

const VISUAL = new Set(['added', 'removed', 'styles', 'variants', 'content']);

function ItemCard({ id, cs, item, open, onDecide }: { id: string; cs: ChangeSet; item: Item; open: boolean; onDecide: (item: Item, decision: ItemStatus | 'pending') => void }) {
  const [all, setAll] = useState(false);
  const st = ITEM_STATUS[item.status];
  const lines = all ? item.lines : item.lines.slice(0, 4);
  const set = item.kind === 'component' ? item.nodeIds[0] : undefined;
  const variant = variantOf(item.lines);
  const added = item.kinds.includes('added');
  const removed = item.kinds.includes('removed');
  const before = set && !added ? renderUrl(id, set, `before:${cs.id}`, variant) : null;
  const after = set && !removed ? renderUrl(id, set, `cs:${cs.id}`, variant) : null;
  const visual = set && item.kinds.some((k) => VISUAL.has(k));
  const label = item.kind === 'collection' ? 'variables' : 'component';
  return (
    <li className={`item card ${item.status}`}>
      <div className="item-head">
        {set ? <Thumb src={after ?? before} alt="" size="sm" /> : <span className="lead"><Icon name="palette" /></span>}
        <div className="grow min0">
          <h3 className="title-medium ellipsis">{item.name}</h3>
          <div className="item-kinds">{item.kind === 'collection' && <KindChip kind="collection" />}{item.kinds.map((k) => <KindChip key={k} kind={k} />)}</div>
        </div>
        <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
      </div>
      <div className={`item-body ${visual ? '' : 'one'}`}>
        <div className="stack tight min0">
          {item.lines.length > 0 && <ul className="change-lines">{lines.map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>}
          {item.lines.length > 4 && <div><md-text-button onClick={() => setAll((a) => !a)}>{all ? 'Show less' : `Show all ${item.lines.length}`}</md-text-button></div>}
          {item.note && <p className={`body-small note ${item.note.startsWith('Changed in Figma') ? 'warn' : ''}`}><Icon name={item.note.startsWith('Changed in Figma') ? 'warning' : 'info'} size={16} /> {item.note}</p>}
        </div>
        {visual && <Compare before={before} after={after} label={`${item.name}: before and after`} />}
      </div>
      <div className="item-foot">
        <span className="body-small muted grow">
          {item.decidedBy ? <>{ITEM_STATUS[item.status].label} by <b>{item.decidedBy}</b>{item.source === 'plugin' ? ' in Figma' : item.source === 'carried' ? ' (carried over)' : ''}{item.decidedAt ? ` · ${ago(item.decidedAt)}` : ''}</> : open ? `Approve to bring this ${label} change into code.` : ''}
        </span>
        {open && (
          <span className="decide" role="group" aria-label={`Decide on ${item.name}`}>
            <button type="button" className="approve" aria-pressed={item.status === 'approved'} onClick={() => onDecide(item, item.status === 'approved' ? 'pending' : 'approved')}><md-ripple /><Icon name="check" size={18} />Approve</button>
            <button type="button" className="reject" aria-pressed={item.status === 'rejected'} onClick={() => onDecide(item, item.status === 'rejected' ? 'pending' : 'rejected')}><md-ripple /><Icon name="close" size={18} />Reject</button>
          </span>
        )}
      </div>
    </li>
  );
}

function Detail({ id, cid }: { id: string; cid: string }) {
  const { toast, job, jobProject } = useApp();
  const { data, error, reload } = useApi<{ changeSet: ChangeSet; items: Item[]; approvals: Approval[] }>(`/api/projects/${id}/changesets/${cid}`);
  const [filter, setFilter] = useState<'all' | ItemStatus>('all');
  const [rejecting, setRejecting] = useState<Item | 'pending' | null>(null);
  const [note, setNote] = useState('');
  const [checks, setChecks] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const items = data?.items ?? [];
  const n = useMemo(() => ({
    total: items.length, pending: items.filter((i) => i.status === 'pending').length, approved: items.filter((i) => i.status === 'approved' || i.status === 'applied').length,
    rejected: items.filter((i) => i.status === 'rejected').length,
  }), [items]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  const cs = data.changeSet;
  const st = CS_STATUS[cs.status];
  const open = cs.status === 'open';

  const decide = async (ids: string[] | 'pending', decision: string, why?: string) => {
    try { await post(`/api/projects/${id}/changesets/${cid}/decide`, { items: ids, decision, note: why || undefined }); reload(); } catch (e) { toast((e as Error).message); }
  };
  const onDecide = (item: Item, decision: string) => {
    if (decision === 'rejected') { setNote(''); setRejecting(item); return; }
    void decide([item.id], decision);
  };
  const apply = async () => {
    setConfirmApply(false);
    try { await post(`/api/projects/${id}/changesets/${cid}/apply`, { checks }); toast('Applying the approved changes…', { label: 'View job', run: () => go(href(id, 'jobs')) }); reload(); } catch (e) { toast((e as Error).message); }
  };
  const act = async (what: 'discard' | 'analyse') => {
    try { await post(`/api/projects/${id}/changesets/${cid}/${what}`); toast(what === 'discard' ? 'Discarded.' : 'Comparing again…'); reload(); } catch (e) { toast((e as Error).message); }
  };
  const shown = filter === 'all' ? items : items.filter((i) => (filter === 'approved' ? i.status === 'approved' || i.status === 'applied' : i.status === filter));
  const names = new Map(items.map((i) => [i.id, i.name]));
  const busyElsewhere = job?.status === 'running' && jobProject !== id;

  return (
    <>
      <PageHeader back={href(id, 'changes')} title={cs.fileName}
        meta={<>
          <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
          <MetaChip icon={cs.source === 'plugin' ? 'plugin' : 'upload'}>{cs.source === 'plugin' ? 'From the plugin' : 'Uploaded'}{cs.createdBy ? ` · ${cs.createdBy}` : ''}</MetaChip>
          <MetaChip icon="schedule" title={when(cs.created)}>{ago(cs.created)}</MetaChip>
          <MetaChip icon="swap_horiz" title={`Figma version ${cs.exportVersion}, compared with ${cs.baselineVersion ?? 'nothing (first sync)'}`}>{cs.baselineVersion ? 'Compared with the last sync' : 'First sync: everything is new'}</MetaChip>
        </>} />

      {cs.status === 'analysing' && <Card><p className="body-medium">Comparing with the last sync, component by component…</p><md-linear-progress indeterminate aria-label="Comparing" /></Card>}
      {cs.status === 'applying' && <Card><p className="body-medium">Applying: composing the export and generating the code.</p><md-linear-progress indeterminate aria-label="Applying" /><div className="row"><Button kind="text" icon="jobs" href={href(id, 'jobs')}>View the job</Button></div></Card>}
      {cs.status === 'applied' && <Banner tone="success">Applied {ago(cs.applied)}. Rejected changes stayed as they were.</Banner>}
      {cs.status === 'failed' && <Banner tone="error" action={<><Button kind="text" onClick={() => void act('analyse')}>Compare again</Button><Button kind="text" onClick={() => void act('discard')}>Discard</Button></>}>{cs.note ?? 'This change set failed.'}</Banner>}
      {(cs.status === 'superseded' || cs.status === 'discarded') && <Banner tone="neutral">{cs.note ?? st.label}</Banner>}
      {cs.status === 'open' && cs.note && !items.length && <Banner tone="info">{cs.note}</Banner>}

      {items.length > 0 && (
        <Card className={`review-bar ${open ? 'sticky-bar' : ''}`} variant="elevated">
          <div className="stack tight min0">
            <span className="title-small">{n.pending ? `${n.pending} of ${n.total} waiting for a decision` : `All ${n.total} decided`}</span>
            <ReviewBar c={n} legend height={10} />
          </div>
          {open && (
            <div className="row wrap">
              {n.pending > 0 && <Button kind="text" icon="done_all" onClick={() => void decide('pending', 'approved')}>Approve the rest</Button>}
              {n.pending > 0 && <Button kind="text" icon="block" onClick={() => { setNote(''); setRejecting('pending'); }}>Reject the rest</Button>}
              <Button icon="rocket" onClick={() => setConfirmApply(true)} disabled={!n.approved || busyElsewhere} title={!n.approved ? 'Approve at least one change first' : busyElsewhere ? 'Another job is running' : undefined}>Apply {n.approved || ''}</Button>
            </div>
          )}
        </Card>
      )}

      {items.length > 1 && (
        <md-chip-set aria-label="Show">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
            <md-filter-chip key={f} label={`${f === 'all' ? 'All' : ITEM_STATUS[f].label} · ${f === 'all' ? n.total : n[f]}`} selected={filter === f}
              onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)} />
          ))}
        </md-chip-set>
      )}
      <ul className="items">{shown.map((i) => <ItemCard key={i.id} id={id} cs={cs} item={i} open={open} onDecide={onDecide} />)}</ul>

      {data.approvals.length > 0 && (
        <details className="card more">
          <summary className="row"><Icon name="history" size={18} /> {plural(data.approvals.length, 'decision')}: who decided what</summary>
          <ol className="timeline">
            {[...data.approvals].reverse().map((a) => (
              <li key={a.id}>
                <span className={`dot ${a.decision === 'approved' ? 'success' : a.decision === 'rejected' ? 'error' : ''}`} aria-hidden="true" />
                <div>
                  <p className="body-medium"><b>{a.by}</b> {a.decision === 'pending' ? 'reset' : a.decision} <b>{names.get(a.itemId) ?? 'an item'}</b>{a.source === 'plugin' ? ' in Figma' : a.source === 'carried' ? ' (carried over)' : ''}</p>
                  <p className="body-small muted">{when(a.at)}{a.note ? ` · “${a.note}”` : ''}</p>
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)} icon="block" headline={rejecting === 'pending' ? `Reject ${plural(n.pending, 'waiting change')}?` : `Reject ${rejecting?.name ?? ''}?`}
        actions={<><Button kind="text" onClick={() => setRejecting(null)}>Cancel</Button><Button onClick={() => { const r = rejecting; setRejecting(null); void decide(r === 'pending' ? 'pending' : [r!.id], 'rejected', note.trim()); }}>Reject</Button></>}>
        <p className="body-medium">It stays as in the last sync, and shows as drift until Figma and code agree again.</p>
        <TextField label="Why (optional)" value={note} onValue={setNote} supporting="Designers see it." maxLength={500} />
      </Dialog>

      <Dialog open={confirmApply} onClose={() => setConfirmApply(false)} icon="rocket" headline={`Apply ${plural(n.approved, 'approved change')}?`}
        actions={<><Button kind="text" onClick={() => setConfirmApply(false)}>Cancel</Button><Button onClick={() => void apply()}>Apply</Button></>}>
        <ReviewBar c={n} legend />
        <p className="body-medium">Only approved changes go into the export the code is generated from. When it succeeds, the last sync moves here.</p>
        {n.pending > 0 && <Banner tone="warning">{plural(n.pending, 'change')} still waiting {n.pending === 1 ? 'stays' : 'stay'} as in the last sync.</Banner>}
        <Switch selected={checks} onChange={setChecks} label="Then run the checks (story tests, visual check, quality report)" />
      </Dialog>
    </>
  );
}

export function ChangesScreen({ id, changeSet }: { id: string; changeSet?: string }) {
  return changeSet ? <Detail id={id} cid={changeSet} /> : <List id={id} />;
}
