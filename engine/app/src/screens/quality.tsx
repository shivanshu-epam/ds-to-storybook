// Quality: the four gates (complete, works, looks right, sourced), everything still open in each, and their history.
import { useState } from 'react';

import type { ProjectState, QualityRow } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Empty, GATE_NAMES, GATE_STATUS, Inline, Loading, PageHeader, Status, when } from '../ui.tsx';
import { GateTile, runJob } from './overview.tsx';

const ABOUT: Record<string, string> = {
  complete: 'Every Figma component, property and variant is in the code, with its documentation.',
  works: 'Every story renders, its interactions pass, and it is accessible, in every Figma mode.',
  looks: 'Every variant looks like Figma\'s render (pixel comparison).',
  sourced: 'Every value in the code comes from a Figma variable or style.',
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
  return (
    <>
      <PageHeader title="Quality" subtitle="How closely the generated Storybook matches Figma. A gate passes only when every item in it does."
        actions={<>
          <Button kind="outlined" icon="refresh" onClick={() => void runJob(id, 'quality', {}, toast)} disabled={running || !s.generated}>Recount</Button>
          <Button icon="play" onClick={() => void runJob(id, 'build', {}, toast)} disabled={running || !s.config}>Build & verify</Button>
        </>} />
      {!gates.length ? <Empty icon="quality" title="No results yet">Run Build & verify to generate the Storybook and check it against Figma.</Empty> : (
        <div className="stack">
          <div className="grid four">{gates.map((g) => <GateTile key={g.id} g={g} onClick={() => setOpen(open === g.id ? null : g.id)} />)}</div>
          {gates.map((g) => {
            const st = GATE_STATUS(g.status);
            const items = g.open ?? [];
            return (
              <Card key={g.id} id={`gate-${g.id}`} title={GATE_NAMES[g.id] ?? g.title} subtitle={ABOUT[g.id]} variant="outlined"
                actions={<Status tone={st.tone} icon={st.icon}>{g.value}</Status>}>
                {g.details?.length ? <ul className="body-small muted">{g.details.map((d, i) => <li key={i}>{d}</li>)}</ul> : null}
                {items.length > 0 && (
                  <details className="more" open={open === g.id}>
                    <summary className="label-large">{items.length} open</summary>
                    <ul className="issues">{items.map((o, i) => <li key={i}><span className="body-medium"><Inline text={o} /></span></li>)}</ul>
                  </details>
                )}
              </Card>
            );
          })}
          <div className="row wrap">
            {s.storybook && <Button kind="text" icon="open_in_new" href={`${s.storybook}/?path=/docs/introduction-quality-report--docs`} target="_blank">Quality report in Storybook</Button>}
            {s.visual && <Button kind="text" icon="open_in_new" href={`/files/p/${id}/visual/report.html`} target="_blank">Visual report</Button>}
          </div>
        </div>
      )}
      {history && history.length > 1 && (
        <Card title="History" icon="history" variant="outlined" subtitle="Recorded whenever the gates change.">
          <table className="table">
            <thead><tr><th>When</th><th>Figma version</th>{history[0]!.gates.map((g) => <th key={g.id}>{GATE_NAMES[g.id] ?? g.title}</th>)}</tr></thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.id}>
                  <td>{when(h.at)}</td><td className="mono body-small">{h.version ?? '—'}</td>
                  {h.gates.map((g) => { const st = GATE_STATUS(g.status); return <td key={g.id}><Status tone={st.tone} icon={st.icon}>{g.value}</Status></td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
