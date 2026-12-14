// Components: the registry as a gallery of Figma's renders (or a table), with how many are in sync, and a page per
// component: its variants as renders, its API, what is open in quality, and its history of reviewed changes.
import { Heading, Text } from '@wix/design-system';
import { useMemo, useState } from 'react';

import type { ComponentDetail, ProjectState, RegistryRow } from '../api.ts';
import { href } from '../router.ts';
import { useApi } from '../store.tsx';
import {
  Banner, Button, Card, Empty, Icon, Inline, ITEM_STATUS, Loading, plural, Segmented, Select, Status, Tabs, Tag, TextField, type Tone, when,
} from '../ui.tsx';
import { ChangeLine, KindChip, renderUrl, StackBar, Thumb } from '../viz.tsx';
import { AiSuggestions, ComponentSuggestions } from './suggestions.tsx';

const STATUS: Record<RegistryRow['status'], { label: string; tone: Tone; icon: 'check_circle' | 'pending' | 'warning' | 'check' }> = {
  synced: { label: 'In sync', tone: 'success', icon: 'check_circle' },
  'change-pending': { label: 'Change waiting', tone: 'warning', icon: 'pending' },
  approved: { label: 'Approved, not applied', tone: 'info', icon: 'check' },
  drift: { label: 'Rejected change', tone: 'neutral', icon: 'warning' },
};
type Filter = 'all' | 'attention' | 'issues' | 'blocks' | 'ai';
const VIEW_KEY = 'ds-sync-components-view';

function Registry({ id }: { id: string }) {
  const { data, error } = useApi<RegistryRow[]>(`/api/projects/${id}/registry`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  // An export without renders: no thumbnails to ask for (hundreds of requests that would all miss).
  const thumb = (r: RegistryRow) => (s?.figma.export?.renders && r.figma[0] ? renderUrl(id, r.figma[0].id) : null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [view, setView] = useState<'grid' | 'table'>(() => (localStorage.getItem(VIEW_KEY) as 'grid' | 'table' | null) ?? 'grid');
  // A component with a suggestion from Claude waiting (its Figma sets name the proposals).
  const suggested = new Set((s?.proposals ?? []).map((p) => p.set));
  const hasAi = (r: RegistryRow) => r.figma.some((f) => f.name && suggested.has(f.name));
  const match = (r: RegistryRow, f: Filter) => (f === 'attention' ? r.status !== 'synced' : f === 'issues' ? r.open > 0 || r.knownIssues > 0 : f === 'blocks' ? r.buildingBlock : f === 'ai' ? hasAi(r) : true);
  const rows = useMemo(() => (data ?? []).filter((r) => match(r, filter) && (!q || `${r.name} ${r.title ?? ''} ${r.figma.map((f) => f.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [data, q, filter, s]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!data) return <Loading />;
  const by = (s: RegistryRow['status']) => data.filter((r) => r.status === s).length;
  const setV = (v: 'grid' | 'table') => { setView(v); localStorage.setItem(VIEW_KEY, v); };
  return (
    <>
      {s?.generated && data.length > 0 && <AiSuggestions id={id} s={s} />}
      {data.length === 0 ? <section className="list-card"><Empty icon="components" title="Nothing generated yet">Build the Storybook (from Home) and its components are listed here.</Empty></section> : (
        <section className="list-card" aria-label="Components">
          <div className="list-toolbar toolbar">
            <div className="search"><TextField label="" placeholder={`Search ${plural(data.length, 'component')}`} value={q} onValue={setQ} icon="search" /></div>
            <Select className="filter" value={filter} onValue={(v) => setFilter(v as Filter)}
              options={([['all', 'All'], ['attention', 'Not in sync'], ['issues', 'With open items'], ['blocks', 'Building blocks'], ...(suggested.size ? [['ai', 'AI suggestion waiting']] as const : [])] as const).map(([f, label]) => ({ value: f, label: `${label} · ${data.filter((r) => match(r, f)).length}` }))} />
            <span className="grow" />
            <StackBar label="Sync status" legend={false} height={8} parts={(Object.keys(STATUS) as RegistryRow['status'][]).map((s) => ({ value: by(s), label: STATUS[s].label, tone: STATUS[s].tone }))} />
            <Text size="tiny" secondary>{by('synced')} of {data.length} in sync</Text>
            <Segmented label="View" value={view} onChange={setV} options={[{ value: 'grid', label: 'Gallery', icon: 'grid_view' }, { value: 'table', label: 'Table', icon: 'view_list' }]} />
          </div>
          {!rows.length ? <Empty icon="search" title="No component matches" /> : view === 'grid' ? (
            <div className="comp-grid card-pad">
              {rows.map((r) => {
                const st = STATUS[r.status];
                const issues = r.open + r.knownIssues;
                return (
                  <a key={r.name} className="comp-tile" href={href(id, 'components', r.name)}>
                    <Thumb src={thumb(r)} alt="" size="lg" />
                    {issues > 0 && <span className="comp-flag"><Status tone="warning" icon="warning">{issues}</Status></span>}
                    {hasAi(r) && <span className="comp-ai ai-chip" title="Claude suggested something: open it to accept or reject">AI</span>}
                    <span className="comp-tile-body">
                      <Text size="small" weight="bold" ellipsis>{r.name}</Text>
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
            <div className="table-scroll">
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
                          {hasAi(r) && <> <span className="ai-chip" title="Claude suggested something">AI</span></>}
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
            </div>
          )}
        </section>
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
          {set.variants.length > 12 && <div><Button kind="text" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${set.variants.length}`}</Button></div>}
        </>
      )}
    </div>
  );
}

function Detail({ id, name }: { id: string; name: string }) {
  const { data: c, error } = useApi<ComponentDetail>(`/api/projects/${id}/registry/${encodeURIComponent(name)}`);
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const [tab, setTab] = useState('overview');
  if (error) return <div className="stack"><a className="back-link" href={href(id, 'components')}><Icon name="arrow_back" size={18} />All components</a><Banner tone="error">{error}</Banner></div>;
  if (!c) return <Loading />;
  const issues = c.open.length + (c.knownIssues?.length ?? 0);
  const variants = c.sets.reduce((n, s) => n + s.variants.length, 0);
  return (
    <>
      <div className="detail-head">
        <a className="back-link" href={href(id, 'components')}><Icon name="arrow_back" size={18} />All components</a>
        <div className="row wrap">
          <Heading size="medium" as="h2">{c.name}</Heading>
          {issues > 0 && <Status tone="warning" icon="pending">{plural(issues, 'open item')}</Status>}
          <span className="grow" />
          {c.figmaUrl && <Button kind="tonal" icon="open_in_new" href={c.figmaUrl} target="_blank">Figma</Button>}
          {c.storybook && <Button kind="tonal" icon="open_in_new" href={c.storybook} target="_blank">Storybook</Button>}
        </div>
        <Text size="small" secondary tagName="p">{[c.title, plural(c.props?.length ?? 0, 'prop'), variants ? plural(variants, 'variant') : '', c.sets[0]?.page].filter(Boolean).join(' · ')}</Text>
      </div>
      {s && <ComponentSuggestions id={id} s={s} sets={c.sets.map((x) => x.name)} />}
      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' }, { id: 'api', label: 'Props' },
        { id: 'quality', label: 'Open items', badge: issues || undefined }, { id: 'history', label: 'History' },
      ]} />
      <div className="tab-panel">
        {tab === 'overview' && (
          <div className="columns">
            <Card title="Variants in Figma" icon="grid_view" subtitle={s?.figma.export?.renders ? undefined : 'This export has no renders. In the plugin, tick Include variant renders to see each variant here.'}>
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
          <Card flush>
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
