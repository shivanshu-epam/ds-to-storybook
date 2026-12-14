// The visual report, in the app: every variant the visual check compared, as a card with the design, Storybook and the
// difference picture side by side, its result and why. Filter by result and by cause; click a card to compare closely
// (side by side, swipe, difference). The same data as report.html, in the app's look.
import { Text } from '@wix/design-system';
import { useMemo, useState } from 'react';

import type { VisualInfo, VisualRow } from '../api.ts';
import { useApi } from '../store.tsx';
import { Banner, Button, Dialog, Empty, Icon, type IconName, Loading, plural, Segmented, Select, Status, TextField, type Tone } from '../ui.tsx';
import { Compare, StackBar } from '../viz.tsx';

type Show = 'differs' | 'ok' | 'all';
const RESULT: Record<VisualRow['result'], { label: string; tone: Tone; icon: IconName; help: string }> = {
  match: { label: 'Matches', tone: 'success', icon: 'check_circle', help: 'The pictures are the same, within a few pixels.' },
  explained: { label: 'Explained', tone: 'info', icon: 'info', help: 'Different only because Figma and the browser draw edges and text slightly differently.' },
  accepted: { label: 'Accepted', tone: 'neutral', icon: 'done_all', help: 'A person looked and accepted it.' },
  differs: { label: 'Differs', tone: 'warning', icon: 'pending', help: 'Different: decide it in To decide.' },
  error: { label: 'Not compared', tone: 'error', icon: 'error', help: 'The check could not render or compare it.' },
};
/** The visual check's causes, in plain words. */
const CAUSE: Record<string, string> = {
  'anti-aliasing': 'Edges drawn differently',
  offset: 'Shifted by a pixel',
  size: 'A different size',
  colour: 'A different colour',
  other: 'Something else differs',
};
const PAGE = 24;

function Pane({ src, label, alt }: { src: string | null; label: string; alt: string }) {
  return (
    <figure className="vr-pane">
      <figcaption>{label}</figcaption>
      <span className="vr-img checker">{src ? <img src={src} alt={alt} loading="lazy" /> : <span className="muted"><Icon name="image" size={18} /></span>}</span>
    </figure>
  );
}

function VariantCard({ r, onOpen }: { r: VisualRow; onOpen: () => void }) {
  const st = RESULT[r.result];
  return (
    <li className={`vr-card ${r.result}`}>
      <header className="vr-head">
        <span className="grow min0">
          <Text size="small" weight="bold" ellipsis>{r.component}</Text>
          <Text size="tiny" secondary ellipsis>{r.name}</Text>
        </span>
        <Status tone={st.tone} icon={st.icon} size="tiny" title={st.help}>{st.label}</Status>
      </header>
      <button type="button" className="vr-panes" onClick={onOpen} title="Compare closely: side by side, swipe or difference">
        <Pane src={r.figma} label="Design" alt={`${r.component} ${r.name} in Figma`} />
        <Pane src={r.code} label="Storybook" alt={`${r.component} ${r.name} in Storybook`} />
        <Pane src={r.diffImage} label="Difference" alt={`What differs in ${r.component} ${r.name}`} />
      </button>
      <footer className="vr-foot">
        <span className={`vr-pct ${r.ok ? 'ok' : 'off'}`}>{r.error ? '—' : `${r.diff}%`}</span>
        <Text size="tiny" secondary>{r.error ? r.error : r.diff ? 'of the pixels differ' : 'no pixel differs'}</Text>
        <span className="grow" />
        {r.cause && <span className="vr-cause" title={r.detail ?? undefined}>{CAUSE[r.cause] ?? r.cause}</span>}
      </footer>
    </li>
  );
}

export function VisualReport({ id, onDecide }: { id: string; onDecide: () => void }) {
  const { data, error } = useApi<VisualInfo>(`/api/projects/${id}/visual`);
  const [show, setShow] = useState<Show>('differs');
  const [cause, setCause] = useState('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<VisualRow | null>(null);
  const rows = data?.results ?? [];
  const list = useMemo(() => rows.filter((r) => (show === 'all' || (show === 'ok' ? r.ok : !r.ok))
    && (cause === 'all' || (r.cause ?? 'none') === cause)
    && (!q.trim() || `${r.component} ${r.name}`.toLowerCase().includes(q.trim().toLowerCase()))), [rows, show, cause, q]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  if (!rows.length) {
    return <section className="list-card"><Empty icon="image" title="No visual check yet">The visual check compares each variant's picture in Storybook with its design. It runs with every build; its results show here.</Empty></section>;
  }
  const count = (k: VisualRow['result']) => rows.filter((r) => r.result === k).length;
  const ok = rows.filter((r) => r.ok).length;
  const causes = [...new Set(rows.map((r) => r.cause ?? 'none'))].sort();
  return (
    <section className="list-card vr" aria-label="Visual report">
      <div className="vr-summary">
        <span className="vr-score"><b>{Math.floor((ok / rows.length) * 100)}%</b><Text size="small" secondary>{ok.toLocaleString()} of {plural(rows.length, 'variant')} look like the design</Text></span>
        <span className="grow vr-bar">
          <StackBar label="Visual results" height={10} parts={[
            { value: count('match'), label: 'Matches', tone: 'success' }, { value: count('explained'), label: 'Explained', tone: 'info' },
            { value: count('accepted'), label: 'Accepted', tone: 'neutral' }, { value: count('differs'), label: 'Differs', tone: 'warning' }, { value: count('error'), label: 'Not compared', tone: 'error' },
          ]} />
        </span>
        {count('differs') > 0 && <Button kind="tonal" icon="compare" onClick={onDecide}>Decide the {count('differs').toLocaleString()} that differ</Button>}
      </div>
      {data.outOfDate && <div className="card-pad"><Banner tone="warning">This visual check is for an older version of the design. The next build checks it again.</Banner></div>}
      <div className="list-toolbar">
        <Segmented<Show> label="Which variants" value={show} onChange={(v) => { setShow(v); setShown(PAGE); }} options={[
          { value: 'differs', label: `Differ (${(rows.length - ok).toLocaleString()})` }, { value: 'ok', label: `Look right (${ok.toLocaleString()})` }, { value: 'all', label: `All (${rows.length.toLocaleString()})` },
        ]} />
        <span className="grow" />
        <Select className="toolbar-filter" value={cause} onValue={(v) => { setCause(v); setShown(PAGE); }} options={[{ value: 'all', label: 'Every cause' }, ...causes.map((c) => ({ value: c, label: c === 'none' ? 'No difference' : CAUSE[c] ?? c }))]} />
        <TextField className="toolbar-search" value={q} onValue={(v) => { setQ(v); setShown(PAGE); }} placeholder="Component…" icon="search" />
        {data.report && <Button kind="text" icon="open_in_new" href={data.report} target="_blank" title="The same report as a single HTML file">HTML</Button>}
      </div>
      {list.length ? (
        <>
          <ul className="vr-grid">{list.slice(0, shown).map((r) => <VariantCard key={`${r.component}|${r.nodeId ?? r.name}`} r={r} onOpen={() => setOpen(r)} />)}</ul>
          {list.length > shown && <div className="list-more"><Button kind="tonal" icon="expand_more" onClick={() => setShown(shown + PAGE)}>Show more ({(list.length - shown).toLocaleString()} left)</Button></div>}
        </>
      ) : <Empty icon="check_circle" title={show === 'differs' ? 'Nothing differs' : 'Nothing here'}>{show === 'differs' ? 'Every variant looks like its design, or its difference is explained or accepted.' : 'No variant matches these filters.'}</Empty>}
      <Dialog open={!!open} onClose={() => setOpen(null)} wide headline={open ? `${open.component} · ${open.name}` : ''}
        subtitle={open ? `${RESULT[open.result].label}: ${open.error ?? `${open.diff}% of the pixels differ`}${open.cause ? ` · ${CAUSE[open.cause] ?? open.cause}${open.detail ? ` (${open.detail})` : ''}` : ''}` : undefined}
        primary={{ label: 'Close', onClick: () => setOpen(null) }}>
        {open && <Compare before={open.figma} after={open.code} label="Design and Storybook" labels={['Design', 'Storybook']} only={['Design', 'Storybook']} height={400} />}
      </Dialog>
    </section>
  );
}
