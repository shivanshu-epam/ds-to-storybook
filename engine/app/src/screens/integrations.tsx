// Integrations: three goals, each as numbered steps that show where you are, with the current step open and its one
// button. A done step shows a check; any step opens on a click.
// - Keep it in step with Figma: the plugin, so designers send changes straight here (Figma design systems only).
// - Use it in your app: coding agents look the components up (the Storybook's MCP address, AGENTS.md in your app),
//   then, optionally, the agent test: can an agent rebuild real screens with it? Its cost shows before anything runs.
// - Drupal (optional): the Web Components as a Drupal theme, installed, and compared with Storybook state by state.
import { Heading, Text } from '@wix/design-system';
import { type ReactNode, useEffect, useState } from 'react';

import { post, type ProjectState } from '../api.ts';
import { FigmaLogo } from '../art.tsx';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Checkbox, copyText, Dialog, Empty, Icon, Loading, Status, TextField } from '../ui.tsx';
import { Connections, PairCode, PluginPath, usePairing } from './figma-connect.tsx';
import { confirmRebuild, runJob } from './run.tsx';

interface StepDef { title: string; done: boolean; optional?: boolean; summary?: ReactNode; body: ReactNode }

/** A goal: its title and why, where you are ("Step 2 of 3"), and the steps with the current one open. */
function Goal({ icon, title, why, steps, status, foot }: { icon: ReactNode; title: string; why: string; steps: StepDef[]; status?: ReactNode; foot?: ReactNode }) {
  const req = steps.findIndex((x) => !x.done && !x.optional);
  const cur = req >= 0 ? req : steps.findIndex((x) => !x.done);
  const [open, setOpen] = useState<number | null>(null);
  const shown = open ?? cur;
  const done = steps.filter((x) => !x.optional).every((x) => x.done);
  return (
    <section className={`goal${done ? ' done' : ''}`} aria-label={title}>
      <header className="goal-head">
        <span className="goal-icon">{icon}</span>
        <span className="grow min0">
          <Heading size="small" as="h2">{title}</Heading>
          <Text size="small" secondary tagName="p">{why}</Text>
        </span>
        {status ?? (done ? <Status tone="success" icon="check_circle">Done</Status> : <Status tone="neutral">Step {cur + 1} of {steps.length}</Status>)}
      </header>
      <ol className="goal-steps">
        {steps.map((x, i) => (
          <li key={x.title} className={`goal-step${x.done ? ' done' : ''}${i === shown ? ' open' : ''}${i === cur ? ' current' : ''}`}>
            <button type="button" className="goal-step-head" onClick={() => setOpen(i === shown ? -1 : i)} aria-expanded={i === shown}>
              <span className="goal-n" aria-hidden="true">{x.done ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className="grow min0 goal-step-title">{x.title}{x.optional ? <span className="muted"> · optional</span> : null}</span>
              {x.summary && i !== shown && <span className="goal-sum">{x.summary}</span>}
              <Icon name={i === shown ? 'expand_less' : 'expand_more'} size={18} />
            </button>
            {i === shown && <div className="goal-step-body">{x.body}</div>}
          </li>
        ))}
      </ol>
      {foot}
    </section>
  );
}

// ---- Keep it in step with Figma -------------------------------------------------------------------------------------

function FigmaGoal({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  const pair = usePairing(id, s, reload);
  const connected = pair.conns > 0;
  const sent = s.pluginConnections.some((c) => !!c.lastSeen);
  return (
    <Goal icon={<FigmaLogo size={22} />} title="Keep it in step with Figma"
      why="Designers send changes from Figma straight to this project; you review them in Changes. No files to export."
      status={connected ? <Status tone="success" icon="check">Connected · {pair.conns} file{pair.conns === 1 ? '' : 's'}</Status> : undefined}
      steps={[
        { title: 'Add the ds-sync plugin to Figma', done: connected, summary: 'Once per computer', body: <>
          <Text size="small" tagName="p">In Figma's desktop app: <b>Plugins → Development → Import plugin from manifest…</b>, then choose this file. In the file dialog, press <kbd>⇧⌘G</kbd> and paste the path.</Text>
          <PluginPath s={s} />
        </> },
        { title: 'Open it in your design system file', done: connected, body: <Text size="small" tagName="p"><b>Plugins → Development → ds-sync</b>, then its <b>Connection</b> tab.</Text> },
        { title: 'Type the code shown here', done: connected, body: <>
          <Text size="small" tagName="p">The plugin asks for it once per file. The code works for a few minutes.</Text>
          <PairCode code={pair.code} left={pair.left} onCreate={() => void pair.create()} />
          {Number(location.port) > 4609 && <Banner tone="warning">The plugin looks for this app on ports 4600 to 4609; this one is on {location.port}. Close another ds-sync app, or use the plugin's <b>Save as .zip</b>.</Banner>}
        </> },
        { title: 'Send a change from Figma', done: sent, body: <>
          <Text size="small" tagName="p">In the plugin, press <b>Send to ds-sync</b>. The change arrives in Changes: approve what should reach the code; nothing changes until you apply it.</Text>
          <div className="row"><Button kind="outline" href={href(id, 'changes')} icon="chevron_right" trailing>Changes</Button></div>
        </> },
      ]}
      foot={connected ? (
        <div className="goal-foot">
          <Connections s={s} />
          <div className="row wrap">
            <Button kind="text" icon="key" onClick={() => void pair.create()}>Connect another file</Button>
            <Button kind="text" icon="link_off" danger onClick={() => void pair.revoke()}>Disconnect all</Button>
            <span className="grow" />
            {pair.code && <PairCode code={pair.code} left={pair.left} onCreate={() => void pair.create()} />}
          </div>
        </div>
      ) : <div className="goal-foot"><Text size="small" secondary>No plugin? <a href={`${href(id, 'changes')}?upload=1`}>Upload an export</a> instead.</Text></div>} />
  );
}

// ---- Use it in your app ---------------------------------------------------------------------------------------------

interface AgentsInfo { dir: string | null; guide: string | null; components: number; accurate: number; storybook: string | null; apps?: string[] }

function AppGoal({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job, log, settings } = useApp();
  const { data } = useApi<AgentsInfo>(`/api/projects/${id}/agents`);
  const [guide, setGuide] = useState(false);
  const [dir, setDir] = useState('');
  const [confirm, setConfirm] = useState(false);
  if (!data) return <Loading />;
  const running = job?.status === 'running';
  const built = !!s.generated && data.components > 0;
  const mcp = data.storybook ? `claude mcp add --transport http ds-sync ${data.storybook}/mcp` : null;
  // The agent test's cap per screen is Settings' cap per call.
  const budget = (settings?.aiBudgetCall ?? 0.5).toFixed(2);
  const plan = job?.name === 'agent-test-plan' && job.status === 'done' ? log.find((l) => /at most \$[\d.]+ in all/.test(l)) : undefined;
  const cap = plan ? /at most (\$[\d.]+) in all/.exec(plan)?.[1] : undefined;
  const a = s.agents;
  const ok = (r: NonNullable<NonNullable<ProjectState['agents']>['results']>[number]) => r.written && !r.typeErrors?.length && !r.offSystem?.length && !r.a11y?.length && ['match', 'close'].includes(r.look?.verdict ?? '');
  const addToApp = () => void runJob(id, 'agents-init', { dir: dir.trim() }, toast);
  return (
    <Goal icon={<Icon name="agent" size={22} />} title="Use it in your app"
      why="Claude Code, Cursor or Copilot look your components up (props, variants, tokens) instead of guessing, so the screens they write use this design system."
      steps={[
        { title: 'Build the Storybook', done: built, summary: built ? `${data.components} components described for agents` : undefined, body: <>
          <Text size="small" tagName="p">The build writes AGENTS.md next to the components: what each is for, its props, the tokens and the rules.</Text>
          <div className="row"><Button icon="play" onClick={() => confirmRebuild(id, s.project.name)} disabled={running || !s.config}>Build the Storybook</Button></div>
        </> },
        { title: 'Connect your coding agent to the Storybook', done: built && !!data.storybook, summary: data.storybook ? 'Storybook is running' : undefined, body: <>
          {data.storybook ? <>
            <Text size="small" tagName="p">Run this once in your app's folder (Claude Code; other agents take the same address as an MCP server):</Text>
            <div className="path-box"><code className="break">{mcp}</code><Button kind="text" size="tiny" icon="copy" onClick={() => void copyText(mcp!, toast)}>Copy</Button></div>
            <Text size="tiny" secondary tagName="p">The agent asks the running Storybook for a component's props and variants while it writes code.</Text>
          </> : <>
            <Text size="small" tagName="p">Agents ask the running Storybook about your components. Start it to get its address.</Text>
            <div className="row"><Button icon="play" onClick={() => void runJob(id, 'storybook', {}, toast)} disabled={running || !built}>Start Storybook</Button></div>
          </>}
        </> },
        { title: 'Add the design system to your app\'s AGENTS.md', done: (data.apps ?? []).length > 0, summary: data.apps?.length ? `Added to ${data.apps.join(', ')}` : undefined, body: <>
          <Text size="small" tagName="p">Adds a short "Design system" section to your app's AGENTS.md (or CLAUDE.md), pointing its agents to the components, the tokens and the Storybook. Nothing else changes; run it again any time to update that section.</Text>
          <div className="row wrap align-end">
            <TextField className="grow" label="Your app's folder (where its package.json is)" value={dir} onValue={setDir} placeholder="~/code/my-app" icon="folder" onEnter={() => dir.trim() && addToApp()} />
            <Button icon="add" onClick={addToApp} disabled={running || !built || !dir.trim()}>Add to my app</Button>
          </div>
          {data.guide && <Button kind="text" icon="visibility" onClick={() => setGuide(true)}>See what agents read (AGENTS.md)</Button>}
        </> },
        { title: 'Test it: can an agent build real screens with it?', optional: true, done: !!a?.results?.length,
          summary: a?.results?.length ? `Last run ${a.date ?? ''}` : undefined, body: <>
          <Text size="small" tagName="p">An agent rebuilds a few real screens with this design system, and without it, to compare. First <b>Estimate</b>: it says the most the test can cost, and spends nothing. Up to <b>${budget}</b> per screen (<a href="#/settings/ai">Settings</a>).</Text>
          <div className="row"><Button kind="outline" onClick={() => void runJob(id, 'agent-test-plan', { budget: Number(budget) }, toast)} disabled={running || !built}>Estimate</Button></div>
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
        </> },
      ]}
      foot={<Dialog open={guide} onClose={() => setGuide(false)} wide headline="AGENTS.md" primary={{ label: 'Close', onClick: () => setGuide(false) }} secondary={false}
        side={<Button kind="text" icon="copy" onClick={() => void copyText(data.guide ?? '', toast)}>Copy</Button>}>
        <pre className="doc-pre">{data.guide}</pre>
      </Dialog>} />
  );
}

// ---- Drupal ----------------------------------------------------------------------------------------------------------

interface DrupalInfo {
  wc: string | null; generated: boolean; bundled: boolean; defaultTheme: string;
  theme: { name: string; components: number; cases: number; blocks: number; dir: string; zip: string | null } | null;
  parity: { verdicts: Record<string, number>; total: number; compared: number; report: string | null } | null;
}
const PARITY: Record<string, string> = { same: 'the same', close: 'close (a pixel or anti-aliasing)', differs: 'different', error: 'could not be compared' };

function DrupalGoal({ id }: { id: string }) {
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
  const compared = !!d.parity?.compared;
  return (
    <Goal icon={<Icon name="drupal" size={22} />} title="Use it in Drupal"
      why="Optional. The design system as a Drupal theme (Drupal 10.3 and 11), built from the Web Components, so Drupal shows what Storybook shows."
      status={!d.wc && !t ? <Status tone="neutral">Optional</Status> : undefined}
      steps={[
        { title: 'Add Web Components', done: !!d.wc, summary: d.wc ? `${d.wc}/` : undefined, body: <>
          <Text size="small" tagName="p">Drupal is built from Web Components. They are generated next to the React components and change nothing in them.</Text>
          <div className="row"><Button icon="add" onClick={() => void addWc()} disabled={running}>Add Web Components</Button></div>
        </> },
        { title: 'Build the Drupal theme', done: !!t, summary: t ? `${t.name} · ${t.components} components · ${t.cases} states` : undefined, body: <>
          <div className="row wrap align-end">
            <TextField className="grow" label="Theme name" value={theme} onValue={setTheme} error={badName ? 'Taken by the showcase module: pick another, like ds_carbon.' : undefined} supporting="Lowercase letters, digits and _." />
            <Button icon="play" onClick={() => void runJob(id, 'drupal', { theme }, toast)} disabled={running || !d.wc || !theme.trim() || badName}>{t ? 'Build again' : 'Build the theme'}</Button>
          </div>
          {t && t.blocks > 0 && <Text size="tiny" secondary tagName="p">{t.blocks} building blocks (parts other components use inside them) come along inside those components.</Text>}
        </> },
        { title: 'Install it in the Drupal site', done: compared, body: t ? <>
          {t.zip && <div className="row wrap"><Button kind="tonal" icon="download" href={t.zip} target="_blank">Download {t.name}.zip</Button><Text size="small" secondary>The theme and the showcase module, for whoever runs the Drupal site.</Text></div>}
          <ol className="steps">{install.map((l) => <li key={l}>{l.startsWith('drush') ? <code className="break">{l}</code> : l}</li>)}</ol>
          <div className="row"><Button kind="text" icon="copy" onClick={() => void copyText(install.join('\n'), toast)}>Copy the steps</Button></div>
        </> : <Text size="small" secondary tagName="p">Build the theme first.</Text> },
        { title: 'Compare Drupal with Storybook', done: compared, summary: compared && d.parity ? `${same} of ${d.parity.total} states match` : undefined, body: <>
          <Text size="small" tagName="p">Opens every state on the Drupal showcase page and in the Web Components Storybook, and compares them pixel by pixel. Needs the Drupal site running with the theme installed.</Text>
          <div className="row wrap align-end">
            <TextField className="grow" label="Drupal site address" value={site} onValue={setSite} placeholder="http://localhost:8888" icon="link" />
            <Button icon="play" onClick={() => void runJob(id, 'drupal-check', { url: site.trim() }, toast)} disabled={running || !t || !site.trim()}>Compare</Button>
          </div>
          {d.parity && !d.parity.compared && <Banner tone="warning">The last compare reached no Drupal page. The Drupal site has to be running at that address with the theme and the showcase module installed.</Banner>}
          {compared && <ul className="plain-list">{Object.entries(d.parity!.verdicts).map(([k, n]) => <li key={k}>{n} {PARITY[k] ?? k}</li>)}</ul>}
          {d.parity?.report && <div className="row"><Button kind="text" icon="open_in_new" href={d.parity.report} target="_blank">Full report</Button></div>}
        </> },
      ]} />
  );
}

export function IntegrationsScreen({ id }: { id: string }) {
  const { data: s, error, reload } = useApi<ProjectState>(`/api/projects/${id}/state`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  // The plugin is for a Figma design system (or a project with no source yet, which it can set up).
  const figma = !s.config || (!s.figma.export?.website && !s.figma.export?.screen);
  return (
    <div className="stack">
      {figma && <FigmaGoal id={id} s={s} reload={reload} />}
      {!s.config ? (
        <section className="list-card">
          <Empty icon="extension" title="Your app and Drupal come after the first build" action={<Button kind="outline" href={href(id, 'settings')}>Connect a source</Button>}>
            They use the generated components. Connect the Figma plugin above and send the export, or upload it in Settings.
          </Empty>
        </section>
      ) : <>
        <AppGoal id={id} s={s} />
        <DrupalGoal id={id} />
      </>}
    </div>
  );
}
