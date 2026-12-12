// Projects: one row per project (what it is, where it stands, how close it matches its source, its last run), New
// project, and recent activity in a side panel. With no projects yet: the Welcome page.
import { Heading, Table, Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { api, post, type EventRow, type ProjectSummary } from '../api.ts';
import { go, href } from '../router.ts';
import { useProjectLabel } from '../shell.tsx';
import { layerMatch, sourceOf } from '../status.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, folderName, Icon, type IconName, JOB_NAMES, JOB_STATUS, Loading, PageHeader, PROJECT_STATUS, Status, type Tone } from '../ui.tsx';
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

/** The first page of a new install: what ds-sync does, and the three ways to start. */
export function Welcome() {
  return (
    <div className="welcome">
      <img src="/assets/brand/logo-192.png" alt="" width={96} height={96} />
      <Heading size="extraLarge" as="h1">Turn Figma into a tested Storybook</Heading>
      <Text size="medium" secondary tagName="p" className="welcome-sub">
        ds-sync generates React or Web Components and their stories from your design, checks every layer against it, fixes what differs, and keeps them in sync when the design changes.
      </Text>
      <Text weight="bold" tagName="p" className="welcome-q">What do you have?</Text>
      <SourceCards onPick={(s) => go(`#/new?from=${s}`)} />
      <Text size="small" secondary tagName="p">Already have a ds-sync folder? <a href="#/new?from=folder">Add it</a>.</Text>
    </div>
  );
}

type Row = ProjectSummary & { label: string };

export function Dashboard() {
  const { projects, job, jobProject } = useApp();
  const label = useProjectLabel();
  const [activity, setActivity] = useState(false);
  if (!projects) return <Loading />;
  if (projects.length === 0) return <Welcome />;
  const rows: Row[] = projects.map((p) => ({ ...p, label: label(p) }));
  const open = (p: ProjectSummary) => go(p.status === 'not-set-up' ? href(p.id, 'settings') : p.pending ? href(p.id, 'changes', p.changeSet?.id) : href(p.id));
  const columns = [
    {
      title: 'Project', width: '38%', render: (p: Row) => (
        <span className="project-cell">
          <span className="source-icon small"><Icon name={sourceOf(p).icon} size={18} /></span>
          <span className="min0">
            <Text weight="bold" ellipsis>{p.label}</Text>
            <Text size="tiny" secondary ellipsis title={p.dir}>{sourceOf(p).label}{p.fileName ? ` · ${p.fileName}` : ''} · {folderName(p.dir)}</Text>
          </span>
        </span>
      ),
    },
    {
      title: 'Status', width: '18%', render: (p: Row) => {
        const st = PROJECT_STATUS[p.status];
        const working = job?.status === 'running' && jobProject === p.id;
        return working ? <Status tone="info" icon="hourglass">Working…</Status> : <Status tone={p.pending ? 'warning' : st.tone} icon={st.icon}>{p.pending ? `${p.pending} to review` : st.label}</Status>;
      },
    },
    {
      title: 'Layer match', width: '14%', render: (p: Row) => {
        const m = layerMatch(p);
        return m === null ? <Text size="small" secondary>—</Text> : <span className={`pct ${m === 100 ? 'success' : ''}`}><Text size="small" weight="bold">{m}%</Text></span>;
      },
    },
    { title: 'Components', width: '12%', render: (p: Row) => <Text size="small">{p.components ? p.components.toLocaleString() : '—'}</Text> },
    {
      title: 'Last run', width: '18%', render: (p: Row) => {
        if (!p.lastJob) return <Text size="small" secondary>Never</Text>;
        const st = JOB_STATUS(p.lastJob.status);
        return (
          <span className="min0">
            <Text size="small" ellipsis>{JOB_NAMES[p.lastJob.name] ?? p.lastJob.name}</Text>
            <Text size="tiny" secondary={st.tone !== 'error'} skin={st.tone === 'error' ? 'error' : 'standard'}>{st.label}{p.lastJob.ended ? ` · ${ago(p.lastJob.ended)}` : ''}</Text>
          </span>
        );
      },
    },
  ];
  return (
    <div className="page">
      <PageHeader title="Projects" subtitle="Each project is a Storybook kept in step with its design." actions={<>
        <Button kind="tonal" size="medium" icon="history" onClick={() => setActivity(true)}>Recent activity</Button>
        <Button size="medium" icon="add" href="#/new">New project</Button>
      </>} />
      <div className="stack">
        <LauncherHint />
        <div className="table-card">
          <Table data={rows} columns={columns} onRowClick={(p: Row) => open(p)} rowVerticalPadding="medium" showSelection={false}>
            <Table.Content />
          </Table>
        </div>
      </div>
      <ActivityDrawer open={activity} onClose={() => setActivity(false)} />
    </div>
  );
}
