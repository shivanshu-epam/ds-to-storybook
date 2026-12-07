// Components: the registry (every generated component, its Figma source, status and open quality items) and a page per
// component (overview, API, quality, history).
import { useMemo, useState } from 'react';

import type { ComponentDetail, RegistryRow } from '../api.ts';
import { href } from '../router.ts';
import { useApi } from '../store.tsx';
import {
  Banner, Button, Card, Empty, Icon, Inline, ITEM_STATUS, Loading, PageHeader, plural, Status, Tabs, Tag, TextField, type Tone, when,
} from '../ui.tsx';

const STATUS: Record<RegistryRow['status'], { label: string; tone: Tone; icon: 'check_circle' | 'pending' | 'warning' | 'check' }> = {
  synced: { label: 'In sync', tone: 'success', icon: 'check_circle' },
  'change-pending': { label: 'Change waiting', tone: 'warning', icon: 'pending' },
  drift: { label: 'Drift (rejected)', tone: 'error', icon: 'warning' },
  approved: { label: 'Approved, not applied', tone: 'info', icon: 'check' },
};
type Filter = 'all' | 'attention' | 'issues' | 'blocks';

function Registry({ id }: { id: string }) {
  const { data, error } = useApi<RegistryRow[]>(`/api/projects/${id}/registry`);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const rows = useMemo(() => (data ?? []).filter((r) => {
    if (q && !`${r.name} ${r.title ?? ''} ${r.figma.map((f) => f.name).join(' ')}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (filter === 'attention') return r.status !== 'synced';
    if (filter === 'issues') return r.open > 0 || r.knownIssues > 0;
    if (filter === 'blocks') return r.buildingBlock;
    return true;
  }), [data, q, filter]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  const count = (f: Filter) => (data ?? []).filter((r) => (f === 'attention' ? r.status !== 'synced' : f === 'issues' ? r.open > 0 || r.knownIssues > 0 : f === 'blocks' ? r.buildingBlock : true)).length;
  return (
    <>
      <PageHeader title="Components" subtitle={`${plural(data.length, 'component')} generated from Figma: where each comes from, whether it is in sync, and what is still open.`} />
      {data.length === 0 ? <Empty icon="components" title="Nothing generated yet">Run Build & verify (Overview) to generate the Storybook.</Empty> : (
        <>
          <div className="row wrap toolbar">
            <TextField className="search" label="Search" value={q} onValue={setQ} icon="search" />
            <md-chip-set>
              {([['all', 'All'], ['attention', 'Needs attention'], ['issues', 'Open issues'], ['blocks', 'Building blocks']] as const).map(([f, label]) => (
                <md-filter-chip key={f} label={`${label} (${count(f)})`} selected={filter === f} onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)} />
              ))}
            </md-chip-set>
          </div>
          <Card variant="outlined" className="flush">
            <table className="table">
              <thead><tr><th>Component</th><th>Figma</th><th className="num">Props</th><th className="num">Variants</th><th>Status</th><th className="num">Open</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const st = STATUS[r.status];
                  return (
                    <tr key={r.name}>
                      <td>
                        <a className="row-link" href={href(id, 'components', r.name)}><b>{r.name}</b></a>
                        {r.buildingBlock && <> <Tag>Building block</Tag></>}
                        {r.title && <div className="body-small muted">{r.title}</div>}
                      </td>
                      <td className="body-small">{r.figma.map((f) => f.name ?? f.id).join(', ') || '—'}{r.figma[0]?.page ? <div className="muted">{r.figma[0].page}</div> : null}</td>
                      <td className="num">{r.props}</td>
                      <td className="num">{r.variants || '—'}</td>
                      <td><Status tone={st.tone} icon={st.icon}>{st.label}</Status></td>
                      <td className="num">{r.open || r.knownIssues ? <Status tone="warning">{r.open + r.knownIssues}</Status> : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <Empty icon="search" title="No component matches" />}
          </Card>
        </>
      )}
    </>
  );
}

function Detail({ id, name }: { id: string; name: string }) {
  const { data: c, error } = useApi<ComponentDetail>(`/api/projects/${id}/registry/${encodeURIComponent(name)}`);
  const [tab, setTab] = useState('overview');
  if (error) return <><PageHeader back={href(id, 'components')} title={name} /><Banner tone="error">{error}</Banner></>;
  if (!c) return <Loading />;
  const issues = c.open.length + (c.knownIssues?.length ?? 0);
  return (
    <>
      <PageHeader back={href(id, 'components')} title={c.name} subtitle={c.title}
        actions={<>
          {c.figmaUrl && <Button kind="outlined" icon="open_in_new" href={c.figmaUrl} target="_blank">Figma</Button>}
          {c.storybook && <Button kind="tonal" icon="open_in_new" href={c.storybook} target="_blank">Storybook</Button>}
        </>} />
      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview', icon: 'description' }, { id: 'api', label: 'API', icon: 'code' },
        { id: 'quality', label: 'Quality', icon: 'quality', badge: issues || undefined }, { id: 'history', label: 'History', icon: 'history' },
      ]} />
      <div className="tab-panel">
        {tab === 'overview' && (
          <div className="columns">
            <Card title="About" icon="description">
              <p className="body-large">{c.description || <span className="muted">No description yet.</span>}</p>
              {c.import && <pre className="code-block">{c.import}</pre>}
              {c.usage?.whenToUse?.length ? <><p className="label-large">When to use</p><ul className="body-medium">{c.usage.whenToUse.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
              {c.usage?.whenNotToUse?.length ? <><p className="label-large">When not to use</p><ul className="body-medium">{c.usage.whenNotToUse.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
            </Card>
            <Card title="In Figma" icon="link" variant="outlined">
              {c.sets.length ? c.sets.map((s) => (
                <div key={s.id} className="stack tight">
                  <p className="title-small">{s.name} <span className="body-small muted">· {s.page} · <code>{s.id}</code></span></p>
                  <div className="row wrap">{s.variants.slice(0, 24).map((v) => <Tag key={v}>{v}</Tag>)}{s.variants.length > 24 && <Tag>+{s.variants.length - 24}</Tag>}</div>
                </div>
              )) : <p className="body-medium muted">Figma ids: {(c.figma?.nodeIds ?? []).join(', ') || '—'}</p>}
            </Card>
          </div>
        )}
        {tab === 'api' && (
          <Card variant="outlined" className="flush">
            {c.props?.length ? (
              <table className="table">
                <thead><tr><th>Prop</th><th>From Figma</th><th>Type</th><th>Description</th></tr></thead>
                <tbody>{c.props.map((p) => <tr key={p.name}><td><code>{p.name}</code></td><td>{p.figma ?? '—'}</td><td>{p.type ? <code>{p.type}</code> : '—'}</td><td className="body-small">{p.description ?? ''}</td></tr>)}</tbody>
              </table>
            ) : <Empty icon="code" title="No props" />}
          </Card>
        )}
        {tab === 'quality' && (
          <div className="stack">
            {c.complete === false && <Banner tone="warning">Not complete yet: some of its Figma properties or variants are not in the code.</Banner>}
            {issues === 0 ? <Empty icon="check_circle" title="Nothing open">Every quality check passes for this component.</Empty> : (
              <Card variant="outlined">
                <ul className="issues">
                  {c.open.map((o, i) => <li key={`o${i}`}><Status tone="error" icon="error">{o.gate}</Status><span className="body-medium"><Inline text={o.text.replace(`${c.name} › `, '').replace(`${c.name}: `, '')} /></span></li>)}
                  {(c.knownIssues ?? []).map((k, i) => <li key={`k${i}`}><Status tone="warning" icon="warning">Known issue</Status><span className="body-medium"><Inline text={k} /></span></li>)}
                </ul>
              </Card>
            )}
          </div>
        )}
        {tab === 'history' && (
          c.history.length ? (
            <Card variant="outlined">
              <ol className="timeline">
                {c.history.map((h) => {
                  const st = ITEM_STATUS[h.status];
                  return (
                    <li key={h.id}>
                      <span className="dot" aria-hidden="true" />
                      <div>
                        <p className="body-medium row wrap"><a href={href(id, 'changes', h.changeSet.id)}>Change set of {when(h.changeSet.created)}</a> <Status tone={st.tone} icon={st.icon}>{st.label}</Status>{h.kinds.map((k) => <Tag key={k}>{k}</Tag>)}</p>
                        {h.lines.slice(0, 3).map((l, i) => <p key={i} className="body-small muted"><Inline text={l} /></p>)}
                        {h.decidedBy && <p className="body-small muted">by {h.decidedBy}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Card>
          ) : <Empty icon="history" title="No changes reviewed yet">Changes to this component from Figma show here, with who approved them.</Empty>
        )}
      </div>
      <p className="body-small muted"><Icon name="info" size={16} /> From <code>contract.json</code>, the generated Storybook's description for people and agents.</p>
    </>
  );
}

export function ComponentsScreen({ id, name }: { id: string; name?: string }) {
  return name ? <Detail id={id} name={name} /> : <Registry id={id} />;
}
