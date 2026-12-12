// A project's Settings tab: its source (connect one, or what it is connected to), pairing the Figma plugin, keys, and
// the project itself (name, remove from the list).
import { Text } from '@wix/design-system';
import { useEffect, useRef, useState } from 'react';

import { post, type ProjectState, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { ago, Banner, Button, Card, Choice, copyText, Dialog, fmtSize, IconButton, Loading, Status, Switch, TextField, when } from '../ui.tsx';
import { DropZone, siteHost, type Source, SourceCards } from './new-project.tsx';
import { runJob } from './run.tsx';

type Targets = 'react' | 'web-components' | 'both';
const Output = ({ s }: { s: ProjectState }) => <>{s.config!.targets.map((t) => <span key={t.target}>{t.target === 'react' ? 'React' : 'Web Components'} → <code>{t.outDir}/</code> </span>)}</>;
const targetsOf = (s: ProjectState): { targets: Targets; dir: string } => ({
  targets: s.config!.targets.length > 1 ? 'both' : (s.config!.targets[0]?.target as Targets | undefined) ?? 'react', dir: s.config!.targets[0]?.outDir ?? 'storybook',
});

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
      toast(`Connected: ${d.fileName}${d.note ? `. ${d.note}` : ''}`, { label: 'Run everything', run: () => void runJob(id, 'check', {}, toast) });
      reload(); refresh();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); setProgress(undefined); }
  };
  return (
    <Card title="Connect a source" subtitle="Where the components come from. Nothing in the folder changes until you build." icon="link">
      <div className="stack">
        <SourceCards value={from} onPick={setFrom} />
        {from && <Choice label="Generate" value={targets} onChange={setTargets} options={[{ value: 'react', label: 'React' }, { value: 'web-components', label: 'Web Components' }, { value: 'both', label: 'Both' }]} />}
        {from === 'figma' && <DropZone title="Drop figma-export.zip here" hint="Or click to choose it. In Figma: Plugins → ds-sync → Export for ds-sync. Or pair the plugin below and send it from there." onFile={(f) => void upload(f)} busy={busy} progress={progress} />}
        {from === 'screen' && <>
          <TextField label="Screen link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link" />
          <Switch selected={ai} onChange={setAi} label="Claude names the repeated parts (at most $0.50)" />
          <div className="row"><Button icon="play" disabled={running || !/node-id=/.test(link)} onClick={() => void runJob(id, 'from-screen', { link: link.trim(), ai, budget: 0.5, ...out, everything: true }, toast)}>Read the screen and build</Button></div>
        </>}
        {from === 'website' && <>
          <div className="row wrap align-end">
            <TextField className="grow" label="Website address" value={site} onValue={setSite} placeholder="https://example.com" icon="language" />
            <TextField label="Pages" type="number" value={pages} onValue={setPages} />
          </div>
          <div className="row"><Button icon="play" disabled={running || !siteHost(site)} onClick={() => void runJob(id, 'from-website', { url: site.trim(), pages: Number(pages) || 10, ...out, everything: true }, toast)}>Read the website and build</Button></div>
        </>}
      </div>
    </Card>
  );
}

function SourceCard({ id, s }: { id: string; s: ProjectState }) {
  const { toast, job } = useApp();
  const [ai, setAi] = useState(false);
  const [pages, setPages] = useState('10');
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
            <Button kind="tonal" icon="refresh" onClick={() => void runJob(id, 'from-screen', { link: sc.link, ai, budget: 0.5, ...targetsOf(s) }, toast)} disabled={running}>Read the screen again</Button>
          </div>
        </div>
      </Card>
    );
  }
  if (ex?.website) {
    return (
      <Card title="Source: a website" subtitle="Screenshots of the site are what the Storybook is checked against." icon="language" actions={connected}>
        <div className="stack">
          <dl className="facts">
            <dt>Website</dt><dd><a href={ex.website.url} target="_blank" rel="noreferrer">{ex.website.url}</a></dd>
            <dt>Read</dt><dd>{when(ex.exportedAt)} · {ex.website.pages.length} page{ex.website.pages.length === 1 ? '' : 's'} · {ex.renders} screenshots</dd>
            <dt>Output</dt><dd><Output s={s} /></dd>
          </dl>
          <details className="more"><summary>Pages read</summary><ul className="plain-list">{ex.website.pages.map((p) => <li key={p}><code className="break">{p}</code></li>)}</ul></details>
          <div className="row wrap align-end">
            <TextField label="Pages to read" type="number" value={pages} onValue={setPages} />
            <Button kind="tonal" icon="refresh" onClick={() => void runJob(id, 'from-website', { url: ex.website!.url, pages: Number(pages) || 10, ...targetsOf(s) }, toast)} disabled={running}>Read the website again</Button>
          </div>
        </div>
      </Card>
    );
  }
  const connectLink = async () => {
    try { const d = await post<{ fileName: string }>(`/api/projects/${id}/setup`, { figmaLink: link.trim(), ...targetsOf(s) }); toast(`Connected: ${d.fileName}`); } catch (e) { toast((e as Error).message); }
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

function Keys({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  return (
    <Card title="Keys" subtitle="Kept in the project's .env on this computer, never shown again." icon="key">
      <div className="stack">
        <Key id={id} field="anthropicKey" label="Anthropic API key" set={s.keys.anthropic} placeholder="sk-ant-…" help={s.keys.anthropic ? 'AI steps use this key, with a spending cap on every call.' : s.claude ? 'Optional: AI steps use your Claude Code login now, with a spending cap on every call.' : 'For AI steps (suggestions, naming new parts, the agent test). Or install Claude Code and log in.'} reload={reload} />
        <Key id={id} field="figmaToken" label="Figma token" set={s.keys.figma} placeholder="figd_…" help="Optional, to read Figma through its API (CI). Not needed with the plugin or its export." reload={reload} />
      </div>
    </Card>
  );
}

export function PluginCard({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  const { toast } = useApp();
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!code) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [code]);
  const left = code ? Math.max(0, Math.round((code.expires - now) / 1000)) : 0;
  // A new connection means the code was used.
  const conns = s.pluginConnections.length;
  const seen = useRef(conns);
  useEffect(() => { if (code && conns > seen.current) { setCode(null); toast('The plugin is paired.'); } seen.current = conns; }, [conns, code, toast]);
  const create = async () => { try { const c = await post<{ code: string; expires: number }>(`/api/projects/${id}/pairing`); setNow(Date.now()); setCode(c); } catch (e) { toast((e as Error).message); } };
  const revoke = async () => { try { await post(`/api/projects/${id}/pairing/revoke`); toast('Plugin connections removed. Each file pairs again with a new code.'); reload(); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title="Figma plugin" subtitle="Designers send changes from Figma straight to this project. Pair each computer once." icon="plugin" actions={conns ? <Status tone="success" icon="check">{conns} paired</Status> : <Status tone="neutral">Optional</Status>}>
      <div className="stack">
        <ol className="steps">
          <li>In Figma desktop: <b>Plugins → Development → Import plugin from manifest…</b>, and choose {s.plugin ? <><code className="break">{s.plugin}</code> <IconButton icon="copy" label="Copy the path" size="tiny" onClick={() => void copyText(s.plugin!, toast)} /></> : <>the <code>manifest.json</code> in the <code>plugin/</code> folder of ds-sync</>}</li>
          <li>Open the plugin in your design system file → <b>Connection</b>, and type the code below.</li>
        </ol>
        {Number(location.port) > 4609 && <Banner tone="warning">The plugin looks for this app on ports 4600 to 4609; this one is on {location.port}. Close another ds-sync app so this one can use one of those, or use the plugin's <b>Save as .zip</b>.</Banner>}
        {code && left > 0 ? (
          <div className="pair-code" aria-live="polite">
            <span className="code mono" aria-label={`Pairing code ${code.code.split('').join(' ')}`}>{code.code}</span>
            <Text size="small" secondary>Valid {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · works once</Text>
          </div>
        ) : <div className="row"><Button icon="link" onClick={() => void create()}>Create pairing code</Button></div>}
        {conns > 0 && (
          <>
            <ul className="plain-list">
              {s.pluginConnections.map((c, i) => (
                <li key={i} className="row"><Text size="small" weight="bold">{c.fileName ?? 'A Figma file'}</Text><Text size="tiny" secondary>paired {ago(c.created)}{c.lastSeen ? ` · last seen ${ago(c.lastSeen)}` : ''}</Text></li>
              ))}
            </ul>
            <div className="row"><Button kind="text" icon="link_off" danger onClick={() => void revoke()}>Remove all connections</Button></div>
          </>
        )}
      </div>
    </Card>
  );
}

function ProjectCard({ id, s }: { id: string; s: ProjectState }) {
  const { toast, refresh } = useApp();
  const [name, setName] = useState(s.project.name);
  const [confirm, setConfirm] = useState(false);
  const rename = async () => { try { await post(`/api/projects/${id}/rename`, { name }); toast('Renamed.'); refresh(); } catch (e) { toast((e as Error).message); } };
  const remove = async () => { try { await post(`/api/projects/${id}/remove`); toast('Removed from the list. The folder is unchanged.'); refresh(); go('#/'); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title="Project" icon="folder">
      <div className="stack">
        <dl className="facts"><dt>Folder</dt><dd><code className="break">{s.project.dir}</code></dd><dt>ds-sync</dt><dd>v{s.version}</dd></dl>
        <div className="row align-end"><TextField className="grow" label="Name" value={name} onValue={setName} onEnter={() => void rename()} /><Button kind="tonal" onClick={() => void rename()} disabled={!name.trim() || name === s.project.name}>Rename</Button></div>
        <div className="row"><Button kind="text" icon="delete" danger onClick={() => setConfirm(true)}>Remove from the list</Button></div>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} headline="Remove this project from the list?" primary={{ label: 'Remove', onClick: () => void remove(), danger: true }}>
        <Text tagName="p">The folder and its files stay as they are; only the app forgets it, its change history included. You can add it again later.</Text>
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
        {(figma || !s.config) && <PluginCard id={id} s={s} reload={reload} />}
      </div>
      <div className="stack">
        <Keys id={id} s={s} reload={reload} />
        <ProjectCard id={id} s={s} />
      </div>
    </div>
  );
}
