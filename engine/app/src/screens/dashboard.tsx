// Projects: every design system kept in sync on this computer, as cards (where each stands, its quality at a glance),
// the totals across them, and what happened recently.
import { useEffect, useState } from 'react';

import { api, post, type EventRow, type ProjectSummary } from '../api.ts';
import { go, href, useRoute } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Dialog, Empty, folderName, GATE_NAMES, Icon, type IconName, JOB_NAMES, Loading, PageHeader, plural, PROJECT_STATUS, Status, Switch, TextField, type Tone,
} from '../ui.tsx';
import { GateRing, Pipeline, type Stage, Stat } from '../viz.tsx';

/** Where a project stands, as the way a change travels: Figma → review → last sync → code. */
export function stagesOf(p: ProjectSummary, short = false): Stage[] {
  const setUp = p.status !== 'not-set-up';
  const cs = p.changeSet;
  return [
    { icon: 'figma_file', label: 'Figma', value: p.fileName ?? (short ? 'Not yet' : 'Not connected'), state: p.fileName ? 'done' : 'idle', href: setUp ? undefined : href(p.id, 'setup') },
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
  return (
    <article className="card project-card" onClick={(e) => { if (!(e.target as HTMLElement).closest('a')) go(to); }}>
      <div className="pc-head">
        <span className="card-icon"><Icon name="folder" /></span>
        <div className="grow min0">
          <h2 className="title-medium ellipsis"><a className="row-link" href={to}>{p.name}</a></h2>
          <p className="body-small muted ellipsis mono" title={p.dir}>{folderName(p.dir)}</p>
        </div>
        <Status tone={s.tone} icon={s.icon}>{p.pending ? `${p.pending} to review` : s.label}</Status>
      </div>
      <Pipeline stages={stagesOf(p, true)} label={`${p.name}: where it stands`} mini />
      <div className="pc-foot">
        {p.gates.length ? (
          <div className="pc-gates" aria-label="Quality gates">
            {p.gates.map((g) => (
              <span key={g.id} className="gate-mini" title={`${GATE_NAMES[g.id] ?? g.title}: ${g.value}`}>
                <GateRing status={g.status} value={g.value} label={GATE_NAMES[g.id] ?? g.title} size={36} />
                {GATE_NAMES[g.id] ?? g.title}
              </span>
            ))}
          </div>
        ) : <span className="row"><Icon name="quality" size={16} /> No quality results yet</span>}
        <span className="grow" />
        <span className="row"><Icon name={p.plugin ? 'plugin' : 'link_off'} size={16} />{p.plugin ? `Plugin · ${p.plugin}` : 'No plugin'}</span>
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
      <TextField label="Folder (full path)" value={dir} onValue={setDir} placeholder="/Users/you/design-system" error={error} autoFocus onEnter={() => void add()} icon="folder" />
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

function Activity() {
  const { data } = useApi<EventRow[]>('/api/activity');
  return data ? <Feed events={data} /> : <Loading />;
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
  const all = projects ?? [];
  const waiting = all.filter((p) => p.pending > 0);
  const gates = all.flatMap((p) => p.gates);
  const passing = gates.filter((g) => g.status === 'pass').length;
  const drift = all.reduce((n, p) => n + (p.drift ?? 0), 0);
  const failed = all.filter((p) => p.failedJob);
  return (
    <>
      <PageHeader title="Projects" tip="Design systems this app keeps in sync with Figma, on this computer." actions={<Button icon="add" onClick={() => setAdding(true)}>Add project</Button>} />
      <LauncherHint />
      {!projects ? <Loading /> : projects.length === 0 ? (
        <Empty icon="folder_open" title="No projects yet" action={<Button icon="add" onClick={() => setAdding(true)}>Add project</Button>}>Add a design system's folder to start.</Empty>
      ) : (
        <>
          <div className="kpis">
            <Stat icon="pending" tone={waiting.length ? 'warning' : 'neutral'} value={waiting.reduce((n, p) => n + p.pending, 0)} label="Waiting for review"
              hint={waiting.length ? waiting.map((p) => p.name).join(', ') : 'All clear'} href={waiting[0] ? href(waiting[0].id, 'changes', waiting[0].changeSet?.id) : undefined} />
            <Stat icon="components" tone="primary" value={all.reduce((n, p) => n + p.components, 0)} label="Components" hint={plural(all.length, 'project')} />
            <Stat icon="quality" tone={gates.length && passing === gates.length ? 'success' : gates.length ? 'warning' : 'neutral'} value={gates.length ? `${passing}/${gates.length}` : '—'} label="Quality gates passing" />
            <Stat icon={failed.length ? 'error' : 'warning'} tone={failed.length ? 'error' : drift ? 'warning' : 'neutral'} value={failed.length || drift}
              label={failed.length ? 'Failed jobs' : 'Drift'} hint={failed.length ? failed.map((p) => p.name).join(', ') : 'Rejected changes: Figma and code differ'}
              href={failed[0] ? href(failed[0].id, 'jobs') : undefined} />
          </div>
          <div className="dash">
            <div className="grid cards">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
            <section className="card">
              <header className="card-head"><span className="card-icon"><Icon name="history" /></span><h2 className="title-medium grow">Recent activity</h2></header>
              <Activity />
            </section>
          </div>
        </>
      )}
      <AddProject open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
