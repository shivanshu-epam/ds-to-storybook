// A project at a glance: what to do next (one card, one button), the five checks as percentages, the last jobs, and
// Storybook. A new project also gets a Get started checklist that ticks itself and can be hidden.
import { Box, Heading, LinearProgressBar, Text } from '@wix/design-system';
import { useState } from 'react';

import type { Gate, JobRow, ProjectState, ProjectSummary } from '../api.ts';
import { href } from '../router.ts';
import { nextStep } from '../status.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, dur, GATE_HELP, GATE_NAMES, Icon, type IconName, JOB_NAMES, JOB_STATUS, Loading, plural } from '../ui.tsx';
import { gatePct, gateTone, ratio } from '../viz.tsx';
import { runJob } from './run.tsx';

/** One check as a row: its name, a meter and its percentage (or "Not run"). */
export function CheckMeter({ g, to }: { g: Gate; to: string }) {
  const pct = gatePct(g.value, g.status);
  const r = ratio(g.value);
  const tone = gateTone(g.status, g.id);
  const name = GATE_NAMES[g.id] ?? g.title;
  return (
    <a className="check-meter" href={to} title={GATE_HELP[g.id] ?? g.title}>
      <Text size="small" weight="bold" className="check-name">{name}</Text>
      <span className={`meter ${tone}`}>
        {pct === null ? <Text size="tiny" secondary>Not run</Text> : <LinearProgressBar value={pct} skin={tone === 'success' ? 'success' : tone === 'error' ? 'standard' : 'premium'} light />}
      </span>
      <Text size="small" className="num check-pct">{pct === null ? '—' : `${pct}%`}</Text>
      <Text size="tiny" secondary className="check-of">{r ? `${r.n.toLocaleString()} of ${r.of.toLocaleString()}` : g.status === 'not run' ? '' : g.value}</Text>
    </a>
  );
}

const HIDE = (id: string) => `ds-sync.get-started.${id}`;

function GetStarted({ p, s }: { p: ProjectSummary; s: ProjectState }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE(p.id)) === 'hidden');
  const [opened, setOpened] = useState(() => localStorage.getItem(`${HIDE(p.id)}.storybook`) === '1');
  const figma = !p.website && !p.screen;
  const steps: { done: boolean; title: string; text: string; optional?: boolean; to?: string; action?: string }[] = [
    { done: p.status !== 'not-set-up', title: 'Connect a source', text: 'A Figma export, a Figma screen or a website.', to: href(p.id, 'settings'), action: 'Connect' },
    { done: p.components > 0, title: 'Build the Storybook', text: 'Run everything: generate, check, fix and test.' },
    ...(figma ? [{ done: s.pluginConnections.length > 0, optional: true, title: 'Pair the Figma plugin', text: 'Send changes from Figma without exporting files.', to: href(p.id, 'settings'), action: 'Pair' }] : []),
    ...(figma ? [{ done: !!s.baseline && !s.baseline.adopted, title: 'Review your first changes', text: 'When the design changes, approve what reaches the code.', to: href(p.id, 'changes'), action: 'Open' }] : []),
    { done: opened, title: 'Open Storybook', text: 'See the components, their stories and the quality report.' },
  ];
  const done = steps.filter((x) => x.done).length;
  if (hidden || done === steps.length) return null;
  const hide = () => { localStorage.setItem(HIDE(p.id), 'hidden'); setHidden(true); };
  return (
    <Card title="Get started" subtitle={`${done} of ${steps.length} done`} icon="checklist" actions={<Button kind="text" onClick={hide}>Hide</Button>}>
      <ol className="checklist">
        {steps.map((x) => (
          <li key={x.title} className={x.done ? 'done' : ''}>
            <span className="check-icon"><Icon name={x.done ? 'check_circle' : 'radio_button_unchecked'} size={20} /></span>
            <span className="grow min0">
              <Text size="small" weight="bold">{x.title}{x.optional ? <Text size="tiny" secondary> · optional</Text> : null}</Text>
              <Text size="tiny" secondary tagName="p">{x.text}</Text>
            </span>
            {!x.done && x.title === 'Open Storybook' && s.storybook && <Button kind="text" href={s.storybook} target="_blank" onClick={() => { localStorage.setItem(`${HIDE(p.id)}.storybook`, '1'); setOpened(true); }}>Open</Button>}
            {!x.done && x.to && <Button kind="text" href={x.to}>{x.action}</Button>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

function NextCard({ p, s }: { p: ProjectSummary; s: ProjectState | undefined }) {
  const { job, jobProject, toast } = useApp();
  const n = nextStep(p, job, jobProject, s?.storybook);
  const running = job?.status === 'running';
  const tone: Record<string, string> = { failed: 'error', review: 'warning', apply: 'warning', storybook: 'success', working: 'info' };
  const act = n.action;
  const external = !!act?.href && /^https?:/.test(act.href);
  return (
    <div className={`next-card ${tone[n.kind] ?? 'primary'}`}>
      <span className="next-icon"><Icon name={n.icon} size={28} /></span>
      <div className="grow min0">
        <Text size="tiny" weight="bold" secondary className="eyebrow">Next step</Text>
        <Heading size="medium" as="h2">{n.title}</Heading>
        <Text size="small" secondary tagName="p">{n.text}</Text>
      </div>
      {act && (act.href
        ? <Button size="medium" href={act.href} target={external ? '_blank' : undefined} icon={external ? 'open_in_new' : undefined}>{act.label}</Button>
        : <Button size="medium" icon="play" disabled={running} onClick={() => void runJob(p.id, act.run ?? 'check', {}, toast)}>{act.label}</Button>)}
    </div>
  );
}

function RecentJobs({ id }: { id: string }) {
  const { data } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  if (!data) return <Loading />;
  if (!data.length) return <Text size="small" secondary>No jobs yet.</Text>;
  return (
    <ul className="recent-jobs">
      {data.slice(0, 3).map((j) => {
        const st = JOB_STATUS(j.status);
        const failed = j.steps.find((x) => x.status === 'failed');
        return (
          <li key={j.id}>
            <span className={`history-icon ${st.tone}`}><Icon name={st.icon} size={18} /></span>
            <span className="grow min0">
              <Text size="small" weight="bold">{JOB_NAMES[j.name] ?? j.name}</Text>
              <Text size="tiny" secondary={!failed} skin={failed ? 'error' : 'standard'} tagName="p" className="clamp">{failed ? `${failed.title}${failed.note ? `: ${failed.note}` : ''}` : `${st.label} · ${dur(j.started, j.ended)}`}</Text>
            </span>
            <Text size="tiny" secondary>{ago(j.started)}</Text>
          </li>
        );
      })}
    </ul>
  );
}

export function Overview({ p, state: s }: { p: ProjectSummary; state: ProjectState | undefined }) {
  const { job, toast } = useApp();
  const running = job?.status === 'running';
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? p.gates;
  const links: { icon: IconName; label: string; href: string }[] = [
    ...(s.storybook ? [{ icon: 'description' as IconName, label: 'Quality report', href: `${s.storybook}/?path=/docs/introduction-quality-report--docs` }] : []),
    ...(s.visual ? [{ icon: 'compare' as IconName, label: 'Visual report', href: `/files/p/${p.id}/visual/report.html` }] : []),
  ];
  return (
    <div className="stack">
      <NextCard p={p} s={s} />
      <GetStarted p={p} s={s} />
      {p.status !== 'not-set-up' && (
        <div className="overview-grid">
          <Card title="Checks" subtitle="How closely the Storybook matches its source" icon="quality" actions={<Button kind="text" href={href(p.id, 'quality')} icon="chevron_right" trailing>Quality</Button>}>
            {gates.length ? <div className="check-meters">{gates.map((g) => <CheckMeter key={g.id} g={g} to={href(p.id, 'quality', g.id)} />)}</div>
              : <Text size="small" secondary>No results yet. They appear after Run everything.</Text>}
          </Card>
          <div className="stack">
            <Card title="Storybook" icon="open_in_new">
              <div className="stack tight">
                {s.storybook ? <>
                  <Text size="small" secondary tagName="p">Running at <a href={s.storybook} target="_blank" rel="noreferrer">{s.storybook.replace(/^https?:\/\//, '')}</a></Text>
                  <Box gap="SP2"><Button href={s.storybook} target="_blank" icon="open_in_new" kind="tonal">Open Storybook</Button></Box>
                </> : <>
                  <Text size="small" secondary tagName="p">{p.components ? 'Not running.' : 'Appears after the first build.'}</Text>
                  {p.components > 0 && <Box><Button kind="tonal" icon="play" disabled={running} onClick={() => void runJob(p.id, 'storybook', {}, toast)}>Start Storybook</Button></Box>}
                </>}
                {links.length > 0 && <Box gap="SP3">{links.map((l) => <Button key={l.label} kind="text" icon={l.icon} href={l.href} target="_blank">{l.label}</Button>)}</Box>}
              </div>
            </Card>
            <Card title="Recent jobs" icon="history" actions={<Button kind="text" href={href(p.id, 'activity')} icon="chevron_right" trailing>Activity</Button>}>
              <RecentJobs id={p.id} />
            </Card>
          </div>
        </div>
      )}
      {p.status !== 'not-set-up' && p.components > 0 && (
        <Text size="tiny" secondary tagName="p" className="footnote">
          {plural(p.components, 'component')} · {s.baseline ? `last synced ${ago(s.baseline.syncedAt)}` : 'not synced yet'}{p.drift ? ` · ${plural(p.drift, 'rejected change')} (Figma and the code differ there on purpose)` : ''}
        </Text>
      )}
      {s.changeSet?.status === 'applying' && !running && <Banner tone="warning">An apply was cut off. Restart ds-sync to put the previous export back.</Banner>}
    </div>
  );
}
