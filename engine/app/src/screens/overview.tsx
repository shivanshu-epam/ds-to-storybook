// A project's Home, laid out like Wix's site home:
// - its name, state, ⋯ and one main action (which follows the state);
// - a strip of facts (the source, the build, the match to the design, Storybook): facts only, no buttons, so each reads
//   in full; what to do is in the heading's action and the next step;
// - for a new project, Get started: the steps with the current one open and its button; otherwise the next step;
// - the checks in plain words (what each one means, and how far it is), each opening its details in Quality; and the
//   latest jobs.
import { Heading, Text } from '@wix/design-system';
import { type ReactNode, useState } from 'react';

import type { Gate, JobRow, ProjectState, ProjectSummary } from '../api.ts';
import { href } from '../router.ts';
import { ProjectHeading } from '../shell.tsx';
import { hideSetup, layerMatch, nextStep, setupOpen, setupSteps, sourceOf } from '../status.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, dur, GATE_HELP, GATE_NAMES, Icon, JOB_NAMES, JOB_STATUS, Loading } from '../ui.tsx';
import { gatePct, gateTone, ratio } from '../viz.tsx';
import { confirmRebuild, runJob } from './run.tsx';

/** What each check means, as a sentence about this project's numbers. */
const CHECK_SAYS: Record<string, (n: string, of: string, site?: boolean) => string> = {
  complete: (n, of, site) => `${n} of ${of} ${site ? 'components read from the website' : 'Figma components'} are in the code with all their properties, variants and docs`,
  works: (n, of) => `${n} of ${of} story tests pass: the story renders, its interactions run, and it is accessible`,
  looks: (n, of, site) => `${n} of ${of} variants look like ${site ? 'their screenshot on the website' : 'Figma\'s render'}, pixel for pixel, or the difference is explained`,
  sourced: (n, of) => `${n} of ${of} components have usage guidance a person reviewed. Optional`,
  accurate: (n, of) => `${n} of ${of} differences in size, spacing, colour or type are fixed or explained`,
};

/** One check as a row: a mark, its name and what it means here, and how far it is. Opens its details in Quality. */
export function CheckRow({ g, to, site }: { g: Gate; to: string; site?: boolean }) {
  const pct = gatePct(g.value, g.status);
  const r = ratio(g.value);
  // Passed below 100% means not required (usage docs): neutral, not green.
  const tone = g.status === 'pass' && pct !== null && pct < 100 ? 'neutral' : gateTone(g.status, g.id);
  const name = GATE_NAMES[g.id] ?? g.title;
  const says = r && CHECK_SAYS[g.id] ? CHECK_SAYS[g.id]!(r.n.toLocaleString(), r.of.toLocaleString(), site) : g.status === 'not run' ? 'Not run yet: the next build runs it.' : (GATE_HELP[g.id] ?? g.value);
  const done = g.status === 'pass' && (pct === null || pct === 100);
  const left = g.status !== 'pass' && g.status !== 'not run' ? g.open?.length ?? 0 : 0;
  return (
    <a className="check-row" href={to}>
      <span className={`check-mark ${tone}`}><Icon name={done ? 'check_circle' : g.status === 'not run' ? 'schedule' : tone === 'neutral' ? 'radio_button_unchecked' : tone === 'error' ? 'error' : 'pending'} size={20} /></span>
      <span className="grow min0">
        <Text size="small" weight="bold">{name}</Text>
        <Text size="small" secondary tagName="p">{says}{left ? <b className="check-left"> · {left >= 25 && g.id === 'accurate' && r ? (r.of - r.n).toLocaleString() : left.toLocaleString()} to look at</b> : null}</Text>
      </span>
      <span className="check-pct num">{pct === null ? '—' : `${pct}%`}</span>
      <Icon name="chevron_right" size={18} className="check-go" />
    </a>
  );
}

/** One fact of the strip: what it is, and the one thing to do about it. */
function Fact({ label, children, title }: { label: string; children: ReactNode; title?: string }) {
  return (
    <div className="fact" title={title}>
      <Text size="small" secondary>{label}</Text>
      <span className="fact-text">{children}</span>
    </div>
  );
}

/** The facts strip under the heading (like Wix's plan · domain · email strip): facts only. */
function Facts({ p, s }: { p: ProjectSummary; s: ProjectState }) {
  const src = sourceOf(p);
  const m = layerMatch(p);
  const built = p.lastJob?.ended ?? (s.baseline ? Date.parse(s.baseline.syncedAt) : null);
  const source = p.status === 'not-set-up' ? 'Not connected' : p.fileName ?? src.label;
  return (
    <div className="facts-strip">
      <Fact label={`Source · ${src.label}`} title={source}><Icon name={src.icon} size={16} /><span className="clamp">{source}</span></Fact>
      <Fact label="Built">{p.components ? `${p.components.toLocaleString()} components` : 'Not yet'}{p.components && built ? <span className="fact-sub">{ago(built)}</span> : null}</Fact>
      <Fact label="Matches the design">{m !== null ? `${m}% of layers` : 'Not checked yet'}</Fact>
      <Fact label="Storybook">{s.storybook ? <span className="dot-label success">Running</span> : p.components ? <span className="dot-label neutral">Not running</span> : 'After the first build'}</Fact>
    </div>
  );
}

/** Get started, like Wix's setup list: done steps struck through, the current one open with its button, the others as
 *  rows with a link. Gone once the project is connected and built, or when hidden. */
function GetStarted({ p, s, onHide }: { p: ProjectSummary; s: ProjectState; onHide: () => void }) {
  const { job } = useApp();
  const running = job?.status === 'running';
  const steps = setupSteps(p, s);
  const done = steps.filter((x) => x.done).length;
  const current = steps.find((x) => !x.done && !x.optional) ?? steps.find((x) => !x.done);
  return (
    <section className="setup-card" aria-label="Get started">
      <header className="setup-head">
        <Heading size="medium" as="h2">Get started</Heading>
        <span className="grow" />
        <Text size="small" secondary>{done}/{steps.length} completed</Text>
        <span className="setup-bar wide" aria-hidden="true"><span style={{ width: `${(done / steps.length) * 100}%` }} /></span>
        <Button kind="text" onClick={onHide}>Hide</Button>
      </header>
      <ol className="setup-steps">
        {steps.map((x) => {
          const open = x === current;
          const act = x.action && !x.done ? (x.action.build
            ? <Button kind={open ? 'filled' : 'text'} icon={open ? 'play' : 'chevron_right'} trailing={!open} disabled={running} onClick={() => confirmRebuild(p.id, p.name)}>{x.action.label}</Button>
            : <Button kind={open ? 'filled' : 'text'} href={x.action.href} icon={open ? undefined : 'chevron_right'} trailing={!open}>{x.action.label}</Button>) : null;
          return (
            <li key={x.id} className={`setup-step${x.done ? ' done' : ''}${open ? ' open' : ''}`}>
              <div className="setup-row">
                <span className="setup-mark"><Icon name={x.done ? 'check' : 'radio_button_unchecked'} size={18} /></span>
                <span className="grow min0 setup-title">{x.title}{x.optional && !x.done ? <span className="muted"> · optional</span> : null}</span>
                {!open && act}
              </div>
              {open && (
                <div className="setup-body">
                  <Text size="small" tagName="p">{x.text}</Text>
                  <div>{act}</div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function NextCard({ p, s }: { p: ProjectSummary; s: ProjectState | undefined }) {
  const { job, jobProject, toast } = useApp();
  const n = nextStep(p, job, jobProject, s?.storybook);
  const running = job?.status === 'running';
  if (n.kind === 'storybook' || n.kind === 'setup') return null; // the heading's button says it
  const tone: Record<string, string> = { failed: 'error', review: 'warning', apply: 'warning', working: 'info' };
  // One button per place: the heading's button already does failed, review, apply, build and progress, so here it
  // only explains; the card has its own button only for what the heading doesn't offer (Quality's differences).
  const act = n.kind === 'improve' ? n.action : undefined;
  const external = !!act?.href && /^https?:/.test(act.href);
  return (
    <div className={`next-card ${tone[n.kind] ?? 'primary'}`} role="region" aria-label="Next step">
      <span className="next-icon"><Icon name={n.icon} size={24} /></span>
      <div className="grow min0">
        <Text size="small" weight="bold" secondary className="eyebrow">Next step</Text>
        <Heading size="small" as="h2">{n.title}</Heading>
        <Text size="small" secondary tagName="p">{n.text}</Text>
      </div>
      {act && (act.href
        ? <Button size="medium" href={act.href} target={external ? '_blank' : undefined} icon={external ? 'open_in_new' : undefined}>{act.label}</Button>
        : <Button size="medium" icon="play" disabled={running} onClick={() => act.run === 'storybook' ? void runJob(p.id, 'storybook', {}, toast) : confirmRebuild(p.id, p.name)}>{act.label}</Button>)}
    </div>
  );
}

function RecentJobs({ id }: { id: string }) {
  const { data } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  if (!data) return <Loading />;
  if (!data.length) return <Text size="small" secondary>Nothing has run yet.</Text>;
  return (
    <ul className="recent-jobs">
      {data.slice(0, 4).map((j) => {
        const st = JOB_STATUS(j.status);
        const failed = j.steps.find((x) => x.status === 'failed');
        return (
          <li key={j.id}>
            <span className={`history-icon ${st.tone}`}><Icon name={st.icon} size={18} /></span>
            <span className="grow min0">
              <Text size="small" weight="bold">{JOB_NAMES[j.name] ?? j.name}</Text>
              <Text size="small" secondary={!failed} skin={failed ? 'error' : 'standard'} tagName="p" className="clamp">{failed ? `${failed.title}${failed.note ? `: ${failed.note}` : ''}` : `${st.label} · took ${dur(j.started, j.ended)}`}</Text>
            </span>
            <Text size="small" secondary>{ago(j.started)}</Text>
          </li>
        );
      })}
    </ul>
  );
}

export function Overview({ p, state: s }: { p: ProjectSummary; state: ProjectState | undefined }) {
  const { job } = useApp();
  const running = job?.status === 'running';
  const [, setHidden] = useState(0);
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? p.gates;
  return (
    <div className="stack">
      <ProjectHeading p={p} s={s} />
      <Facts p={p} s={s} />
      {setupOpen(p, s) ? <GetStarted p={p} s={s} onHide={() => { hideSetup(p.id); setHidden((n) => n + 1); }} /> : <NextCard p={p} s={s} />}
      {p.status !== 'not-set-up' && (
        <div className="overview-grid">
          <Card title="How close to the design" subtitle="Five checks, run on every build. Open one for what it found." icon="quality">
            {gates.length ? <div className="check-rows">{gates.map((g) => <CheckRow key={g.id} g={g} to={href(p.id, 'quality', g.id)} site={p.website} />)}</div>
              : <Text size="small" secondary>No results yet. They appear after the first build.</Text>}
          </Card>
          <Card title="Latest activity" icon="history" actions={<Button kind="text" href={href(p.id, 'activity')} icon="chevron_right" trailing>Activity</Button>}>
            <RecentJobs id={p.id} />
          </Card>
        </div>
      )}
      {s.changeSet?.status === 'applying' && !running && <Banner tone="warning">An apply was cut off. Restart ds-sync to put the previous export back.</Banner>}
    </div>
  );
}
