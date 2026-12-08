// Quality: the gates (complete, works, looks right, sourced, matches Figma) as rings with their trend, everything still
// open in each, the accuracy account from Check & fix, and the history.
import { useState } from 'react';

import type { ProjectState, QualityRow } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Empty, GATE_NAMES, GATE_STATUS, Inline, Loading, PageHeader, Status, when } from '../ui.tsx';
import { gateTone, ratio, Spark } from '../viz.tsx';
import { AccuracySection } from './accuracy.tsx';
import { BrainSection } from './brain.tsx';
import { GateTile, runJob } from './overview.tsx';

const ABOUT: Record<string, string> = {
  complete: 'Every Figma component, property and variant is in the code, with its documentation.',
  works: 'Every story renders, its interactions pass, and it is accessible, in every Figma mode.',
  looks: 'Every variant looks like Figma\'s render (pixel comparison).',
  sourced: 'Every value in the code comes from a Figma variable or style.',
  accurate: 'Every difference from Figma, layer by layer, is fixed or explained (Check & fix).',
};

export function QualityScreen({ id }: { id: string }) {
  const { toast, job } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: history } = useApi<QualityRow[]>(`/api/projects/${id}/quality/history`);
  const [open, setOpen] = useState<string | null>(null);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? [];
  const running = job?.status === 'running';
  const past = [...(history ?? [])].reverse(); // oldest first
  const trend = (gid: string) => past.map((h) => { const g = h.gates.find((x) => x.id === gid); const r = ratio(g?.value); return r ? (r.of ? (100 * r.n) / r.of : 0) : g?.status === 'pass' ? 100 : 0; });
  const shown = open ? gates.filter((g) => g.id === open) : gates;
  return (
    <>
      <PageHeader title="Quality" tip="How closely the generated Storybook matches Figma. A gate passes only when every item in it does."
        meta={s.generated?.version ? <span className="body-small muted">Checked against Figma version <code>{s.generated.version}</code></span> : undefined}
        actions={<>
          <Button kind="outlined" icon="refresh" onClick={() => void runJob(id, 'quality', {}, toast)} disabled={running || !s.generated}>Recount</Button>
          <Button icon="play" onClick={() => void runJob(id, 'build', {}, toast)} disabled={running || !s.config}>Build & verify</Button>
        </>} />
      {!gates.length ? <Empty icon="quality" title="No results yet">Run Build & verify to generate the Storybook and check it against Figma.</Empty> : (
        <div className="stack">
          <div className="gates">{gates.map((g) => <GateTile key={g.id} g={g} on={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)} />)}</div>
          {shown.map((g) => {
            const st = GATE_STATUS(g.status);
            const items = g.open ?? [];
            const tr = trend(g.id);
            return (
              <Card key={g.id} id={`gate-${g.id}`} title={GATE_NAMES[g.id] ?? g.title} tip={ABOUT[g.id]}
                actions={<>{tr.length > 1 && <Spark values={tr} max={100} tone={gateTone(g.status)} label={`${GATE_NAMES[g.id] ?? g.title}, % passing over time`} />}<Status tone={st.tone} icon={st.icon}>{g.value}</Status></>}>
                {g.details?.length ? <div className="row wrap">{g.details.map((d, i) => <span key={i} className="meta-chip">{d}</span>)}</div> : null}
                {items.length > 0 ? (
                  <details className="more" open={open === g.id}>
                    <summary>{items.length} open</summary>
                    <ul className="issues">{items.map((o, i) => <li key={i}><span className="body-medium"><Inline text={o} /></span></li>)}</ul>
                  </details>
                ) : <p className="body-small muted">Nothing open.</p>}
              </Card>
            );
          })}
          <AccuracySection id={id} running={running} canRun={!!s.config} />
          <BrainSection id={id} />
          <div className="row wrap">
            {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Quality report in Storybook</Button>}
            {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
          </div>
        </div>
      )}
      {history && history.length > 1 && (
        <details className="card more">
          <summary>History: {history.length} recounts</summary>
          <table className="table">
            <thead><tr><th>When</th><th>Figma version</th>{history[0]!.gates.map((g) => <th key={g.id}>{GATE_NAMES[g.id] ?? g.title}</th>)}</tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{when(h.at)}</td><td className="mono body-small">{h.version ?? '—'}</td>
                  {h.gates.map((g) => <td key={g.id}><span className={`dot-label ${gateTone(g.status)}`}>{g.value}</span></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </>
  );
}
