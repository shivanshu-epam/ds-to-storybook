// Projects: every design system kept in sync on this computer, what is waiting for you, and recent activity.
import { useEffect, useState } from 'react';

import { post, type EventRow, type ProjectSummary } from '../api.ts';
import { go, href, useRoute } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, Dialog, Empty, GATE_NAMES, GATE_STATUS, Icon, Loading, PageHeader, plural, PROJECT_STATUS, Status, Switch, TextField,
} from '../ui.tsx';

function ProjectCard({ p }: { p: ProjectSummary }) {
  const s = PROJECT_STATUS[p.status];
  const to = p.status === 'not-set-up' ? href(p.id, 'setup') : p.pending ? href(p.id, 'changes', p.changeSet?.id) : href(p.id);
  return (
    <a className="card outlined project-card" href={to}>
      <md-ripple />
      <md-focus-ring style={{ '--md-focus-ring-shape': '12px' } as React.CSSProperties} />
      <div className="row">
        <span className="card-icon"><Icon name="folder" /></span>
        <div className="grow min0">
          <h2 className="title-medium ellipsis">{p.name}</h2>
          <p className="body-small muted ellipsis mono" title={p.dir}>{p.dir}</p>
        </div>
      </div>
      <div className="row wrap">
        {p.pending > 0 ? <Status tone="warning" icon="pending">{plural(p.pending, 'change')} to review</Status> : <Status tone={s.tone} icon={s.icon}>{s.label}</Status>}
      </div>
      <dl className="facts compact">
        <dt>Figma</dt><dd className="ellipsis">{p.fileName ?? '—'}</dd>
        <dt>Components</dt><dd>{p.components || '—'}</dd>
        <dt>Last sync</dt><dd>{p.baseline ? ago(p.baseline) : 'never'}</dd>
        <dt>Plugin</dt><dd>{p.plugin ? plural(p.plugin, 'file') + ' paired' : 'not paired'}</dd>
      </dl>
      {p.gates.length > 0 && (
        <div className="row wrap gates-mini" aria-label="Quality gates">
          {p.gates.map((g) => { const st = GATE_STATUS(g.status); return <Status key={g.id} tone={st.tone} icon={st.icon} title={`${GATE_NAMES[g.id] ?? g.title}: ${g.value}`}>{GATE_NAMES[g.id] ?? g.title}</Status>; })}
        </div>
      )}
    </a>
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
      <p className="body-medium muted">A project is a folder: the design system's code and its <code>ds-sync.config.json</code> live there. An existing repository works; so does an empty folder.</p>
      <TextField label="Folder (full path)" value={dir} onValue={setDir} placeholder="/Users/you/design-system" error={error} autoFocus onEnter={() => void add()} icon="folder" />
      <TextField label="Name (optional)" value={name} onValue={setName} supporting="Shown in the app. Default: the folder's name." />
      <Switch selected={create} onChange={setCreate} label="Create the folder if it does not exist (inside your home folder)" />
    </Dialog>
  );
}

function Activity() {
  const { data } = useApi<EventRow[]>('/api/activity');
  if (!data) return <Loading />;
  if (!data.length) return <p className="body-medium muted">Nothing yet. Uploads, approvals, builds and pairings show here.</p>;
  return (
    <ol className="timeline">
      {data.slice(0, 15).map((e) => (
        <li key={e.id}>
          <span className="dot" aria-hidden="true" />
          <div>
            <p className="body-medium">{e.message}</p>
            <p className="body-small muted">{e.actor}{e.project ? ` · ${e.project}` : ''} · {ago(e.at)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Dashboard() {
  const { projects } = useApp();
  const route = useRoute();
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (route.query.get('add')) { setAdding(true); history.replaceState(null, '', `${location.pathname}#/`); } }, [route]);
  const waiting = (projects ?? []).filter((p) => p.pending > 0);
  return (
    <>
      <PageHeader title="Projects" subtitle="Design systems this app keeps in sync with Figma, on this computer." actions={<Button icon="add" onClick={() => setAdding(true)}>Add project</Button>} />
      {!projects ? <Loading /> : (
        <div className="dash">
          <div className="stack">
            {waiting.length > 0 && (
              <Card title="Waiting for you" icon="pending" subtitle="Changes from Figma that need a decision before they reach code.">
                <md-list>
                  {waiting.map((p) => (
                    <md-list-item key={p.id} type="link" href={href(p.id, 'changes', p.changeSet?.id)}>
                      <Icon name="changes" slot="start" />
                      <div slot="headline">{p.name}</div>
                      <div slot="supporting-text">{plural(p.pending, 'change')} to approve or reject</div>
                      <Icon name="chevron_right" slot="end" />
                    </md-list-item>
                  ))}
                </md-list>
              </Card>
            )}
            {projects.length === 0 ? (
              <Empty icon="folder_open" title="No projects yet" action={<Button icon="add" onClick={() => setAdding(true)}>Add project</Button>}>Add the folder of a design system to start.</Empty>
            ) : (
              <div className="grid cards">{projects.map((p) => <ProjectCard key={p.id} p={p} />)}</div>
            )}
            {projects.some((p) => p.status === 'not-set-up') && (
              <Banner tone="info">A project that is not set up needs its first Figma export: open it and upload the file the ds-sync plugin saves, or send it from the plugin.</Banner>
            )}
          </div>
          <Card title="Recent activity" icon="history" variant="outlined"><Activity /></Card>
        </div>
      )}
      <AddProject open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
