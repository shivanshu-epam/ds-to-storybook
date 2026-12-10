// Matches Figma: the account "ds-sync check" keeps of every difference from Figma. Differences are shown as one card per
// Figma variant: Figma's render next to Storybook's (click to compare: side by side, swipe, difference), and each
// difference as one short row with an icon (↔ width 333 → 329 px). A person accepts a variant's differences, opens the
// variant in Figma to fix it there, or copies a report. Fixes in force can be reverted.
import { useMemo, useState } from 'react';

import { post, type Finding, type FindingsInfo, type StyleFixRow } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, copyText, Dialog, Empty, Icon, type IconName, Segmented, Select, Status, TextField, type Tone, when } from '../ui.tsx';
import { Compare } from '../viz.tsx';
import { RunEverything } from './run.tsx';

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
  generator: { label: 'ds-sync', help: 'The generated code differs: ds-sync fixes it, or it goes to the ds-sync team.' },
  design: { label: 'Design', help: 'Figma itself: the design\'s own colours or values cause it.' },
  renderer: { label: 'Renderer', help: 'Figma and the browser draw the same thing differently (a missing font, anti-aliasing).' },
  'needs-decision': { label: 'Needs your eye', help: 'Look at it: accept it as it is, or fix it in Figma.' },
};

/** Reasons a designer often gives; a click fills the field. */
const QUICK_REASONS = ['It looks the same to me', 'The browser draws it slightly differently (font, anti-aliasing)', 'Figma is wrong here; I will fix Figma', 'The code is right; Figma is a sketch here'];

type View = 'review' | 'open' | 'fixed' | 'explained' | 'all';
const PAGE = 12;

/** A YYYY-MM-DD date as the reader's own date (no time: the check records the day). */
const day = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : when(d));
const whenText = (w: Record<string, string>) => (Object.keys(w).length ? Object.entries(w).map(([k, v]) => `${k}=${v}`).join(', ') : 'every variant');
const layerName = (f: Finding) => (f.layer ? `${f.layer.split('/').pop()}${f.copy ? ` (copy ${f.copy + 1})` : ''}` : f.dimension === 'structure' || f.dimension === 'layout' || f.dimension === 'style' ? 'the component itself' : '');
const figmaLink = (fileKey: string | undefined, nodeId: string | undefined) => (fileKey && nodeId && !fileKey.startsWith('website-') ? `https://www.figma.com/design/${fileKey}/?node-id=${encodeURIComponent(nodeId.replace(/:/g, '-'))}` : undefined);

// ---- one difference as icon + words + values --------------------------------------------------------------------------

const PROP: Record<string, [IconName, string]> = {
  width: ['width', 'Width'], height: ['height', 'Height'], x: ['position', 'Left'], y: ['position', 'Top'],
  present: ['missing', 'Missing'], display: ['visibility', 'Shown or hidden'], pixels: ['compare', 'Pixels'],
  'background-color': ['fill', 'Fill'], color: ['text_style', 'Text colour'], 'box-shadow': ['shadow', 'Stroke or shadow'],
  'border-radius': ['radius', 'Corner radius'], opacity: ['opacity', 'Opacity'], gap: ['gap', 'Gap'], 'row-gap': ['gap', 'Gap'], 'column-gap': ['gap', 'Gap'],
  'story test': ['fact_check', 'Story test'], 'color-contrast': ['contrast', 'Contrast'],
};
function describe(f: Finding): [IconName, string] {
  const p = PROP[f.property];
  if (p) return p;
  if (f.property.startsWith('padding')) return ['padding', `Padding ${f.property.replace('padding-', '')}`];
  if (f.property.startsWith('border')) return ['stroke', 'Stroke'];
  if (/^(font|line-height|letter-spacing|text)/.test(f.property)) return ['text_style', f.property.replace(/-/g, ' ')];
  if (f.dimension === 'a11y') return ['visibility', `Accessibility: ${f.property.replace(/-/g, ' ')}`];
  return ['tune', f.property];
}

const PX = /^(-?\d+(?:\.\d+)?)px\b(.*)$/;
const COLOUR = /#[0-9a-f]{6}(?:[0-9a-f]{2})?\b|rgba?\([^)]*\)/gi;
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString();
const Swatch = ({ c }: { c: string }) => <span className="swatch-dot" style={{ background: c }} aria-hidden="true" />;
const Colour = ({ c }: { c: string }) => <span className="val"><Swatch c={c} /><code>{c}</code></span>;

/** Figma's value → Storybook's, in the plainest form the values allow. */
function Values({ f }: { f: Finding }) {
  const e = f.expected ?? '';
  const a = f.actual ?? '';
  const pe = PX.exec(e);
  const pa = PX.exec(a);
  if (pe && pa) {
    const d = Number(pa[1]) - Number(pe[1]);
    return <span className="vals"><span className="val">{num(Number(pe[1]))}</span><Icon name="arrow_forward" size={14} /><span className="val">{num(Number(pa[1]))} px</span>
      <span className={`delta ${Math.abs(d) < 1 ? 'small' : ''}`}>{d > 0 ? '+' : '−'}{num(Math.abs(d))}</span>{pe[2]?.trim() && <span className="muted">{pe[2].trim().replace(/[()]/g, '')}</span>}</span>;
  }
  if (f.property === 'present') return <span className="vals muted">In Figma, not in Storybook</span>;
  if (f.property === 'pixels') {
    const pct = /^([\d.]+)% of pixels differ/.exec(a)?.[1];
    const cause = /\((\w+): (.*)\)$/.exec(a);
    const cols = cause?.[2]?.match(COLOUR) ?? [];
    const size = cause?.[1] === 'size' ? /Figma (\S+), Storybook (\S+)/.exec(cause[2]!) : null;
    return (
      <span className="vals">
        {pct && <span className="val">{pct}% of pixels</span>}
        {cols.length === 2 ? <><span className="muted">colour</span><Colour c={cols[0]!} /><Icon name="arrow_forward" size={14} /><Colour c={cols[1]!} /></>
          : size ? <><span className="muted">size</span><span className="val">{size[1]}</span><Icon name="arrow_forward" size={14} /><span className="val">{size[2]}</span></>
          : cause ? <span className="muted">{cause[1]}</span> : !pct ? <span className="muted">{a}</span> : null}
      </span>
    );
  }
  const ce = e.match(COLOUR);
  const ca = a.match(COLOUR);
  if (ce?.length === 1 && ca?.length === 1) return <span className="vals"><Colour c={ce[0]!} /><Icon name="arrow_forward" size={14} /><Colour c={ca[0]!} /></span>;
  if (f.dimension === 'behaviour' || f.dimension === 'a11y') return <span className="vals muted ellipsis" title={a}>{a.replace(/^axe: /, '')}</span>;
  return <span className="vals"><code className="ellipsis" title={e}>{e || '—'}</code><Icon name="arrow_forward" size={14} /><code className="ellipsis" title={a}>{a || '—'}</code></span>;
}

function DiffRow({ f }: { f: Finding }) {
  const [icon, what] = describe(f);
  const st = STATUS[f.status];
  const layer = layerName(f);
  return (
    <li className={`diff ${f.status}`}>
      <span className={`diff-icon ${st.tone}`} title={st.label}><Icon name={icon} size={16} /></span>
      <span className="diff-what"><span className="label-large">{what}</span>{layer && <span className="body-small muted ellipsis" title={f.layer}>{layer}</span>}</span>
      <Values f={f} />
      <span className="diff-why" title={`${st.label} · ${CLASS[f.class]?.label ?? f.class}: ${f.reason}`}><Icon name={st.icon} size={16} /></span>
    </li>
  );
}

// ---- a variant: its renders and its differences -----------------------------------------------------------------------

interface Group { key: string; component: string; variant?: string; nodeId?: string; values?: Record<string, string>; findings: Finding[] }

function groupOf(list: Finding[]): Group[] {
  const m = new Map<string, Group>();
  for (const f of list) {
    const key = `${f.component}|${f.nodeId ?? f.variant ?? ''}`;
    let g = m.get(key);
    if (!g) m.set(key, (g = { key, component: f.component, variant: f.variant, nodeId: f.nodeId, values: f.values, findings: [] }));
    g.findings.push(f);
  }
  // What needs a person first, then the most differences.
  const weight = (g: Group) => (g.findings.some((f) => f.status === 'open' && f.class === 'needs-decision') ? 1e6 : 0) + g.findings.filter((f) => f.status === 'open').length;
  return [...m.values()].sort((a, b) => weight(b) - weight(a) || a.component.localeCompare(b.component));
}

const variantChips = (g: Group) => (g.values && Object.keys(g.values).length ? Object.entries(g.values).map(([k, v]) => `${k}: ${v}`) : g.variant ? [g.variant] : []);

function reportText(g: Group, link: string | undefined): string {
  return [`ds-sync: ${g.component}${g.variant ? ` › ${g.variant}` : ''}`, ...(link ? [`Figma: ${link}`] : []),
    ...g.findings.map((f) => `- ${describe(f)[1]}${f.layer ? ` (${f.layer})` : ''}: Figma ${f.expected ?? '—'}, Storybook ${f.actual ?? '—'} [${STATUS[f.status].label}: ${f.reason}]`)].join('\n');
}

function VariantCard({ g, render, fileKey, onCompare, onAccept, onReopen, busy }: {
  g: Group; render?: { figma?: string; code?: string; diff?: string; pct?: number }; fileKey?: string;
  onCompare: () => void; onAccept: (fs: Finding[]) => void; onReopen: (fs: Finding[]) => void; busy: boolean;
}) {
  const { toast } = useApp();
  const open = g.findings.filter((f) => f.status === 'open');
  const accepted = g.findings.filter((f) => f.status === 'accepted');
  const link = figmaLink(fileKey, g.nodeId);
  const has = !!(render?.figma || render?.code);
  return (
    <li className="vcard">
      {has ? (
        <button type="button" className="thumbs" onClick={onCompare} title="Compare Figma and Storybook: side by side, swipe, difference">
          <md-ripple />
          <figure><span className="thumb checker">{render!.figma ? <img src={render!.figma} alt="" loading="lazy" /> : <Icon name="image" />}</span><figcaption>Figma</figcaption></figure>
          <figure><span className="thumb checker">{render!.code ? <img src={render!.code} alt="" loading="lazy" /> : <Icon name="image" />}</span><figcaption>Storybook</figcaption></figure>
          {render!.diff && <figure><span className="thumb black"><img src={render!.diff} alt="" loading="lazy" /></span><figcaption>Difference{render!.pct !== undefined ? ` ${render!.pct}%` : ''}</figcaption></figure>}
        </button>
      ) : (
        <div className="thumbs none"><Icon name="image" size={20} /><span className="body-small muted">{g.nodeId ? 'No render: export with "Include variant renders"' : 'Not a Figma variant (a story)'}</span></div>
      )}
      <div className="vcard-body">
        <div className="vcard-head">
          <span className="title-medium">{g.component}</span>
          {variantChips(g).map((c) => <span key={c} className="vchip">{c}</span>)}
          <span className="grow" />
          {open.length ? <Status tone="error" icon="error">{open.length} open</Status> : <Status tone="success" icon="check_circle">Nothing open</Status>}
        </div>
        <ul className="diffs">{g.findings.map((f) => <DiffRow key={f.id} f={f} />)}</ul>
        <div className="vcard-act">
          {open.length > 0 && <Button kind="tonal" icon="thumb_up" onClick={() => onAccept(open)} disabled={busy}>{open.length > 1 ? `Accept all ${open.length}` : 'Accept'}</Button>}
          {accepted.length > 0 && <Button kind="text" icon="undo" onClick={() => onReopen(accepted)} disabled={busy}>Reopen{accepted.length > 1 ? ` ${accepted.length}` : ''}</Button>}
          {link && <Button kind="text" icon="figma_file" href={link} target="_blank" title="Open this variant in Figma">Fix in Figma</Button>}
          <Button kind="text" icon="report" onClick={() => void copyText(reportText(g, link), toast)} title="Copy these differences as text, for a ticket or the ds-sync team">Report</Button>
        </div>
      </div>
    </li>
  );
}

// ---- the section --------------------------------------------------------------------------------------------------

export function AccuracySection({ id, running, canRun }: { id: string; running: boolean; canRun: boolean }) {
  const { toast } = useApp();
  const { data, error, reload } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [view, setView] = useState<View>('review');
  const [dim, setDim] = useState('all');
  const [cls, setCls] = useState('all');
  const [shown, setShown] = useState(PAGE);
  const [accepting, setAccepting] = useState<Finding[] | null>(null);
  const [comparing, setComparing] = useState<Group | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const a = data?.accuracy ?? null;

  const list = useMemo(() => (a?.findings ?? []).filter((f) =>
    (view === 'all' || (view === 'review' ? f.status === 'open' && f.class === 'needs-decision' : view === 'explained' ? f.status === 'explained' || f.status === 'accepted' : f.status === view))
    && (dim === 'all' || f.dimension === dim) && (cls === 'all' || f.class === cls)), [a, view, dim, cls]);
  const groups = useMemo(() => groupOf(list), [list]);

  const act = async (path: string, body: unknown, done: string) => {
    setBusy(true);
    try { await post(`/api/projects/${id}/${path}`, body); toast(done); reload(); return true; } catch (e) { toast((e as Error).message); return false; } finally { setBusy(false); }
  };
  const revert = (x: StyleFixRow) => void act('fixes/revert', { fix: x.id }, `Fix reverted: ${x.component} › ${x.layer || '(root)'} ${x.property}. Regenerating; its differences go to review.`);
  const accept = async () => {
    if (!accepting?.length || !reason.trim()) return;
    const n = accepting.length;
    if (await act('findings/accept', { findings: accepting.map((f) => f.id), reason: reason.trim() }, n === 1 ? 'Accepted as it is: it counts as explained.' : `${n} differences accepted: they count as explained.`)) { setAccepting(null); setReason(''); }
  };
  const reopen = async (fs: Finding[]) => {
    setBusy(true);
    try {
      for (const f of fs) await post(`/api/projects/${id}/findings/reopen`, { finding: f.id });
      toast(fs.length === 1 ? 'Reopened.' : `${fs.length} reopened.`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); reload(); }
  };
  const pick = (fn: () => void) => { fn(); setShown(PAGE); };

  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return null;
  if (!a) {
    return (
      <Card title="Matches Figma" icon="layers" tip="Every layer of every Figma variant is measured in the Storybook and compared with Figma; what differs is fixed with Figma's own values, explained, or shown here for you to look at.">
        <Empty icon="layers" title="Not checked yet" action={<RunEverything id={id} disabled={running || !canRun} />}>Run everything compares every layer with Figma and fixes what Figma's own values can restate. The rest is explained, or shown here with Figma and Storybook side by side.</Empty>
      </Card>
    );
  }
  const open = a.findings.filter((f) => f.status === 'open');
  const review = open.filter((f) => f.class === 'needs-decision').length;
  const fixes = data.fixes.filter((x) => x.status !== 'rejected');
  const reverted = data.fixes.filter((x) => x.status === 'rejected');
  const renders = data.renders ?? {};
  const cmp = comparing?.nodeId ? renders[comparing.nodeId] : undefined;

  return (
    <Card title="Matches Figma" icon="layers"
      tip="Every difference from Figma is fixed (with Figma's own value), explained (the renderer or the design itself), accepted by a person, or open. Accurate means none is open."
      actions={<Status tone={a.accurate ? 'success' : 'error'} icon={a.accurate ? 'check_circle' : 'error'}>{a.accurate ? 'Accurate' : `${open.length.toLocaleString()} open`}</Status>}>
      <p className="body-small muted">
        Checked {day(data.run?.date ?? a.date)} against Figma version <code>{a.figma.version}</code>
        {data.run ? <> · {data.run.added} fix{data.run.added === 1 ? '' : 'es'} made{data.run.removed ? `, ${data.run.removed} dropped (they changed nothing)` : ''}</> : null}
      </p>

      <div className="dims">
        {DIMENSIONS.map((d) => {
          const c = a.dimensions[d.id];
          if (!c) return null;
          const ok = c.run && c.open === 0;
          return (
            <button key={d.id} type="button" className={`dim${dim === d.id ? ' on' : ''}`} aria-pressed={dim === d.id} title={d.what}
              onClick={() => pick(() => { setDim(dim === d.id ? 'all' : d.id); setView('all'); })}>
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
        <Segmented<View> label="Which differences" value={view} onChange={(v) => pick(() => setView(v))} options={[
          { value: 'review', label: `Needs your eye (${review})` }, { value: 'open', label: `Open (${open.length})` },
          { value: 'fixed', label: 'Fixed' }, { value: 'explained', label: 'Explained' }, { value: 'all', label: 'All' },
        ]} />
        <Select label="Dimension" value={dim} onValue={(v) => pick(() => setDim(v))} options={[{ value: 'all', label: 'Every dimension' }, ...DIMENSIONS.map((d) => ({ value: d.id, label: d.title }))]} />
        <Select label="Cause" value={cls} onValue={(v) => pick(() => setCls(v))} options={[{ value: 'all', label: 'Every cause' }, ...Object.entries(CLASS).map(([k, c]) => ({ value: k, label: c.label }))]} />
      </div>
      {view === 'review' && review > 0 && <p className="body-small muted row"><Icon name="info" size={16} /> The layers of these variants match Figma, yet the pixels differ. Look at Figma and Storybook side by side: accept what is fine, fix the rest in Figma.</p>}

      {groups.length ? (
        <>
          <p className="body-small muted">{list.length.toLocaleString()} difference{list.length === 1 ? '' : 's'} in {groups.length.toLocaleString()} variant{groups.length === 1 ? '' : 's'}</p>
          <ul className="vcards" aria-label="Differences per variant">
            {groups.slice(0, shown).map((g) => (
              <VariantCard key={g.key} g={g} render={g.nodeId ? renders[g.nodeId] : undefined} fileKey={a.figma.fileKey} busy={running || busy}
                onCompare={() => setComparing(g)} onAccept={(fs) => { setAccepting(fs); setReason(''); }} onReopen={(fs) => void reopen(fs)} />
            ))}
          </ul>
          {groups.length > shown && <Button kind="text" icon="expand_more" onClick={() => setShown(shown + PAGE * 2)}>Show more ({(groups.length - shown).toLocaleString()} variants left)</Button>}
        </>
      ) : <p className="body-medium muted row"><Icon name="check_circle" size={18} /> Nothing here.</p>}

      <details className="more" open={fixes.length > 0 && fixes.length <= 12}>
        <summary>Fixes ds-sync made ({fixes.length})</summary>
        <p className="body-small muted">Each one restates Figma's own value where the generated CSS differed, and was kept only because the next check confirmed it. Revert one if it is wrong: it is never made again.</p>
        {fixes.length ? (
          <ul className="findings" aria-label="Fixes in force">
            {fixes.map((x) => (
              <li key={x.id}>
                <div className="f-head">
                  <span className="title-small">{x.component}</span>
                  <span className="body-small muted">{x.layer || '(root)'}{x.copy ? ` (copy ${x.copy + 1})` : ''} · {whenText(x.when)}{x.by ? ` · by ${x.by}` : ''}</span>
                </div>
                <div className="f-act"><Button kind="text" icon="undo" onClick={() => revert(x)} disabled={running || busy}>Revert</Button></div>
                <div className="f-diff body-small"><code>{x.property}: {x.value}</code>{x.was && <span>was <code>{x.was}</code></span>}<span className="muted">{x.findings.length} difference{x.findings.length === 1 ? '' : 's'}{x.status === 'accepted' ? ' · accepted' : ''}</span></div>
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
          <span className="body-small muted">What ds-sync could not fix, for the ds-sync team. It stays on this computer unless you send it.</span>
        </div>
      )}

      <Dialog open={!!comparing} onClose={() => setComparing(null)} wide icon="compare"
        headline={comparing ? `${comparing.component}${comparing.variant ? ` · ${comparing.variant}` : ''}` : ''}
        actions={<>
          {comparing && figmaLink(a.figma.fileKey, comparing.nodeId) && <Button kind="text" icon="figma_file" href={figmaLink(a.figma.fileKey, comparing.nodeId)} target="_blank">Fix in Figma</Button>}
          {comparing && comparing.findings.some((f) => f.status === 'open') && <Button kind="tonal" icon="thumb_up" onClick={() => { const fs = comparing.findings.filter((f) => f.status === 'open'); setComparing(null); setAccepting(fs); setReason(''); }}>Accept</Button>}
          <Button onClick={() => setComparing(null)}>Close</Button>
        </>}>
        {comparing && <>
          <Compare before={cmp?.figma ?? null} after={cmp?.code ?? null} label="Figma and Storybook" labels={['Figma', 'Storybook']} only={['Figma', 'Storybook']} height={380} />
          <ul className="diffs">{comparing.findings.map((f) => <DiffRow key={f.id} f={f} />)}</ul>
        </>}
      </Dialog>

      <Dialog open={!!accepting} onClose={() => setAccepting(null)} icon="thumb_up"
        headline={accepting && accepting.length > 1 ? `Accept these ${accepting.length} differences?` : 'Accept this difference?'}
        actions={<>
          <Button kind="text" onClick={() => setAccepting(null)}>Cancel</Button>
          <Button onClick={() => void accept()} disabled={!reason.trim() || busy}>Accept</Button>
        </>}>
        {accepting && <>
          <p className="body-medium">{accepting[0]!.component}{accepting[0]!.variant ? ` · ${accepting[0]!.variant}` : ''}</p>
          <ul className="diffs">{accepting.slice(0, 3).map((f) => <DiffRow key={f.id} f={f} />)}</ul>
          {accepting.length > 3 && <p className="body-small muted">and {accepting.length - 3} more</p>}
          <p className="body-small muted">They count as explained, with your name and reason. You can reopen them later.</p>
          <div className="row wrap">{QUICK_REASONS.map((r) => <md-assist-chip key={r} label={r} onClick={() => setReason(r)} />)}</div>
          <TextField label="Why it is fine" value={reason} onValue={setReason} required rows={2} autoFocus />
        </>}
      </Dialog>
    </Card>
  );
}
