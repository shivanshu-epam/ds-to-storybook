// The frame, laid out like Wix's dashboard:
// - a top bar across the page: the logo, the project you are in (a switcher, like Wix's site switcher), the running
//   job, and your menu (Settings, theme);
// - outside a project (Projects, New project, Settings): the page alone, centred, no sidebar;
// - inside a project: a sidebar with its pages (it folds to icons), then the page. Each page has one heading; Home has
//   the project's name, state and one main action (Storybook is that action, or in ⋯ when something else comes first).
import { Avatar, Heading, Loader } from '@wix/design-system';
import { type ReactNode, useState } from 'react';

import type { ProjectState, ProjectSummary } from './api.ts';
import { href, type ProjectTab, useRoute } from './router.ts';
import { AiSetupHost } from './screens/ai-setup.tsx';
import { confirmRebuild, refreshAction, RUN_ALL_HELP, RunConfirmHost, runJob, STEPS } from './screens/run.tsx';
import { layerMatch, sourceOf } from './status.ts';
import { useApp } from './store.tsx';
import type { ThemeMode } from './theme/runtime.ts';
import { Banner, Button, folderName, Icon, IconButton, type IconName, JOB_NAMES, Menu, type MenuItem, PageHeader, PROJECT_STATUS, SnackbarHost, Status } from './ui.tsx';

export const LOGO = '/assets/brand/logo-64.png';

/** Two projects with the same name are told apart by their folder. */
export function useProjectLabel(): (p: ProjectSummary) => string {
  const { projects } = useApp();
  const names = new Map<string, number>();
  for (const p of projects ?? []) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  return (p) => ((names.get(p.name) ?? 0) > 1 ? `${p.name} · ${folderName(p.dir)}` : p.name);
}

// ---- the top bar ----------------------------------------------------------------------------------------------------

function ProjectSwitcher({ current }: { current: ProjectSummary }) {
  const route = useRoute();
  const { projects } = useApp();
  const label = useProjectLabel();
  const items: MenuItem[] = [
    ...(projects ?? []).map((p): MenuItem => ({
      label: label(p), subtitle: p.pending ? `${p.pending} to review` : PROJECT_STATUS[p.status].label,
      icon: p.id === current.id ? 'check' : sourceOf(p).icon, href: href(p.id, route.tab ?? 'overview'),
    })),
    { label: '', divider: true },
    { label: 'All projects', icon: 'grid_view', href: '#/' },
  ];
  return (
    <Menu placement="bottom-start" items={items} trigger={
      <button type="button" className="switcher" aria-haspopup="menu" aria-label={`Project: ${label(current)}. Switch project`}>
        <span className="ellipsis">{label(current)}</span><Icon name="expand_more" size={18} />
      </button>
    } />
  );
}

function JobIndicator() {
  const { job, jobProject, queued, projects } = useApp();
  if (!job || job.status !== 'running') return null;
  const done = job.steps.filter((s) => s.status !== 'waiting' && s.status !== 'running').length;
  const name = projects?.find((p) => p.id === jobProject)?.name;
  return (
    <a className="job-chip" href={jobProject ? href(jobProject, 'activity') : '#/'} title="Open the running job">
      <Loader size="tiny" />
      <span className="ellipsis">{JOB_NAMES[job.name] ?? job.name}{name ? ` · ${name}` : ''} · step {Math.min(done + 1, job.steps.length)} of {job.steps.length}{queued ? ` · ${queued} queued` : ''}</span>
    </a>
  );
}

function YouMenu() {
  const { settings, saveSettings } = useApp();
  const theme = settings?.theme ?? 'system';
  const set = (t: ThemeMode) => void saveSettings({ theme: t });
  const role = settings?.role ? settings.roles?.find((r) => r.id === settings.role)?.label ?? settings.role : undefined;
  return (
    <Menu trigger={<button type="button" className="you" aria-label="Your menu: settings and theme"><Avatar size="size30" name={settings?.name || 'You'} /></button>} items={[
      { label: settings?.name || 'You', subtitle: role ?? 'On this computer', icon: 'person', href: '#/settings/profile' },
      { label: '', divider: true },
      { label: 'Settings', icon: 'settings', href: '#/settings/profile' },
      { label: 'AI & spending', icon: 'ai', href: '#/settings/ai' },
      { label: '', divider: true },
      { label: 'Light theme', icon: theme === 'light' ? 'check' : 'light_mode', onClick: () => set('light') },
      { label: 'Dark theme', icon: theme === 'dark' ? 'check' : 'dark_mode', onClick: () => set('dark') },
      { label: 'Same as the system', icon: theme === 'system' ? 'check' : 'auto_mode', onClick: () => set('system') },
    ]} />
  );
}

function TopBar() {
  const route = useRoute();
  const { projects, connected } = useApp();
  const current = route.project ? projects?.find((p) => p.id === route.project) : undefined;
  return (
    <header className="topbar">
      <a className="brand" href="#/" aria-label="ds-sync: all projects">
        <img src={LOGO} alt="" width={28} height={28} />
        <span className="brand-name">ds-sync</span>
      </a>
      <nav className="top-nav" aria-label="Main">
        {current ? <ProjectSwitcher current={current} /> : <a className={`top-link${route.screen === 'dashboard' ? ' on' : ''}`} href="#/" aria-current={route.screen === 'dashboard' ? 'page' : undefined}>All projects</a>}
      </nav>
      <span className="grow" />
      {!connected && <Status tone="warning" icon="cloud_off">Reconnecting…</Status>}
      <JobIndicator />
      <YouMenu />
    </header>
  );
}

// ---- a project's state, score and actions ---------------------------------------------------------------------------

/** A project's state, the same badge everywhere: building, to review, run failed, not set up, up to date. */
export function ProjectBadge({ p, size }: { p: ProjectSummary; size?: 'tiny' | 'small' }) {
  const { job, jobProject } = useApp();
  if (job?.status === 'running' && jobProject === p.id) return <Status tone="info" icon="hourglass" size={size}>Building…</Status>;
  if (p.pending) return <Status tone="warning" icon="pending" size={size}>{p.pending.toLocaleString()} to review</Status>;
  const st = PROJECT_STATUS[p.status];
  return <Status tone={st.tone} icon={st.icon} size={size}>{st.label}</Status>;
}

/** How close the code is to the design, beside the state (never as the state). */
export function MatchScore({ p }: { p: ProjectSummary }) {
  const m = layerMatch(p);
  if (m === null) return null;
  return <a className="match-score" href={href(p.id, 'quality')} title="Share of layers whose size, spacing, colour and type equal the design's. Quality shows what differs.">{m}% match the design</a>;
}

/** The project's one main action, which follows where it stands. */
interface Primary { kind: 'progress' | 'failed' | 'review' | 'apply' | 'build' | 'storybook'; label: string; icon: IconName; href?: string; target?: string; run?: () => void; title?: string }
function primaryOf(p: ProjectSummary, s: ProjectState | undefined, ctx: { running: boolean; mine: boolean; toast: (t: string) => void }): Primary | null {
  if (p.status === 'not-set-up') return null;
  if (ctx.running && ctx.mine) return { kind: 'progress', label: 'View progress', icon: 'hourglass', href: href(p.id, 'activity') };
  if (p.failedJob) return { kind: 'failed', label: 'See what failed', icon: 'error', href: href(p.id, 'activity') };
  if (p.pending) return { kind: 'review', label: `Review ${p.pending.toLocaleString()} change${p.pending === 1 ? '' : 's'}`, icon: 'pending', href: href(p.id, 'changes', p.changeSet?.id) };
  if (p.changeSet?.status === 'open' && p.changeSet.approved) return { kind: 'apply', label: 'Apply approved changes', icon: 'rocket', href: href(p.id, 'changes', p.changeSet.id) };
  if (!p.components) return { kind: 'build', label: 'Build the Storybook', icon: 'play', run: () => confirmRebuild(p.id, p.name) };
  return storybookAction(p, s, ctx);
}
function storybookAction(p: ProjectSummary, s: ProjectState | undefined, ctx: { running: boolean; toast: (t: string) => void }): Primary {
  if (s?.storybook) return { kind: 'storybook', label: 'Open Storybook', icon: 'open_in_new', href: s.storybook, target: '_blank' };
  return { kind: 'storybook', label: 'Start Storybook', icon: 'play', run: () => void runJob(p.id, 'storybook', {}, ctx.toast),
    title: ctx.running ? 'A job is running: start Storybook when it ends.' : 'Starts Storybook in a few seconds; then this opens it.' };
}

export function PrimaryAction({ p, s }: { p: ProjectSummary; s?: ProjectState }) {
  const { job, jobProject, toast } = useApp();
  const running = job?.status === 'running';
  const a = primaryOf(p, s, { running, mine: jobProject === p.id, toast });
  if (!a) return null;
  const outline = a.kind === 'progress';
  return <Button kind={outline ? 'outline' : 'dark'} size="medium" icon={a.icon} href={a.href} target={a.target} onClick={a.run} title={a.title}
    disabled={!!a.run && running}>{a.label}</Button>;
}

/** The project's other actions, behind ⋯ (like Wix's page menu): the source's latest, Storybook when it is not the
 *  main button, the long and the single runs, and the project's settings. */
export function MoreMenu({ p, s }: { p: ProjectSummary; s?: ProjectState }) {
  const { job, jobProject, toast } = useApp();
  const running = job?.status === 'running';
  const main = primaryOf(p, s, { running, mine: jobProject === p.id, toast });
  const sb = p.components > 0 && main?.kind !== 'storybook' ? storybookAction(p, s, { running, toast }) : null;
  const refresh = refreshAction(p, s);
  const more: MenuItem[] = [
    ...(sb ? [{ label: sb.label, icon: sb.icon, href: sb.href, onClick: sb.run, disabled: !!sb.run && running } as MenuItem] : []),
    ...(refresh ? [{ label: refresh.label, icon: refresh.icon, href: refresh.href, onClick: refresh.run, disabled: !!refresh.run && running } as MenuItem] : []),
    ...(sb || refresh ? [{ label: '', divider: true } as MenuItem] : []),
    ...(p.components > 0 ? [{ label: 'Rebuild & check', subtitle: RUN_ALL_HELP.split(',')[0], icon: 'play', disabled: running, onClick: () => confirmRebuild(p.id, p.name) } as MenuItem] : []),
    ...STEPS.map((x): MenuItem => ({ label: x.label, subtitle: x.help, icon: x.icon, disabled: running || !p.components, onClick: () => void runJob(p.id, x.job, {}, toast) })),
    { label: '', divider: true },
    { label: 'Project settings', icon: 'settings', href: href(p.id, 'settings') },
  ];
  return <Menu items={more} trigger={<span className="more-trigger"><IconButton icon="more_horiz" label="More actions" size="medium" priority="secondary" /></span>} />;
}

// ---- inside a project: the sidebar -------------------------------------------------------------------------------------

const PAGES: { id: ProjectTab; label: string; icon: IconName; sub?: string }[] = [
  { id: 'overview', label: 'Home', icon: 'home' },
  { id: 'changes', label: 'Changes', icon: 'changes', sub: 'What changed in the design, and what reaches the code. Nothing changes until you approve and apply.' },
  { id: 'components', label: 'Components', icon: 'components', sub: 'Every component in the Storybook, with its variants, props and what Claude suggests for it.' },
  { id: 'quality', label: 'Quality', icon: 'quality' },
  { id: 'activity', label: 'Activity', icon: 'history', sub: 'What ran, what happened, and what is running now.' },
  { id: 'integrations', label: 'Integrations', icon: 'extension', sub: 'Connect this design system to the tools around it. Each goal shows where you are and the next step.' },
];
const SETTINGS_PAGE = { id: 'settings' as ProjectTab, label: 'Settings', icon: 'settings' as IconName, sub: 'Where the components come from, the Figma plugin, keys and this project.' };

function SideItem({ to, label, icon, active, badge }: { to: string; label: string; icon: IconName; active: boolean; badge?: number }) {
  return (
    <a className={`side-item${active ? ' active' : ''}`} href={to} aria-current={active ? 'page' : undefined} title={label}>
      <Icon name={icon} size={20} />
      <span className="side-label">{label}</span>
      {badge ? <span className="side-badge" aria-label={`${badge} to review`}>{badge > 999 ? '999+' : badge}</span> : null}
    </a>
  );
}

const FOLD = 'ds-sync.sidebar';
/** Whether the sidebar is folded to its icons (remembered on this computer). */
function useFolded(): [boolean, () => void] {
  const [folded, setFolded] = useState(() => localStorage.getItem(FOLD) === 'folded');
  return [folded, () => setFolded((f) => { localStorage.setItem(FOLD, f ? 'open' : 'folded'); return !f; })];
}

function ProjectSidebar({ p, tab, folded, onFold }: { p: ProjectSummary; tab: ProjectTab; folded: boolean; onFold: () => void }) {
  return (
    <nav className="side" aria-label="Project">
      <div className="side-list">
        {PAGES.map((x) => <SideItem key={x.id} to={href(p.id, x.id)} label={x.label} icon={x.icon} active={tab === x.id} badge={x.id === 'changes' ? p.pending : undefined} />)}
        <span className="side-divider" role="separator" />
        <SideItem to={href(p.id, 'settings')} label={SETTINGS_PAGE.label} icon={SETTINGS_PAGE.icon} active={tab === 'settings'} />
      </div>
      <span className="grow" />
      <div className="side-foot">
        <button type="button" className="side-item side-fold" onClick={onFold} aria-expanded={!folded} title={folded ? 'Expand the menu' : 'Collapse the menu'}>
          <Icon name={folded ? 'left_panel_open' : 'left_panel_close'} size={20} /><span className="side-label">{folded ? 'Expand' : 'Collapse'}</span>
        </button>
      </div>
    </nav>
  );
}

/** A project's frame: its sidebar, then the page (with its heading, except Home and Quality, which have their own). */
export function ProjectFrame({ p, tab, detail, children }: { p: ProjectSummary; tab: ProjectTab; s?: ProjectState; detail?: string; children: ReactNode }) {
  const page = tab === 'settings' ? SETTINGS_PAGE : PAGES.find((x) => x.id === tab)!;
  const [folded, fold] = useFolded();
  // Home and Quality have their own heading; so do a change set and a component (with a link back to their list).
  const own = tab === 'overview' || tab === 'quality' || (!!detail && (tab === 'changes' || tab === 'components'));
  return (
    <div className={`project-layout${folded ? ' folded' : ''}`}>
      <ProjectSidebar p={p} tab={tab} folded={folded} onFold={fold} />
      <main className="content" id="content">
        <div className="page">
          {!own && <PageHeader title={page.label} subtitle={page.sub} />}
          {children}
        </div>
      </main>
    </div>
  );
}

/** Home's heading: the project's name, its state, ⋯ and its one main action. */
export function ProjectHeading({ p, s }: { p: ProjectSummary; s?: ProjectState }) {
  const label = useProjectLabel();
  return (
    <header className="page-head">
      <div className="grow min0 row wrap">
        <Heading size="extraLarge" as="h1">{label(p)}</Heading>
        <ProjectBadge p={p} />
      </div>
      <div className="row page-actions">
        {p.status !== 'not-set-up' && <MoreMenu p={p} s={s} />}
        <PrimaryAction p={p} s={s} />
      </div>
    </header>
  );
}

/** The app was rebuilt while ds-sync kept running: its pages are new, the server is not, so some pages break. The server
 * says which build it started with (older servers say nothing); this page's own build is its main script's name. */
function RestartNotice() {
  const { settings } = useApp();
  const own = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/index-"]')?.src.split('/').pop();
  if (!settings || !own || settings.app === own) return null;
  return (
    <div className="restart-notice">
      <Banner tone="warning" title="ds-sync was updated while it was running">
        Restart it so every page works: press Ctrl-C where it runs, start it again, and open the new link it prints.
      </Banner>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const route = useRoute();
  return (
    <div className="app">
      <TopBar />
      <RestartNotice />
      {route.screen === 'project' ? children : <main className="content" id="content">{children}</main>}
      <SnackbarHost />
      <RunConfirmHost />
      <AiSetupHost />
    </div>
  );
}
