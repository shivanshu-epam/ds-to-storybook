// AI agents: what coding agents (Claude Code, Cursor, Copilot…) need to build with this design system instead of guessing.
// The Storybook's MCP address, the guide written for agents (AGENTS.md), and "Add to my app", which points an app's own
// agent instructions to this design system.
import { useState } from 'react';

import { useApi, useApp } from '../store.tsx';
import { Button, Card, copyText, Dialog, Icon, Status, TextField } from '../ui.tsx';
import { runJob } from './overview.tsx';

interface AgentsInfo { dir: string | null; guide: string | null; components: number; accurate: number; storybook: string | null }

export function AgentsCard({ id, running }: { id: string; running: boolean }) {
  const { toast } = useApp();
  const { data } = useApi<AgentsInfo>(`/api/projects/${id}/agents`);
  const [guide, setGuide] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dir, setDir] = useState('');
  if (!data?.dir) return null;
  const mcp = data.storybook ? `${data.storybook}/mcp` : null;
  const add = mcp ? `claude mcp add --transport http ds-sync ${mcp}` : null;
  const ready = !!data.guide && data.components > 0;
  return (
    <Card title="AI agents" icon="agent" tip="Coding agents look your components up (props, variants, tokens, how close each is to Figma) instead of guessing."
      actions={ready ? <Status tone="success" icon="check_circle">Agent-ready</Status> : <Status tone="neutral" icon="schedule">Generate first</Status>}>
      {ready ? (
        <>
          <p className="body-medium">{data.components} components described for agents{data.accurate ? `; ${data.accurate} checked as matching Figma` : ''}.</p>
          <div className="agent-rows">
            <div className="agent-row">
              <Icon name="link" size={20} />
              <div className="grow min0">
                <p className="title-small">Connect an agent to the Storybook</p>
                {mcp ? <code className="break body-small">{add}</code> : <p className="body-small muted">Start Storybook (Run one step → Start Storybook) to get its address.</p>}
              </div>
              {add && <Button kind="text" icon="copy" onClick={() => void copyText(add, toast)}>Copy</Button>}
            </div>
            <div className="agent-row">
              <Icon name="description" size={20} />
              <div className="grow min0">
                <p className="title-small">The guide agents read</p>
                <p className="body-small muted">AGENTS.md in <code>{data.dir}/</code>: which components exist, their props, the tokens, and the rules.</p>
              </div>
              <Button kind="text" icon="visibility" onClick={() => setGuide(true)}>View</Button>
            </div>
            <div className="agent-row">
              <Icon name="folder" size={20} />
              <div className="grow min0">
                <p className="title-small">Add to my app</p>
                <p className="body-small muted">Adds a short section to your app's AGENTS.md or CLAUDE.md, so its agents use this design system. Nothing else changes.</p>
              </div>
              <Button kind="tonal" icon="add" onClick={() => setAdding(true)} disabled={running}>Add</Button>
            </div>
          </div>
        </>
      ) : <p className="body-medium muted">Press Run everything: the Storybook is written with a guide for agents.</p>}

      <Dialog open={guide} onClose={() => setGuide(false)} wide icon="description" headline="AGENTS.md"
        actions={<><Button kind="text" icon="copy" onClick={() => void copyText(data.guide ?? '', toast)}>Copy</Button><Button onClick={() => setGuide(false)}>Close</Button></>}>
        <pre className="doc-pre">{data.guide}</pre>
      </Dialog>
      <Dialog open={adding} onClose={() => setAdding(false)} icon="folder" headline="Add this design system to your app"
        actions={<>
          <Button kind="text" onClick={() => setAdding(false)}>Cancel</Button>
          <Button onClick={() => void runJob(id, 'agents-init', { dir: dir.trim() }, toast).then((ok) => ok && setAdding(false))} disabled={!dir.trim()}>Add</Button>
        </>}>
        <p className="body-medium">The folder of your app's code (where its package.json is). ds-sync adds a "Design system" section to its AGENTS.md (or CLAUDE.md), pointing agents to the components, the tokens and the Storybook. Run it again any time: it updates that section only.</p>
        <TextField label="App folder" value={dir} onValue={setDir} placeholder="~/code/my-app" icon="folder" autoFocus onEnter={() => dir.trim() && void runJob(id, 'agents-init', { dir: dir.trim() }, toast).then((ok) => ok && setAdding(false))} />
      </Dialog>
    </Card>
  );
}
