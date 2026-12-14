// A project's Settings tab: its source (connect one, or what it is connected to), the Figma plugin (connected in
// Integrations), keys, and the project itself (name, picture, delete).
import { FormField, Text } from '@wix/design-system';
import { useState } from 'react';

import { coverUrl, post, type ProjectState, setCover, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, Dialog, fmtSize, Loading, Segmented, Status, Switch, TextField, when } from '../ui.tsx';
import { aiBlocked, openAiSetup } from './ai-setup.tsx';
import { DropZone, PictureField, siteHost, type Source, SourceCards, TargetTiles } from './new-project.tsx';
import { refreshAction, runJob, targetsOf, type Targets } from './run.tsx';

const Output = ({ s }: { s: ProjectState }) => <>{s.config!.targets.map((t) => <span key={t.target}>{t.target === 'react' ? 'React' : 'Web Components'} → <code>{t.outDir}/</code> </span>)}</>;

/** A project with no source yet: the same three choices as New project. */
function ConnectSource({ id, reload }: { id: string; reload: () => void }) {
  const { toast, refresh, job } = useApp();
  const [from, setFrom] = useState<Source>();
  const [targets, setTargets] = useState<Targets>('react');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [link, setLink] = useState('');
  const [site, setSite] = useState('');
  const [pages, setPages] = useState('10');
  const [ai, setAi] = useState(false);
  const running = job?.status === 'running';
  const out = { targets, dir: 'storybook' };
  const upload = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) { toast('Choose the .zip the ds-sync plugin saved.'); return; }
    setBusy(true);
    try {
      const d = await uploadZip<{ fileName: string; note?: string }>(`/api/projects/${id}/export?${new URLSearchParams(out)}`, file, setProgress);
      toast(`Connected: ${d.fileName}${d.note ? `. ${d.note}` : ''}`);
      reload(); refresh(); go(href(id));
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); setProgress(undefined); }
  };
  return (
    <Card title="Connect a source" subtitle="Where the components come from. Nothing in the folder changes until you build." icon="link">
      <div className="stack">
        <SourceCards value={from} onPick={setFrom} />
        {from && <TargetTiles value={targets} onChange={setTargets} />}
        {from === 'figma' && <DropZone title="Drop figma-export.zip here" hint="Or click to choose it. In Figma: Plugins → ds-sync → Export for ds-sync. Or connect the plugin (below) and send it from there." onFile={(f) => void upload(f)} busy={busy} progress={progress} />}
        {from === 'screen' && <>
          <TextField label="Screen link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link" />
          <Switch selected={ai} onChange={setAi} label="Claude names the repeated parts (at most $0.50)" />
          <div className="row"><Button icon="play" disabled={running || !/node-id=/.test(link)} onClick={() => void runJob(id, 'from-screen', { link: link.trim(), ai, budget: 0.5, ...out, everything: true }, toast).then((ok) => ok && go(href(id)))}>Read the screen and build</Button></div>
        </>}
        {from === 'website' && <>
          <div className="row wrap align-end">
            <TextField className="grow" label="Website address" value={site} onValue={setSite} placeholder="https://example.com" icon="language" />
            <TextField label="Pages" type="number" value={pages} onValue={setPages} />
          </div>
          <div className="row"><Button icon="play" disabled={running || !siteHost(site)} onClick={() => void runJob(id, 'from-website', { url: site.trim(), pages: Number(pages) || 10, ...out, everything: true }, toast).then((ok) => ok && go(href(id)))}>Read the website and build</Button></div>
        </>}
      </div>
    </Card>
  );
}

function SourceCard({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job } = useApp();
  const [ai, setAi] = useState(false);
  const [pages, setPages] = useState('10');
  const [scope, setScope] = useState<'section' | 'site'>();
  const [link, setLink] = useState('');
  const running = job?.status === 'running';
  const ex = s.figma.export;
  const connected = <Status tone="success" icon="check">Connected</Status>;
  if (s.config?.files?.length) {
    const pr = s.config.project;
    return (
      <Card title={`Source: ${s.config.files.length} Figma files`} subtitle="One design system in several files, generated as one Storybook." icon="figma_file" actions={connected}>
        <div className="stack">
          <div className="table-scroll">
            <table className="table">
              <thead><tr><th>File</th><th>Role</th><th>Read from</th><th>Last build</th></tr></thead>
              <tbody>{s.config.files.map((f) => {
                const got = pr?.files.find((x) => x.id === f.id);
                return (
                  <tr key={f.id}>
                    <td><b>{got?.fileName ?? f.id}</b></td>
                    <td>{f.role}</td>
                    <td>{f.export ? (f.exportFound ? <code>{f.export}</code> : <span><code>{f.export}</code> <b>not found</b></span>) : <>the Figma API{s.keys.figma ? '' : <b> (no token)</b>}</>}</td>
                    <td>{got ? <code>{got.version}</code> : <span className="muted">not yet</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          {pr && <Text size="small" tagName="p">Library components found by key: <b>{pr.library.resolved}</b>{pr.library.unresolved.length ? <>; <b>{pr.library.unresolved.length}</b> in no file of the project</> : null}.</Text>}
          {pr?.conflicts.length ? <Banner tone="warning">{pr.conflicts.length} conflict{pr.conflicts.length === 1 ? '' : 's'} between files: {pr.conflicts.slice(0, 4).map((c) => `${c.name} (${c.files.join(' vs ')})`).join('; ')}{pr.conflicts.length > 4 ? '…' : ''}. The first file wins.</Banner> : null}
          <dl className="facts"><dt>Output</dt><dd><Output s={s} /></dd></dl>
        </div>
      </Card>
    );
  }
  if (ex?.screen) {
    const sc = ex.screen;
    return (
      <Card title="Source: a Figma screen" subtitle="The components this screen uses, whole, and the parts it repeats." icon="web" actions={connected}>
        <div className="stack">
          <dl className="facts">
            <dt>Screen</dt><dd><b>{sc.name}</b> · <a href={sc.link} target="_blank" rel="noreferrer">open in Figma</a></dd>
            <dt>Uses</dt><dd>{sc.used.filter((u) => !u.remote).map((u) => `${u.name} ×${u.uses}`).join(', ') || '—'}</dd>
            {sc.used.some((u) => u.remote) && <><dt>From a library</dt><dd>{sc.used.filter((u) => u.remote).map((u) => u.name).join(', ')} <span className="muted">(not included: they live in another file)</span></dd></>}
            <dt>New from repeated parts</dt><dd>{sc.newParts.length ? sc.newParts.join(', ') : 'none'}</dd>
            <dt>Read</dt><dd>{when(ex.exportedAt)} · {ex.renders} renders{sc.aiCost ? ` · Claude $${sc.aiCost.toFixed(2)}` : ''}</dd>
            <dt>Output</dt><dd><Output s={s} /></dd>
          </dl>
          <div className="row wrap">
            <Switch selected={ai} onChange={setAi} label="Claude names new parts" />
            <Button kind="tonal" icon="refresh" onClick={() => refreshAction({ id, name: s.project.name }, s, { ai })?.run?.()} disabled={running}>Read the screen again</Button>
          </div>
        </div>
      </Card>
    );
  }
  if (ex?.website) {
    const w = ex.website;
    const part = (() => { try { const u = new URL(w.url); return { host: u.host, path: u.pathname.replace(/\/+$/, '') }; } catch { return { host: w.url, path: '' }; } })();
    const f = w.found;
    const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    return (
      <Card title="Source: a website" subtitle="Screenshots of the site are what the Storybook is checked against." icon="language" actions={connected}>
        <div className="stack">
          <dl className="facts">
            <dt>Website</dt><dd><a href={ex.website.url} target="_blank" rel="noreferrer">{ex.website.url}</a></dd>
            <dt>Read</dt><dd>{when(ex.exportedAt)} · {ex.website.pages.length} page{ex.website.pages.length === 1 ? '' : 's'}{w.scope && w.scope !== '/' ? ` under ${w.scope}` : ''} · {ex.renders} screenshots</dd>
            {f && <><dt>Found</dt><dd>{plural(f.components, 'component')} ({plural(f.variants, 'variant')}), {plural(f.colors, 'colour')}, {plural(f.textStyles, 'text style')}, {plural(f.shadows, 'shadow')}, {plural(f.icons, 'icon')}{w.sections?.length ? `, ${plural(w.sections.length, 'page section')}` : ''}</dd></>}
            <dt>Names</dt><dd>{w.named?.by === 'claude' ? `By Claude (read-website skill)${w.named.cost ? `, $${w.named.cost.toFixed(2)}` : ''}` : 'By ds-sync\'s rules (how each thing is painted and used)'}</dd>
            <dt>Output</dt><dd><Output s={s} /></dd>
          </dl>
          <details className="more"><summary>Pages read</summary><ul className="plain-list">{ex.website.pages.map((p) => <li key={p}><code className="break">{p}</code></li>)}</ul></details>
          <div className="row wrap align-end">
            <TextField label="Pages to read" type="number" value={pages} onValue={setPages} />
            {part.path && (
              <FormField label="Which pages">
                <Segmented label="Which pages" size="small" value={scope ?? (w.scope === '/' ? 'site' : 'section')} onChange={setScope} options={[
                  { value: 'section', label: `Only ${part.host}${part.path}` },
                  { value: 'site', label: `All of ${part.host}` },
                ]} />
              </FormField>
            )}
          </div>
          <Switch selected={ai} onChange={setAi} label="Claude names and describes the components, colours, type and page sections (at most $0.50; values stay as measured)" />
          <div className="row">
            <Button kind="tonal" icon="refresh" onClick={() => refreshAction({ id, name: s.project.name }, s, { pages: Number(pages) || 10, ai, ...(scope ? { scope } : {}) })?.run?.()} disabled={running}>Read the website again</Button>
          </div>
        </div>
      </Card>
    );
  }
  const connectLink = async () => {
    try { const d = await post<{ fileName: string }>(`/api/projects/${id}/setup`, { figmaLink: link.trim(), ...targetsOf(s) }); toast(`Connected: ${d.fileName}`); go(href(id)); } catch (e) { toast((e as Error).message); }
  };
  return (
    <Card title="Source: a Figma design system" subtitle="New exports go through Changes, where you approve them per component." icon="figma_file" actions={connected}>
      <div className="stack">
        {ex && !ex.error ? (
          <dl className="facts">
            <dt>File</dt><dd><b>{ex.fileName}</b></dd>
            <dt>Exported</dt><dd>{when(ex.exportedAt)} · plugin {ex.plugin} · {fmtSize(ex.size)}</dd>
            <dt>Variables</dt><dd>{ex.variables ? 'included' : 'not in this export'}</dd>
            <dt>Variant renders</dt><dd>{ex.renders ? `${ex.renders.toLocaleString()} (for the visual check)` : <b>not included</b>}</dd>
            <dt>Output</dt><dd><Output s={s} /></dd>
          </dl>
        ) : ex?.error ? <Banner tone="error">{ex.error}</Banner> : (
          <dl className="facts"><dt>Figma file</dt><dd><code>{s.config!.fileKey}</code> (read through the Figma API)</dd><dt>Token</dt><dd>{s.keys.figma ? 'set' : <b>not set</b>}</dd><dt>Output</dt><dd><Output s={s} /></dd></dl>
        )}
        {ex && !ex.error && !ex.renders && <Banner tone="warning">This export has no variant renders, so the visual check is skipped. In the plugin, tick <b>Include variant renders</b> and send or upload again.</Banner>}
        <div className="row wrap">
          <Button kind="tonal" icon="upload" href={`${href(id, 'changes')}?upload=1`}>Upload a newer export</Button>
          {s.config!.fileKey && !s.config!.fileKey.startsWith('website-') && <Button kind="text" icon="open_in_new" href={`https://www.figma.com/design/${s.config!.fileKey}/`} target="_blank">Open in Figma</Button>}
        </div>
        <details className="more">
          <summary>Read Figma through its API instead (for CI)</summary>
          <div className="stack">
            <Text size="small" secondary tagName="p">Not needed with the plugin. A link and a Figma token let ds-sync read the file without it, as CI does.</Text>
            <div className="row wrap align-end">
              <TextField className="grow" label="Figma file link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…" onEnter={() => void connectLink()} />
              <Button kind="tonal" onClick={() => void connectLink()} disabled={!link.trim()}>Use this link</Button>
            </div>
          </div>
        </details>
      </div>
    </Card>
  );
}

function Key({ id, field, label, set, placeholder, help, reload }: { id: string; field: string; label: string; set: boolean; placeholder: string; help: string; reload: () => void }) {
  const { toast } = useApp();
  const [v, setV] = useState('');
  const save = async (value: string) => {
    try { await post(`/api/projects/${id}/keys`, { [field]: value }); setV(''); toast(value ? 'Saved to the project\'s .env (owner-only, git-ignored).' : 'Removed from .env.'); reload(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="key-row">
      <div className="row"><Text weight="bold" className="grow">{label}</Text><Status tone={set ? 'success' : 'neutral'} icon={set ? 'check' : 'key'}>{set ? 'Set' : 'Not set'}</Status></div>
      <Text size="small" secondary tagName="p">{help}</Text>
      <div className="row align-end">
        <TextField className="grow" label={set ? 'Replace with…' : 'Paste it here'} type="password" value={v} onValue={setV} placeholder={placeholder} onEnter={() => v.trim() && void save(v.trim())} />
        <Button kind="tonal" onClick={() => void save(v.trim())} disabled={!v.trim()}>Save</Button>
        {set && <Button kind="text" danger onClick={() => void save('')}>Remove</Button>}
      </div>
    </div>
  );
}

/** Claude for this project: where it stands, and the guided setup. */
function ClaudeCard({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  const blocked = aiBlocked(s.aiProblem);
  const ready = s.claude === true && !blocked && !!s.aiReady;
  const how = s.keys.anthropic ? 'with this project\'s API key' : 'with your Claude account';
  const state = ready ? 'Ready' : blocked ? 'Needs signing in again' : s.claude ? 'Installed, not tested yet' : 'Not set up';
  return (
    <Card title="Claude" icon="ai"
      subtitle={ready ? `Connected, ${how}. It checks what the scripts can't decide, within your spending caps.` : 'Claude checks what the scripts can\'t decide, and accepts the small differences. About two minutes to set up.'}
      actions={<Button kind={ready ? 'outline' : 'filled'} icon={ready ? 'play' : 'ai'} onClick={() => openAiSetup(id, reload)}>{ready ? 'Test or change' : 'Set up Claude'}</Button>}>
      <div className="stack">
        <div className="row"><Status tone={ready ? 'success' : blocked ? 'warning' : 'neutral'} icon={ready ? 'check' : blocked ? 'warning' : 'schedule'}>{state}</Status></div>
        {blocked && <Text size="small" secondary tagName="p">{s.aiProblem}</Text>}
      </div>
    </Card>
  );
}

function Keys({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  return (
    <Card title="Figma token" subtitle="Kept in the project's .env on this computer, never shown again." icon="key">
      <div className="stack">
        <Key id={id} field="figmaToken" label="Figma API token" set={s.keys.figma} placeholder="figd_…" help="Optional, to read Figma through its API (CI). Not needed with the plugin or its export." reload={reload} />
      </div>
    </Card>
  );
}

/** The Figma plugin in Settings: where it stands, and the way to Integrations, where it connects. */
function PluginLink({ id, s }: { id: string; s: ProjectState }) {
  const n = s.pluginConnections.length;
  return (
    <Card title="Figma plugin" icon="plugin" subtitle={n ? `${n} Figma file${n === 1 ? '' : 's'} connected: designers send changes from Figma.` : 'Designers send changes from Figma straight to this project.'}
      actions={<Button kind="outline" href={href(id, 'integrations')} icon="chevron_right" trailing>{n ? 'Manage' : 'Connect'}</Button>} />
  );
}

function ProjectCard({ id, s, onChange }: { id: string; s: ProjectState; onChange: () => void }) {
  const { toast, refresh } = useApp();
  const [name, setName] = useState(s.project.name);
  const [confirm, setConfirm] = useState(false);
  const rename = async () => { try { await post(`/api/projects/${id}/rename`, { name }); toast('Renamed.'); refresh(); } catch (e) { toast((e as Error).message); } };
  const remove = async () => { try { await post(`/api/projects/${id}/remove`); toast(`Deleted ${s.project.name} from ds-sync. Its folder is still on your disk.`); refresh(); go('#/'); } catch (e) { toast((e as Error).message); } };
  const picture = async (f: File | null) => { try { await setCover(id, f); toast(f ? 'Picture saved.' : 'The card shows a render from the design again.'); onChange(); refresh(); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title="Project" icon="folder">
      <div className="stack">
        <dl className="facts"><dt>Folder</dt><dd><code className="break">{s.project.dir}</code></dd><dt>ds-sync</dt><dd>v{s.version}</dd></dl>
        <div className="row align-end"><TextField className="grow" label="Name" value={name} onValue={setName} onEnter={() => void rename()} /><Button kind="tonal" onClick={() => void rename()} disabled={!name.trim() || name === s.project.name}>Rename</Button></div>
        <PictureField file={null} onFile={(f) => void picture(f)} current={coverUrl(id)} onReset={s.picture ? () => void picture(null) : undefined} />
        <div className="row"><Button kind="text" icon="delete" danger onClick={() => setConfirm(true)}>Delete project</Button></div>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} headline={`Delete ${s.project.name}?`} primary={{ label: 'Delete', onClick: () => void remove(), danger: true }}>
        <Text tagName="p">It leaves your projects, with its history of changes and runs.</Text>
        <Text tagName="p">Its folder stays on your disk, untouched: <code className="break">{s.project.dir}</code>. To bring it back: New project → A folder already set up.</Text>
      </Dialog>
    </Card>
  );
}

export function SetupScreen({ id }: { id: string }) {
  const { data: s, error, reload } = useApi<ProjectState>(`/api/projects/${id}/state`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  const figma = !!s.config && !s.figma.export?.website && !s.figma.export?.screen;
  return (
    <div className="columns">
      <div className="stack">
        {s.config ? <SourceCard id={id} s={s} /> : <ConnectSource id={id} reload={reload} />}
        {(figma || !s.config) && <PluginLink id={id} s={s} />}
      </div>
      <div className="stack">
        <ProjectCard id={id} s={s} onChange={reload} />
        <ClaudeCard id={id} s={s} reload={reload} />
        <Keys id={id} s={s} reload={reload} />
      </div>
    </div>
  );
}
