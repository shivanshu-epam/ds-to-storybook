// Comparing with the design: the account "ds-sync check" keeps of every difference from Figma, as one card per Figma
// variant: the design's render next to Storybook's (click to compare closely: side by side, swipe, difference), and each
// difference as one short row with an icon (↔ width 333 → 329 px). A person accepts what looks right, or fixes the
// design in Figma. The fixes ds-sync made itself are listed in Quality's Details, where each can be reverted.
import { Text } from '@wix/design-system';
import { useMemo, useState } from 'react';

import { post, type Finding, type FindingsInfo, type StyleFixRow, type Verdict } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, copyText, Dialog, Empty, Icon, type IconName, Loading, Segmented, Select, Status, TextField, type Tone, when } from '../ui.tsx';
import { Compare } from '../viz.tsx';
import { withAi } from './ai-setup.tsx';
import { confirmRebuild, runJob } from './run.tsx';

const STATUS: Record<Finding['status'], { label: string; tone: Tone; icon: IconName }> = {
  open: { label: 'Open', tone: 'error', icon: 'error' },
  fixed: { label: 'Fixed', tone: 'success', icon: 'check_circle' },
  explained: { label: 'Explained', tone: 'info', icon: 'info' },
  accepted: { label: 'Accepted', tone: 'neutral', icon: 'done_all' },
  unmeasured: { label: 'Not measured here', tone: 'neutral', icon: 'schedule' },
};
const CLASS: Record<Finding['class'], { label: string; help: string }> = {
  generator: { label: 'ds-sync', help: 'The generated code differs: ds-sync fixes it, or it goes to the ds-sync team.' },
  design: { label: 'Design', help: 'Figma itself: the design\'s own colours or values cause it.' },
  renderer: { label: 'Renderer', help: 'Figma and the browser draw the same thing differently (anti-aliasing, sub-pixel text).' },
  setup: { label: 'A font', help: 'The browser does not have a font the design uses, so its text has other sizes. A font that can be loaded: load it, then check again. A system font no Storybook may ship (Apple\'s SF Pro): not measured on this computer until you install it.' },
  'needs-decision': { label: 'Needs your eye', help: 'Look at it: accept it as it is, or fix it in Figma.' },
};

/** Reasons a designer often gives; a click fills the field. */
const QUICK_REASONS = ['It looks the same to me', 'The browser draws it slightly differently (font, anti-aliasing)', 'Figma is wrong here; I will fix Figma', 'The code is right; Figma is a sketch here'];

const PAGE = 12;

/** The AI's suggestion, in plain words. */
const VERDICT: Record<Verdict['verdict'], { label: string; short: string; icon: IconName }> = {
  accept: { label: 'AI: looks right, accept it', short: 'Accept', icon: 'thumb_up' },
  'fix-code': { label: 'AI: the code should change', short: 'Fix the code', icon: 'code' },
  'fix-figma': { label: 'AI: the design should change', short: 'Fix the design', icon: 'figma_file' },
};
const sure = (v: Verdict) => `${Math.round(v.confidence * 100)}% sure`;
/** The scores count accepted differences once recomputed: refresh them quietly (a few seconds; skipped if a job runs). */
const refreshScores = (id: string) => void post(`/api/projects/${id}/run`, { job: 'quality', options: {} }).catch(() => undefined);

/** A YYYY-MM-DD date as the reader's own date (no time: the check records the day). */
const day = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' }) : when(d));
const whenText = (w: Record<string, string>) => (Object.keys(w).length ? Object.entries(w).map(([k, v]) => `${k}=${v}`).join(', ') : 'every variant');
const layerName = (f: Finding) => (f.layer ? `${f.layer.split('/').pop()}${f.copy ? ` (copy ${f.copy + 1})` : ''}` : ['structure', 'layout', 'style', 'tokens', 'flexible'].includes(f.dimension) ? 'the component itself' : '');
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
  if (f.dimension === 'flexible') return ['width', f.property === 'content-height' ? 'Grows taller with its text' : 'Grows wider with its text'];
  if (f.dimension === 'tokens') return ['palette', `${(PROP[f.property]?.[1] ?? f.property.replace(/-/g, ' '))} from its token`];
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
  if (f.dimension === 'tokens') return <span className="vals"><span className="muted">A token in Figma</span><Icon name="arrow_forward" size={14} /><span className="muted">a fixed value</span>{a.match(COLOUR)?.[0] ? <Colour c={a.match(COLOUR)![0]!} /> : <code>{/\(([^)]*)\)/.exec(a)?.[1] ?? a}</code>}</span>;
  if (f.dimension === 'flexible') return <span className="vals muted ellipsis" title={a}>{a.replace(/^stays /, 'Stays ')}</span>;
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

// ---- a variant to review: Figma and Storybook side by side, what differs, and the decision ------------------------------

function ReviewCard({ g, render, fileKey, verdict, onCompare, onAccept, onReopen, busy }: {
  g: Group; render?: { figma?: string; code?: string; diff?: string; pct?: number }; fileKey?: string; verdict?: Verdict;
  onCompare: () => void; onAccept: (fs: Finding[]) => void; onReopen: (fs: Finding[]) => void; busy: boolean;
}) {
  const { toast } = useApp();
  const [all, setAll] = useState(false);
  const open = g.findings.filter((f) => f.status === 'open');
  const accepted = g.findings.filter((f) => f.status === 'accepted');
  const link = figmaLink(fileKey, g.nodeId);
  const shown = all ? g.findings : g.findings.slice(0, 4);
  const pane = (src: string | undefined, label: string) => (
    <figure className="rv-pane">
      <figcaption>{label}</figcaption>
      <span className="rv-img checker">{src ? <img src={src} alt={`${g.component} in ${label}`} loading="lazy" /> : <span className="muted row"><Icon name="image" size={18} /> No picture</span>}</span>
    </figure>
  );
  return (
    <li className="rv-card">
      <header className="rv-head">
        <div className="grow min0">
          <Text weight="bold" ellipsis>{g.component}</Text>
          {variantChips(g).length > 0 && <span className="rv-chips">{variantChips(g).map((c) => <span key={c} className="vchip">{c}</span>)}</span>}
        </div>
        {open.length ? <Status tone="warning" icon="pending" size="tiny">{open.length} to decide</Status>
          : accepted.length ? <Status tone="neutral" icon="done_all" size="tiny">Accepted</Status>
          : <Status tone="success" icon="check" size="tiny">Matches</Status>}
      </header>
      {render?.figma || render?.code ? (
        <button type="button" className="rv-compare" onClick={onCompare} title="Compare closely: side by side, swipe or difference">
          {pane(render.figma, 'Design')}
          {pane(render.code, 'Storybook')}
          <span className="rv-zoom"><Icon name="compare" size={16} /> Compare</span>
        </button>
      ) : (
        <div className="rv-none"><Icon name="image" size={20} /><Text size="small" secondary>{g.nodeId ? 'No pictures: export from Figma with "Include variant renders".' : 'A story, not a Figma variant: no picture to compare.'}</Text></div>
      )}
      {verdict && open.length > 0 && (
        <p className={`rv-ai ${verdict.verdict}`} title={`Suggested by ${verdict.by.replace(/^ai:/, '')} from the pictures and the measured differences. You decide.`}>
          <Icon name={VERDICT[verdict.verdict].icon} size={16} />
          <span><b>{VERDICT[verdict.verdict].label}</b> <span className="muted">· {sure(verdict)}</span><br />{verdict.reason}</span>
        </p>
      )}
      <ul className="diffs">{shown.map((f) => <DiffRow key={f.id} f={f} />)}</ul>
      {g.findings.length > 4 && <button type="button" className="link-button" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${g.findings.length} differences`}</button>}
      <footer className="rv-act">
        {open.length > 0 && <Button icon="thumb_up" onClick={() => onAccept(open)} disabled={busy}>{open.length > 1 ? `Looks right: accept ${open.length}` : 'Looks right: accept'}</Button>}
        {accepted.length > 0 && <Button kind="tonal" icon="undo" onClick={() => onReopen(accepted)} disabled={busy}>Reopen</Button>}
        {link && <Button kind="text" icon="figma_file" href={link} target="_blank" title="Open this variant in Figma to change the design">Fix in Figma</Button>}
        <span className="grow" />
        <Button kind="text" icon="report" onClick={() => void copyText(reportText(g, link), toast)} title="Copy these differences as text, for a ticket or the ds-sync team">Copy report</Button>
      </footer>
    </li>
  );
}

type Show = 'review' | 'accepted' | 'fixed' | 'unmeasured';
const KINDS: { id: string; label: string; dims: string[] }[] = [
  { id: 'all', label: 'Every kind', dims: [] },
  { id: 'layout', label: 'Size and position', dims: ['structure', 'layout'] },
  { id: 'style', label: 'Colour, spacing and type', dims: ['style'] },
  { id: 'robust', label: 'Tokens and flexibility', dims: ['tokens', 'flexible'] },
  { id: 'visual', label: 'Pixels', dims: ['visual'] },
  { id: 'tests', label: 'Behaviour and accessibility', dims: ['behaviour', 'a11y'] },
];

/** Quality's main list: each variant that differs from the design, to compare and decide. */
export function ReviewSection({ id, running, canRun }: { id: string; running: boolean; canRun: boolean }) {
  const { toast } = useApp();
  const { data, error, reload } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [show, setShow] = useState<Show>('review');
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [accepting, setAccepting] = useState<Finding[] | null>(null);
  const [comparing, setComparing] = useState<Group | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState('all');
  const [picking, setPicking] = useState(false);
  const a = data?.accuracy ?? null;
  const verdicts = data?.verdicts ?? {};
  const dims = KINDS.find((k) => k.id === kind)!.dims;
  const shows = (st: Show, f: Finding) => (st === 'review' ? f.status === 'open' : st === 'accepted' || st === 'unmeasured' ? f.status === st : f.status === 'fixed' || f.status === 'explained');
  const inShow = (f: Finding) => shows(show, f);
  const list = useMemo(() => (a?.findings ?? []).filter((f) => inShow(f) && (!dims.length || dims.includes(f.dimension))
    && (!q.trim() || f.component.toLowerCase().includes(q.trim().toLowerCase()))), [a, show, kind, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupOf(list).filter((g) => ai === 'all' || (ai === 'none' ? !verdicts[g.key] : verdicts[g.key]?.verdict === ai)), [list, ai, verdicts]);
  // Every variant to review, with the AI's verdict where it has one: "Accept the AI's picks" takes those it would accept.
  const open = useMemo(() => groupOf((a?.findings ?? []).filter((f) => f.status === 'open')), [a]);
  const picks = open.filter((g) => verdicts[g.key]?.verdict === 'accept');
  const unjudged = open.filter((g) => !verdicts[g.key]).length;
  const count = (st: Show) => groupOf((a?.findings ?? []).filter((f) => shows(st, f))).length;

  const accept = async () => {
    if (!accepting?.length || !reason.trim()) return;
    const n = accepting.length;
    setBusy(true);
    try {
      await post(`/api/projects/${id}/findings/accept`, { findings: accepting.map((f) => f.id), reason: reason.trim() });
      toast(n === 1 ? 'Accepted: it counts as matching.' : `${n} differences accepted: they count as matching.`);
      setAccepting(null); setReason(''); reload(); refreshScores(id);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const acceptPicks = async () => {
    setBusy(true);
    let n = 0;
    try {
      for (const g of picks) {
        const v = verdicts[g.key]!;
        await post(`/api/projects/${id}/findings/accept`, { findings: g.findings.filter((f) => f.status === 'open').map((f) => f.id), reason: `AI suggested, ${sure(v)}: ${v.reason}` });
        n++;
      }
      toast(`${n} variant${n === 1 ? '' : 's'} accepted, with the AI's reason and your name.`);
      setPicking(false);
      refreshScores(id);
    } catch (e) { toast(`${n} accepted, then: ${(e as Error).message}`); } finally { setBusy(false); reload(); }
  };
  const reopen = async (fs: Finding[]) => {
    setBusy(true);
    try {
      for (const f of fs) await post(`/api/projects/${id}/findings/reopen`, { finding: f.id });
      toast(fs.length === 1 ? 'Back to review.' : `${fs.length} back to review.`);
      refreshScores(id);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); reload(); }
  };

  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  if (!a) {
    return (
      <section className="list-card">
        <Empty icon="compare" title="Nothing compared yet" action={<Button icon="play" onClick={() => confirmRebuild(id)} disabled={running || !canRun}>Rebuild &amp; check</Button>}>
          Rebuild &amp; check compares every variant with its design and fixes what it can. What is left shows here, side by side, for you to decide.
        </Empty>
      </section>
    );
  }
  const renders = data.renders ?? {};
  const cmp = comparing?.nodeId ? renders[comparing.nodeId] : undefined;

  return (
    <section className="list-card" aria-label="Differences from the design">
      <div className="list-toolbar">
        <Segmented<Show> label="Which variants" value={show} onChange={(v) => { setShow(v); setShown(PAGE); }} options={[
          { value: 'review', label: `To review (${count('review')})` }, { value: 'accepted', label: `Accepted (${count('accepted')})` }, { value: 'fixed', label: `Fixed (${count('fixed')})` },
          // Text in a font this computer cannot draw (Apple's SF Pro): its own place, neither to review nor matching.
          ...(count('unmeasured') ? [{ value: 'unmeasured' as const, label: `Not measured here (${count('unmeasured')})` }] : []),
        ]} />
        <span className="grow" />
        {show === 'review' && picks.length > 0 && <Button kind="tonal" icon="ai" onClick={() => setPicking(true)} disabled={running || busy} title="Accept every variant the AI says looks right. You see the list first.">Accept the AI's picks ({picks.length})</Button>}
        {show === 'review' && unjudged > 0 && (
          <Button kind="text" icon="ai" onClick={() => void withAi(id, 'check the differences the scripts could not decide', () => void runJob(id, 'judge', {}, toast))} disabled={running || !canRun}
            title={`Claude looks at the ${unjudged} variant${unjudged === 1 ? '' : 's'} it has not seen: it accepts the small differences it judges right, and leaves the rest here with its reason. Within your AI spending cap (Settings).`}>Check with AI ({unjudged})</Button>
        )}
        {show === 'review' && Object.keys(verdicts).length > 0 && (
          <Select className="toolbar-filter" value={ai} onValue={(v) => { setAi(v); setShown(PAGE); }} options={[
            { value: 'all', label: 'Any AI verdict' }, { value: 'accept', label: 'AI: accept' }, { value: 'fix-code', label: 'AI: fix the code' }, { value: 'fix-figma', label: 'AI: fix the design' }, { value: 'none', label: 'Not judged yet' },
          ]} />
        )}
        <Select className="toolbar-filter" value={kind} onValue={(v) => { setKind(v); setShown(PAGE); }} options={KINDS.map((k) => ({ value: k.id, label: k.label }))} />
        <TextField className="toolbar-search" value={q} onValue={(v) => { setQ(v); setShown(PAGE); }} placeholder="Component…" icon="search" />
      </div>
      {show === 'review' && data.ai?.problem && <div className="list-banner"><Banner tone="warning" title="The AI could not judge the differences">{data.ai.problem}</Banner></div>}
      {show === 'review' && groups.length > 0 && (
        <p className="list-hint"><Icon name="info" size={16} /> Compare the design with Storybook. If it looks right, accept it. If the design is what should change, fix it in Figma and send it again.</p>
      )}
      {groups.length ? (
        <>
          <ul className="rv-grid" aria-label="Variants">
            {groups.slice(0, shown).map((g) => (
              <ReviewCard key={g.key} g={g} render={g.nodeId ? renders[g.nodeId] : undefined} fileKey={a.figma.fileKey} verdict={verdicts[g.key]} busy={running || busy}
                onCompare={() => setComparing(g)} onAccept={(fs) => { setAccepting(fs); setReason(''); }} onReopen={(fs) => void reopen(fs)} />
            ))}
          </ul>
          {groups.length > shown && <div className="list-more"><Button kind="tonal" icon="expand_more" onClick={() => setShown(shown + PAGE)}>Show more ({(groups.length - shown).toLocaleString()} left)</Button></div>}
        </>
      ) : (
        <Empty icon="check_circle" title={show === 'review' ? 'Nothing to review' : show === 'accepted' ? 'Nothing accepted yet' : show === 'unmeasured' ? 'Everything was measured' : 'Nothing fixed yet'}>
          {show === 'review' ? 'Every variant matches its design, or its differences are accepted.' : show === 'accepted' ? 'Differences you accept show here; you can reopen them.' : show === 'unmeasured' ? 'Text in a font this computer does not have shows here.' : 'What ds-sync fixed with the design\'s own values shows here.'}
        </Empty>
      )}

      <Dialog open={!!comparing} onClose={() => setComparing(null)} wide
        headline={comparing ? `${comparing.component}${comparing.variant ? ` · ${comparing.variant}` : ''}` : ''}
        primary={comparing && comparing.findings.some((f) => f.status === 'open')
          ? { label: 'Looks right: accept', onClick: () => { const fs = comparing.findings.filter((f) => f.status === 'open'); setComparing(null); setAccepting(fs); setReason(''); } }
          : { label: 'Close', onClick: () => setComparing(null) }}
        secondary={comparing && comparing.findings.some((f) => f.status === 'open') ? { label: 'Close', onClick: () => setComparing(null) } : false}
        side={comparing && figmaLink(a.figma.fileKey, comparing.nodeId) ? <Button kind="text" icon="figma_file" href={figmaLink(a.figma.fileKey, comparing.nodeId)} target="_blank">Fix in Figma</Button> : undefined}>
        {comparing && <div className="stack">
          <Compare before={cmp?.figma ?? null} after={cmp?.code ?? null} label="Design and Storybook" labels={['Design', 'Storybook']} only={['Design', 'Storybook']} height={400} />
          <ul className="diffs">{comparing.findings.map((f) => <DiffRow key={f.id} f={f} />)}</ul>
        </div>}
      </Dialog>

      <Dialog open={picking} onClose={() => setPicking(false)}
        headline={`Accept the AI's ${picks.length} pick${picks.length === 1 ? '' : 's'}?`}
        subtitle="Each is accepted with the AI's reason and your name. They count as matching; you can reopen any of them."
        primary={{ label: `Accept ${picks.length}`, onClick: () => void acceptPicks(), disabled: busy || !picks.length }}>
        <ul className="pick-list">
          {picks.slice(0, 8).map((g) => (
            <li key={g.key}><Text size="small" weight="bold">{g.component}{g.variant ? ` · ${g.variant}` : ''}</Text><Text size="small" secondary>{sure(verdicts[g.key]!)} · {verdicts[g.key]!.reason}</Text></li>
          ))}
        </ul>
        {picks.length > 8 && <Text size="small" secondary>and {picks.length - 8} more</Text>}
      </Dialog>

      <Dialog open={!!accepting} onClose={() => setAccepting(null)}
        headline={accepting && accepting.length > 1 ? `Accept these ${accepting.length} differences?` : 'Accept this difference?'}
        primary={{ label: 'Accept', onClick: () => void accept(), disabled: !reason.trim() || busy }}>
        {accepting && <div className="stack">
          <Text>{accepting[0]!.component}{accepting[0]!.variant ? ` · ${accepting[0]!.variant}` : ''}</Text>
          <ul className="diffs">{accepting.slice(0, 3).map((f) => <DiffRow key={f.id} f={f} />)}</ul>
          {accepting.length > 3 && <Text size="small" secondary>and {accepting.length - 3} more</Text>}
          <Text size="small" secondary tagName="p">They count as matching, with your name and reason. You can reopen them later.</Text>
          <div className="row wrap">{QUICK_REASONS.map((r) => <button key={r} type="button" className="chip" onClick={() => setReason(r)}>{r}</button>)}</div>
          <TextField label="Why it is fine" value={reason} onValue={setReason} required rows={2} autoFocus />
        </div>}
      </Dialog>
    </section>
  );
}

/** For the Details panel: the fixes ds-sync made with the design's own values (each can be reverted), and the rest. */
export function FixesMade({ id, running }: { id: string; running: boolean }) {
  const { toast } = useApp();
  const { data, reload } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading />;
  const a = data.accuracy;
  const fixes = data.fixes.filter((x) => x.status !== 'rejected');
  const reverted = data.fixes.filter((x) => x.status === 'rejected');
  const revert = async (x: StyleFixRow) => {
    setBusy(true);
    try { await post(`/api/projects/${id}/fixes/revert`, { fix: x.id }); toast(`Fix reverted: ${x.component} › ${x.layer || '(root)'} ${x.property}. Its differences go back to review.`); reload(); }
    catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="stack tight">
      {a && <Text size="small" secondary tagName="p">Checked {day(data.run?.date ?? a.date)} against Figma version <code>{a.figma.version}</code>{data.run ? ` · ${data.run.added} fix${data.run.added === 1 ? '' : 'es'} made` : ''}.</Text>}
      <Text size="small" secondary tagName="p">Each fix restates the design's own value where the generated CSS differed, and was kept only because the next check confirmed it. Revert one if it is wrong: it is never made again.</Text>
      {fixes.length ? (
        <ul className="findings">
          {fixes.map((x) => (
            <li key={x.id}>
              <div className="f-head">
                <span className="title-small">{x.component}</span>
                <span className="body-small muted">{x.layer || '(root)'}{x.copy ? ` (copy ${x.copy + 1})` : ''} · {whenText(x.when)}{x.by ? ` · by ${x.by === 'brain' ? 'the fixer' : x.by}` : ''}</span>
              </div>
              <div className="f-act"><Button kind="text" icon="undo" onClick={() => void revert(x)} disabled={running || busy}>Revert</Button></div>
              <div className="f-diff body-small"><code>{x.property}: {x.value}</code>{x.was && <span>was <code>{x.was}</code></span>}</div>
            </li>
          ))}
        </ul>
      ) : <Text size="small" secondary>None.</Text>}
      {reverted.length > 0 && <Text size="small" secondary tagName="p">{reverted.length} reverted: {reverted.map((x) => `${x.component} › ${x.layer || '(root)'} ${x.property}`).join('; ')}.</Text>}
      {a && a.notChecked.length > 0 && <Text size="small" secondary tagName="p">Not checked layer by layer: {a.notChecked.map((n) => n.name).join(', ')} (their template draws its own markup).</Text>}
      {data.report && <div><Button kind="text" icon="download" href={`/files/p/${id}/check/engine-report.json`} target="_blank">Engine report (for the ds-sync team)</Button></div>}
    </div>
  );
}
