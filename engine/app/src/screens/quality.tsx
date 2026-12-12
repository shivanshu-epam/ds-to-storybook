// Quality: how close the Storybook is to its design, and what to decide.
// - the five scores as tiles (one look tells where it stands);
// - the variants that differ: the design next to Storybook, what differs in words, and Accept or Fix in Figma;
// - everything else (what each check left open, the fixes ds-sync made, what the fixer learned, the history of the
//   scores) in a Details panel, for when you want it.
import { Text } from '@wix/design-system';
import { type ReactNode, useEffect, useState } from 'react';

import type { FindingsInfo, Gate, ProjectState, QualityRow } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Dialog, Empty, GATE_HELP, GATE_NAMES, Icon, Inline, Loading, PageHeader, SidePanel, Status, when } from '../ui.tsx';
import { gatePct, gateTone, ratio, Spark } from '../viz.tsx';
import { FixesMade, ReviewSection } from './accuracy.tsx';
import { BrainSection } from './brain.tsx';
import { confirmAiFix, confirmRebuild } from './run.tsx';

function ScoreTile({ g, trend, onOpen }: { g: Gate; trend: number[]; onOpen: () => void }) {
  const pct = gatePct(g.value, g.status);
  const r = ratio(g.value);
  const tone = gateTone(g.status, g.id);
  const open = g.open?.length ?? 0;
  return (
    <button type="button" className={`score-tile ${tone}`} onClick={onOpen} title={`${GATE_HELP[g.id] ?? g.title} Click for details.`}>
      <Text size="small" weight="bold">{GATE_NAMES[g.id] ?? g.title}</Text>
      <span className="score-num">{pct === null ? '—' : `${pct}%`}</span>
      <Text size="small" secondary>{r ? `${r.n.toLocaleString()} of ${r.of.toLocaleString()}` : g.status === 'not run' ? 'Not run' : g.value}</Text>
      <span className="score-foot">
        <span className={`dot-label ${tone}`}>{g.status === 'pass' ? (pct !== null && pct < 100 ? 'Not required' : 'Passed') : g.status === 'not run' ? 'Not run' : open ? `${open.toLocaleString()} open` : 'Open items'}</span>
        {trend.length > 1 && <Spark values={trend} max={100} tone={tone} label={`${GATE_NAMES[g.id] ?? g.title} over time`} width={64} height={20} />}
      </span>
    </button>
  );
}

/**
 * What is left, by cause, so each goes to whoever can fix it:
 * - your setup: fonts this browser does not have (their text is set aside; no fix in code or by AI helps);
 * - the design: differences a person decides (the layer check cannot measure them, or a fix was reverted);
 * - the code: what the generated CSS still gets wrong after the built-in fixer; the only part AI can fix.
 */
function Causes({ id, s, running }: { id: string; s: ProjectState; running: boolean }) {
  const { data } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  const [fontHelp, setFontHelp] = useState(false);
  const all = data?.accuracy?.findings;
  if (!data || !all) return null;
  const fonts = data.fonts ?? [];
  const setAside = all.filter((f) => f.class === 'renderer' && f.status === 'explained' && /\bfonts? "/.test(f.reason)).length;
  const design = all.filter((f) => f.status === 'open' && f.class === 'needs-decision').length;
  // Explained as the design's own (its palette fails contrast): nothing to decide here, but only Figma can fix it.
  const designOwn = all.filter((f) => f.status === 'explained' && f.class === 'design').length;
  const code = all.filter((f) => f.status === 'open' && f.class !== 'needs-decision' && f.class !== 'renderer').length;
  if (!fonts.length && !design && !code) return null;
  const noClaude = s.claude === false;
  const toReview = () => document.getElementById('review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <section className="causes" aria-label="What is left, by cause">
      <div className={`cause ${fonts.length ? 'warning' : 'done'}`}>
        <span className="cause-n">1</span>
        <span className="grow min0">
          <Text size="small" weight="bold">Your setup: fonts</Text>
          {fonts.length ? <>
            <Text size="small" secondary tagName="p">This browser doesn't have {fonts.join(', ')}, so {setAside ? `${setAside.toLocaleString()} text difference${setAside === 1 ? ' is' : 's are'}` : 'their text is'} set aside. Load the fonts first: they shift every text layer, and no fix in code or by AI can.</Text>
            <span className="row wrap cause-act"><Button kind="text" size="small" icon="help" onClick={() => setFontHelp(true)}>How to load a font</Button></span>
          </> : <Text size="small" secondary tagName="p">Every font the design uses is loaded.</Text>}
        </span>
        <span className="cause-mark"><Icon name={fonts.length ? 'warning' : 'check_circle'} size={20} /></span>
      </div>
      <div className={`cause ${design ? 'warning' : 'done'}`}>
        <span className="cause-n">2</span>
        <span className="grow min0">
          <Text size="small" weight="bold">The design: yours to decide</Text>
          <Text size="small" secondary tagName="p">{design ? `${design.toLocaleString()} difference${design === 1 ? '' : 's'} the layer check can't settle (strokes, shadows, icons, images, or a fix you reverted). Look at each: accept it, or fix it in Figma.` : 'Nothing waiting for your decision.'}</Text>
          {designOwn > 0 && <Text size="small" secondary tagName="p">Also {designOwn.toLocaleString()} colour pair{designOwn === 1 ? '' : 's'} where Figma's own palette fails contrast (WCAG): the code matches the design, so only Figma can fix {designOwn === 1 ? 'it' : 'them'}.</Text>}
          {design > 0 && <span className="row wrap cause-act"><Button kind="text" size="small" icon="arrow_downward" onClick={toReview}>Review them below</Button></span>}
        </span>
        <span className="cause-mark"><Icon name={design ? 'pending' : 'check_circle'} size={20} /></span>
      </div>
      <div className={`cause ${code ? 'warning' : 'done'}`}>
        <span className="cause-n">3</span>
        <span className="grow min0">
          <Text size="small" weight="bold">The code: what the fixer left</Text>
          <Text size="small" secondary tagName="p">{code ? `${code.toLocaleString()} difference${code === 1 ? '' : 's'} where the generated code still differs from Figma's values. AI can try these; each fix is kept only if the next measurement confirms it.` : 'The built-in fixer closed every code difference.'}</Text>
          {code > 0 && <span className="row wrap cause-act">
            <Button kind="outline" size="small" icon="ai" onClick={() => confirmAiFix(id, s.project.name, code)} disabled={running || noClaude}
              title={noClaude ? 'Needs Claude Code, installed and logged in on this computer.' : 'You see what it does and its cost cap first.'}>Fix with AI</Button>
            {fonts.length > 0 && <Text size="tiny" secondary>Load the fonts first: some of these may be theirs.</Text>}
          </span>}
        </span>
        <span className="cause-mark"><Icon name={code ? 'pending' : 'check_circle'} size={20} /></span>
      </div>
      <Dialog open={fontHelp} onClose={() => setFontHelp(false)} headline="Load a font the design uses">
        <Text tagName="p">Fonts published on npm (Google Fonts and most open fonts, through Fontsource) are added by the next <b>Rebuild &amp; check</b> on their own.</Text>
        <Text tagName="p">For any other font, put its files (.woff2, .woff, .ttf or .otf) in the project folder and name them in <code>ds-sync.config.json</code>:</Text>
        <pre className="code-block">{`"generate": {\n  "fonts": {\n    "${fonts[0] ?? 'IBM Plex Sans'}": { "files": ["fonts/*.woff2"] }\n  }\n}`}</pre>
        <Text tagName="p">Then run <b>Rebuild &amp; check</b>. The Storybook loads them, and the check measures text in the right font.</Text>
      </Dialog>
    </section>
  );
}

function Details({ id, s, gates, history, focus }: { id: string; s: ProjectState; gates: Gate[]; history: QualityRow[] | undefined; focus?: string }) {
  const { job } = useApp();
  return (
    <div className="stack">
      <section className="panel-section">
        <Text weight="bold" tagName="h3">The checks</Text>
        {gates.map((g) => {
          const items = g.open ?? [];
          const pct = gatePct(g.value, g.status);
          return (
            <details key={g.id} className="panel-fold" open={focus === g.id}>
              <summary>
                <span className="grow min0"><Text size="small" weight="bold">{GATE_NAMES[g.id] ?? g.title}</Text><Text size="small" secondary tagName="p">{GATE_HELP[g.id] ?? g.title}</Text></span>
                <Status tone={gateTone(g.status, g.id)} size="tiny">{pct === null ? (g.status === 'not run' ? 'Not run' : g.value) : `${pct}%`}</Status>
              </summary>
              <div className="stack tight">
                {g.details?.length ? <ul className="plain-list">{g.details.map((d, i) => <li key={i}><Text size="small"><Inline text={d} /></Text></li>)}</ul> : null}
                {items.length ? <ul className="issues">{items.slice(0, 200).map((o, i) => <li key={i}><Text size="small"><Inline text={o} /></Text></li>)}</ul> : <Text size="small" secondary>Nothing open.</Text>}
                {items.length > 200 && <Text size="small" secondary>and {items.length - 200} more (in the report in Storybook).</Text>}
              </div>
            </details>
          );
        })}
        <div className="row wrap">
          {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Report in Storybook</Button>}
          {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
        </div>
      </section>
      <section className="panel-section">
        <Text weight="bold" tagName="h3">Fixes ds-sync made</Text>
        <FixesMade id={id} running={job?.status === 'running'} />
      </section>
      <section className="panel-section">
        <Text weight="bold" tagName="h3">What the fixer learned</Text>
        <BrainSection id={id} />
      </section>
      {history && history.length > 1 && (
        <section className="panel-section">
          <Text weight="bold" tagName="h3">Score history</Text>
          <div className="table-scroll"><table className="table">
            <thead><tr><th>When</th>{history[0]!.gates.map((g) => <th key={g.id}>{GATE_NAMES[g.id] ?? g.title}</th>)}</tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{when(h.at)}</td>
                  {h.gates.map((g) => { const p = gatePct(g.value, g.status); return <td key={g.id}>{p === null ? g.value : `${p}%`}</td>; })}
                </tr>
              ))}
            </tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}

export function QualityScreen({ id, detail }: { id: string; detail?: string }) {
  const { job } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: history } = useApi<QualityRow[]>(`/api/projects/${id}/quality/history`);
  // #/p/<id>/quality/<check> (a check on Home) opens that check's details.
  const [panel, setPanel] = useState<string | null>(detail ?? null);
  useEffect(() => { if (detail) setPanel(detail); }, [detail]);
  const close = () => { setPanel(null); if (detail) go(href(id, 'quality')); };
  const head = (actions?: ReactNode) => <PageHeader title="Quality" subtitle="Compare each component with its design. Accept what looks right; fix the rest in Figma." actions={actions} />;
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? [];
  const running = job?.status === 'running';
  const past = [...(history ?? [])].reverse(); // oldest first
  const trend = (gid: string) => past.map((h) => { const g = h.gates.find((x) => x.id === gid); return gatePct(g?.value, g?.status) ?? 0; });
  if (!gates.length) {
    return <>
      {head()}
      <section className="list-card">
        <Empty icon="quality" title="No results yet" action={s.config ? <Button icon="play" onClick={() => confirmRebuild(id)} disabled={running}>Build the Storybook</Button> : <Button href={href(id, 'settings')}>Connect a source</Button>}>
          Building generates the Storybook and checks it against the design. The scores and what differs show here.
        </Empty>
      </section>
    </>;
  }
  return (
    <>
      {head(<Button kind="outline" size="medium" icon="tune" onClick={() => setPanel('all')}>Details</Button>)}
      <div className="score-tiles">{gates.map((g) => <ScoreTile key={g.id} g={g} trend={trend(g.id)} onOpen={() => setPanel(g.id)} />)}</div>
      <Causes id={id} s={s} running={running} />
      <div id="review"><ReviewSection id={id} running={running} canRun={!!s.config} /></div>
      <SidePanel open={!!panel} onClose={close} title="Quality details" wide>
        <Details id={id} s={s} gates={gates} history={history} focus={panel ?? undefined} />
      </SidePanel>
    </>
  );
}
