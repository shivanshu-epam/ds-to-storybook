// The frame around every page:
// - a sidebar with only the two places that are not inside a project: Projects and Screens;
// - a top bar: where you are (Projects › project), the running job, and your menu (Settings, theme);
// - inside a project, its header (name, status, Run everything, more actions) and one row of tabs.
import { Avatar, Box, Heading, Loader, Text } from '@wix/design-system';
import type { ReactNode } from 'react';

import type { ProjectSummary } from './api.ts';
import { go, href, type ProjectTab, useRoute } from './router.ts';
import { runJob, STEPS } from './screens/run.tsx';
import { sourceOf } from './status.ts';
import { useApp } from './store.tsx';
import type { ThemeMode } from './theme/runtime.ts';
import { Button, folderName, Icon, type IconName, JOB_NAMES, Menu, type MenuItem, PROJECT_STATUS, SnackbarHost, Status, Tabs } from './ui.tsx';

export const LOGO = '/assets/brand/logo-64.png';

function NavItem({ to, label, icon, active }: { to: string; label: string; icon: IconName; active: boolean }) {
  return (
    <a className={`nav-item ${active ? 'active' : ''}`} href={to} aria-current={active ? 'page' : undefined} title={label}>
      <Icon name={icon} size={20} />
      <span className="nav-label">{label}</span>
    </a>
  );
}

function Sidebar() {
  const route = useRoute();
  const screens = route.screen === 'screens' || (route.screen === 'new' && route.query.get('from') === 'screen');
  return (
    <nav className="sidebar" aria-label="Main">
      <a className="brand" href="#/" aria-label="ds-sync: all projects">
        <img src={LOGO} alt="" width={30} height={30} />
        <span className="brand-name">ds-sync</span>
      </a>
      <NavItem to="#/" label="Projects" icon="folder" active={!screens && route.screen !== 'settings'} />
      <NavItem to="#/screens" label="Screens" icon="web" active={screens} />
    </nav>
  );
}

/** Two projects with the same name are told apart by their folder. */
export function useProjectLabel(): (p: ProjectSummary) => string {
  const { projects } = useApp();
  const names = new Map<string, number>();
  for (const p of projects ?? []) names.set(p.name, (names.get(p.name) ?? 0) + 1);
  return (p) => ((names.get(p.name) ?? 0) > 1 ? `${p.name} · ${folderName(p.dir)}` : p.name);
}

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
    { label: 'New project…', icon: 'add', href: '#/new' },
  ];
  return (
    <Menu placement="bottom-start" items={items} trigger={
      <button type="button" className="switcher" aria-haspopup="menu">
        <span className="ellipsis">{label(current)}</span><Icon name="expand_more" size={18} />
      </button>
    } />
  );
}

function JobIndicator() {
  const { job, jobProject, queued } = useApp();
  if (!job || job.status !== 'running') return null;
  const done = job.steps.filter((s) => s.status !== 'waiting' && s.status !== 'running').length;
  return (
    <a className="job-chip" href={jobProject ? href(jobProject, 'activity') : '#/'} title="Open the running job">
      <Loader size="tiny" />
      <span>{JOB_NAMES[job.name] ?? job.name} · step {Math.min(done + 1, job.steps.length)} of {job.steps.length}{queued ? ` · ${queued} queued` : ''}</span>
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
      { label: settings?.name || 'You', subtitle: role ?? 'On this computer', icon: 'person', href: '#/settings' },
      { label: '', divider: true },
      { label: 'Settings', icon: 'settings', href: '#/settings' },
      { label: 'Light theme', icon: theme === 'light' ? 'check' : 'light_mode', onClick: () => set('light') },
      { label: 'Dark theme', icon: theme === 'dark' ? 'check' : 'dark_mode', onClick: () => set('dark') },
      { label: 'Same as the system', icon: theme === 'system' ? 'check' : 'auto_mode', onClick: () => set('system') },
      { label: '', divider: true },
      { label: `ds-sync ${settings?.version ?? ''}`.trim(), icon: 'info', disabled: true },
    ]} />
  );
}

function TopBar() {
  const route = useRoute();
  const { projects, connected } = useApp();
  const current = route.project ? projects?.find((p) => p.id === route.project) : undefined;
  const here = route.screen === 'screens' ? 'Screens' : route.screen === 'settings' ? 'Settings' : route.screen === 'new' ? 'New project' : 'Projects';
  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Breadcrumb">
        {current ? (<><a className="crumb" href="#/">Projects</a><Icon name="chevron_right" size={16} className="crumb-sep" /><ProjectSwitcher current={current} /></>)
          : <Text size="small" weight="bold">{here}</Text>}
      </nav>
      <span className="grow" />
      {!connected && <Status tone="warning" icon="cloud_off">Reconnecting…</Status>}
      <JobIndicator />
      <YouMenu />
    </header>
  );
}

const TAB_LABELS: Record<ProjectTab, string> = {
  overview: 'Overview', changes: 'Changes', components: 'Components', quality: 'Quality', activity: 'Activity', integrations: 'Integrations', settings: 'Settings',
};

/** A project's header and its tabs; the tab's content below. */
export function ProjectFrame({ p, tab, storybook, children }: { p: ProjectSummary; tab: ProjectTab; storybook?: string | null; children: ReactNode }) {
  const { job, toast } = useApp();
  const label = useProjectLabel();
  const running = job?.status === 'running';
  const st = PROJECT_STATUS[p.status];
  const src = sourceOf(p);
  const setUp = p.status !== 'not-set-up';
  const more: MenuItem[] = [
    ...STEPS.map((s): MenuItem => ({ label: s.label, subtitle: s.help, icon: s.icon, disabled: running, onClick: () => void runJob(p.id, s.job, {}, toast) })),
    { label: '', divider: true },
    ...(storybook ? [{ label: 'Open Storybook', icon: 'open_in_new', href: storybook } as MenuItem] : []),
    ...(!p.website && !p.screen ? [{ label: 'Upload a newer export', icon: 'upload', href: `${href(p.id, 'changes')}?upload=1` } as MenuItem] : []),
    { label: 'Project settings', icon: 'settings', href: href(p.id, 'settings') },
  ];
  return (
    <div className="project">
      <div className="project-head">
        <div className="grow min0">
          <Box gap="SP2" verticalAlign="middle">
            <Heading size="large" as="h1">{label(p)}</Heading>
            <Status tone={p.pending ? 'warning' : st.tone} icon={st.icon}>{p.pending ? `${p.pending} to review` : st.label}</Status>
          </Box>
          <div className="project-sub">
            <Icon name="folder" size={14} /><span className="sub-path" title={p.dir}>{p.dir.replace(/^\/Users\/[^/]+/, '~')}</span>
            {setUp && <><span className="dot-sep">·</span><Icon name={src.icon} size={14} /><span className="sub-source">{p.fileName ?? src.label}</span></>}
          </div>
        </div>
        <div className="row project-actions">
          {setUp && <Menu items={more} trigger={<button type="button" className="more-button" aria-label="More actions"><Icon name="more_horiz" size={20} /><span>More</span></button>} />}
          {setUp
            ? <Button icon="play" size="medium" onClick={() => void runJob(p.id, 'check', {}, toast)} disabled={running} title={running ? 'A job is running: this one can start when it ends.' : 'Generate, check every layer against the source and fix what differs, story tests, visual check, quality.'}>Run everything</Button>
            : <Button icon="link" size="medium" href={href(p.id, 'settings')}>Connect a source</Button>}
        </div>
      </div>
      <div className="project-tabs">
        <Tabs active={tab} onChange={(t) => go(href(p.id, t as ProjectTab))}
          tabs={(Object.keys(TAB_LABELS) as ProjectTab[]).map((t) => ({ id: t, label: TAB_LABELS[t], badge: t === 'changes' ? p.pending : undefined }))} />
      </div>
      <div className="project-body">{children}</div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="layout">
      <Sidebar />
      <div className="main">
        <TopBar />
        <main className="content" id="content">{children}</main>
      </div>
      <SnackbarHost />
    </div>
  );
}
