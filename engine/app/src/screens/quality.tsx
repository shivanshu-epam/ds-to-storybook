// Quality: how close the Storybook is to its design, and what is left.
// - the five checks as one list: how far each is, what is left in a sentence, and the button that closes it;
// - two tabs: To decide (each variant that differs, next to its design, with the AI's suggestion) and Visual report
//   (every variant the visual check compared: design, Storybook and the difference, filtered by result and cause);
// - the fixes ds-sync made, what the fixer learned and the history of the scores, in Details.
import { Text } from '@wix/design-system';
import { type ReactNode, useEffect, useState } from 'react';

import type { FindingsInfo, Gate, ProjectState, QualityRow } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Empty, GATE_HELP, GATE_NAMES, Inline, Loading, PageHeader, SidePanel, Status, Tabs, when } from '../ui.tsx';
import { gatePct, gateTone } from '../viz.tsx';
import { FixesMade, ReviewSection } from './accuracy.tsx';
import { BrainSection } from './brain.tsx';
import { CheckLine, FontHelp, previousScores, useChecks } from './checks.tsx';
import { confirmRebuild } from './run.tsx';
import { VisualReport } from './visual-report.tsx';
import { WhatsLeft } from './whats-left.tsx';

/** For developers: each check's raw account, the fixes ds-sync made, what the fixer learned, and the score history. */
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
          {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/guides-component-status--docs`} target="_blank">Status in Storybook</Button>}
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

type Tab = 'decide' | 'visual';

export function QualityScreen({ id, detail }: { id: string; detail?: string }) {
  const { job } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: history } = useApi<QualityRow[]>(`/api/projects/${id}/quality/history`);
  const { data: f } = useApi<FindingsInfo>(`/api/projects/${id}/findings`);
  // #/p/<id>/quality/decide and /visual open a tab; /<check> (from Home) opens that check's details.
  const isTab = (d?: string): d is Tab => d === 'decide' || d === 'visual';
  const [tab, setTab] = useState<Tab>(isTab(detail) ? detail : 'decide');
  // A check's id: what is left in it, for a designer; 'all': the technical details.
  const [panel, setPanel] = useState<string | null>(detail && !isTab(detail) ? detail : null);
  useEffect(() => { if (isTab(detail)) setTab(detail); else if (detail) setPanel(detail); }, [detail]);
  const close = () => { setPanel(null); if (detail && !isTab(detail)) go(href(id, 'quality')); };
  const gates = s?.quality?.gates ?? [];
  const { checks, fonts, platform, fontHelp, setFontHelp } = useChecks(id, s, gates, s?.project.name);
  const head = (actions?: ReactNode) => <PageHeader title="Quality" subtitle="How close the Storybook is to its design, what is left, and the button that closes it." actions={actions} />;
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const running = job?.status === 'running';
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
  const openGate = panel && panel !== 'all' ? gates.find((g) => g.id === panel) : undefined;
  const prev = previousScores(history);
  const toDecide = new Set((f?.accuracy?.findings ?? []).filter((x) => x.status === 'open').map((x) => `${x.component}|${x.nodeId ?? x.variant ?? ''}`)).size;
  const variants = gates.find((g) => g.id === 'looks');
  const vCount = /\/(\d+)/.exec(variants?.value ?? '')?.[1];
  return (
    <>
      {head(<Button kind="text" size="medium" icon="code" onClick={() => setPanel('all')}>Technical details</Button>)}
      <section className="chk-card" aria-label="The five checks">
        <ul className="chk-list">{checks.map((c) => {
          const g = prev?.gates.find((x) => x.id === c.id);
          return <CheckLine key={c.id} c={c} was={g && prev ? { pct: gatePct(g.value, g.status), at: prev.at } : undefined} />;
        })}</ul>
        {prev && <Text size="tiny" secondary tagName="p" className="chk-since">Arrows: how far each check moved since {when(prev.at)}.</Text>}
      </section>
      <div className="q-tabs">
        <Tabs active={tab} onChange={(t) => { setTab(t as Tab); go(href(id, 'quality', t)); }} tabs={[
          { id: 'decide', label: 'To decide', badge: toDecide || undefined },
          { id: 'visual', label: vCount ? `Visual report · ${Number(vCount).toLocaleString()} variants` : 'Visual report' },
        ]} />
      </div>
      {tab === 'decide' ? <ReviewSection id={id} running={running} canRun={!!s.config} /> : <VisualReport id={id} onDecide={() => { setTab('decide'); go(href(id, 'quality', 'decide')); }} />}
      <SidePanel open={!!panel && panel !== 'all' && !!openGate} onClose={close} title={openGate ? `${GATE_NAMES[openGate.id] ?? openGate.title}: what is left` : ''} wide>
        {openGate && <WhatsLeft gate={openGate} check={checks.find((c) => c.id === openGate.id)} />}
      </SidePanel>
      <SidePanel open={panel === 'all'} onClose={close} title="Technical details" wide>
        <Details id={id} s={s} gates={gates} history={history} />
      </SidePanel>
      <FontHelp open={fontHelp} onClose={() => setFontHelp(false)} fonts={fonts} platform={platform} />
    </>
  );
}
