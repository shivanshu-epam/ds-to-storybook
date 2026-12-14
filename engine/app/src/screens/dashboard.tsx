// Projects, laid out like Wix's Sites page: New project, recent activity in a side panel, and the projects as cards with
// a picture (or as a list), searchable and filtered by what needs you or by source. With no projects yet: Welcome.
import { Heading, Table, Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { api, coverUrl, post, type EventRow, type ProjectSummary } from '../api.ts';
import { go, href } from '../router.ts';
import { ProjectBadge, useProjectLabel } from '../shell.tsx';
import { layerMatch, sourceOf } from '../status.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Dialog, Empty, Icon, IconButton, type IconName, JOB_NAMES, JOB_STATUS, Loading, Menu, type MenuItem, PageHeader, Segmented, Select, TextField, type Tone } from '../ui.tsx';
import { SourceCards } from './new-project.tsx';

/** What each kind of event looks like in the feed. */
function look(type: string, message: string): { icon: IconName; tone: Tone } {
  if (type === 'changeset.created') return { icon: /plugin/.test(message) ? 'plugin' : 'upload', tone: 'info' };
  if (type === 'changeset.analysed') return { icon: 'changes', tone: 'warning' };
  if (type === 'item.approved') return { icon: 'check', tone: 'success' };
  if (type === 'item.rejected') return { icon: 'block', tone: 'error' };
  if (type === 'changeset.applied') return { icon: 'rocket', tone: 'success' };
  if (type === 'changeset.apply-failed') return { icon: 'error', tone: 'error' };
  if (type.startsWith('plugin.')) return { icon: 'plugin', tone: 'primary' };
  if (type === 'changeset.discarded') return { icon: 'delete', tone: 'neutral' };
  return { icon: 'history', tone: 'neutral' };
}
const day = (t: number) => {
  const d = new Date(t); const today = new Date(); const y = new Date(Date.now() - 86400e3);
  return d.toDateString() === today.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

export function Feed({ events, max = 14, showProject = true }: { events: EventRow[]; max?: number; showProject?: boolean }) {
  if (!events.length) return <Text size="small" secondary>Nothing yet.</Text>;
  let last = '';
  return (
    <ol className="history">
      {events.slice(0, max).flatMap((e) => {
        const l = look(e.type, e.message);
        const d = day(e.at);
        const head = d !== last ? [<li key={`d${e.id}`} className="history-day"><Text size="tiny" weight="bold" secondary>{d}</Text></li>] : [];
        last = d;
        return [...head, (
          <li key={e.id} className="history-row">
            <span className={`history-icon ${l.tone}`}><Icon name={l.icon} size={18} /></span>
            <div className="grow min0">
              <Text size="small" tagName="p" className="clamp">{e.message}</Text>
              <Text size="tiny" secondary tagName="p">{e.actor}{showProject && e.project ? ` · ${e.project}` : ''} · {ago(e.at)}</Text>
            </div>
          </li>
        )];
      })}
    </ol>
  );
}

/** Recent activity across projects, in a side panel. */
function ActivityDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useApi<EventRow[]>(open ? '/api/activity' : null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open, onClose]);
  return (
    <>
      <div className={`scrim${open ? ' open' : ''}`} onClick={onClose} aria-hidden="true" />
      <aside className={`drawer${open ? ' open' : ''}`} role="dialog" aria-modal="true" aria-label="Recent activity" hidden={!open}>
        <header className="drawer-head">
          <Heading size="medium" as="h2">Recent activity</Heading>
          <span className="grow" />
          <button type="button" className="icon-plain" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>
        <div className="drawer-body">{data ? <Feed events={data} max={100} /> : <Loading />}</div>
      </aside>
    </>
  );
}

/** Once, until done or dismissed: open the app with a double-click next time. */
function LauncherHint() {
  const { toast } = useApp();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (localStorage.getItem('ds-sync.launcherHint') === 'no') return;
    void api<{ exists: boolean }>('/api/launcher').then((l) => setShow(!l.exists)).catch(() => {});
  }, []);
  if (!show) return null;
  const create = async () => { try { await post('/api/launcher'); toast('Saved on your Desktop. Double-click it next time to open ds-sync.'); setShow(false); } catch (e) { toast((e as Error).message); } };
  const later = () => { localStorage.setItem('ds-sync.launcherHint', 'no'); setShow(false); };
  return (
    <Banner tone="info" title="Next time, open ds-sync with a double-click" action={<><Button kind="text" onClick={later}>Not now</Button><Button kind="tonal" icon="desktop" onClick={() => void create()}>Create on Desktop</Button></>}>
      A file on your Desktop starts this app, no terminal needed.
    </Banner>
  );
}

/** A project's picture: the one chosen for it, else a render from its design; while it has neither, its source's icon. */
export function Cover({ p, className }: { p: ProjectSummary; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl(p.id);
  useEffect(() => setFailed(false), [src]);
  const icon = sourceOf(p).icon;
  return (
    <span className={`cover ${p.website ? 'website' : p.screen ? 'screen' : 'figma'} ${className ?? ''}`}>
      {!failed && p.status !== 'not-set-up' ? <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} /> : <Icon name={icon} size={36} />}
    </span>
  );
}

/** The first page of a new install: what ds-sync does, and the three ways to start. */
export function Welcome() {
  return (
    <div className="page">
      <PageHeader title="Projects" subtitle="Each project is a Storybook kept in step with its design." />
      <section className="hero">
        <img src="/assets/brand/logo-192.png" alt="" width={72} height={72} />
        <Heading size="large" as="h2">Turn your design into a tested Storybook</Heading>
        <Text tagName="p" className="hero-sub">
          ds-sync generates React or Web Components and their stories from your design, checks every layer against it, fixes what differs, and keeps them in sync when the design changes.
        </Text>
        <Text weight="bold" tagName="p">What do you have?</Text>
        <SourceCards onPick={(s) => go(`#/new?from=${s}`)} />
        <Text size="small" secondary tagName="p">Already have a ds-sync folder? <a href="#/new?from=folder">Add it</a>.</Text>
      </section>
    </div>
  );
}

type Row = ProjectSummary & { label: string };
type View = 'grid' | 'list';
type Filter = 'all' | 'needs' | 'figma' | 'screen' | 'website';

/** A project's ⋯: open it or one of its pages, or delete it from ds-sync. */
function ProjectMenu({ p, onDelete }: { p: Row; onDelete: (p: Row) => void }) {
  const items: MenuItem[] = [
    { label: 'Open', icon: 'home', href: href(p.id) },
    ...(p.pending ? [{ label: `Review ${p.pending} change${p.pending === 1 ? '' : 's'}`, icon: 'pending', href: href(p.id, 'changes', p.changeSet?.id) } as MenuItem] : []),
    { label: 'Quality', icon: 'quality', href: href(p.id, 'quality') },
    { label: 'Activity', icon: 'history', href: href(p.id, 'activity') },
    { label: 'Settings', icon: 'settings', href: href(p.id, 'settings') },
    { label: '', divider: true },
    { label: 'Delete…', icon: 'delete', danger: true, onClick: () => onDelete(p) },
  ];
  // A click here (the menu's included: React passes its events up through the portal) never opens the row.
  return (
    <span className="more-wrap" onClick={(e) => e.stopPropagation()}>
      <Menu items={items} trigger={<span className="more-trigger"><IconButton icon="more_horiz" label={`More for ${p.label}`} priority="secondary" /></span>} />
    </span>
  );
}

/** Delete, confirmed: the project leaves ds-sync with its history; its folder stays on the disk. */
function DeleteProject({ p, onClose }: { p: Row | null; onClose: () => void }) {
  const { toast, refresh, job, jobProject } = useApp();
  const busy = !!p && job?.status === 'running' && jobProject === p.id;
  const remove = async () => {
    if (!p) return;
    try { await post(`/api/projects/${p.id}/remove`); toast(`Deleted ${p.label} from ds-sync. Its folder is still on your disk.`); refresh(); onClose(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <Dialog open={!!p} onClose={onClose} headline={`Delete ${p?.label ?? ''}?`} primary={{ label: 'Delete', danger: true, onClick: () => void remove(), disabled: busy }}>
      <Text tagName="p">It leaves your projects, with its history of changes and runs.</Text>
      <Text tagName="p">Its folder stays on your disk, untouched: <code className="break">{p?.dir}</code>. To bring it back: New project → A folder already set up.</Text>
      {busy && <Banner tone="warning">A job is running for this project. Stop it, or delete when it ends.</Banner>}
    </Dialog>
  );
}

function ProjectCard({ p, to, onDelete }: { p: Row; to: string; onDelete: (p: Row) => void }) {
  const m = layerMatch(p);
  return (
    <li className="pcard">
      <a className="pcard-link" href={to} aria-label={`${p.label}: open`}><Cover p={p} /></a>
      <div className="pcard-body">
        <div className="min0 grow">
          <a className="pcard-name" href={to}><Text weight="bold" ellipsis>{p.label}</Text></a>
          <span className="pcard-meta">
            <ProjectBadge p={p} size="tiny" />
            {m !== null && <Text size="tiny" secondary>{m}% match</Text>}
          </span>
        </div>
        <ProjectMenu p={p} onDelete={onDelete} />
      </div>
    </li>
  );
}

export function Dashboard() {
  const { projects, job, jobProject } = useApp();
  const label = useProjectLabel();
  const [activity, setActivity] = useState(false);
  const [view, setView] = useState<View>(() => (localStorage.getItem('ds-sync.projects.view') === 'list' ? 'list' : 'grid'));
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [deleting, setDeleting] = useState<Row | null>(null);
  if (!projects) return <Loading />;
  if (projects.length === 0) return <Welcome />;
  const pickView = (v: View) => { setView(v); localStorage.setItem('ds-sync.projects.view', v); };
  // What needs you first: building, to review, failed, not built; then the rest by name.
  const rank = (p: ProjectSummary) => (job?.status === 'running' && jobProject === p.id ? 0 : p.pending ? 1 : p.failedJob || p.status === 'failing' ? 2 : p.status === 'not-set-up' || !p.components ? 3 : 4);
  const all: Row[] = projects.map((p) => ({ ...p, label: label(p) })).sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  const rows = all.filter((p) => (filter === 'all' || (filter === 'needs' ? rank(p) < 4 : filter === 'website' ? p.website : filter === 'screen' ? p.screen && !p.website : !p.website && !p.screen))
    && (!q.trim() || `${p.label} ${p.fileName ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const to = (p: ProjectSummary) => (p.pending ? href(p.id, 'changes', p.changeSet?.id) : href(p.id));
  const columns = [
    {
      title: 'Project', width: '40%', render: (p: Row) => (
        <span className="project-cell">
          <Cover p={p} className="small" />
          <span className="min0">
            <a className="row-link" href={to(p)} onClick={(e) => e.stopPropagation()}><Text weight="bold" ellipsis>{p.label}</Text></a>
            <Text size="small" secondary ellipsis title={p.dir}>{sourceOf(p).label}{p.fileName ? ` · ${p.fileName}` : ''}</Text>
          </span>
        </span>
      ),
    },
    { title: 'State', width: '16%', render: (p: Row) => <ProjectBadge p={p} /> },
    {
      title: 'Matches design', width: '14%', render: (p: Row) => {
        const m = layerMatch(p);
        return m === null ? <Text size="small" secondary>Not checked</Text> : <Text size="small" weight="bold">{m}%</Text>;
      },
    },
    { title: 'Components', width: '12%', render: (p: Row) => <Text size="small">{p.components ? p.components.toLocaleString() : '—'}</Text> },
    {
      title: 'Last run', width: '14%', render: (p: Row) => {
        if (!p.lastJob) return <Text size="small" secondary>{p.components ? 'Outside the app' : 'Never'}</Text>;
        const st = JOB_STATUS(p.lastJob.status);
        return (
          <span className="min0">
            <Text size="small" ellipsis>{JOB_NAMES[p.lastJob.name] ?? p.lastJob.name}</Text>
            <Text size="small" secondary={st.tone !== 'error'} skin={st.tone === 'error' ? 'error' : 'standard'}>{st.label}{p.lastJob.ended ? ` · ${ago(p.lastJob.ended)}` : ''}</Text>
          </span>
        );
      },
    },
    { title: '', width: '56px', align: 'end' as const, render: (p: Row) => <ProjectMenu p={p} onDelete={setDeleting} /> },
  ];
  return (
    <div className="page">
      <PageHeader title="Projects" subtitle="Each project is a Storybook kept in step with its design." actions={<>
        <Button kind="outline" size="medium" icon="history" onClick={() => setActivity(true)}>Recent activity</Button>
        <Button kind="dark" size="medium" icon="add" href="#/new">New project</Button>
      </>} />
      <LauncherHint />
      <section className="list-card" aria-label="Your projects">
        <div className="list-toolbar">
          <Text size="small" secondary>{rows.length === all.length ? `${all.length} project${all.length === 1 ? '' : 's'}` : `${rows.length} of ${all.length}`}</Text>
          <span className="grow" />
          <Select className="toolbar-filter" value={filter} onValue={(v) => setFilter(v as Filter)} options={[
            { value: 'all', label: 'All projects' }, { value: 'needs', label: 'Needs you' },
            { value: 'figma', label: 'Figma design systems' }, { value: 'screen', label: 'Figma screens' }, { value: 'website', label: 'Websites' },
          ]} />
          <TextField className="toolbar-search" value={q} onValue={setQ} placeholder="Search…" icon="search" />
          <Segmented<View> label="View" value={view} onChange={pickView} options={[{ value: 'grid', label: '', icon: 'grid_view', name: 'Cards' }, { value: 'list', label: '', icon: 'view_list', name: 'List' }]} />
        </div>
        {!rows.length ? <Empty icon="search" title="No project matches">Try another filter or search.</Empty>
          : view === 'grid' ? <ul className="pgrid">{rows.map((p) => <ProjectCard key={p.id} p={p} to={to(p)} onDelete={setDeleting} />)}</ul>
          : <Table data={rows} columns={columns} onRowClick={(p: Row) => go(to(p))} rowVerticalPadding="medium" showSelection={false}><Table.Content /></Table>}
      </section>
      <ActivityDrawer open={activity} onClose={() => setActivity(false)} />
      <DeleteProject p={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}
