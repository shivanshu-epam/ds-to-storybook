// Changes: updates from the design as change sets, reviewed per component. Each change shows Figma's render before and
// after and what changed, drawn. Only approved items reach code when applied; the rest stays as in the last sync.
// Also here, with a Figma token: "Check Figma" reads the file again and says what changed since the last build (Claude's
// name suggestions are on each component, in Components).
import { Box, Heading, Loader, Text } from '@wix/design-system';
import { useEffect, useMemo, useState } from 'react';

import { post, type Approval, type ChangeSet, type Counts, type HandEdit, type Item, type ItemStatus, type ProjectState, type SyncInfo, uploadZip } from '../api.ts';
import { FigmaLogo } from '../art.tsx';
import { go, href, useRoute } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, CS_STATUS, Dialog, Empty, Icon, type IconName, ITEM_STATUS, Loading, plural, Segmented, Status, Switch, TextField, type Tone, when,
} from '../ui.tsx';
import { ChangeLine, Compare, KindChip, renderUrl, StackBar, Thumb, variantOf } from '../viz.tsx';
import { DropZone } from './new-project.tsx';
import { refreshAction, runJob } from './run.tsx';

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

/** What "Check Figma" found: the design read again (with the Figma token) and compared with what was built. */
function FigmaCheck({ s }: { s: ProjectState }) {
  const c = s.changes;
  const t = s.triage;
  if (!c) return null;
  if (!c.components.length) return <Banner tone="success" title="Figma matches the last build">Nothing changed in Figma since the code was generated.</Banner>;
  const names = c.components.slice(0, 4).map((x) => x.component).join(', ');
  return (
    <Banner tone={t?.level === 'breaking' ? 'error' : 'warning'} title={`Figma changed since the last build: ${plural(c.components.length, 'component')}`}>
      <div className="stack tight">
        <Text size="small" tagName="p">{names}{c.components.length > 4 ? ` and ${c.components.length - 4} more` : ''}. {t?.level === 'auto' ? 'It can merge on its own: ' : t?.level === 'breaking' ? 'A breaking change, so a person reviews it: ' : 'A person reviews it: '}send it from the Figma plugin (or upload the export) to review it here.</Text>
        <details className="more">
          <summary>What changed</summary>
          <div className="stack tight">
            {c.components.slice(0, 20).map((x) => (
              <details key={x.component} className="more">
                <summary><b>{x.component}</b> {x.kinds.map((k) => <KindChip key={k} kind={k} />)}</summary>
                <ul className="change-lines">{x.lines.slice(0, 8).map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>
              </details>
            ))}
            {c.components.length > 20 && <Text size="tiny" secondary>and {c.components.length - 20} more.</Text>}
            {t && t.reasons.length > 0 && <ul className="plain-list">{t.reasons.map((r, i) => <li key={i}><Text size="small">{r}</Text></li>)}</ul>}
          </div>
        </details>
      </div>
    </Banner>
  );
}

/** How changes reach the code, in three steps with where each stands: sent from Figma (or uploaded), reviewed per
 *  component, applied (the code is regenerated with what was approved). */
function Flow({ id, s, sets }: { id: string; s: ProjectState; sets: ChangeSet[] }) {
  const conns = s.pluginConnections.length;
  const waiting = sets.filter((c) => c.status === 'open').reduce((n, c) => n + (c.counts?.pending ?? 0), 0);
  const applied = sets.find((c) => c.status === 'applied');
  return (
    <ol className="flow-strip" aria-label="How changes reach the code">
      <li>
        <span className="flow-strip-icon"><FigmaLogo size={22} /></span>
        <span className="grow min0">
          <Text size="small" weight="bold">1. Sent from Figma</Text>
          <Text size="small" secondary tagName="p">{conns ? `The plugin is connected (${conns} file${conns === 1 ? '' : 's'}).` : <>Connect the plugin, or upload an export.</>}</Text>
          {!conns && <span className="row wrap flow-strip-act"><Button kind="text" size="tiny" href={href(id, 'integrations')}>Connect the plugin</Button></span>}
        </span>
      </li>
      <li>
        <span className="flow-strip-icon"><Icon name="checklist" size={22} /></span>
        <span className="grow min0">
          <Text size="small" weight="bold">2. You review</Text>
          <Text size="small" secondary tagName="p">{waiting ? `${plural(waiting, 'change')} waiting for your decision.` : 'Approve or reject each component. Nothing waiting.'}</Text>
        </span>
      </li>
      <li>
        <span className="flow-strip-icon"><Icon name="rocket" size={22} /></span>
        <span className="grow min0">
          <Text size="small" weight="bold">3. Applied to the code</Text>
          <Text size="small" secondary tagName="p">{applied ? `Last applied ${ago(applied.applied ?? applied.created)}. Only approved changes reach the code.` : 'Only approved changes reach the code, when you apply them.'}</Text>
        </span>
      </li>
    </ol>
  );
}

/** What a change set touches: its kinds of change, most first. */
function kindsOf(items: { kinds: string[] }[] | undefined): [string, number][] {
  const n = new Map<string, number>();
  for (const i of items ?? []) for (const k of i.kinds) n.set(k, (n.get(k) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]);
}

function List({ id }: { id: string }) {
  const route = useRoute();
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: sets, error } = useApi<ChangeSet[]>(`/api/projects/${id}/changesets`);
  const { data: sync } = useApi<SyncInfo>(`/api/projects/${id}/sync`);
  const { job, toast: toastFn } = useApp();
  const [uploading, setUploading] = useState(route.query.get('upload') === '1');
  const [show, setShow] = useState<'review' | 'all'>('all');
  useEffect(() => { if (route.query.get('upload') === '1') setUploading(true); }, [route]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!sets || !s) return <Loading />;
  if (!s.config) return <section className="list-card"><Empty icon="changes" title="Connect a source first" action={<Button kind="outline" href={href(id, 'integrations')}>Connect the Figma plugin</Button>}>Changes are compared with the project's first export. Send it from the Figma plugin, or upload it in Settings.</Empty></section>;
  const readFrom = s.figma.export?.website ? 'website' : s.figma.export?.screen ? 'screen' : null;
  const refresh = refreshAction({ id, name: s.project.name }, s);
  const running = job?.status === 'running';
  const items = new Map((sync?.changeSets ?? []).map((c) => [c.id, c.items]));
  const empty = (c: ChangeSet) => c.status === 'open' && c.counts?.total === 0;
  const toReview = sets.filter((c) => (c.status === 'open' && !empty(c)) || c.status === 'analysing' || c.status === 'applying' || c.status === 'failed');
  // Needs the Figma REST API: shown only with a Figma token (Settings), and never for a website or a screen.
  const checkFigma = s.keys.figma && s.generated
    ? <Button icon="refresh" kind="outline" onClick={() => void runJob(id, 'changes', {}, toastFn)} disabled={running} title="Reads the file in Figma again (with your token) and lists what changed since the last build. Changes nothing.">Check Figma</Button>
    : null;
  const shown = show === 'review' ? toReview : sets;
  if (readFrom) {
    return (
      <Card title={`Changes on the ${readFrom === 'website' ? 'website' : 'Figma screen'}`} icon="changes"
        subtitle={`This project is read from a ${readFrom === 'website' ? 'website' : 'Figma screen'}, so there is nothing to review here. Read it again to pick up its changes: the Storybook is rebuilt and checked against it.`}
        actions={refresh?.run && <Button icon={refresh.icon} onClick={refresh.run} disabled={running}>{refresh.label}</Button>}>
        {s.figma.export?.exportedAt && <Text size="small" secondary tagName="p">Last read {ago(s.figma.export.exportedAt)}.</Text>}
      </Card>
    );
  }
  return (
    <div className="stack">
      <Flow id={id} s={s} sets={sets} />
      <FigmaCheck s={s} />
      <section className="list-card" aria-label="Changes sent from Figma">
        {sets.length > 0 ? (
          <div className="list-toolbar">
            <Segmented<'review' | 'all'> label="Show" value={show} onChange={setShow} options={[{ value: 'review', label: `To review · ${toReview.length}` }, { value: 'all', label: `All · ${sets.length}` }]} />
            <span className="grow" />
            {checkFigma}
            <Button icon="upload" kind="outline" onClick={() => setUploading((u) => !u)}>Upload an export</Button>
          </div>
        ) : (
          <div className="card-pad card-head">
            <Text weight="bold" tagName="p">No changes yet</Text>
            <Text size="small" secondary tagName="p">When a designer sends an update from the Figma plugin, it appears here to review. Or drop a newer export.</Text>
            {checkFigma && <div className="row">{checkFigma}</div>}
          </div>
        )}
        {(uploading || !sets.length) && <div className="card-pad"><Upload id={id} onDone={(cs) => go(href(id, 'changes', cs))} /></div>}
        {sets.length > 0 && !shown.length && <Empty icon="task_alt" title="Nothing to review">Every update from Figma is decided. New ones appear here when a designer sends them.</Empty>}
        {shown.length > 0 && (
          <div className="cs-list">
            {shown.map((c) => {
              const st = empty(c) ? { tone: 'neutral' as const, icon: 'task_alt' as const, label: 'Nothing new' } : CS_STATUS[c.status];
              const kinds = kindsOf(items.get(c.id)).slice(0, 3);
              const names = (items.get(c.id) ?? []).slice(0, 3).map((i) => i.name);
              const more = (items.get(c.id)?.length ?? 0) - names.length;
              return (
                <a key={c.id} className="cs-row" href={href(id, 'changes', c.id)}>
                  <span className={`history-icon ${c.source === 'plugin' ? 'primary' : 'neutral'}`}>{c.source === 'plugin' ? <FigmaLogo size={16} /> : <Icon name="upload" size={18} />}</span>
                  <span className="min0">
                    <Text size="small" weight="bold" ellipsis>{c.fileName}</Text>
                    <Text size="tiny" secondary ellipsis>{c.source === 'plugin' ? 'Sent from Figma' : 'Uploaded'}{c.createdBy ? ` by ${c.createdBy}` : ''} · {ago(c.created)}{names.length ? ` · ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}` : ''}</Text>
                  </span>
                  <span className="cs-kinds">{kinds.map(([k, n]) => <span key={k} className="cs-kind"><KindChip kind={k} /><span className="num">{n}</span></span>)}</span>
                  <span className="cs-bar">{c.counts?.total ? <><ReviewBar c={c.counts} /><Text size="tiny" secondary>{c.counts.pending ? `${c.counts.total - c.counts.pending} of ${plural(c.counts.total, 'change')} decided` : `All ${plural(c.counts.total, 'change')} decided`}</Text></> : <Text size="tiny" secondary>{c.note ?? 'No changes'}</Text>}</span>
                  <Status tone={st.tone} icon={st.icon} size="tiny">{st.label}</Status>
                  <Icon name="chevron_right" size={18} />
                </a>
              );
            })}
          </div>
        )}
      </section>
      <YourEdits s={s} />
    </div>
  );
}

const EDIT_KIND: Record<HandEdit['kind'], { label: string; tone: Tone; icon: IconName; text: string }> = {
  conflict: { label: 'Merge by hand', tone: 'warning', icon: 'merge', text: 'You and the design changed the same lines. Your file is kept; the new version is next to it in' },
  orphan: { label: 'Kept', tone: 'neutral', icon: 'history', text: 'Its component left the design, but you had changed this file: it stays until you delete it.' },
  merged: { label: 'Merged', tone: 'success', icon: 'merge', text: 'Your change, together with the design\'s latest change to this file.' },
  kept: { label: 'Kept', tone: 'success', icon: 'check_circle', text: '' },
  added: { label: 'Added', tone: 'info', icon: 'add_circle', text: '' },
};

/** What developers changed or added in the generated code: each sync keeps it (and merges it with the design's own
 * changes), so the list says what was kept and, when both changed the same lines, what to merge by hand. */
export function YourEdits({ s }: { s: ProjectState }) {
  const [all, setAll] = useState(false);
  const groups = s.handEdits ?? [];
  const edits = groups.flatMap((g) => g.edits.map((e) => ({ ...e, outDir: g.outDir, target: g.target })));
  if (!edits.length) return null;
  const shown = all ? edits : edits.slice(0, 8);
  const conflicts = edits.filter((e) => e.kind === 'conflict').length;
  return (
    <section className="list-card card-pad stack tight" aria-label="Your edits to the code" id="your-edits">
      <div className="home-card-head">
        <Text weight="bold" tagName="h2">Your edits to the code</Text>
        <span className="grow" />
        {conflicts > 0 && <Status tone="warning" icon="merge" size="tiny">{plural(conflicts, 'file')} to merge</Status>}
      </div>
      <Text size="small" secondary tagName="p">Files changed or added by hand in the generated code. Every sync keeps them, and merges them with the design's own changes. Last build {ago(groups[0]!.date)}.</Text>
      <ul className="edits">
        {shown.map((e) => {
          const k = EDIT_KIND[e.kind];
          return (
            <li key={`${e.target}:${e.path}`}>
              <span className={`history-icon ${k.tone}`}><Icon name={k.icon} size={16} /></span>
              <div className="grow min0">
                <div className="edit-top"><code className="clamp" title={`${e.outDir}/${e.path}`}>{e.path}</code><Status tone={k.tone} size="tiny">{k.label}</Status></div>
                {k.text && <Text size="tiny" secondary tagName="p">{k.text}{e.kind === 'conflict' ? <> <code>{`${e.outDir}/.ds-sync/incoming/${e.path}`}</code>: take what you want from it into your file, and the next sync stops asking.</> : null}</Text>}
                {e.what.length > 0 && <ul className="edit-what">{e.what.map((w, i) => <li key={i}><Text size="tiny">{w}</Text></li>)}</ul>}
              </div>
            </li>
          );
        })}
      </ul>
      {edits.length > shown.length && <div><Button kind="text" onClick={() => setAll(true)}>Show all {edits.length}</Button></div>}
    </section>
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
