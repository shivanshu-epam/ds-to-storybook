// Components: the registry as a gallery of Figma's renders (or a table), with how many are in sync, and a page per
// component: its variants as renders, its API, what is open in quality, and its history of reviewed changes.
import { useMemo, useState } from 'react';

import type { ComponentDetail, ProjectState, RegistryRow } from '../api.ts';
import { href } from '../router.ts';
import { useApi } from '../store.tsx';
import {
  Banner, Button, Card, Empty, Icon, Inline, ITEM_STATUS, Loading, MetaChip, PageHeader, plural, Segmented, Status, Tabs, Tag, TextField, type Tone, when,
} from '../ui.tsx';
import { ChangeLine, KindChip, renderUrl, StackBar, Thumb } from '../viz.tsx';

const STATUS: Record<RegistryRow['status'], { label: string; tone: Tone; icon: 'check_circle' | 'pending' | 'warning' | 'check' }> = {
  synced: { label: 'In sync', tone: 'success', icon: 'check_circle' },
  'change-pending': { label: 'Change waiting', tone: 'warning', icon: 'pending' },
  approved: { label: 'Approved, not applied', tone: 'info', icon: 'check' },
  drift: { label: 'Drift (rejected)', tone: 'error', icon: 'warning' },
};
type Filter = 'all' | 'attention' | 'issues' | 'blocks';
const VIEW_KEY = 'ds-sync-components-view';

function Registry({ id }: { id: string }) {
  const { data, error } = useApi<RegistryRow[]>(`/api/projects/${id}/registry`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  // An export without renders: no thumbnails to ask for (hundreds of requests that would all miss).
  const thumb = (r: RegistryRow) => (s?.figma.export?.renders && r.figma[0] ? renderUrl(id, r.figma[0].id) : null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'grid' | 'table'>(() => (localStorage.getItem(VIEW_KEY) as 'grid' | 'table' | null) ?? 'grid');
  const match = (r: RegistryRow, f: Filter) => (f === 'attention' ? r.status !== 'synced' : f === 'issues' ? r.open > 0 || r.knownIssues > 0 : f === 'blocks' ? r.buildingBlock : true);
  const rows = useMemo(() => (data ?? []).filter((r) => match(r, filter) && (!q || `${r.name} ${r.title ?? ''} ${r.figma.map((f) => f.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [data, q, filter]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  const by = (s: RegistryRow['status']) => data.filter((r) => r.status === s).length;
  const setV = (v: 'grid' | 'table') => { setView(v); localStorage.setItem(VIEW_KEY, v); };
  return (
    <>
      <PageHeader title="Components" tip="Every generated component: its Figma source, whether it is in sync, and what is still open."
        meta={data.length ? <MetaChip icon="components">{plural(data.length, 'component')}</MetaChip> : undefined} />
      {data.length === 0 ? <Empty icon="components" title="Nothing generated yet">Run Build & verify (Overview) to generate the Storybook.</Empty> : (
        <>
          <Card>
            <StackBar label="Sync status" height={10} parts={(Object.keys(STATUS) as RegistryRow['status'][]).map((s) => ({ value: by(s), label: STATUS[s].label, tone: STATUS[s].tone }))} />
          </Card>
          <div className="row wrap toolbar">
            <TextField className="search" label="Search" value={q} onValue={setQ} icon="search" />
            <md-chip-set>
              {([['all', 'All'], ['attention', 'Needs attention'], ['issues', 'Open issues'], ['blocks', 'Building blocks']] as const).map(([f, label]) => (
                <md-filter-chip key={f} label={`${label} · ${data.filter((r) => match(r, f)).length}`} selected={filter === f} onClick={() => setFilter(filter === f && f !== 'all' ? 'all' : f)} />
              ))}
            </md-chip-set>
            <span className="grow" />
            <Segmented label="View" value={view} onChange={setV} options={[{ value: 'grid', label: 'Gallery', icon: 'grid_view' }, { value: 'table', label: 'Table', icon: 'view_list' }]} />
          </div>
          {!rows.length ? <Empty icon="search" title="No component matches" /> : view === 'grid' ? (
            <div className="comp-grid">
              {rows.map((r) => {
                const st = STATUS[r.status];
                const issues = r.open + r.knownIssues;
                return (
                  <a key={r.name} className="comp-tile" href={href(id, 'components', r.name)}>
                    <md-ripple />
                    <Thumb src={thumb(r)} alt="" size="lg" />
                    {issues > 0 && <span className="comp-flag"><Status tone="warning" icon="warning">{issues}</Status></span>}
                    <span className="comp-tile-body">
                      <span className="title-small ellipsis">{r.name}</span>
                      <span className="comp-tile-meta">
                        <span className={`dot-label ${st.tone}`}>{st.label}</span>
                        <span className="grow" />
                        <span title="Props"><Icon name="tune" size={14} /> {r.props}</span>
                        {r.variants > 0 && <span title="Variants"><Icon name="grid_view" size={14} /> {r.variants}</span>}
                      </span>
                    </span>
                  </a>
                );
              })}
            </div>
          ) : (
            <Card className="flush">
              <table className="table">
                <thead><tr><th /><th>Component</th><th>Figma</th><th className="num">Props</th><th className="num">Variants</th><th>Status</th><th className="num">Open</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const st = STATUS[r.status];
                    return (
                      <tr key={r.name}>
                        <td style={{ width: 60 }}><Thumb src={thumb(r)} alt="" size="sm" /></td>
                        <td>
                          <a className="row-link" href={href(id, 'components', r.name)}><b>{r.name}</b></a>
                          {r.buildingBlock && <> <Tag>Building block</Tag></>}
                          {r.title && <div className="body-small muted">{r.title}</div>}
                        </td>
                        <td className="body-small">{r.figma.map((f) => f.name ?? f.id).join(', ') || '—'}{r.figma[0]?.page ? <div className="muted">{r.figma[0].page}</div> : null}</td>
                        <td className="num">{r.props}</td>
                        <td className="num">{r.variants || '—'}</td>
                        <td><span className={`dot-label ${st.tone}`}>{st.label}</span></td>
                        <td className="num">{r.open || r.knownIssues ? <Status tone="warning">{r.open + r.knownIssues}</Status> : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          )}
        </>
      )}
    </>
  );
}

/** A set's variant properties and their options ("Size: Small · Medium · Large"), from its variant names. */
function axes(variants: string[]): [string, string[]][] {
  const m = new Map<string, Set<string>>();
  for (const v of variants) for (const p of v.split(', ')) { const [k, val] = p.split('='); if (k && val) m.set(k, (m.get(k) ?? new Set()).add(val)); }
  return [...m].map(([k, vals]) => [k, [...vals]]);
}

function Variants({ id, set, renders }: { id: string; set: ComponentDetail['sets'][number]; renders: boolean }) {
  const [all, setAll] = useState(false);
  const shown = all ? set.variants : set.variants.slice(0, 12);
  return (
    <div className="stack tight">
      <p className="title-small row">{set.name} <span className="body-small muted">· {set.page} · {plural(set.variants.length, 'variant')}</span></p>
      <dl className="axes">
        {axes(set.variants).map(([k, vals]) => (
          <div key={k} className="axis"><dt>{k}</dt><dd>{vals.map((v) => <span key={v} className="scope-pair">{v}</span>)}</dd></div>
        ))}
      </dl>
      {renders && (
        <>
          <div className="gallery">
            {(shown.length ? shown : [null]).map((v) => (
              <figure key={v ?? 'one'}>
                <Thumb src={renderUrl(id, set.id, 'current', v ?? undefined)} alt={v ?? set.name} size="lg" />
                {v && <figcaption>{v.split(', ').map((p) => <span key={p} className="scope-pair" title={p}>{p.split('=')[1] ?? p}</span>)}</figcaption>}
              </figure>
            ))}
          </div>
          {set.variants.length > 12 && <div><md-text-button onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${set.variants.length}`}</md-text-button></div>}
        </>
      )}
    </div>
  );
}

function Detail({ id, name }: { id: string; name: string }) {
  const { data: c, error } = useApi<ComponentDetail>(`/api/projects/${id}/registry/${encodeURIComponent(name)}`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const [tab, setTab] = useState('overview');
  if (error) return <><PageHeader back={href(id, 'components')} title={name} /><Banner tone="error">{error}</Banner></>;
  if (!c) return <Loading />;
  const issues = c.open.length + (c.knownIssues?.length ?? 0);
  const variants = c.sets.reduce((n, s) => n + s.variants.length, 0);
  return (
    <>
      <PageHeader back={href(id, 'components')} title={c.name} tip="From contract.json: the generated Storybook's description of it, for people and agents."
        meta={<>
          {c.title && <MetaChip icon="description">{c.title}</MetaChip>}
          <MetaChip icon="tune">{plural(c.props?.length ?? 0, 'prop')}</MetaChip>
          {variants > 0 && <MetaChip icon="grid_view">{plural(variants, 'variant')}</MetaChip>}
          {c.sets[0]?.page && <MetaChip icon="layers">{c.sets[0].page}</MetaChip>}
          {issues > 0 && <Status tone="warning" icon="warning">{plural(issues, 'open item')}</Status>}
        </>}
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
            <Card title="Variants in Figma" icon="grid_view" tip={s?.figma.export?.renders ? undefined : 'This export has no renders. In the plugin, tick Include variant renders to see each variant here.'}>
              {c.sets.length ? c.sets.map((x) => <Variants key={x.id} id={id} set={x} renders={!!s?.figma.export?.renders} />) : <p className="body-medium muted">Figma ids: {(c.figma?.nodeIds ?? []).join(', ') || '—'}</p>}
            </Card>
            <Card title="About" icon="description">
              <p className="body-large">{c.description || <span className="muted">No description yet.</span>}</p>
              {c.import && <pre className="code-block">{c.import}</pre>}
              {c.usage?.whenToUse?.length ? <><p className="label-large row"><Icon name="check_circle" size={18} /> When to use</p><ul className="body-medium">{c.usage.whenToUse.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
              {c.usage?.whenNotToUse?.length ? <><p className="label-large row"><Icon name="block" size={18} /> When not to use</p><ul className="body-medium">{c.usage.whenNotToUse.map((x, i) => <li key={i}>{x}</li>)}</ul></> : null}
            </Card>
          </div>
        )}
        {tab === 'api' && (
          <Card className="flush">
            {c.props?.length ? (
              <table className="table">
                <thead><tr><th>Prop</th><th>From Figma</th><th>Type</th><th>Description</th></tr></thead>
                <tbody>{c.props.map((p) => <tr key={p.name}><td><code>{p.name}</code></td><td>{p.figma ?? '—'}</td><td>{p.type ? <code className="break">{p.type}</code> : '—'}</td><td className="body-small">{p.description ?? ''}</td></tr>)}</tbody>
              </table>
            ) : <Empty icon="code" title="No props" />}
          </Card>
        )}
        {tab === 'quality' && (
          <div className="stack">
            {c.complete === false && <Banner tone="warning">Not complete: some Figma properties or variants are not in the code.</Banner>}
            {issues === 0 ? <Empty icon="check_circle" title="Nothing open">Every quality check passes.</Empty> : (
              <Card>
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
            <Card>
              <ol className="timeline">
                {c.history.map((h) => {
                  const st = ITEM_STATUS[h.status];
                  return (
                    <li key={h.id}>
                      <span className={`dot ${st.tone}`} aria-hidden="true" />
                      <div className="stack tight">
                        <p className="body-medium row wrap"><a href={href(id, 'changes', h.changeSet.id)}>{when(h.changeSet.created)}</a> <Status tone={st.tone} icon={st.icon}>{st.label}</Status>{h.kinds.map((k) => <KindChip key={k} kind={k} />)}</p>
                        <ul className="change-lines">{h.lines.slice(0, 3).map((l, i) => <li key={i}><ChangeLine text={l} /></li>)}</ul>
                        {h.decidedBy && <p className="body-small muted">by {h.decidedBy}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Card>
          ) : <Empty icon="history" title="No changes reviewed yet">Changes to it from Figma show here, with who approved them.</Empty>
        )}
      </div>
    </>
  );
}

export function ComponentsScreen({ id, name }: { id: string; name?: string }) {
  return name ? <Detail id={id} name={name} /> : <Registry id={id} />;
}
