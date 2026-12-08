// Accuracy: the account "ds-sync check" keeps of every difference from Figma, per dimension. Each one is fixed (a style
// fix restating Figma's value), explained (the renderer, the design itself), accepted by a person, or open. Here a
// person reverts a fix, accepts a difference as it is, or downloads the report for the ds-sync team.
import { useMemo, useState } from 'react';

import { post, type Finding, type FindingsInfo, type StyleFixRow } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Dialog, Empty, Icon, type IconName, Segmented, Select, Status, Tag, TextField, type Tone, when } from '../ui.tsx';
import { runJob } from './overview.tsx';

const DIMENSIONS: { id: string; title: string; unit: string; icon: IconName; what: string }[] = [
  { id: 'structure', title: 'Structure', unit: 'layers', icon: 'layers', what: 'Every Figma layer is rendered, and shown or hidden as in Figma.' },
  { id: 'layout', title: 'Layout', unit: 'sizes and positions', icon: 'grid_view', what: 'Each layer has Figma\'s size and sits where Figma puts it.' },
  { id: 'style', title: 'Style', unit: 'values', icon: 'format_paint', what: 'Spacing, corner radius, opacity, fills and text have Figma\'s values.' },
  { id: 'visual', title: 'Pixels', unit: 'variants', icon: 'compare', what: 'Each variant\'s render matches Figma\'s own render.' },
  { id: 'behaviour', title: 'Behaviour', unit: 'story tests', icon: 'fact_check', what: 'Every story renders and its interactions pass.' },
  { id: 'a11y', title: 'Accessibility', unit: 'story tests', icon: 'visibility', what: 'axe finds no violations, in every Figma mode.' },
];

const STATUS: Record<Finding['status'], { label: string; tone: Tone; icon: IconName }> = {
  open: { label: 'Open', tone: 'error', icon: 'error' },
  fixed: { label: 'Fixed', tone: 'success', icon: 'check_circle' },
  explained: { label: 'Explained', tone: 'info', icon: 'info' },
  accepted: { label: 'Accepted', tone: 'neutral', icon: 'done_all' },
};
const CLASS: Record<Finding['class'], { label: string; help: string }> = {
  generator: { label: 'ds-sync', help: 'The generated code differs: a style fix, or a report to the ds-sync team.' },
  design: { label: 'Design', help: 'Figma itself: the design\'s own colours or values cause it.' },
  renderer: { label: 'Renderer', help: 'Figma and the browser draw the same thing differently (a missing font, anti-aliasing).' },
  'needs-decision': { label: 'Needs review', help: 'A person decides: accept it as it is, or change Figma.' },
};

type View = 'review' | 'open' | 'fixed' | 'explained' | 'all';
const PAGE = 50;

/** A YYYY-MM-DD date as the reader's own date (no time: the check records the day). */
const day = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : when(d));
const whenText = (w: Record<string, string>) => (Object.keys(w).length ? Object.entries(w).map(([k, v]) => `${k}=${v}`).join(', ') : 'every variant');
const where = (f: Finding) => [f.variant, f.layer === '' ? '(root)' : f.layer].filter(Boolean).join(' › ');

export function AccuracySection({ id, running, canRun }: { id: string; running: boolean; canRun: boolean }) {
  const { toast, settings } = useApp();
  const { data, error, reload } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [view, setView] = useState<View>('review');
  const [dim, setDim] = useState('all');
  const [cls, setCls] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const [accepting, setAccepting] = useState<Finding | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const a = data?.accuracy ?? null;

  const list = useMemo(() => (a?.findings ?? []).filter((f) =>
    (view === 'all' || (view === 'review' ? f.status === 'open' && f.class === 'needs-decision' : view === 'explained' ? f.status === 'explained' || f.status === 'accepted' : f.status === view))
    && (dim === 'all' || f.dimension === dim) && (cls === 'all' || f.class === cls)), [a, view, dim, cls]);

  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try { await post(`/api/projects/${id}/${path}`, body); toast(done); reload(); return true; } catch (e) { toast((e as Error).message); return false; } finally { setBusy(false); }
  };
  const revert = (x: StyleFixRow) => void act('fixes/revert', { fix: x.id }, `Fix reverted: ${x.component} › ${x.layer || '(root)'} ${x.property}. Regenerating; its differences go to review.`);
  const accept = async () => {
    if (!accepting || !reason.trim()) return;
    if (await act('findings/accept', { finding: accepting.id, reason: reason.trim() }, 'Accepted as it is: it counts as explained.')) { setAccepting(null); setReason(''); }
  };

  const withAi = !!settings?.checkAi;
  const checkButton = <Button icon="build" onClick={() => void runJob(id, 'check', {}, toast)} disabled={running || !canRun}
    title={withAi ? `With the AI for what the strategies leave, at most $${settings!.aiBudgetRun.toFixed(2)} (Settings)` : 'The brain\'s strategies only; turn the AI on in Settings'}>{withAi ? 'Check & fix with AI' : 'Check & fix'}</Button>;
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return null;
  if (!a) {
    return (
      <Card title="Matches Figma, layer by layer" icon="layers" tip="Check & fix measures every layer of every Figma variant in the Storybook, restates Figma's value where the generated CSS differs, and checks again.">
        <Empty icon="layers" title="Not checked yet" action={checkButton}>Check & fix compares every layer with Figma and fixes what Figma's own values can restate. The rest is explained or listed for review.</Empty>
      </Card>
    );
  }
  const open = a.findings.filter((f) => f.status === 'open');
  const review = open.filter((f) => f.class === 'needs-decision').length;
  const fixes = data.fixes.filter((x) => x.status !== 'rejected');
  const reverted = data.fixes.filter((x) => x.status === 'rejected');

  return (
    <Card title="Matches Figma, layer by layer" icon="layers"
      tip="Every difference from Figma is fixed (a style fix restating Figma's value), explained (the renderer or the design itself), accepted by a person, or open. Accurate means none is open."
      actions={<>
        <Status tone={a.accurate ? 'success' : 'error'} icon={a.accurate ? 'check_circle' : 'error'}>{a.accurate ? 'Accurate' : `${open.length.toLocaleString()} open`}</Status>
        {checkButton}
      </>}>
      <p className="body-small muted">
        Checked {day(data.run?.date ?? a.date)} against Figma version <code>{a.figma.version}</code>
        {data.run ? <> · {data.run.rounds.length - 1} fix round{data.run.rounds.length === 2 ? '' : 's'}, stopped: {data.run.stopped} · {data.run.added} fix{data.run.added === 1 ? '' : 'es'} added{data.run.removed ? `, ${data.run.removed} removed (changed nothing, or broke more than they fixed)` : ''}</> : null}
      </p>

      <div className="dims">
        {DIMENSIONS.map((d) => {
          const c = a.dimensions[d.id];
          if (!c) return null;
          const ok = c.run && c.open === 0;
          return (
            <button key={d.id} type="button" className={`dim${dim === d.id ? ' on' : ''}`} aria-pressed={dim === d.id} title={d.what}
              onClick={() => { setDim(dim === d.id ? 'all' : d.id); setView('all'); setShown(PAGE); }}>
              <span className="row"><Icon name={d.icon} size={18} /><span className="title-small">{d.title}</span></span>
              {c.run ? <>
                <span className="body-small">{c.matching.toLocaleString()} of {c.checked.toLocaleString()} {d.unit} match</span>
                <span className="body-small muted">{c.fixed} fixed · {c.explained + c.accepted} explained</span>
                <Status tone={ok ? 'success' : 'error'} icon={ok ? 'check_circle' : 'error'}>{ok ? 'Nothing open' : `${c.open.toLocaleString()} open`}</Status>
              </> : <span className="body-small muted">Not run</span>}
            </button>
          );
        })}
      </div>

      <div className="row wrap">
        <Segmented<View> label="Which findings" value={view} onChange={(v) => { setView(v); setShown(PAGE); }} options={[
          { value: 'review', label: `Needs review (${review})` }, { value: 'open', label: `Open (${open.length})` },
          { value: 'fixed', label: 'Fixed' }, { value: 'explained', label: 'Explained' }, { value: 'all', label: 'All' },
        ]} />
        <Select label="Dimension" value={dim} onValue={(v) => { setDim(v); setShown(PAGE); }} options={[{ value: 'all', label: 'Every dimension' }, ...DIMENSIONS.map((d) => ({ value: d.id, label: d.title }))]} />
        <Select label="Cause" value={cls} onValue={(v) => { setCls(v); setShown(PAGE); }} options={[{ value: 'all', label: 'Every cause' }, ...Object.entries(CLASS).map(([k, c]) => ({ value: k, label: c.label }))]} />
      </div>

      {list.length ? (
        <>
          <ul className="findings" aria-label="Findings">
            {list.slice(0, shown).map((f) => {
              const st = STATUS[f.status];
              return (
                <li key={f.id}>
                  <div className="f-head">
                    <span className="title-small">{f.component}</span>
                    {where(f) && <span className="body-small muted">{where(f)}</span>}
                  </div>
                  <div className="f-act">
                    {f.status === 'open' && <Button kind="text" icon="done_all" onClick={() => { setAccepting(f); setReason(''); }} disabled={running || busy}>Accept</Button>}
                    {f.status === 'accepted' && <Button kind="text" icon="undo" onClick={() => void act('findings/reopen', { finding: f.id }, 'Reopened.')} disabled={running || busy}>Reopen</Button>}
                  </div>
                  <div className="f-diff body-small">
                    <code>{f.property}</code>
                    {f.expected !== undefined && <span>Expected <code>{f.expected}</code></span>}
                    {f.actual !== undefined && <span>Storybook <code>{f.actual}</code></span>}
                  </div>
                  <div className="f-why">
                    <Status tone={st.tone} icon={st.icon}>{st.label}</Status>
                    <Tag title={CLASS[f.class]?.help}>{CLASS[f.class]?.label ?? f.class}</Tag>
                    <span className="body-small muted">{f.reason}</span>
                  </div>
                </li>
              );
            })}
          </ul>
          {list.length > shown && <Button kind="text" icon="expand_more" onClick={() => setShown(shown + PAGE * 4)}>Show more ({(list.length - shown).toLocaleString()} left)</Button>}
        </>
      ) : <p className="body-medium muted row"><Icon name="check_circle" size={18} /> Nothing here.</p>}

      <details className="more" open={fixes.length > 0 && fixes.length <= 12}>
        <summary>Style fixes in force ({fixes.length})</summary>
        <p className="body-small muted">Each restates Figma's own value (or sizing) where the generated CSS differed, kept only because the next measurement confirmed it. They live in ds-sync.decisions.json ("fixes"); a reverted fix is never made again, and the brain learns from it.</p>
        {fixes.length ? (
          <ul className="findings" aria-label="Style fixes in force">
            {fixes.map((x) => (
              <li key={x.id}>
                <div className="f-head">
                  <span className="title-small">{x.component}</span>
                  <span className="body-small muted">{x.layer || '(root)'}{x.copy ? ` (copy ${x.copy + 1})` : ''} · {whenText(x.when)}{x.arm && x.arm !== 'restate' ? ` · ${x.arm}` : ''}{x.by ? ` · by ${x.by}` : ''}</span>
                </div>
                <div className="f-act"><Button kind="text" icon="undo" onClick={() => revert(x)} disabled={running || busy}>Revert</Button></div>
                <div className="f-diff body-small"><code>{x.property}: {x.value}</code>{x.was && <span>was <code>{x.was}</code></span>}<span className="muted">{x.findings.length} finding{x.findings.length === 1 ? '' : 's'}{x.status === 'accepted' ? ' · accepted' : ''}</span></div>
              </li>
            ))}
          </ul>
        ) : <p className="body-small muted">None.</p>}
        {reverted.length > 0 && <p className="body-small muted">{reverted.length} reverted: {reverted.map((x) => `${x.component} › ${x.layer || '(root)'} ${x.property}${x.by ? ` (by ${x.by})` : ''}`).join('; ')}.</p>}
      </details>

      {a.notChecked.length > 0 && <p className="body-small muted row"><Icon name="info" size={16} /> Not checked layer by layer: {a.notChecked.map((n) => n.name).join(', ')} (their template draws its own markup).</p>}
      {data.report && (
        <div className="row wrap">
          <Button kind="text" icon="download" href={`/files/p/${id}/check/engine-report.json`} target="_blank">Engine report</Button>
          <span className="body-small muted">What ds-sync could not fix, for the ds-sync team. It stays on this machine unless you send it.</span>
        </div>
      )}

      <Dialog open={!!accepting} onClose={() => setAccepting(null)} headline="Accept this difference as it is?" icon="done_all"
        actions={<>
          <Button kind="text" onClick={() => setAccepting(null)}>Cancel</Button>
          <Button onClick={() => void accept()} disabled={!reason.trim() || busy}>Accept</Button>
        </>}>
        {accepting && <>
          <p className="body-medium">{accepting.component}{where(accepting) ? ` › ${where(accepting)}` : ''}</p>
          <div className="findings"><div className="f-diff body-small">
            <code>{accepting.property}</code>
            {accepting.expected !== undefined && <span>Expected <code>{accepting.expected}</code></span>}
            {accepting.actual !== undefined && <span>Storybook <code>{accepting.actual}</code></span>}
          </div></div>
          <p className="body-small muted">It will count as explained, with your name and reason in ds-sync.decisions.json. You can reopen it later.</p>
          <TextField label="Why it is acceptable" value={reason} onValue={setReason} required rows={2} autoFocus />
        </>}
      </Dialog>
    </Card>
  );
}
