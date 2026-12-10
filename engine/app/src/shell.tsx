// The frame around every screen: an M3 navigation rail (destinations of the current project), a top app bar (project
// switcher, the running job, theme), and the snackbar. Material Web has no rail or app bar, so they are built from the
// M3 specs with the same tokens.
import { type ReactNode, useState } from 'react';
import { RunEverything, StepMenu } from './screens/run.tsx';

import { href, useRoute } from './router.ts';
import { useApp } from './store.tsx';
import { Icon, type IconName, IconButton, JOB_NAMES, on, PROJECT_STATUS, SnackbarHost } from './ui.tsx';

const DESTINATIONS: { screen: string; label: string; icon: IconName }[] = [
  { screen: 'overview', label: 'Overview', icon: 'overview' },
  { screen: 'changes', label: 'Changes', icon: 'changes' },
  { screen: 'components', label: 'Components', icon: 'components' },
  { screen: 'sync', label: 'Sync', icon: 'sync' },
  { screen: 'quality', label: 'Quality', icon: 'quality' },
  { screen: 'drupal', label: 'Drupal', icon: 'drupal' },
  { screen: 'ai', label: 'AI', icon: 'ai' },
];

function RailItem({ to, label, icon, active, badge }: { to: string; label: string; icon: IconName; active: boolean; badge?: number }) {
  return (
    <a className={`rail-item ${active ? 'active' : ''}`} href={to} aria-current={active ? 'page' : undefined}>
      <span className="rail-indicator">
        <md-ripple />
        <Icon name={icon} />
        {badge ? <span className="badge" aria-label={`${badge} waiting`}>{badge > 99 ? '99+' : badge}</span> : null}
      </span>
      <span className="rail-label">{label}</span>
      <md-focus-ring style={{ '--md-focus-ring-shape': '16px' } as React.CSSProperties} />
    </a>
  );
}

function Rail() {
  const route = useRoute();
  const { projects, home } = useApp();
  const id = route.project ?? home ?? undefined;
  const p = projects?.find((x) => x.id === id);
  return (
    <nav className="rail" aria-label="Main">
      <a className="rail-brand" href="#/" aria-label="ds-sync: all projects">
        <span className="brand-mark" aria-hidden="true">ds</span>
      </a>
      <RailItem to="#/" label="Projects" icon="home" active={route.screen === 'dashboard'} />
      <RailItem to="#/screens" label="Screens" icon="web" active={route.screen === 'screens'} />
      <div className="rail-divider" role="presentation" />
      {id && DESTINATIONS.map((d) => (
        <RailItem key={d.screen} to={href(id, d.screen)} label={d.label} icon={d.icon} active={route.project === id && (route.screen === d.screen || (d.screen === 'overview' && route.screen === 'setup'))} badge={d.screen === 'changes' ? p?.pending : undefined} />
      ))}
      <span className="grow" />
      {id && <RailItem to={href(id, 'jobs')} label="Jobs" icon="jobs" active={route.screen === 'jobs'} />}
      <RailItem to="#/settings" label="Settings" icon="settings" active={route.screen === 'settings'} />
    </nav>
  );
}

function ProjectSwitcher() {
  const route = useRoute();
  const { projects, home } = useApp();
  const [open, setOpen] = useState(false);
  const id = route.project ?? (route.screen === 'dashboard' || route.screen === 'settings' || route.screen === 'screens' ? undefined : home ?? undefined);
  const current = projects?.find((p) => p.id === id);
  if (!projects?.length) return null;
  return (
    <span className="switcher">
      <button id="project-switcher" type="button" className="switcher-button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <md-ripple />
        <Icon name="folder" size={20} />
        <span className="switcher-name">{current ? current.name : 'Choose a project'}</span>
        <Icon name="expand_more" size={20} />
      </button>
      <md-menu anchor="project-switcher" open={open} positioning="popover" ref={on('closed', () => setOpen(false))}>
        {projects.map((p) => (
          <md-menu-item key={p.id} href={href(p.id, route.project && route.screen !== 'setup' ? route.screen : 'overview')} selected={p.id === id || undefined}>
            <div slot="headline">{p.name}</div>
            <div slot="supporting-text">{PROJECT_STATUS[p.status].label}{p.pending ? ` · ${p.pending} waiting` : ''}</div>
          </md-menu-item>
        ))}
        <md-divider role="separator" />
        <md-menu-item href="#/?add=1"><div slot="headline">Add a project…</div></md-menu-item>
      </md-menu>
    </span>
  );
}

function JobIndicator() {
  const { job, jobProject, queued } = useApp();
  if (!job || job.status !== 'running') return null;
  const done = job.steps.filter((s) => s.status !== 'waiting' && s.status !== 'running').length;
  return (
    <a className="job-chip" href={jobProject ? href(jobProject, 'jobs') : '#/'} title="Open the running job">
      <md-circular-progress indeterminate aria-label="A job is running" style={{ '--md-circular-progress-size': '24px' } as React.CSSProperties} />
      <span>{JOB_NAMES[job.name] ?? job.name} · step {Math.min(done + 1, job.steps.length)} of {job.steps.length}{queued ? ` · ${queued} queued` : ''}</span>
    </a>
  );
}

/** Run everything, always at hand on a project's pages (not while a job runs: the job chip shows it then). */
function TopRun() {
  const route = useRoute();
  const { projects, home, job } = useApp();
  const id = route.project ?? (route.screen === 'dashboard' || route.screen === 'settings' || route.screen === 'screens' ? undefined : home ?? undefined);
  const p = projects?.find((x) => x.id === id);
  if (!p || p.status === 'not-set-up') return null;
  const running = job?.status === 'running';
  return (
    <span className="top-run">
      <StepMenu id={p.id} disabled={running} />
      {!running && <RunEverything id={p.id} />}
    </span>
  );
}

function TopBar() {
  const route = useRoute();
  const { settings, saveSettings, connected } = useApp();
  const dark = document.documentElement.classList.contains('dark');
  // The page names itself (its own heading); the bar says where you are: all projects, or which project.
  return (
    <header className="topbar">
      {route.project ? (
        <nav className="row" aria-label="Breadcrumb">
          <a className="crumb" href="#/">Projects</a><Icon name="chevron_right" size={18} className="crumb-sep" />
          <ProjectSwitcher />
        </nav>
      ) : <span className="title-medium">ds-sync</span>}
      <span className="grow" />
      {!connected && <span className="status warning"><Icon name="cloud_off" size={16} /><span>Reconnecting…</span></span>}
      <JobIndicator />
      <TopRun />
      <IconButton icon={dark ? 'light_mode' : 'dark_mode'} label={dark ? 'Use the light theme' : 'Use the dark theme'} onClick={() => void saveSettings({ theme: dark ? 'light' : 'dark' })} />
      {settings && <span className="avatar" title={`You on this computer: ${settings.name}${settings.role ? ` (${settings.roles?.find((r) => r.id === settings.role)?.label ?? settings.role})` : ''}`} aria-label={`You: ${settings.name}`}>{(settings.name || '?').slice(0, 1).toUpperCase()}</span>}
    </header>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="layout">
      <Rail />
      <div className="main">
        <TopBar />
        <main className="content" id="content">{children}</main>
      </div>
      <SnackbarHost />
    </div>
  );
}
