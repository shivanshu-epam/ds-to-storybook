// Changes: updates from Figma as change sets, reviewed per component. Only approved items reach code when applied;
// the rest stays as it was in the last sync.
import { useMemo, useState } from 'react';

import { post, type Approval, type ChangeSet, type Item, type ItemStatus, type ProjectState, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, CS_STATUS, Dialog, Empty, Icon, IconButton, Inline, ITEM_STATUS, Loading, PageHeader, plural, Status, Switch, Tag, TextField, when,
} from '../ui.tsx';
import { DropZone } from './setup.tsx';

const KIND: Record<string, string> = {
  added: 'New', removed: 'Removed', api: 'Properties', variants: 'Variants', styles: 'Styles', content: 'Text', docs: 'Description', tokens: 'Values',
};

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
  return <DropZone title="Upload a newer export" hint="figma-export.zip from the plugin. It becomes a change set to review; nothing reaches code until you apply it." onFile={(f) => void upload(f)} busy={busy} progress={progress} />;
}

function counts(c: ChangeSet['counts']) {
  if (!c) return '';
  if (!c.total) return 'No changes';
  return [c.approved && `${c.approved} approved`, c.rejected && `${c.rejected} rejected`, c.pending && `${c.pending} waiting`].filter(Boolean).join(' · ');
}

function List({ id }: { id: string }) {
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sets, error } = useApi<ChangeSet[]>(`/api/projects/${id}/changesets`);
  const [uploading, setUploading] = useState(false);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!sets || !s) return <Loading />;
  return (
    <>
      <PageHeader title="Changes" subtitle="Updates from Figma, reviewed per component. Only approved changes reach code; the rest stays as in the last sync."
        actions={s.config && <Button icon="upload" kind={sets.length ? 'tonal' : 'filled'} onClick={() => setUploading((u) => !u)}>Upload export</Button>} />
      {!s.config ? (
        <Banner tone="info" action={<Button kind="text" href={href(id, 'setup')}>Set up</Button>}>Set the project up first: its first export becomes the baseline that changes are compared with.</Banner>
      ) : (
        <div className="stack">
          {(uploading || !sets.length) && <Upload id={id} onDone={(cs) => go(href(id, 'changes', cs))} />}
          {sets.length === 0 ? (
            <Empty icon="changes" title="No change sets yet">Designers send reviewed changes from the Figma plugin (Changes → Send review), or upload a newer export above.</Empty>
          ) : (
            <Card variant="outlined" className="flush">
              <md-list>
                {sets.map((c) => {
                  const st = CS_STATUS[c.status];
                  return (
                    <md-list-item key={c.id} type="link" href={href(id, 'changes', c.id)}>
                      <Icon name={c.source === 'plugin' ? 'plugin' : 'upload'} slot="start" />
                      <div slot="headline">{c.fileName} <span className="muted">· {when(c.created)}</span></div>
                      <div slot="supporting-text">{c.source === 'plugin' ? 'Sent from the Figma plugin' : 'Uploaded in the app'}{c.createdBy ? ` by ${c.createdBy}` : ''} · {counts(c.counts) || st.label}</div>
                      <span slot="end"><Status tone={st.tone} icon={st.icon}>{st.label}</Status></span>
                    </md-list-item>
                  );
                })}
              </md-list>
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function ItemCard({ item, open, onDecide }: { item: Item; open: boolean; onDecide: (item: Item, decision: ItemStatus | 'pending', note?: string) => void }) {
  const [all, setAll] = useState(false);
  const st = ITEM_STATUS[item.status];
  const lines = all ? item.lines : item.lines.slice(0, 3);
  const added = item.kinds.includes('added');
  const removed = item.kinds.includes('removed');
  return (
    <li className={`item card outlined ${item.status}`}>
      <span className={`lead ${added ? 'added' : removed ? 'removed' : ''}`}><Icon name={item.kind === 'collection' ? 'palette' : added ? 'add_circle' : removed ? 'remove_circle' : 'components'} /></span>
      <div className="min0">
        <div className="row wrap">
          <h3 className="title-medium">{item.name}</h3>
          {item.kind === 'collection' && <Tag>Variables</Tag>}
          {item.kinds.map((k) => <Tag key={k}>{KIND[k] ?? k}</Tag>)}
        </div>
        {item.lines.length > 0 && (
          <ul className="lines body-medium">
            {lines.map((l, i) => <li key={i}><Inline text={l} /></li>)}
          </ul>
        )}
        {item.lines.length > 3 && <md-text-button onClick={() => setAll((a) => !a)}>{all ? 'Show less' : `Show all ${item.lines.length}`}</md-text-button>}
        {item.note && <p className={`body-small note ${item.note.startsWith('Changed in Figma') ? 'warn' : ''}`}><Icon name={item.note.startsWith('Changed in Figma') ? 'warning' : 'info'} size={16} /> {item.note}</p>}
        <div className="row wrap item-foot">
          <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
          {item.decidedBy && <span className="body-small muted">by {item.decidedBy}{item.source === 'plugin' ? ' in Figma' : item.source === 'carried' ? ' (carried over)' : ''}{item.decidedAt ? `, ${ago(item.decidedAt)}` : ''}</span>}
          <span className="grow" />
          {open && (
            <>
              <IconButton icon="check" label={`Approve ${item.name}`} selected={item.status === 'approved'} onClick={() => onDecide(item, item.status === 'approved' ? 'pending' : 'approved')} />
              <IconButton icon="close" label={`Reject ${item.name}`} selected={item.status === 'rejected'} onClick={() => onDecide(item, item.status === 'rejected' ? 'pending' : 'rejected')} />
            </>
          )}
        </div>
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
    pending: items.filter((i) => i.status === 'pending').length, approved: items.filter((i) => i.status === 'approved' || i.status === 'applied').length,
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
      <PageHeader back={href(id, 'changes')} title={`From ${cs.fileName}`}
        subtitle={<>{cs.source === 'plugin' ? 'Sent from the Figma plugin' : 'Uploaded in the app'}{cs.createdBy ? ` by ${cs.createdBy}` : ''} · {when(cs.created)} · version <code>{cs.exportVersion}</code>{cs.baselineVersion ? <> compared with <code>{cs.baselineVersion}</code></> : null}</>}
        actions={<Status tone={st.tone} icon={st.icon}>{st.label}</Status>} />

      {cs.status === 'analysing' && <Card><p className="body-medium">Comparing this export with the last sync, component by component…</p><md-linear-progress indeterminate aria-label="Comparing" /></Card>}
      {cs.status === 'applying' && <Card><p className="body-medium">Applying the approved changes: composing the export and generating the code.</p><md-linear-progress indeterminate aria-label="Applying" /><div className="row"><Button kind="text" icon="jobs" href={href(id, 'jobs')}>View the job</Button></div></Card>}
      {cs.status === 'applied' && <Banner tone="success">Applied {when(cs.applied)}. The last sync moved to this version; rejected changes stay as they were.</Banner>}
      {cs.status === 'failed' && <Banner tone="error" action={<><Button kind="text" onClick={() => void act('analyse')}>Compare again</Button><Button kind="text" onClick={() => void act('discard')}>Discard</Button></>}>{cs.note ?? 'This change set failed.'}</Banner>}
      {(cs.status === 'superseded' || cs.status === 'discarded') && <Banner tone="neutral">{cs.note ?? st.label}</Banner>}
      {cs.status === 'open' && cs.note && !items.length && <Banner tone="info">{cs.note}</Banner>}

      {open && items.length > 0 && (
        <Card className="sticky-bar" variant="filled">
          <div className="row wrap">
            <span className="body-medium grow"><b>{n.approved}</b> approved · <b>{n.rejected}</b> rejected · <b>{n.pending}</b> waiting</span>
            {n.pending > 0 && <Button kind="text" icon="done_all" onClick={() => void decide('pending', 'approved')}>Approve all waiting</Button>}
            {n.pending > 0 && <Button kind="text" icon="block" onClick={() => { setNote(''); setRejecting('pending'); }}>Reject all waiting</Button>}
            <Button icon="rocket" onClick={() => setConfirmApply(true)} disabled={!n.approved || busyElsewhere} title={!n.approved ? 'Approve at least one change first' : busyElsewhere ? 'Another job is running' : undefined}>Apply {n.approved ? plural(n.approved, 'change') : ''}</Button>
          </div>
        </Card>
      )}

      {items.length > 0 && (
        <div className="row wrap filters" role="group" aria-label="Show">
          <md-chip-set>
            {(['all', 'pending', 'approved', 'rejected'] as const).map((f) => (
              <md-filter-chip key={f} label={`${f === 'all' ? 'All' : f === 'pending' ? 'Waiting' : f === 'approved' ? 'Approved' : 'Rejected'} (${f === 'all' ? items.length : n[f]})`} selected={filter === f}
                onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)} />
            ))}
          </md-chip-set>
        </div>
      )}
      <ul className="items">{shown.map((i) => <ItemCard key={i.id} item={i} open={open} onDecide={onDecide} />)}</ul>

      {data.approvals.length > 0 && (
        <Card title="Decisions" icon="history" variant="outlined" subtitle="Who decided what, in the app or in Figma. Kept with the change set.">
          <ol className="timeline">
            {[...data.approvals].reverse().map((a) => (
              <li key={a.id}>
                <span className="dot" aria-hidden="true" />
                <div>
                  <p className="body-medium"><b>{a.by}</b> {a.decision === 'pending' ? 'reset' : a.decision} <b>{names.get(a.itemId) ?? 'an item'}</b>{a.source === 'plugin' ? ' in Figma' : a.source === 'carried' ? ' (carried over)' : ''}</p>
                  <p className="body-small muted">{when(a.at)}{a.note ? ` · ${a.note}` : ''}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)} icon="block" headline={rejecting === 'pending' ? `Reject ${plural(n.pending, 'waiting change')}?` : `Reject ${rejecting?.name ?? ''}?`}
        actions={<><Button kind="text" onClick={() => setRejecting(null)}>Cancel</Button><Button onClick={() => { const r = rejecting; setRejecting(null); void decide(r === 'pending' ? 'pending' : [r!.id], 'rejected', note.trim()); }}>Reject</Button></>}>
        <p className="body-medium">A rejected change stays as it was in the last sync. It shows as drift until Figma and code agree again.</p>
        <TextField label="Why (optional)" value={note} onValue={setNote} supporting="Designers see it." maxLength={500} />
      </Dialog>

      <Dialog open={confirmApply} onClose={() => setConfirmApply(false)} icon="rocket" headline={`Apply ${plural(n.approved, 'approved change')}?`}
        actions={<><Button kind="text" onClick={() => setConfirmApply(false)}>Cancel</Button><Button onClick={() => void apply()}>Apply</Button></>}>
        <p className="body-medium">ds-sync writes an export with only the approved changes (everything else as in the last sync), then generates the Storybook from it. When it succeeds, the last sync moves to this version.</p>
        {n.pending > 0 && <Banner tone="warning">{plural(n.pending, 'change')} still waiting will not be applied; {n.pending === 1 ? 'it stays' : 'they stay'} as in the last sync.</Banner>}
        <Switch selected={checks} onChange={setChecks} label="Then run the checks (story tests, visual check, quality report)" />
      </Dialog>
    </>
  );
}

export function ChangesScreen({ id, changeSet }: { id: string; changeSet?: string }) {
  return changeSet ? <Detail id={id} cid={changeSet} /> : <List id={id} />;
}
