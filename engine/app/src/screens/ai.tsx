// AI: proposals (names and descriptions Claude suggests, which a person accepts, edits or rejects) and the agent test
// (can an AI agent rebuild real screens with this design system?). Every AI run has a spending cap you see first.
import { useState } from 'react';

import { post, type ProjectState, type Proposal } from '../api.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Checkbox, Empty, Loading, PageHeader, Status, TextField } from '../ui.tsx';
import { runJob } from './overview.tsx';

function ProposalCard({ id, p, by }: { id: string; p: Proposal; by: string }) {
  const { toast, job } = useApp();
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(p.props.map((x) => [x.figma, x.name ?? ''])));
  const save = async (prop: string) => {
    try { await post(`/api/projects/${id}/proposal`, { set: p.set, prop, name: names[prop]!.trim() }); toast('Saved. Accept to apply it.'); } catch (e) { toast((e as Error).message); }
  };
  const decide = (action: 'accept' | 'reject') => void runJob(id, 'decisions', { action, sets: [p.set], by: by || undefined }, toast);
  const running = job?.status === 'running';
  return (
    <Card variant="outlined" title={p.set} subtitle={p.description}
      actions={<>
        {p.confidence != null && <Status tone={p.confidence >= 0.8 ? 'success' : p.confidence >= 0.5 ? 'warning' : 'error'}>confidence {Math.round(p.confidence * 100)}%</Status>}
        <Button kind="text" onClick={() => decide('reject')} disabled={running}>Reject</Button>
        <Button onClick={() => decide('accept')} disabled={running}>Accept</Button>
      </>}>
      {p.props.length > 0 && (
        <table className="table">
          <thead><tr><th>Figma property</th><th>Name in code</th><th>Description</th></tr></thead>
          <tbody>
            {p.props.map((x) => (
              <tr key={x.figma}>
                <td>{x.figma}{x.revision && <> <span className="tag">revision</span></>}</td>
                <td>
                  <input className="inline-input mono" value={names[x.figma] ?? ''} spellCheck={false} aria-label={`Name in code for ${x.figma}`}
                    onChange={(e) => setNames((n) => ({ ...n, [x.figma]: e.target.value }))} onBlur={() => names[x.figma] !== (x.name ?? '') && void save(x.figma)} />
                  {x.ai?.name && x.ai.name !== names[x.figma] && <div className="body-small muted">AI: {x.ai.name}</div>}
                </td>
                <td className="body-small">{x.description ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {p.questions.length > 0 && <Banner tone="warning"><b>Questions for you</b><ul className="body-small">{p.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></Banner>}
      {p.usage && <p className="body-small muted">Also: usage guidance proposed.</p>}
    </Card>
  );
}

function AgentTest({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job, log } = useApp();
  const [budget, setBudget] = useState('0.50');
  const [confirm, setConfirm] = useState(false);
  const running = job?.status === 'running';
  // The plan job prints "Agent test: N screen(s) × 1 run(s), model …, at most $X each: at most $Y in all".
  const plan = job?.name === 'agent-test-plan' && job.status === 'done' ? log.find((l) => /at most \$[\d.]+ in all/.test(l)) : undefined;
  const cap = plan ? /at most (\$[\d.]+) in all/.exec(plan)?.[1] : undefined;
  const a = s.agents;
  const ok = (r: NonNullable<NonNullable<ProjectState['agents']>['results']>[number]) => r.written && !r.typeErrors?.length && !r.offSystem?.length && !r.a11y?.length && ['match', 'close'].includes(r.look?.verdict ?? '');
  return (
    <Card title="Agent test" icon="science" subtitle="Can an AI agent rebuild real screens with this design system? Plan first: you see the cap before anything is spent.">
      <div className="row wrap">
        <TextField label="At most $ per screen" type="number" value={budget} onValue={(v) => { setBudget(v); setConfirm(false); }} className="narrow" />
        <Button kind="tonal" onClick={() => void runJob(id, 'agent-test-plan', { budget: Number(budget) }, toast)} disabled={running || !s.generated}>Plan</Button>
      </div>
      {plan && (
        <div className="stack tight">
          <Banner tone="info">{plan.replace(/^.*?Agent test: /, 'Plan: ')}</Banner>
          <Checkbox checked={confirm} onChange={setConfirm} label={`I accept Claude charges of up to ${cap} for this run.`} />
          <div className="row"><Button icon="play" onClick={() => { setConfirm(false); void runJob(id, 'agent-test', { budget: Number(budget), confirm: true }, toast); }} disabled={!confirm || running}>Run the agent test</Button></div>
        </div>
      )}
      {a?.results?.length ? (
        <Banner tone="neutral">
          <b>Last run, {a.date ?? ''}</b> ({a.model ?? ''})
          <ul className="body-small">
            {[...new Set(a.results.map((r) => r.mode))].map((m) => {
              const rs = a.results!.filter((r) => r.mode === m);
              return <li key={m}><b>{rs.filter(ok).length}/{rs.length}</b> screens rebuilt {m === 'baseline' ? 'without ds-sync\'s agent files (baseline)' : 'with this design system'} · ${rs.reduce((n, r) => n + (r.costUsd ?? 0), 0).toFixed(2)}</li>;
            })}
          </ul>
          {s.agentReport && <a href={`/files/p/${id}/agent-test/report.md`} target="_blank" rel="noopener">Open the report</a>}
        </Banner>
      ) : null}
    </Card>
  );
}

export function AiScreen({ id }: { id: string }) {
  const { toast, job, settings } = useApp();
  const { data: s, error } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const [budget, setBudget] = useState('0.50');
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const claudeOk = s.keys.anthropic || s.claude;
  const running = job?.status === 'running';
  return (
    <>
      <PageHeader title="AI" subtitle="Claude proposes; a person decides. Accepted proposals and your corrections are kept, and guide later proposals." />
      {claudeOk === false && <Banner tone="warning">AI steps run Claude Code. Install it once (<code>npm install -g @anthropic-ai/claude-code</code>) and log in, or add an Anthropic API key in Project setup.</Banner>}
      <div className="stack">
        <Card title="Proposals" icon="ai" subtitle="Names and descriptions for props Figma left unclear. Edit a name, then Accept: your change is kept as a lesson."
          actions={<>
            <TextField label="At most $ per component" type="number" value={budget} onValue={setBudget} className="narrow" />
            <Button kind="tonal" icon="ai" onClick={() => void runJob(id, 'interpret', { budget: Number(budget) }, toast)} disabled={running || !s.generated || !claudeOk}>Propose</Button>
          </>}>
          {!s.generated ? <Empty icon="code" title="Generate first">Proposals are about the generated components.</Empty>
            : !s.proposals.length ? <p className="body-medium muted">No proposals waiting.{s.lessons ? ` ${s.lessons} correction(s) remembered for later proposals.` : ''}</p>
            : <div className="stack">{s.proposals.map((p) => <ProposalCard key={p.set} id={id} p={p} by={settings?.name ?? ''} />)}</div>}
        </Card>
        <AgentTest id={id} s={s} />
      </div>
    </>
  );
}
