// Changes: updates from the design as change sets, reviewed per component. Each change shows Figma's render before and
// after and what changed, drawn. Only approved items reach code when applied; the rest stays as in the last sync.
// Also here: what changed in Figma since the last build, whether an update can merge on its own, and names Claude
// suggests for unclear properties (accepted or rejected by a person).
import { Box, Heading, Loader, Text } from '@wix/design-system';
import { useEffect, useMemo, useState } from 'react';

import { post, type Approval, type ChangeSet, type Counts, type Item, type ItemStatus, type ProjectState, type Proposal, uploadZip } from '../api.ts';
import { go, href, useRoute } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, CS_STATUS, Dialog, Empty, Icon, ITEM_STATUS, Loading, plural, Segmented, Status, Switch, TextField, when,
} from '../ui.tsx';
import { ChangeLine, Compare, KindChip, renderUrl, StackBar, Thumb, variantOf } from '../viz.tsx';
import { DropZone } from './new-project.tsx';
import { runJob } from './run.tsx';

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

function ProposalCard({ id, p, by }: { id: string; p: Proposal; by: string }) {
  const { toast, job } = useApp();
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(p.props.map((x) => [x.figma, x.name ?? ''])));
  const save = async (prop: string) => {
    try { await post(`/api/projects/${id}/proposal`, { set: p.set, prop, name: names[prop]!.trim() }); toast('Saved. Accept to apply it.'); } catch (e) { toast((e as Error).message); }
  };
  const decide = (action: 'accept' | 'reject') => void runJob(id, 'decisions', { action, sets: [p.set], by: by || undefined }, toast);
  const running = job?.status === 'running';
  return (
    <div className="proposal">
      <div className="row">
        <div className="grow min0">
          <Text weight="bold">{p.set}</Text>
          {p.description && <Text size="small" secondary tagName="p">{p.description}</Text>}
        </div>
        {p.confidence != null && <Status tone={p.confidence >= 0.8 ? 'success' : p.confidence >= 0.5 ? 'warning' : 'error'} size="tiny">{Math.round(p.confidence * 100)}% sure</Status>}
        <Button kind="text" onClick={() => decide('reject')} disabled={running}>Reject</Button>
        <Button kind="tonal" onClick={() => decide('accept')} disabled={running}>Accept</Button>
      </div>
      {p.props.length > 0 && (
        <table className="table">
          <thead><tr><th>Figma property</th><th>Name in code</th><th>Description</th></tr></thead>
          <tbody>
            {p.props.map((x) => (
              <tr key={x.figma}>
                <td>{x.figma}{x.revision && <> <span className="tag">revision</span></>}</td>
                <td>
                  <input className="inline-input mono" value={names[x.figma] ?? ''} spellCheck={false} aria-label={`Name in code for ${x.figma}`}
                    onChange={(e) => setNames((n) => ({ ...n, [x.figma]: e.target.value }))} onBlur={() => names[x.figma] !== (x.name ?? '') && void save(x.figma)} />
                  {x.ai?.name && x.ai.name !== names[x.figma] && <Text size="tiny" secondary tagName="p">Claude: {x.ai.name}</Text>}
                </td>
                <td><Text size="small">{x.description ?? ''}</Text></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {p.questions.length > 0 && <Banner tone="warning" title="Questions for you"><ul className="plain-list">{p.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></Banner>}
      {p.usage && <Text size="tiny" secondary tagName="p">Also: usage guidance suggested.</Text>}
    </div>
  );
}

/** Names and descriptions Claude suggests for properties Figma left unclear; a person accepts, edits or rejects them. */
function Suggestions({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job, settings } = useApp();
  const [budget, setBudget] = useState('0.50');
  const claudeOk = s.keys.anthropic || s.claude;
  const running = job?.status === 'running';
  return (
    <Card title="Suggested by AI" subtitle="Claude suggests clearer names and descriptions for properties Figma left unclear. Nothing changes until you accept; your edits guide later suggestions." icon="ai"
      actions={<>
        <span className="budget-field"><TextField label="" type="number" value={budget} onValue={setBudget} placeholder="0.50" /></span>
        <Button kind="tonal" icon="ai" onClick={() => void runJob(id, 'interpret', { budget: Number(budget) }, toast)} disabled={running || !s.generated || !claudeOk} title={`At most $${budget} per component`}>Suggest</Button>
      </>}>
      {claudeOk === false ? <Text size="small" secondary tagName="p">Needs Claude Code (installed and logged in) or an Anthropic API key in this project's Settings.</Text>
        : !s.proposals.length ? <Text size="small" secondary tagName="p">No suggestions waiting.{s.lessons ? ` ${plural(s.lessons, 'correction')} remembered for later suggestions.` : ''} "Suggest" asks Claude, at most the amount shown per component.</Text>
        : <div className="stack">{s.proposals.map((p) => <ProposalCard key={p.set} id={id} p={p} by={settings?.name ?? ''} />)}</div>}
    </Card>
  );
}

/** What the engine found changed in Figma since the code was generated, and whether it may merge on its own. */
function SinceBuild({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job } = useApp();
  const t = s.triage;
  return (
    <Card title="What changed in Figma since the last build" icon="changes"
      actions={<Button kind="tonal" icon="refresh" onClick={() => void runJob(id, 'changes', {}, toast)} disabled={job?.status === 'running' || !s.generated}>Compare</Button>}>
      <div className="stack">
        {s.changes ? (
          s.changes.components.length === 0 ? <Text size="small" secondary tagName="p">No changes since the code was generated.</Text> : (
            <div className="stack tight">
              {s.changes.components.slice(0, 20).map((c) => (
                <details key={c.component} className="more">
                  <summary><b>{c.component}</b> {c.kinds.map((k) => <KindChip key={k} kind={k} />)}</summary>
                  <ul className="change-lines">{c.lines.slice(0, 8).map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>
                </details>
              ))}
              {s.changes.components.length > 20 && <Text size="tiny" secondary>and {s.changes.components.length - 20} more.</Text>}
            </div>
          )
        ) : <Text size="small" secondary tagName="p">Not compared yet. Compare reads the design and lists what differs from the generated code, without changing anything.</Text>}
        {t && (
          <Banner tone={t.level === 'auto' ? 'success' : t.level === 'breaking' ? 'error' : 'warning'} title={t.level === 'auto' ? 'This update can merge on its own' : t.level === 'breaking' ? 'A breaking change: a person has to review it' : 'A person has to review it'}>
            <ul className="plain-list">{t.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </Banner>
        )}
      </div>
    </Card>
  );
}

function List({ id }: { id: string }) {
  const route = useRoute();
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sets, error } = useApi<ChangeSet[]>(`/api/projects/${id}/changesets`);
  const [uploading, setUploading] = useState(route.query.get('upload') === '1');
  useEffect(() => { if (route.query.get('upload') === '1') setUploading(true); }, [route]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!sets || !s) return <Loading />;
  if (!s.config) return <Empty icon="changes" title="Connect a source first" action={<Button href={href(id, 'settings')}>Connect</Button>}>Changes are compared with the project's first export.</Empty>;
  const readFrom = s.figma.export?.website ? 'website' : s.figma.export?.screen ? 'screen' : null;
  return (
    <div className="stack">
      {readFrom ? (
        <Banner tone="info" action={<Button kind="text" href={href(id, 'settings')}>Settings</Button>}>
          This project is read from a {readFrom === 'website' ? 'website' : 'Figma screen'}. To pick up changes, read it again in Settings, then Run everything.
        </Banner>
      ) : (
        <Card title="Changes from Figma" subtitle="Designers send changes from the plugin, or you upload a newer export. Only approved changes reach the code." icon="changes" flush={sets.length > 0}
          actions={<Button icon="upload" kind={sets.length ? 'tonal' : 'filled'} onClick={() => setUploading((u) => !u)}>Upload export</Button>}>
          {(uploading || !sets.length) && <div className="card-pad"><Upload id={id} onDone={(cs) => go(href(id, 'changes', cs))} /></div>}
          {sets.length > 0 && (
            <div className="cs-list">
              {sets.map((c) => {
                const st = CS_STATUS[c.status];
                return (
                  <a key={c.id} className="cs-row" href={href(id, 'changes', c.id)}>
                    <span className="history-icon neutral"><Icon name={c.source === 'plugin' ? 'plugin' : 'upload'} size={18} /></span>
                    <span className="min0">
                      <Text size="small" weight="bold" ellipsis>{c.fileName}</Text>
                      <Text size="tiny" secondary>{ago(c.created)}{c.createdBy ? ` · ${c.createdBy}` : ''} · {c.source === 'plugin' ? 'from the plugin' : 'uploaded'}</Text>
                    </span>
                    <span className="cs-bar">{c.counts?.total ? <><ReviewBar c={c.counts} /><Text size="tiny" secondary>{plural(c.counts.total, 'change')}</Text></> : <Text size="tiny" secondary>No changes</Text>}</span>
                    <Status tone={st.tone} icon={st.icon} size="tiny">{st.label}</Status>
                    <Icon name="chevron_right" size={18} />
                  </a>
                );
              })}
            </div>
          )}
        </Card>
      )}
      {!readFrom && s.generated && <SinceBuild id={id} s={s} />}
      {s.generated && <Suggestions id={id} s={s} />}
    </div>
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
    <li className={`item ${item.status}`}>
      <div className="item-head">
        {set ? <Thumb src={after ?? before} alt="" size="sm" /> : <span className="lead"><Icon name="palette" /></span>}
        <div className="grow min0">
          <Text weight="bold" ellipsis>{item.name}</Text>
          <div className="item-kinds">{item.kind === 'collection' && <KindChip kind="collection" />}{item.kinds.map((k) => <KindChip key={k} kind={k} />)}</div>
        </div>
        <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
      </div>
      <div className={`item-body ${visual ? '' : 'one'}`}>
        <div className="stack tight min0">
          {item.lines.length > 0 && <ul className="change-lines">{lines.map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>}
          {item.lines.length > 4 && <div><Button kind="text" size="tiny" onClick={() => setAll((a) => !a)}>{all ? 'Show less' : `Show all ${item.lines.length}`}</Button></div>}
          {item.note && <p className={`note ${item.note.startsWith('Changed in Figma') ? 'warn' : ''}`}><Icon name={item.note.startsWith('Changed in Figma') ? 'warning' : 'info'} size={16} /> {item.note}</p>}
        </div>
        {visual && <Compare before={before} after={after} label={`${item.name}: before and after`} />}
      </div>
      <div className="item-foot">
        <span className="item-who grow">
          {item.decidedBy ? <>{ITEM_STATUS[item.status].label} by <b>{item.decidedBy}</b>{item.source === 'plugin' ? ' in Figma' : item.source === 'carried' ? ' (carried over)' : ''}{item.decidedAt ? ` · ${ago(item.decidedAt)}` : ''}</> : open ? `Approve to bring this ${label} change into code.` : ''}
        </span>
        {open && (
          <span className="decide" role="group" aria-label={`Decide on ${item.name}`}>
            <button type="button" className="approve" aria-pressed={item.status === 'approved'} onClick={() => onDecide(item, item.status === 'approved' ? 'pending' : 'approved')}><Icon name="check" size={18} />Approve</button>
            <button type="button" className="reject" aria-pressed={item.status === 'rejected'} onClick={() => onDecide(item, item.status === 'rejected' ? 'pending' : 'rejected')}><Icon name="close" size={18} />Reject</button>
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
    try { await post(`/api/projects/${id}/changesets/${cid}/apply`, { checks }); toast('Applying the approved changes…', { label: 'Watch', run: () => go(href(id, 'activity')) }); reload(); } catch (e) { toast((e as Error).message); }
  };
  const act = async (what: 'discard' | 'analyse') => {
    try { await post(`/api/projects/${id}/changesets/${cid}/${what}`); toast(what === 'discard' ? 'Discarded.' : 'Comparing again…'); reload(); } catch (e) { toast((e as Error).message); }
  };
  const shown = filter === 'all' ? items : items.filter((i) => (filter === 'approved' ? i.status === 'approved' || i.status === 'applied' : i.status === filter));
  const names = new Map(items.map((i) => [i.id, i.name]));
  const busyElsewhere = job?.status === 'running' && jobProject !== id;

  return (
    <div className="stack">
      <div className="detail-head">
        <a className="back-link" href={href(id, 'changes')}><Icon name="arrow_back" size={18} />All changes</a>
        <div className="row wrap">
          <Heading size="medium" as="h2">{cs.fileName}</Heading>
          <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
        </div>
        <Text size="small" secondary tagName="p">
          {cs.source === 'plugin' ? 'From the plugin' : 'Uploaded'}{cs.createdBy ? ` by ${cs.createdBy}` : ''} · <span title={when(cs.created)}>{ago(cs.created)}</span> · {cs.baselineVersion ? 'compared with the last sync' : 'the first sync: everything is new'}
        </Text>
      </div>

      {cs.status === 'analysing' && <Banner tone="info"><span className="row"><Loader size="tiny" /> Comparing with the last sync, component by component…</span></Banner>}
      {cs.status === 'applying' && <Banner tone="info" action={<Button kind="text" href={href(id, 'activity')}>Watch</Button>}><span className="row"><Loader size="tiny" /> Applying: composing the export and generating the code.</span></Banner>}
      {cs.status === 'applied' && <Banner tone="success">Applied {ago(cs.applied)}. Rejected changes stayed as they were.</Banner>}
      {cs.status === 'failed' && <Banner tone="error" action={<><Button kind="text" onClick={() => void act('analyse')}>Compare again</Button><Button kind="text" onClick={() => void act('discard')}>Discard</Button></>}>{cs.note ?? 'This change set failed.'}</Banner>}
      {cs.status === 'open' && cs.note && <Banner tone={/failed/i.test(cs.note) ? 'warning' : 'info'}>{cs.note}</Banner>}
      {(cs.status === 'superseded' || cs.status === 'discarded') && <Banner tone="neutral">{cs.note ?? st.label}</Banner>}

      {items.length > 0 && (
        <div className={`review-bar ${open ? 'sticky-bar' : ''}`}>
          <div className="stack tight min0 grow">
            <Text size="small" weight="bold">{n.pending ? `${n.pending} of ${n.total} waiting for a decision` : `All ${n.total} decided`}</Text>
            <ReviewBar c={n} legend height={8} />
          </div>
          {open && (
            <div className="row wrap">
              {n.pending > 0 && <Button kind="text" icon="done_all" onClick={() => void decide('pending', 'approved')}>Approve the rest</Button>}
              {n.pending > 0 && <Button kind="text" icon="block" onClick={() => { setNote(''); setRejecting('pending'); }}>Reject the rest</Button>}
              <Button icon="rocket" size="medium" onClick={() => setConfirmApply(true)} disabled={!n.approved || busyElsewhere} title={!n.approved ? 'Approve at least one change first' : busyElsewhere ? 'Another job is running' : undefined}>Apply {n.approved || ''}</Button>
            </div>
          )}
        </div>
      )}

      {items.length > 1 && (
        <Box>
          <Segmented<'all' | ItemStatus> label="Show" value={filter} onChange={setFilter}
            options={(['all', 'pending', 'approved', 'rejected'] as const).map((f) => ({ value: f, label: `${f === 'all' ? 'All' : ITEM_STATUS[f].label} · ${f === 'all' ? n.total : n[f]}` }))} />
        </Box>
      )}
      <ul className="items">{shown.map((i) => <ItemCard key={i.id} id={id} cs={cs} item={i} open={open} onDecide={onDecide} />)}</ul>

      {data.approvals.length > 0 && (
        <details className="more boxed">
          <summary>{plural(data.approvals.length, 'decision')}: who decided what</summary>
          <ol className="history">
            {[...data.approvals].reverse().map((a) => (
              <li key={a.id} className="history-row">
                <span className={`history-icon ${a.decision === 'approved' ? 'success' : a.decision === 'rejected' ? 'error' : 'neutral'}`}><Icon name={a.decision === 'approved' ? 'check' : a.decision === 'rejected' ? 'block' : 'undo'} size={16} /></span>
                <div className="grow min0">
                  <Text size="small" tagName="p"><b>{a.by}</b> {a.decision === 'pending' ? 'reset' : a.decision} <b>{names.get(a.itemId) ?? 'an item'}</b>{a.source === 'plugin' ? ' in Figma' : a.source === 'carried' ? ' (carried over)' : ''}</Text>
                  <Text size="tiny" secondary tagName="p">{when(a.at)}{a.note ? ` · “${a.note}”` : ''}</Text>
                </div>
              </li>
            ))}
          </ol>
        </details>
      )}

      <Dialog open={rejecting !== null} onClose={() => setRejecting(null)} headline={rejecting === 'pending' ? `Reject ${plural(n.pending, 'waiting change')}?` : `Reject ${rejecting?.name ?? ''}?`}
        primary={{ label: 'Reject', danger: true, onClick: () => { const r = rejecting; setRejecting(null); void decide(r === 'pending' ? 'pending' : [r!.id], 'rejected', note.trim()); } }}>
        <div className="stack">
          <Text tagName="p">The code keeps it as in the last sync. It is listed as a rejected change until Figma and the code agree again.</Text>
          <TextField label="Why (optional)" value={note} onValue={setNote} supporting="Designers see it." maxLength={500} />
        </div>
      </Dialog>

      <Dialog open={confirmApply} onClose={() => setConfirmApply(false)} headline={`Apply ${plural(n.approved, 'approved change')}?`} primary={{ label: 'Apply', onClick: () => void apply() }}>
        <div className="stack">
          <ReviewBar c={n} legend />
          <Text tagName="p">Only approved changes go into the export the code is generated from. When it succeeds, the last sync moves here.</Text>
          {n.pending > 0 && <Banner tone="warning">{plural(n.pending, 'change')} still waiting {n.pending === 1 ? 'stays' : 'stay'} as in the last sync.</Banner>}
          <Switch selected={checks} onChange={setChecks} label="Then run the checks (story tests, visual check, quality)" />
        </div>
      </Dialog>
    </div>
  );
}

export function ChangesScreen({ id, changeSet }: { id: string; changeSet?: string }) {
  return changeSet ? <Detail id={id} cid={changeSet} /> : <List id={id} />;
}
