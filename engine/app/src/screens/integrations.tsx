// Integrations: how this project connects to the tools around it.
// - Figma: the plugin, connected in three steps (screens/figma-connect.tsx).
// - Coding agents: the Storybook's MCP address, AGENTS.md, "Add to my app", and the agent test (can an agent rebuild
//   real screens with it?), which shows its cost before anything is spent.
// - Drupal: the Web Components as a Drupal theme, and Drupal compared with Storybook state by state.
import { Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { post, type ProjectState } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Checkbox, copyText, Dialog, Empty, Icon, Loading, Status, TextField } from '../ui.tsx';
import { FigmaConnect } from './figma-connect.tsx';
import { runJob } from './run.tsx';

interface AgentsInfo { dir: string | null; guide: string | null; components: number; accurate: number; storybook: string | null }

function AgentsCard({ id, running }: { id: string; running: boolean }) {
  const { toast } = useApp();
  const { data } = useApi<AgentsInfo>(`/api/projects/${id}/agents`);
  const [guide, setGuide] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dir, setDir] = useState('');
  if (!data) return <Loading />;
  const mcp = data.storybook ? `${data.storybook}/mcp` : null;
  const add = mcp ? `claude mcp add --transport http ds-sync ${mcp}` : null;
  const ready = !!data.dir && !!data.guide && data.components > 0;
  const addToApp = () => void runJob(id, 'agents-init', { dir: dir.trim() }, toast).then((ok) => ok && setAdding(false));
  return (
    <Card title="Coding agents" subtitle="Claude Code, Cursor or Copilot look your components up (props, variants, tokens) instead of guessing." icon="agent"
      actions={ready ? <Status tone="success" icon="check_circle">Ready</Status> : <Status tone="neutral">After the first build</Status>}>
      {ready ? (
        <div className="stack">
          <Text size="small" tagName="p">{data.components} components described for agents{data.accurate ? `; ${data.accurate} checked as matching the design` : ''}.</Text>
          <div className="agent-rows">
            <div className="agent-row">
              <Icon name="link" size={20} />
              <div className="grow min0">
                <Text weight="bold" size="small">Connect an agent to the Storybook</Text>
                {add ? <code className="break small-code">{add}</code> : <Text size="tiny" secondary tagName="p">Start Storybook (More → Start Storybook) to get its address.</Text>}
              </div>
              {add && <Button kind="text" icon="copy" onClick={() => void copyText(add, toast)}>Copy</Button>}
            </div>
            <div className="agent-row">
              <Icon name="description" size={20} />
              <div className="grow min0">
                <Text weight="bold" size="small">The guide agents read</Text>
                <Text size="tiny" secondary tagName="p">AGENTS.md in <code>{data.dir}/</code>: the components, their props, the tokens and the rules.</Text>
              </div>
              <Button kind="text" icon="visibility" onClick={() => setGuide(true)}>View</Button>
            </div>
            <div className="agent-row">
              <Icon name="folder" size={20} />
              <div className="grow min0">
                <Text weight="bold" size="small">Add to my app</Text>
                <Text size="tiny" secondary tagName="p">Adds a short section to your app's AGENTS.md or CLAUDE.md so its agents use this design system. Nothing else changes.</Text>
              </div>
              <Button kind="tonal" icon="add" onClick={() => setAdding(true)} disabled={running}>Add</Button>
            </div>
          </div>
        </div>
      ) : <Text size="small" secondary tagName="p">Building the Storybook writes a guide for agents with it.</Text>}

      <Dialog open={guide} onClose={() => setGuide(false)} wide headline="AGENTS.md" primary={{ label: 'Close', onClick: () => setGuide(false) }} secondary={false}
        side={<Button kind="text" icon="copy" onClick={() => void copyText(data.guide ?? '', toast)}>Copy</Button>}>
        <pre className="doc-pre">{data.guide}</pre>
      </Dialog>
      <Dialog open={adding} onClose={() => setAdding(false)} headline="Add this design system to your app" primary={{ label: 'Add', onClick: addToApp, disabled: !dir.trim() }}>
        <div className="stack">
          <Text tagName="p">The folder of your app's code (where its package.json is). ds-sync adds a "Design system" section to its AGENTS.md (or CLAUDE.md), pointing agents to the components, the tokens and the Storybook. Run it again any time: it updates that section only.</Text>
          <TextField label="App folder" value={dir} onValue={setDir} placeholder="~/code/my-app" icon="folder" autoFocus onEnter={() => dir.trim() && addToApp()} />
        </div>
      </Dialog>
    </Card>
  );
}

function AgentTest({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job, log, settings } = useApp();
  // The cap per screen is Settings' cap per call (AI & spending): no price field here.
  const budget = (settings?.aiBudgetCall ?? 0.5).toFixed(2);
  const [confirm, setConfirm] = useState(false);
  const running = job?.status === 'running';
  // The plan job prints "Agent test: N screen(s) × 1 run(s), model …, at most $X each: at most $Y in all".
  const plan = job?.name === 'agent-test-plan' && job.status === 'done' ? log.find((l) => /at most \$[\d.]+ in all/.test(l)) : undefined;
  const cap = plan ? /at most (\$[\d.]+) in all/.exec(plan)?.[1] : undefined;
  const a = s.agents;
  const ok = (r: NonNullable<NonNullable<ProjectState['agents']>['results']>[number]) => r.written && !r.typeErrors?.length && !r.offSystem?.length && !r.a11y?.length && ['match', 'close'].includes(r.look?.verdict ?? '');
  return (
    <Card title="Agent test" subtitle="Can an AI agent rebuild real screens with this design system? You see the most it can cost before anything is spent." icon="science">
      <div className="stack">
        <ol className="steps">
          <li><b>Estimate</b>: ds-sync picks the screens and says the most the test can cost. Nothing is spent.</li>
          <li><b>Run</b>: an agent rebuilds each screen with this design system, and without it, to compare. Claude charges apply.</li>
        </ol>
        <div className="row wrap align-end">
          <Text size="small" secondary>Up to <b>${budget}</b> per screen (<a href="#/settings/ai">Settings → AI &amp; spending</a>).</Text>
          <Button kind="tonal" onClick={() => void runJob(id, 'agent-test-plan', { budget: Number(budget) }, toast)} disabled={running || !s.generated}>Estimate</Button>
        </div>
        {plan && (
          <div className="stack tight">
            <Banner tone="info">{plan.replace(/^.*?Agent test: /, 'Estimate: ')}</Banner>
            <Checkbox checked={confirm} onChange={setConfirm} label={`I accept Claude charges of up to ${cap} for this run.`} />
            <div className="row"><Button icon="play" onClick={() => { setConfirm(false); void runJob(id, 'agent-test', { budget: Number(budget), confirm: true }, toast); }} disabled={!confirm || running}>Run the agent test</Button></div>
          </div>
        )}
        {a?.results?.length ? (
          <Banner tone="neutral" title={`Last run, ${a.date ?? ''} (${a.model ?? ''})`}>
            <ul className="plain-list">
              {[...new Set(a.results.map((r) => r.mode))].map((m) => {
                const rs = a.results!.filter((r) => r.mode === m);
                return <li key={m}><b>{rs.filter(ok).length} of {rs.length}</b> screens rebuilt {m === 'baseline' ? 'without this design system (for comparison)' : 'with this design system'} · ${rs.reduce((n, r) => n + (r.costUsd ?? 0), 0).toFixed(2)}</li>;
              })}
            </ul>
            {s.agentReport && <a href={`/files/p/${id}/agent-test/report.md`} target="_blank" rel="noopener">Open the report</a>}
          </Banner>
        ) : null}
      </div>
    </Card>
  );
}

interface DrupalInfo {
  wc: string | null; generated: boolean; bundled: boolean; defaultTheme: string;
  theme: { name: string; components: number; cases: number; blocks: number; dir: string; zip: string | null } | null;
  parity: { verdicts: Record<string, number>; total: number; compared: number; report: string | null } | null;
}
const VERDICT: Record<string, string> = { same: 'the same', close: 'close (a pixel or anti-aliasing)', differs: 'different', error: 'could not be compared' };

function DrupalCard({ id }: { id: string }) {
  const { toast, job, refresh } = useApp();
  const { data: d, error, reload } = useApi<DrupalInfo>(`/api/projects/${id}/drupal`);
  const [theme, setTheme] = useState('');
  const [site, setSite] = useState('http://localhost:8888');
  useEffect(() => { if (d && !theme) setTheme(d.theme?.name ?? d.defaultTheme); }, [d, theme]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!d) return <Loading />;
  const running = job?.status === 'running';
  const addWc = async () => {
    try { const r = await post<{ outDir: string }>(`/api/projects/${id}/targets/web-components`); toast(`Web Components added (${r.outDir}/). Build the theme to generate them.`); reload(); refresh(); } catch (e) { toast((e as Error).message); }
  };
  const t = d.theme;
  const badName = theme.trim() === 'ds_sync_showcase';
  const install = t ? [
    `Copy ${t.name}/ to web/themes/custom/ and ds_sync_showcase/ to web/modules/custom/ in the Drupal site.`,
    `drush theme:enable ${t.name} && drush config:set system.theme default ${t.name} -y`,
    'drush en ds_sync_showcase -y && drush cr',
    'Open /ds-sync/showcase on the site: every component, in every state.',
  ] : [];
  const same = d.parity ? (d.parity.verdicts.same ?? 0) + (d.parity.verdicts.close ?? 0) : 0;
  return (
    <Card title="Drupal" subtitle="The design system as a Drupal theme (Drupal 10.3 and 11), built from the Web Components, so Drupal shows what Storybook shows." icon="drupal"
      actions={t ? <Status tone="success" icon="check">{t.components} components · {t.cases} states</Status> : undefined}>
      <div className="stack">
        {!d.wc ? (
          <>
            <Text size="small" tagName="p">This project generates React only. Drupal needs the Web Components too; they are generated next to the React ones and change nothing in them.</Text>
            <div className="row"><Button icon="add" onClick={() => void addWc()} disabled={running}>Add Web Components</Button></div>
          </>
        ) : (
          <>
            <div className="row wrap align-end">
              <TextField className="grow" label="Theme name" value={theme} onValue={setTheme} error={badName ? 'Taken by the showcase module: pick another, like ds_carbon.' : undefined} supporting="Lowercase letters, digits and _." />
              <Button icon="play" onClick={() => void runJob(id, 'drupal', { theme }, toast)} disabled={running || !theme.trim() || badName}>{t ? 'Build again' : 'Build the theme'}</Button>
            </div>
            {t?.zip && (
              <div className="row wrap">
                <Button kind="tonal" icon="download" href={t.zip} target="_blank">Download {t.name}.zip</Button>
                <Text size="small" secondary>The theme and the showcase module, for whoever runs the Drupal site.</Text>
              </div>
            )}
            {t && t.blocks > 0 && <Text size="tiny" secondary tagName="p">{t.blocks} building blocks (parts other components use inside them) come along inside those components rather than as Drupal components of their own.</Text>}
            {t && (
              <details className="more">
                <summary>How to install it in Drupal</summary>
                <ol className="steps">{install.map((l) => <li key={l}>{l.startsWith('drush') ? <code className="break">{l}</code> : l}</li>)}</ol>
                <div className="row"><Button kind="text" icon="copy" onClick={() => void copyText(install.join('\n'), toast)}>Copy the steps</Button></div>
              </details>
            )}
          </>
        )}
        {t && (
          <div className="sub-section">
            <div className="row"><Text weight="bold" className="grow">Compare Drupal with Storybook</Text>
              {d.parity?.compared ? <Status tone={same === d.parity.total ? 'success' : 'warning'}>{same} of {d.parity.total} match</Status> : null}</div>
            <Text size="small" secondary tagName="p">Opens every state on the Drupal showcase page and in the Web Components Storybook, and compares them pixel by pixel. Needs the Drupal site running with the theme installed.</Text>
            <div className="row wrap align-end">
              <TextField className="grow" label="Drupal site address" value={site} onValue={setSite} placeholder="http://localhost:8888" icon="link" />
              <Button kind="tonal" icon="play" onClick={() => void runJob(id, 'drupal-check', { url: site.trim() }, toast)} disabled={running || !site.trim()}>Compare</Button>
            </div>
            {d.parity && !d.parity.compared && <Banner tone="warning">The last compare reached no Drupal page, so nothing was compared. The Drupal site has to be running at that address with the theme and the showcase module installed.</Banner>}
            {!!d.parity?.compared && <ul className="plain-list">{Object.entries(d.parity.verdicts).map(([k, n]) => <li key={k}>{n} {VERDICT[k] ?? k}</li>)}</ul>}
            {d.parity?.report && <div className="row"><Button kind="text" icon="open_in_new" href={d.parity.report} target="_blank">Full report</Button></div>}
          </div>
        )}
      </div>
    </Card>
  );
}

export function IntegrationsScreen({ id }: { id: string }) {
  const { job } = useApp();
  const { data: s, error, reload } = useApi<ProjectState>(`/api/projects/${id}/state`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const running = job?.status === 'running';
  // Figma first: a Figma design system (or a project with no source yet, which the plugin can set up).
  const figma = !s.config || (!s.figma.export?.website && !s.figma.export?.screen);
  return (
    <div className="stack">
      {figma && <FigmaConnect id={id} s={s} reload={reload} />}
      {!s.config ? (
        <section className="list-card">
          <Empty icon="extension" title="Coding agents and Drupal come after the first build" action={<Button kind="outline" href={href(id, 'settings')}>Connect a source</Button>}>
            They use the generated components. Connect the Figma plugin above and send the export, or upload it in Settings.
          </Empty>
        </section>
      ) : (
        <div className="columns">
          <div className="stack">
            <AgentsCard id={id} running={running} />
            <AgentTest id={id} s={s} />
          </div>
          <div className="stack">
            <DrupalCard id={id} />
          </div>
        </div>
      )}
    </div>
  );
}
