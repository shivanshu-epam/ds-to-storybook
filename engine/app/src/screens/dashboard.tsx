// Projects: every design system kept in sync on this computer, as cards (where each stands, its quality at a glance),
// the totals across them, and what happened recently.
import { useEffect, useState } from 'react';

import { api, post, type EventRow, type ProjectSummary } from '../api.ts';
import { go, href, useRoute } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Dialog, Empty, GATE_NAMES, Icon, type IconName, JOB_NAMES, Loading, PageHeader, plural, PROJECT_STATUS, Status, Switch, TextField, type Tone,
} from '../ui.tsx';
import { GateRing, Pipeline, type Stage } from '../viz.tsx';
import { FolderField } from '../folder.tsx';

/** Where a project stands, as the way a change travels: Figma → review → last sync → code. */
export function stagesOf(p: ProjectSummary, short = false): Stage[] {
  const setUp = p.status !== 'not-set-up';
  const cs = p.changeSet;
  return [
    { icon: p.website ? 'language' : p.screen ? 'web' : 'figma_file', label: p.website ? 'Website' : p.screen ? 'Figma screen' : 'Figma', value: p.fileName ?? (short ? 'Not yet' : 'Not connected'), state: p.fileName ? 'done' : 'idle', href: setUp ? undefined : href(p.id, 'setup') },
    {
      icon: 'fact_check', label: 'Review', href: cs ? href(p.id, 'changes', cs.id) : undefined,
      value: !setUp ? '—' : cs?.status === 'analysing' ? 'Comparing…' : cs?.status === 'applying' ? 'Applying…' : p.pending ? `${p.pending} waiting`
        : cs?.status === 'open' && cs.approved ? (short ? 'To apply' : 'Ready to apply') : short ? 'Clear' : 'Nothing waiting',
      state: !setUp ? 'idle' : cs?.status === 'analysing' || cs?.status === 'applying' ? 'working' : p.pending || (cs?.status === 'open' && cs.approved) ? 'attention' : 'done',
    },
    {
      icon: 'check_circle', label: 'Last sync', value: p.baseline ? ago(p.baseline) : 'Never', hint: p.drift ? `${p.drift} rejected` : undefined,
      state: p.baseline ? (p.drift ? 'attention' : 'done') : 'idle',
    },
    {
      icon: 'code', label: 'Code', href: p.failedJob ? href(p.id, 'jobs') : undefined,
      value: p.failedJob ? `${short ? 'Job' : JOB_NAMES[p.failedJob.name] ?? p.failedJob.name} failed` : p.components ? (short ? `${p.components} comp.` : plural(p.components, 'component')) : short ? 'Not yet' : 'Not generated yet',
      state: p.failedJob ? 'error' : p.components ? 'done' : 'idle',
    },
  ];
}

function ProjectCard({ p }: { p: ProjectSummary }) {
  const s = PROJECT_STATUS[p.status];
  const to = p.status === 'not-set-up' ? href(p.id, 'setup') : p.pending ? href(p.id, 'changes', p.changeSet?.id) : href(p.id);
  const passing = p.gates.filter((g) => g.status === 'pass').length;
  return (
    <article className="card project-card wide" onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) go(to); }}>
      <div className="pc-head">
        <span className="card-icon"><Icon name={p.website ? 'language' : p.screen ? 'web' : 'folder'} /></span>
        <div className="grow min0">
          <h2 className="title-large ellipsis"><a className="row-link" href={to}>{p.name}</a></h2>
          <p className="body-small muted ellipsis mono" title={p.dir}>{p.dir}</p>
        </div>
        <Status tone={s.tone} icon={s.icon}>{p.pending ? `${p.pending} to review` : s.label}</Status>
      </div>
      <div className="pc-body">
        <div className="pc-flow"><Pipeline stages={stagesOf(p)} label={`${p.name}: where it stands`} /></div>
        <div className="pc-gates" aria-label={`${p.name}: quality gates`}>
          {p.gates.length ? p.gates.map((g) => (
            <span key={g.id} className="gate-mini" title={`${GATE_NAMES[g.id] ?? g.title}: ${g.value}`}>
              <GateRing status={g.status} value={g.value} label={GATE_NAMES[g.id] ?? g.title} size={44} />
              {GATE_NAMES[g.id] ?? g.title}
            </span>
          )) : <span className="body-small muted row"><Icon name="quality" size={16} /> No quality results yet: open it and press Run everything.</span>}
        </div>
      </div>
      <div className="pc-foot">
        <span className="pc-fact"><Icon name="components" size={16} /><b>{p.components}</b> components</span>
        <span className="pc-fact"><Icon name="pending" size={16} /><b>{p.pending}</b> waiting for review</span>
        <span className="pc-fact"><Icon name="quality" size={16} /><b>{p.gates.length ? `${passing}/${p.gates.length}` : '—'}</b> gates passing</span>
        <span className="pc-fact" title="Changes rejected in review: Figma and the code differ there on purpose"><Icon name="warning" size={16} /><b>{p.drift ?? 0}</b> drift</span>
        <span className="grow" />
        <span className="pc-fact"><Icon name={p.plugin ? 'plugin' : 'link_off'} size={16} />{p.plugin ? `Plugin paired · ${p.plugin}` : 'Plugin not paired'}</span>
      </div>
    </article>
  );
}

function AddProject({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast, refresh } = useApp();
  const [dir, setDir] = useState('');
  const [name, setName] = useState('');
  const [create, setCreate] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const p = await post<ProjectSummary>('/api/projects', { dir: dir.trim(), name: name.trim() || undefined, create });
      toast(`Added ${p.name}.`);
      refresh();
      onClose();
      setDir(''); setName(''); setCreate(false);
      go(p.status === 'not-set-up' ? href(p.id, 'setup') : href(p.id));
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} icon="add" headline="Add a project"
      actions={<><Button kind="text" onClick={onClose}>Cancel</Button><Button onClick={() => void add()} disabled={busy || !dir.trim()}>Add</Button></>}>
      <p className="body-medium muted">A design system's folder: an existing repository, or an empty folder.</p>
      <FolderField label="Folder" value={dir} onValue={setDir} placeholder="/Users/you/design-system" error={error} supporting="Choose… opens your folders; or type the full path." onEnter={() => void add()} />
      <TextField label="Name (optional)" value={name} onValue={setName} supporting="Default: the folder's name." />
      <Switch selected={create} onChange={setCreate} label="Create the folder if it does not exist (inside your home folder)" />
    </Dialog>
  );
}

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
  if (!events.length) return <p className="body-medium muted">Nothing yet.</p>;
  let last = '';
  return (
    <ol className="feed">
      {events.slice(0, max).flatMap((e) => {
        const l = look(e.type, e.message);
        const d = day(e.at);
        const head = d !== last ? [<li key={`d${e.id}`} className="feed-day" aria-hidden="true">{d}</li>] : [];
        last = d;
        return [...head, (
          <li key={e.id}>
            <span className={`feed-icon ${l.tone}`}><Icon name={l.icon} /></span>
            <div className="min0">
              <p className="body-medium clamp">{e.message}</p>
              <p className="body-small muted">{e.actor}{showProject && e.project ? ` · ${e.project}` : ''} · {ago(e.at)}</p>
            </div>
          </li>
        )];
      })}
    </ol>
  );
}

/** Recent activity in a side drawer: opened from the page header, scrolls inside itself. */
function ActivityDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useApi<EventRow[]>('/api/activity');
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
          <span className="card-icon"><Icon name="history" /></span>
          <h2 className="title-large grow">Recent activity</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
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
    <Banner tone="info" icon="desktop" action={<><Button kind="text" onClick={later}>Not now</Button><Button kind="tonal" icon="desktop" onClick={() => void create()}>Create on Desktop</Button></>}>
      <b>Next time, open ds-sync with a double-click.</b> A file on your Desktop starts this app, no terminal needed.
    </Banner>
  );
}

export function Dashboard() {
  const { projects } = useApp();
  const route = useRoute();
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (route.query.get('add')) { setAdding(true); history.replaceState(null, '', `${location.pathname}#/`); } }, [route]);
  const [activity, setActivity] = useState(false);
  return (
    <>
      <PageHeader title="Projects" tip="Design systems this app keeps in sync with Figma, on this computer." actions={<><Button kind="outlined" icon="history" onClick={() => setActivity(true)}>Recent activity</Button><Button icon="add" onClick={() => setAdding(true)}>Add project</Button></>} />
      <LauncherHint />
      {!projects ? <Loading /> : projects.length === 0 ? (
        <Empty icon="folder_open" title="No projects yet" action={<Button icon="add" onClick={() => setAdding(true)}>Add project</Button>}>Add a design system's folder to start.</Empty>
      ) : (
        <div className="project-list">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
      )}
      <ActivityDrawer open={activity} onClose={() => setActivity(false)} />
      <AddProject open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
