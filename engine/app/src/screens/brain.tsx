// What the fixer learned (the "brain" behind Check & fix): which fix strategy it tried for each kind of difference, what the next measurement
// showed, and what it learned. It learns per project (.ds-sync/brain) and starts from the counts ds-sync ships.
import { useApi, useApp } from '../store.tsx';
import { Button, Card, Empty, Status, Tag } from '../ui.tsx';
import { runJob } from './run.tsx';

interface ArmRow { arm: string; title: string; tried: number; kept: number; rate: number }
interface Learned { signature: string; what: string; best: string; rate: number; tries: number }
export interface BrainInfo {
  episodes: number;
  outcomes: Record<string, number>;
  arms: ArmRow[];
  learned: Learned[];
  promote: { signature: string; what: string; arm: string; rate: number; n: number }[];
  design: { signature: string; what: string; accepted: number }[];
  prior: boolean;
  updated?: string;
  rounds: { round: number; open: number; added: number; removed: number; regressions?: number; arms?: Record<string, { tried: number; kept: number }> }[];
  asked: number | null;
  /** The share file, once saved (counts only). */
  share?: string | null;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const OUTCOME: Record<string, string> = { kept: 'kept', 'no-change': 'changed nothing', regression: 'broke something', reverted: 'reverted by a person' };

export function BrainSection({ id }: { id: string }) {
  const { data } = useApi<BrainInfo>(`/api/projects/${id}/brain`);
  const { toast, job } = useApp();
  if (!data) return null;
  const tip = 'For each kind of difference, the fixer picks a fix strategy from what worked before, keeps a fix only when the next measurement confirms it, and remembers the result. Counts only: no model is trained.';
  if (!data.episodes) {
    return (
      <Card title="What the fixer learned" icon="science" tip={tip}>
        <Empty icon="science" title="Nothing learned yet">Check & fix tries a strategy for each difference and learns from what the next measurement shows.{data.prior ? ' It starts from the counts ds-sync ships.' : ''}</Empty>
      </Card>
    );
  }
  const kept = data.outcomes.kept ?? 0;
  const runs = data.rounds.filter((r) => r.round > 0);
  return (
    <Card title="What the fixer learned" icon="science" tip={tip}
      actions={<Status tone="info" icon="science">{data.episodes.toLocaleString()} attempts · {pct(kept / data.episodes)} kept</Status>}>
      <p className="body-small muted">
        {Object.entries(data.outcomes).map(([k, n]) => `${n.toLocaleString()} ${OUTCOME[k] ?? k}`).join(' · ')}
        {data.asked !== null ? ` · ${data.asked.toLocaleString()} left to a person in the last run` : ''}
        {data.prior ? ' · started from the counts ds-sync ships' : ''}
      </p>

      {runs.length > 0 && (
        <div className="table-scroll"><table className="table" aria-label="Last run, per round">
          <thead><tr><th>Round</th><th className="num">Open after</th><th className="num">Fixes kept</th><th className="num">Removed</th><th className="num">Broke something</th><th>Strategies tried (kept)</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.round}>
                <td>{r.round}</td><td className="num">{r.open.toLocaleString()}</td><td className="num">{r.added}</td><td className="num">{r.removed}</td><td className="num">{r.regressions ?? 0}</td>
                <td className="body-small">{Object.entries(r.arms ?? {}).map(([a, x]) => `${a} ${x.tried} (${x.kept})`).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      <div className="table-scroll"><table className="table" aria-label="Strategies">
        <thead><tr><th>Strategy</th><th className="num">Tried</th><th className="num">Kept</th><th className="num">Rate</th></tr></thead>
        <tbody>
          {data.arms.map((a) => (
            <tr key={a.arm}><td><span className="title-small">{a.title}</span> <Tag>{a.arm}</Tag></td><td className="num">{a.tried.toLocaleString()}</td><td className="num">{a.kept.toLocaleString()}</td><td className="num">{pct(a.rate)}</td></tr>
          ))}
        </tbody>
      </table></div>

      <details className="more" open={data.learned.length <= 8}>
        <summary>Per kind of difference ({data.learned.length})</summary>
        <div className="table-scroll"><table className="table" aria-label="What it learned">
          <thead><tr><th>Kind of difference</th><th>Best strategy</th><th className="num">Works</th><th className="num">Tries</th></tr></thead>
          <tbody>
            {data.learned.slice(0, 40).map((l) => (
              <tr key={l.signature} title={l.signature}><td className="body-small">{l.what}</td><td><Tag>{l.best}</Tag></td><td className="num">{pct(l.rate)}</td><td className="num">{l.tries}</td></tr>
            ))}
          </tbody>
        </table></div>
      </details>

      {data.promote.length > 0 ? (
        <details className="more" open>
          <summary>Candidates to build into ds-sync ({data.promote.length})</summary>
          <p className="body-small muted">One strategy fixes these kinds of difference at least 90% of the time. Built into the generator, they need no fix at all. Listed in .ds-sync/brain/promote.md and the engine report (no names or values).</p>
          <ul className="issues">{data.promote.map((p) => <li key={p.signature} className="body-medium">{p.what}: <Tag>{p.arm}</Tag> {pct(p.rate)} of {p.n}</li>)}</ul>
        </details>
      ) : <p className="body-small muted">No candidates for the generator yet: a strategy needs 10 tries at 90% kept.</p>}
      {data.design.length > 0 && <p className="body-small muted">Accepted by people as design choices: {data.design.slice(0, 5).map((d) => `${d.what} (${d.accepted})`).join('; ')}.</p>}
      <div className="row wrap">
        <Button kind="tonal" icon="download" onClick={() => void runJob(id, 'brain-share', {}, toast)} disabled={job?.status === 'running'}>Save learning to share</Button>
        {data.share && <Button kind="text" icon="open_in_new" href={data.share} target="_blank">share.json</Button>}
        <span className="body-small muted">Counts per kind of difference, no names or values. Nothing is sent: you choose whether to send the file to the ds-sync team.</span>
      </div>
    </Card>
  );
}
