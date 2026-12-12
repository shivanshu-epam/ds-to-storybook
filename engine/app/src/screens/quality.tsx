// Quality: a summary first (the five checks as percentages), then one fold per check with what is still open and its
// trend, the layer-by-layer account (Layer match), what the fixer learned, and the history of recounts.
import { Text } from '@wix/design-system';
import { useEffect } from 'react';

import type { ProjectState, QualityRow } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Empty, GATE_HELP, GATE_NAMES, Inline, Loading, Status, when } from '../ui.tsx';
import { gatePct, gateTone, ratio, Spark } from '../viz.tsx';
import { AccuracySection } from './accuracy.tsx';
import { BrainSection } from './brain.tsx';
import { CheckMeter } from './overview.tsx';
import { runJob } from './run.tsx';

export function QualityScreen({ id, detail }: { id: string; detail?: string }) {
  const { job, toast } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: history } = useApi<QualityRow[]>(`/api/projects/${id}/quality/history`);
  useEffect(() => { if (detail && s) document.getElementById(`check-${detail}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [detail, s]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? [];
  const running = job?.status === 'running';
  const past = [...(history ?? [])].reverse(); // oldest first
  const trend = (gid: string) => past.map((h) => { const g = h.gates.find((x) => x.id === gid); return gatePct(g?.value, g?.status) ?? 0; });
  if (!gates.length) {
    return <Empty icon="quality" title="No results yet" action={s.config ? <Button icon="play" onClick={() => void runJob(id, 'check', {}, toast)} disabled={running}>Run everything</Button> : <Button href={href(id, 'settings')}>Connect a source</Button>}>
      Run everything generates the Storybook and checks it against the design: coverage, story tests, visual match, usage docs and layer match.
    </Empty>;
  }
  return (
    <div className="stack">
      <Card title="Summary" subtitle={s.generated?.version ? `Checked against the design's version ${s.generated.version}` : undefined} icon="quality"
        actions={<>
          {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Report in Storybook</Button>}
          {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
        </>}>
        <div className="check-meters">{gates.map((g) => <CheckMeter key={g.id} g={g} to={href(id, 'quality', g.id)} />)}</div>
      </Card>

      {gates.map((g) => {
        const items = g.open ?? [];
        const tr = trend(g.id);
        const pct = gatePct(g.value, g.status);
        const tone = gateTone(g.status, g.id);
        const r = ratio(g.value);
        const name = GATE_NAMES[g.id] ?? g.title;
        return (
          <details key={g.id} id={`check-${g.id}`} className="fold" open={detail === g.id}>
            <summary>
              <span className="fold-title"><Text weight="bold">{name}</Text><Text size="small" secondary>{GATE_HELP[g.id] ?? g.title}</Text></span>
              {tr.length > 1 && <Spark values={tr} max={100} tone={tone} label={`${name}, % over time`} width={96} height={28} />}
              <Status tone={tone} size="small">{pct === null ? (g.status === 'not run' ? 'Not run' : g.value) : `${pct}%`}</Status>
            </summary>
            <div className="fold-body stack">
              {r && <Text size="small" tagName="p">{r.n.toLocaleString()} of {r.of.toLocaleString()} {r.rest}</Text>}
              {g.details?.length ? <ul className="plain-list">{g.details.map((d, i) => <li key={i}><Text size="small"><Inline text={d} /></Text></li>)}</ul> : null}
              {items.length > 0 ? (
                <>
                  <Text size="small" weight="bold" tagName="p">{items.length.toLocaleString()} still open</Text>
                  <ul className="issues">{items.slice(0, 200).map((o, i) => <li key={i}><Text size="small"><Inline text={o} /></Text></li>)}</ul>
                  {items.length > 200 && <Text size="tiny" secondary>and {items.length - 200} more (the full list is in the report in Storybook).</Text>}
                </>
              ) : <Text size="small" secondary tagName="p">Nothing open.</Text>}
              {g.id === 'accurate' && <AccuracySection id={id} running={running} canRun={!!s.config} />}
            </div>
          </details>
        );
      })}

      <details className="fold" id="check-learned" open={detail === 'learned'}>
        <summary><span className="fold-title"><Text weight="bold">What the fixer learned</Text><Text size="small" secondary>Which fixes worked for each kind of difference, kept on this computer.</Text></span></summary>
        <div className="fold-body"><BrainSection id={id} /></div>
      </details>

      {history && history.length > 1 && (
        <details className="fold" id="check-history" open={detail === 'history'}>
          <summary><span className="fold-title"><Text weight="bold">History</Text><Text size="small" secondary>{history.length} recounts</Text></span></summary>
          <div className="fold-body table-scroll"><table className="table">
            <thead><tr><th>When</th><th>Version</th>{history[0]!.gates.map((g) => <th key={g.id}>{GATE_NAMES[g.id] ?? g.title}</th>)}</tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{when(h.at)}</td><td className="mono">{h.version ?? '—'}</td>
                  {h.gates.map((g) => { const p = gatePct(g.value, g.status); return <td key={g.id}><span className={`dot-label ${gateTone(g.status, g.id)}`}>{p === null ? g.value : `${p}%`}</span></td>; })}
                </tr>
              ))}
            </tbody>
          </table></div>
        </details>
      )}
    </div>
  );
}
