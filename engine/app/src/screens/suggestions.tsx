// What Claude suggests for a component, reviewed on the component itself: clearer names and descriptions for the
// properties Figma left unclear, and drafted usage guidance (every sentence citing its source). Nothing changes until a
// person accepts; edits guide later suggestions.
import { Text } from '@wix/design-system';
import { useState } from 'react';

import { post, type ProjectState, type Proposal } from '../api.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, Status } from '../ui.tsx';
import { runJob } from './run.tsx';

export function ProposalCard({ id, p, by }: { id: string; p: Proposal; by: string }) {
  const { toast, job } = useApp();
  const [names, setNames] = useState<Record<string, string>>(() => Object.fromEntries(p.props.map((x) => [x.figma, x.name ?? ''])));
  const save = async (prop: string) => {
    try { await post(`/api/projects/${id}/proposal`, { set: p.set, prop, name: names[prop]!.trim() }); toast('Saved. Accept to apply it.'); } catch (e) { toast((e as Error).message); }
  };
  const decide = (action: 'accept' | 'reject') => void runJob(id, 'decisions', { action, sets: [p.set], by: by || undefined }, toast);
  const running = job?.status === 'running';
  return (
    <div className="proposal">
      <div className="row">
        <div className="grow min0">
          <Text weight="bold">{p.set}</Text>
          {p.description && <Text size="small" secondary tagName="p">{p.description}</Text>}
        </div>
        {p.confidence != null && <Status tone={p.confidence >= 0.8 ? 'success' : p.confidence >= 0.5 ? 'warning' : 'error'} size="tiny">{Math.round(p.confidence * 100)}% sure</Status>}
        <Button kind="text" onClick={() => decide('reject')} disabled={running}>Reject</Button>
        <Button kind="tonal" onClick={() => decide('accept')} disabled={running}>Accept</Button>
      </div>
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
                  {x.ai?.name && x.ai.name !== names[x.figma] && <Text size="tiny" secondary tagName="p">Claude: {x.ai.name}</Text>}
                </td>
                <td><Text size="small">{x.description ?? ''}</Text></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {p.questions.length > 0 && <Banner tone="warning" title="Questions for you"><ul className="plain-list">{p.questions.map((q, i) => <li key={i}>{q}</li>)}</ul></Banner>}
      {p.usage && <Text size="tiny" secondary tagName="p">Also: usage guidance drafted (see About). Accepting accepts it too.</Text>}
    </div>
  );
}

/** The project's AI suggestions at the top of Components: how many wait, and the two ways to ask for more. */
export function AiSuggestions({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job, settings } = useApp();
  const budget = settings?.aiBudgetCall ?? 0.5;
  const claudeOk = s.keys.anthropic || s.claude;
  const running = job?.status === 'running';
  const waiting = s.proposals.length;
  const usage = s.proposals.filter((p) => p.usage).length;
  return (
    <div className="ai-strip">
      <span className="ai-chip" aria-hidden="true">AI</span>
      <span className="grow min0">
        <Text size="small" weight="bold">{waiting ? `Claude suggested something for ${waiting} component${waiting === 1 ? '' : 's'}` : 'Suggestions from Claude'}</Text>
        <Text size="small" secondary tagName="p">
          {claudeOk === false ? 'Needs Claude Code (installed and logged in) or an Anthropic API key in this project\'s Settings.'
            : waiting ? `Open a component marked AI to accept, edit or reject${usage ? ` (${usage} with usage guidance)` : ''}. Nothing changes until you accept.`
            : `Clearer property names and descriptions, or usage guidance drafted from the design's own words. Up to $${budget.toFixed(2)} per component.`}
        </Text>
      </span>
      <Button kind="outline" icon="ai" onClick={() => void runJob(id, 'interpret', { budget }, toast)} disabled={running || !s.generated || claudeOk === false}
        title={`Claude suggests names and descriptions for unclear Figma properties, up to $${budget.toFixed(2)} per component (Settings)`}>Suggest names</Button>
      <Button kind="outline" icon="ai" onClick={() => void runJob(id, 'usage', { budget }, toast)} disabled={running || !s.generated || claudeOk === false}
        title={`Claude drafts when to use each component, citing the design; up to $${budget.toFixed(2)} per component (Settings)`}>Draft usage</Button>
    </div>
  );
}

/** A component's own suggestions, on its page. */
export function ComponentSuggestions({ id, s, sets }: { id: string; s: ProjectState; sets: string[] }) {
  const { settings } = useApp();
  const mine = s.proposals.filter((p) => sets.includes(p.set));
  if (!mine.length) return null;
  return (
    <section className="ai-card" aria-label="Suggested by AI">
      <Text weight="bold" tagName="h3"><span className="ai-chip">AI</span> Suggested by Claude</Text>
      <Text size="small" secondary tagName="p">Edit a name if you like, then accept or reject. Your edits guide later suggestions.</Text>
      <div className="stack">{mine.map((p) => <ProposalCard key={p.set} id={id} p={p} by={settings?.name ?? ''} />)}</div>
    </section>
  );
}
