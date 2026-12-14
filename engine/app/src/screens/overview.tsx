// A project's Home, laid out like Wix's site home:
// - its name, state, ⋯ and one main action (which follows the state);
// - a strip of facts (the source, when it was last built, Storybook): facts only, no buttons;
// - for a new project, Get started; otherwise the next step, when something needs a person (a failed job, changes to
//   review or apply);
// - at a glance: how close to the design (one number, the check furthest away, how it moved), what waits for a person,
//   and the package developers install; then the latest release and recent activity.
// Each check's detail, what is left in it and the buttons that close it are Quality's, not repeated here.
import { Heading, Text } from '@wix/design-system';
import { type CSSProperties, type ReactNode, useState } from 'react';

import type { EventRow, FindingsInfo, Gate, JobRow, ProjectState, ProjectSummary, QualityRow } from '../api.ts';
import type { IconName } from '../icons.ts';
import { href } from '../router.ts';
import { ProjectHeading } from '../shell.tsx';
import { hideSetup, nextStep, setupOpen, setupSteps, sourceOf } from '../status.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, copyText, GATE_NAMES, Icon, JOB_NAMES, JOB_STATUS, Loading, plural, when } from '../ui.tsx';
import { gatePct } from '../viz.tsx';
import { aiBlocked, openAiSetup } from './ai-setup.tsx';
import { previousScores } from './checks.tsx';
import { confirmRebuild } from './run.tsx';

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
  const built = p.lastJob?.ended ?? (s.baseline ? Date.parse(s.baseline.syncedAt) : null);
  const source = p.status === 'not-set-up' ? 'Not connected' : p.fileName ?? src.label;
  return (
    <div className="facts-strip">
      <Fact label={`Source · ${src.label}`} title={source}><Icon name={src.icon} size={16} /><span className="clamp">{source}</span></Fact>
      <Fact label="Last built">{p.components && built ? ago(built) : 'Not yet'}{p.components ? <span className="fact-sub">{p.components.toLocaleString()} components</span> : null}</Fact>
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
  const { job, jobProject } = useApp();
  const n = nextStep(p, job, jobProject, s?.storybook);
  // The heading's button says setup and Storybook; "To reach 100%" says what to improve.
  if (n.kind === 'storybook' || n.kind === 'setup' || n.kind === 'improve') return null;
  const tone: Record<string, string> = { failed: 'error', review: 'warning', apply: 'warning', working: 'info' };
  // One button per place: the heading's button already does failed, review, apply, build and progress, so here it
  // only explains.
  return (
    <div className={`next-card ${tone[n.kind] ?? 'primary'}`} role="region" aria-label="Next step">
      <span className="next-icon"><Icon name={n.icon} size={24} /></span>
      <div className="grow min0">
        <Text size="small" weight="bold" secondary className="eyebrow">Next step</Text>
        <Heading size="small" as="h2">{n.title}</Heading>
        <Text size="small" secondary tagName="p">{n.text}</Text>
      </div>
    </div>
  );
}

/** One number for the whole project: the average of the checks that count (the optional one doesn't), rounded down,
 * so it says 100% only when every check is at 100%. */
export function overall(checks: { pct: number | null; done: boolean }[]): number | null {
  const measured = checks.filter((c) => c.pct !== null);
  if (!measured.length) return null;
  if (checks.every((c) => c.done)) return 100;
  return Math.min(99, Math.floor(measured.reduce((n, c) => n + (c.pct ?? 0), 0) / measured.length));
}

/** The checks as Home counts them: each gate's %, whether it is done, and Usage docs as the optional one (as Quality's
 * list has them, without what is left or the buttons: those are Quality's). */
export function scoresOf(gates: Gate[]): { id: string; name: string; pct: number | null; done: boolean; optional: boolean }[] {
  return gates.map((g) => {
    const pct = gatePct(g.value, g.status);
    return { id: g.id, name: GATE_NAMES[g.id] ?? g.title, pct, done: g.status === 'pass' && (pct === null || pct === 100), optional: g.id === 'sourced' };
  });
}

/** A tile of Home's "at a glance" row: a title, its content, and one link to the page with the rest. */
function Tile({ title, icon, link, children }: { title: string; icon: IconName; link?: { label: string; href: string; target?: string }; children: ReactNode }) {
  return (
    <section className="tile" aria-label={title}>
      <header className="tile-head">
        <span className="tile-icon"><Icon name={icon} size={18} /></span>
        <Text size="small" weight="bold">{title}</Text>
      </header>
      <div className="tile-body">{children}</div>
      {link && <div className="tile-foot"><Button kind="text" href={link.href} target={link.target} icon="chevron_right" trailing>{link.label}</Button></div>}
    </section>
  );
}

/** How close to the design, in one number: the ring, how many checks are done, the one furthest away and how the
 * number moved since the last change. What is left in each check, and the buttons, are on Quality. */
function Health({ p, gates, history }: { p: ProjectSummary; gates: Gate[]; history: QualityRow[] | undefined }) {
  const scores = scoresOf(gates).filter((c) => !c.optional);
  const total = overall(scores);
  const done = scores.filter((c) => c.done).length;
  const furthest = scores.filter((c) => c.pct !== null && !c.done).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))[0];
  const prev = previousScores(history);
  const before = prev ? overall(scoresOf(prev.gates).filter((c) => !c.optional)) : null;
  const moved = total !== null && before !== null ? total - before : 0;
  const all = total === 100;
  return (
    <Tile title="Match with the design" icon="quality" link={{ label: 'Quality', href: href(p.id, 'quality') }}>
      {total === null ? <Text size="small" secondary tagName="p">The first build checks the Storybook against the design.</Text> : (
        <div className="health">
          <span className={`score-total ${all ? 'success' : ''}`} style={{ '--p': total } as CSSProperties} role="img" aria-label={`${total}% overall`}><span className="num">{total}%</span></span>
          <div className="grow min0 stack tight">
            <Text size="small" weight="bold">{all ? 'Matches the design' : `${done} of ${scores.length} checks at 100%`}</Text>
            {furthest && <Text size="small" secondary>Furthest: {furthest.name}, {furthest.pct}%</Text>}
            {moved !== 0 && prev && <span className={`trend ${moved > 0 ? 'up' : 'down'}`} title={`Was ${before}% on ${when(prev.at)}`}><Icon name={moved > 0 ? 'arrow_upward' : 'arrow_downward'} size={14} />{Math.abs(moved)} {Math.abs(moved) === 1 ? 'point' : 'points'} since {day(prev.at)}</span>}
          </div>
        </div>
      )}
    </Tile>
  );
}

/** Everything that waits for a person, each with its count and the page where it is done. */
function Waiting({ p, s }: { p: ProjectSummary; s: ProjectState }) {
  const { data: f } = useApi<FindingsInfo>(`/api/projects/${p.id}/findings`);
  // As Quality's To decide tab counts them (its badge), so the two numbers agree.
  const toDecide = new Set((f?.accuracy?.findings ?? []).filter((x) => x.status === 'open').map((x) => `${x.component}|${x.nodeId ?? x.variant ?? ''}`)).size;
  const figma = s.changeSet?.pending ?? p.pending;
  const merge = (s.handEdits ?? []).reduce((n, g) => n + g.edits.filter((e) => e.kind === 'conflict').length, 0);
  const rows: { icon: IconName; text: string; to: string; tone: string }[] = [
    ...(p.failedJob ? [{ icon: 'error' as IconName, text: `${JOB_NAMES[p.failedJob.name] ?? 'The last job'} failed`, to: href(p.id, 'activity'), tone: 'error' }] : []),
    ...(figma ? [{ icon: 'figma_file' as IconName, text: `${plural(figma, 'change')} from Figma to review`, to: href(p.id, 'changes'), tone: 'warning' }] : []),
    ...(toDecide ? [{ icon: 'compare' as IconName, text: `${plural(toDecide, 'variant')} that differ${toDecide === 1 ? 's' : ''} from the design, to decide`, to: href(p.id, 'quality', 'decide'), tone: 'warning' }] : []),
    ...(merge ? [{ icon: 'merge' as IconName, text: `${plural(merge, 'file')} you edited also changed in the design: merge by hand`, to: `${href(p.id, 'changes')}`, tone: 'warning' }] : []),
    ...(s.proposals.length ? [{ icon: 'ai' as IconName, text: `${plural(s.proposals.length, 'suggestion')} from Claude to review`, to: href(p.id, 'components'), tone: 'info' }] : []),
  ];
  return (
    <Tile title="Waiting for you" icon="task_alt">
      {rows.length ? (
        <ul className="inbox">
          {rows.map((r) => (
            <li key={r.text}><a href={r.to} className={r.tone}><span className="inbox-icon"><Icon name={r.icon} size={16} /></span><span className="grow min0">{r.text}</span><Icon name="chevron_right" size={18} /></a></li>
          ))}
        </ul>
      ) : <div className="all-clear"><Icon name="check_circle" size={20} /><Text size="small" secondary>Nothing waits for you. New changes from Figma, and differences to decide, show up here.</Text></div>}
    </Tile>
  );
}

const TARGET_NAMES: Record<string, string> = { react: 'React', 'react-code': 'React', 'web-components': 'Web Components' };

/** What developers install: each package, its version, and whether npm would publish it as it is. */
function Package({ s }: { s: ProjectState }) {
  const { toast } = useApp();
  const pkgs = s.packages ?? [];
  const guide = s.storybook ? `${s.storybook}/?path=/docs/guides-installation--docs` : undefined;
  return (
    <Tile title={pkgs.length > 1 ? 'The packages' : 'The package'} icon="folder_zip" link={guide ? { label: 'Installation guide', href: guide, target: '_blank' } : undefined}>
      {!pkgs.length ? <Text size="small" secondary tagName="p">The first build writes the package developers install: the components, their types, the styles and the tokens.</Text> : (
        <ul className="pkgs">
          {pkgs.map((x) => (
            <li key={x.target}>
              <div className="pkg-top">
                <Text size="small" weight="bold" className="clamp" title={x.name}>{x.name}</Text>
                <span className="num pkg-version">{x.version}</span>
                {pkgs.length > 1 && <Text size="tiny" secondary>{TARGET_NAMES[x.target] ?? x.target}</Text>}
              </div>
              <button type="button" className="pkg-install" onClick={() => void copyText(`npm install ${x.name}`, toast)} title="Copy"><code>npm install {x.name}</code><Icon name="copy" size={14} /></button>
            </li>
          ))}
        </ul>
      )}
      {pkgs.length > 0 && <Text size="tiny" secondary tagName="p" className="pkg-note">{pkgs.every((x) => x.private)
        ? `Private: npm won't publish ${pkgs.length > 1 ? 'them' : 'it'} until "private" is false in package.json. Syncs keep what you set.`
        : pkgs.some((x) => x.private) ? `${pkgs.filter((x) => x.private).map((x) => x.name).join(', ')} is private: set "private" to false in its package.json to publish it.`
        : 'Ready to publish: npm publish builds it first.'}</Text>}
    </Tile>
  );
}

const CHANGE_KIND: Record<string, { label: string; tone: string }> = {
  added: { label: 'New', tone: 'success' }, removed: { label: 'Removed', tone: 'error' }, changed: { label: 'Changed', tone: 'info' },
  design: { label: 'Design', tone: 'neutral' }, tokens: { label: 'Tokens', tone: 'neutral' },
};

/** The last release the syncs made: its version, date and what it changed, as developers read it in the Changelog. */
function Release({ p, s }: { p: ProjectSummary; s: ProjectState }) {
  const rel = s.packages?.find((x) => x.release)?.release;
  const changelog = s.storybook ? `${s.storybook}/?path=/docs/guides-changelog--docs` : undefined;
  return (
    <section className="list-card card-pad home-card" aria-label="Latest release">
      <header className="home-card-head">
        <Text size="small" weight="bold" tagName="h2">Latest release</Text>
        <span className="grow" />
        {changelog ? <Button kind="text" href={changelog} target="_blank" icon="open_in_new" trailing>Changelog</Button> : <Button kind="text" href={href(p.id, 'changes')} icon="chevron_right" trailing>Changes</Button>}
      </header>
      {!rel ? <Text size="small" secondary tagName="p">Each sync that changes the components, the tokens or the design makes a release: a new version, and what changed in it.</Text> : (
        <>
          <Text size="small" secondary tagName="p"><span className="num">{rel.version}</span> · {day(Date.parse(rel.date))}{rel.changes.some((c) => c.breaking) ? ' · changes that break app code' : ''}</Text>
          {rel.changes.length ? (
            <ul className="release-list">
              {rel.changes.map((c, i) => {
                const k = CHANGE_KIND[c.kind] ?? { label: c.kind, tone: 'neutral' };
                return <li key={i}><span className={`kind-pill ${c.breaking ? 'error' : k.tone}`}>{c.breaking ? 'Breaking' : k.label}</span><Text size="small" className="clamp">{c.text}</Text></li>;
              })}
            </ul>
          ) : <Text size="small" secondary tagName="p">The first release: every component, as the design has it.</Text>}
        </>
      )}
    </section>
  );
}

/** The last few things that happened: jobs, and what people did (reviews, applies, exports), newest first. */
function Recent({ id }: { id: string }) {
  const { data: jobs } = useApi<JobRow[]>(`/api/projects/${id}/jobs`);
  const { data: events } = useApi<EventRow[]>(`/api/projects/${id}/activity`);
  const QUIET = new Set(['plugin.code', 'project.added', 'app.launcher', 'ai.connected']);
  const rows = [
    ...(jobs ?? []).map((j) => {
      const st = JOB_STATUS(j.status);
      const failed = j.steps.find((x) => x.status === 'failed');
      return { at: j.started, key: `j${j.id}`, icon: st.icon, tone: st.tone, title: JOB_NAMES[j.name] ?? j.name, sub: failed ? `${failed.title}${failed.note ? `: ${failed.note}` : ''}` : st.label };
    }),
    ...(events ?? []).filter((e) => !QUIET.has(e.type)).map((e) => ({ at: e.at, key: `e${e.id}`, icon: 'person' as IconName, tone: 'neutral', title: e.message, sub: '' })),
  ].sort((a, b) => b.at - a.at).slice(0, 5);
  return (
    <section className="list-card card-pad home-card" aria-label="Recent activity">
      <header className="home-card-head">
        <Text size="small" weight="bold" tagName="h2">Recent activity</Text>
        <span className="grow" />
        <Button kind="text" href={href(id, 'activity')} icon="chevron_right" trailing>Activity</Button>
      </header>
      {!jobs || !events ? <Loading /> : !rows.length ? <Text size="small" secondary tagName="p">Builds, checks and reviews show up here.</Text> : (
        <ol className="feed">
          {rows.map((r) => (
            <li key={r.key}>
              <span className={`history-icon ${r.tone}`}><Icon name={r.icon} size={16} /></span>
              <span className="grow min0"><Text size="small" weight="bold" className="clamp">{r.title}</Text>{r.sub && <Text size="tiny" secondary tagName="p" className="clamp">{r.sub}</Text>}</span>
              <Text size="tiny" secondary className="num feed-when" title={when(r.at)}>{ago(r.at)}</Text>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function Overview({ p, state: s }: { p: ProjectSummary; state: ProjectState | undefined }) {
  const { job } = useApp();
  const running = job?.status === 'running';
  const [, setHidden] = useState(0);
  const { data: history } = useApi<QualityRow[]>(`/api/projects/${p.id}/quality/history`);
  if (!s) return <Loading />;
  const gates = s.quality?.gates ?? p.gates;
  return (
    <div className="stack">
      <ProjectHeading p={p} s={s} />
      <Facts p={p} s={s} />
      {setupOpen(p, s) ? <GetStarted p={p} s={s} onHide={() => { hideSetup(p.id); setHidden((n) => n + 1); }} /> : <NextCard p={p} s={s} />}
      {p.status !== 'not-set-up' && (
        <>
          <div className="glance">
            <Health p={p} gates={gates} history={history} />
            <Waiting p={p} s={s} />
            <Package s={s} />
          </div>
          <div className="home-cols">
            <Release p={p} s={s} />
            <Recent id={p.id} />
          </div>
        </>
      )}
      {aiBlocked(s.aiProblem) && (
        <Banner tone="warning" title="Claude isn't connected" action={<Button kind="outline" icon="ai" onClick={() => openAiSetup(p.id)}>Set up Claude</Button>}>
          The last check couldn't ask Claude, so the differences it would have judged are waiting for you.
        </Banner>
      )}
      {s.changeSet?.status === 'applying' && !running && <Banner tone="warning">An apply was cut off. Restart ds-sync to put the previous export back.</Banner>}
    </div>
  );
}
