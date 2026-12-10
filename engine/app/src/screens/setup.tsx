// Project setup: connect the Figma file (the plugin's export, or a link and a token), outputs, keys, pairing the plugin,
// and the project itself (name, remove).
import { type DragEvent, useEffect, useRef, useState } from 'react';

import { post, type ProjectState, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { runJob } from './overview.tsx';
import { useApi, useApp } from '../store.tsx';
import {
  ago, Banner, Button, Card, copyText, Dialog, fmtSize, Icon, Loading, PageHeader, Radio, Status, Switch, TextField, when,
} from '../ui.tsx';

/** A drop zone for the plugin's figma-export.zip. */
export function DropZone({ title, hint, onFile, busy, progress }: { title: string; hint: string; onFile: (f: File) => void; busy?: boolean; progress?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = (f: File | undefined) => { if (f) onFile(f); };
  return (
    <div
      className={`drop ${over ? 'over' : ''} ${busy ? 'busy' : ''}`} role="button" tabIndex={0} aria-label={`${title}. ${hint}`}
      onClick={() => !busy && input.current?.click()}
      onKeyDown={(e) => { if (!busy && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); input.current?.click(); } }}
      onDragOver={(e: DragEvent) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => { e.preventDefault(); setOver(false); if (!busy) take(e.dataTransfer.files[0]); }}
    >
      <md-ripple />
      <Icon name="upload_file" size={36} />
      <p className="title-medium">{title}</p>
      <p className="body-small muted">{hint}</p>
      {busy && <md-linear-progress value={progress ?? 0} indeterminate={progress === undefined || progress >= 1 || undefined} aria-label="Uploading" />}
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

function Connect({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  const { toast, refresh } = useApp();
  const [targets, setTargets] = useState('react');
  const [dir, setDir] = useState('storybook');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [from, setFrom] = useState<'figma' | 'screen' | 'screens' | 'website'>('figma');
  const [screenLink, setScreenLink] = useState('');
  const [ai, setAi] = useState(false);
  const [budget, setBudget] = useState('0.5');
  const [source, setSource] = useState<string>();
  const [site, setSite] = useState('');
  const [pages, setPages] = useState('10');
  const running = useApp().job?.status === 'running';
  const readSite = (url: string) => runJob(id, 'from-website', { url: url.trim(), pages: Number(pages) || 10, targets, dir: dir.trim() || 'storybook' }, toast);
  const readScreen = (l: string) => runJob(id, 'from-screen', { link: l.trim(), ai, budget: Number(budget) || 0.5, targets, dir: dir.trim() || 'storybook' }, toast);
  const uploadSource = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) { toast('Choose the .zip the ds-sync plugin saved.'); return; }
    setBusy(true);
    try {
      const d = await uploadZip<{ fileName: string; pages: number }>(`/api/projects/${id}/screen-source`, file, setProgress);
      setSource(`${d.fileName} (${d.pages} pages)`);
      toast(`Kept: ${d.fileName}. Now paste the screen's link.`);
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); setProgress(undefined); }
  };
  const upload = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) { toast('Choose the .zip the ds-sync plugin saved.'); return; }
    setBusy(true);
    try {
      const q = new URLSearchParams({ targets, dir: dir.trim() || 'storybook' });
      const d = await uploadZip<{ fileName: string; note?: string }>(`/api/projects/${id}/export?${q}`, file, setProgress);
      toast(`Connected: ${d.fileName}${d.note ? `. ${d.note}` : ''}`);
      reload(); refresh();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); setProgress(undefined); }
  };
  const connectLink = async () => {
    try {
      const d = await post<{ fileName: string }>(`/api/projects/${id}/setup`, { figmaLink: link.trim(), targets, dir: dir.trim() || 'storybook' });
      toast(`Connected: ${d.fileName}`);
      reload(); refresh();
    } catch (e) { toast((e as Error).message); }
  };
  const ex = s.figma.export;
  if (s.config?.files?.length) {
    const pr = s.config.project;
    return (
      <Card title={`Figma files (${s.config.files.length})`} icon="figma_file" tip="One design system in several Figma files: each is read as its own export (or through the API), then generated as one Storybook. Library components placed in another file are found by their key." actions={<Status tone="success" icon="check">Connected</Status>}>
        <div className="table-scroll">
          <table className="table">
            <thead><tr><th>File</th><th>Role</th><th>Read from</th><th>Last generate</th></tr></thead>
            <tbody>{s.config.files.map((f) => {
              const got = pr?.files.find((x) => x.id === f.id);
              return (
                <tr key={f.id}>
                  <td><b>{got?.fileName ?? f.id}</b> <span className="muted">({f.id})</span></td>
                  <td>{f.role}</td>
                  <td>{f.export ? (f.exportFound ? <code>{f.export}</code> : <span><code>{f.export}</code> <b>not found</b></span>) : <>the Figma API{s.keys.figma ? '' : <b> (no token)</b>}</>}</td>
                  <td>{got ? <code>{got.version}</code> : <span className="muted">not yet</span>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        {pr && <p className="body-medium">Library components found by key: <b>{pr.library.resolved}</b>{pr.library.unresolved.length ? <>; <b>{pr.library.unresolved.length}</b> in no file of the project ({pr.library.unresolved.slice(0, 3).map((u) => `${u.set} › ${u.layer}`).join('; ')})</> : null}.</p>}
        {pr?.conflicts.length ? <Banner tone="warning">{pr.conflicts.length} conflict{pr.conflicts.length === 1 ? '' : 's'} between files: {pr.conflicts.slice(0, 4).map((c) => `${c.name} (${c.files.join(' vs ')})`).join('; ')}{pr.conflicts.length > 4 ? '…' : ''}. The first file wins (figma.tokenPrecedence sets the order); the full list is in .ds-sync/project.json.</Banner> : null}
        <dl className="facts"><dt>Output</dt><dd>{s.config.targets.map((t) => <span key={t.target}>{t.target} → <code>{t.outDir}/</code> </span>)}</dd></dl>
      </Card>
    );
  }
  if (s.config && ex?.screen) {
    const sc = ex.screen;
    return (
      <Card title="Figma screen" icon="web" tip="The Storybook holds the components this one screen uses (whole sets, every variant, and what they use), plus the parts it repeats that were not components yet." actions={<Status tone="success" icon="check">Connected</Status>}>
        <dl className="facts">
          <dt>Screen</dt><dd><b>{sc.name}</b> · <a href={sc.link} target="_blank" rel="noreferrer">open in Figma</a></dd>
          <dt>Uses</dt><dd>{sc.used.filter((u) => !u.remote).map((u) => `${u.name} ×${u.uses}`).join(', ') || '—'}</dd>
          {sc.used.some((u) => u.remote) && <><dt>From a library</dt><dd>{sc.used.filter((u) => u.remote).map((u) => u.name).join(', ')} <span className="muted">(not included: they live in another file)</span></dd></>}
          <dt>New from repeated parts</dt><dd>{sc.newParts.length ? sc.newParts.join(', ') : 'none'}</dd>
          <dt>Read</dt><dd>{when(ex.exportedAt)} · {ex.renders} renders{sc.aiCost ? ` · Claude $${sc.aiCost.toFixed(2)}` : ''}</dd>
          <dt>Output</dt><dd>{s.config.targets.map((t) => <span key={t.target}>{t.target} → <code>{t.outDir}/</code> </span>)}</dd>
        </dl>
        <div className="row wrap">
          <Switch selected={ai} onChange={setAi} label="Claude names new parts" />
          <Button kind="tonal" icon="refresh" onClick={() => void readScreen(sc.link)} disabled={running}>Read the screen again</Button>
        </div>
      </Card>
    );
  }
  if (s.config && ex?.website) {
    return (
      <Card title="Website" icon="language" tip="The components were read from the website: its buttons, fields, cards… and colours. Screenshots of the site are what the Storybook is checked against." actions={<Status tone="success" icon="check">Connected</Status>}>
        <dl className="facts">
          <dt>Website</dt><dd><a href={ex.website.url} target="_blank" rel="noreferrer">{ex.website.url}</a></dd>
          <dt>Read</dt><dd>{when(ex.exportedAt)} · {ex.website.pages.length} page{ex.website.pages.length === 1 ? '' : 's'} · {ex.renders} screenshots</dd>
          <dt>Output</dt><dd>{s.config.targets.map((t) => <span key={t.target}>{t.target} → <code>{t.outDir}/</code> </span>)}</dd>
        </dl>
        <details className="more"><summary>Pages read</summary><ul className="body-small">{ex.website.pages.map((p) => <li key={p}><code className="break">{p}</code></li>)}</ul></details>
        <div className="row wrap">
          <TextField className="grow" label="Pages to read" type="number" value={pages} onValue={setPages} supporting="The address and up to this many linked pages on the same site (1–30)." icon="description" />
          <Button kind="tonal" icon="refresh" onClick={() => void readSite(ex.website!.url)} disabled={running}>Read the website again</Button>
        </div>
      </Card>
    );
  }
  if (s.config) {
    return (
      <Card title="Figma file" icon="figma_file" tip="New exports go through Changes, where they are approved per component." actions={<Status tone="success" icon="check">Connected</Status>}>
        {ex && !ex.error ? (
          <dl className="facts">
            <dt>File</dt><dd><b>{ex.fileName}</b></dd>
            <dt>Exported</dt><dd>{when(ex.exportedAt)} · plugin {ex.plugin} · {fmtSize(ex.size)}</dd>
            <dt>Variables</dt><dd>{ex.variables ? 'included' : 'not in this export'}</dd>
            <dt>Variant renders</dt><dd>{ex.renders ? `${ex.renders.toLocaleString()} (for the visual check)` : <b>not included</b>}</dd>
            <dt>Saved as</dt><dd><code>{ex.file}</code></dd>
          </dl>
        ) : ex?.error ? <Banner tone="error">{ex.error}</Banner> : (
          <dl className="facts"><dt>Figma file</dt><dd><code>{s.config.fileKey}</code> (read through the Figma API)</dd><dt>Token</dt><dd>{s.keys.figma ? 'set' : <b>not set</b>}</dd></dl>
        )}
        {ex && !ex.error && !ex.renders && <Banner tone="warning">This export has no variant renders, so the visual check is skipped. In the plugin, tick <b>Include variant renders</b> and send or upload again.</Banner>}
        <dl className="facts"><dt>Output</dt><dd>{s.config.targets.map((t) => <span key={t.target}>{t.target} → <code>{t.outDir}/</code> </span>)}</dd></dl>
        <div className="row wrap">
          <Button kind="tonal" icon="changes" href={href(id, 'changes')}>Upload a newer export</Button>
          {s.config.fileKey && !s.config.fileKey.startsWith('website-') && <Button kind="text" icon="open_in_new" href={`https://www.figma.com/design/${s.config.fileKey}/`} target="_blank">Open in Figma</Button>}
        </div>
      </Card>
    );
  }
  return (
    <Card title="Where do the components come from?" icon="figma_file" tip="A Figma design system, Figma screens with no components yet, or a live website. Each ends as the same kind of project.">
      <div className="stack">
        <div className="source-pick" role="radiogroup" aria-label="Start from">
          {([
            ['figma', 'figma_file', 'A Figma design system', 'Components already exist in Figma'],
            ['screen', 'web', 'One Figma screen', 'Paste its link: its components'],
            ['screens', 'grid_view', 'Figma screens', 'Designs, but no components yet'],
            ['website', 'language', 'A website', 'A live site, no Figma at all'],
          ] as const).map(([v, icon, title, hint]) => (
            <button key={v} type="button" role="radio" aria-checked={from === v} className={`source${from === v ? ' on' : ''}`} onClick={() => setFrom(v)}>
              <Icon name={icon} size={24} /><span className="title-small">{title}</span><span className="body-small muted">{hint}</span>
            </button>
          ))}
        </div>
        <div>
          <p className="label-large">What to generate</p>
          <div className="row wrap" role="radiogroup" aria-label="What to generate">
            <Radio name="targets" value="react" checked={targets === 'react'} onChange={setTargets} label="React" />
            <Radio name="targets" value="web-components" checked={targets === 'web-components'} onChange={setTargets} label="Web Components" />
            <Radio name="targets" value="both" checked={targets === 'both'} onChange={setTargets} label="Both" />
          </div>
        </div>
        <TextField label="Output folder" value={dir} onValue={setDir} supporting="Inside the project folder. The Storybook is generated here." icon="folder" />
        {from === 'screens' && (
          <ol className="steps body-medium">
            <li>In Figma, open the file with the screens, then <b>Plugins → ds-sync → Components</b>.</li>
            <li><b>Find components</b>: ds-sync lists the parts the screens repeat (buttons, fields, cards…) with their variants. Tick the ones to keep and name them.</li>
            <li><b>Make components</b>: they become real components on a new page, <i>Components (ds-sync)</i>. Check them there; change anything you like.</li>
            <li><b>Export</b> tab → <b>Export for ds-sync</b>, and drop the .zip below.</li>
          </ol>
        )}
        {from === 'screen' ? (
          <div className="stack">
            <p className="body-medium">Paste a screen's link (in Figma: select the frame, then <b>Copy link</b>). ds-sync finds every component the screen uses, with all their variants and the icons and parts they use, plus the parts the screen repeats that are not components yet. Claude can then decide which of those are components and name them.</p>
            <TextField label="Screen link" value={screenLink} onValue={setScreenLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link" onEnter={() => screenLink.trim() && void readScreen(screenLink)} />
            <DropZone title={source ? `Reading from ${source}` : 'Drop the plugin\'s export of that file (recommended)'} hint="Plugins → ds-sync → Export, with the pages that hold the screen and its components. Without it, ds-sync uses the Figma API (needs a token; Figma limits how often)." onFile={(f) => void uploadSource(f)} busy={busy} progress={progress} />
            <div className="row wrap">
              <Switch selected={ai} onChange={setAi} label="Claude picks and names the new parts" />
              {ai && <TextField label="At most (USD)" type="number" value={budget} onValue={setBudget} supporting="One capped call: your Claude Code login or ANTHROPIC_API_KEY" />}
            </div>
            <div className="row"><Button icon="play" onClick={() => void readScreen(screenLink)} disabled={running || !/figma\.com\/.*node-id=/.test(screenLink)}>Read the screen</Button><span className="body-small muted">Then Run everything.</span></div>
          </div>
        ) : from === 'website' ? (
          <div className="stack">
            <p className="body-medium">ds-sync opens the website in a browser, reads its buttons, links, fields, badges, cards… with every look they come in, and its colours and spacing as tokens. Screenshots of the site are what the Storybook is then checked against. Public pages only; nothing is clicked or submitted.</p>
            <div className="row wrap">
              <TextField className="grow" label="Website address" value={site} onValue={setSite} placeholder="https://example.com" icon="language" onEnter={() => site.trim() && void readSite(site)} />
              <TextField label="Pages" type="number" value={pages} onValue={setPages} supporting="Up to 30" />
            </div>
            <div className="row"><Button icon="play" onClick={() => void readSite(site)} disabled={running || !/^https?:\/\/\S+/.test(site.trim())}>Read the website</Button><span className="body-small muted">The first time, it also downloads a browser (about 150 MB). Then Run everything.</span></div>
          </div>
        ) : <DropZone title="Drop figma-export.zip here" hint="Or click to choose it. In Figma: Plugins → ds-sync → Export for ds-sync." onFile={(f) => void upload(f)} busy={busy} progress={progress} />}
        {from === 'figma' && <details className="more">
          <summary className="label-large">Automatic sync (optional): a Figma link and token instead</summary>
          <div className="stack">
            <p className="body-small muted">Not needed: the export (or the paired plugin) has everything, and the app reads the file's link from it. A link and token are only for reading Figma through its API without the plugin, as CI does.</p>
            <TextField label="Figma file link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…" onEnter={() => void connectLink()} />
            <div className="row"><Button kind="tonal" onClick={() => void connectLink()} disabled={!link.trim()}>Connect</Button><span className="body-small muted">Needs a Figma token (Keys, below).</span></div>
          </div>
        </details>}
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
      <div className="row"><span className="title-small grow">{label}</span><Status tone={set ? 'success' : 'neutral'} icon={set ? 'check' : 'key'}>{set ? 'Set' : 'Not set'}</Status></div>
      <p className="body-small muted">{help}</p>
      <div className="row">
        <TextField className="grow" label={set ? 'Replace with…' : 'Paste it here'} type="password" value={v} onValue={setV} placeholder={placeholder} onEnter={() => v.trim() && void save(v.trim())} />
        <Button kind="tonal" onClick={() => void save(v.trim())} disabled={!v.trim()}>Save</Button>
        {set && <Button kind="text" className="danger" onClick={() => void save('')}>Remove</Button>}
      </div>
    </div>
  );
}

function Keys({ id, s, reload }: { id: string; s: ProjectState; reload: () => void }) {
  return (
    <Card title="Keys" icon="key" tip="Saved in the project's .env on this computer (owner-only, git-ignored), never sent back to this page.">
      <div className="stack">
        <Key id={id} field="figmaToken" label="Figma token" set={s.keys.figma} placeholder="figd_…" help="Optional, for automatic sync through the Figma API (CI). Not needed with the plugin or its export." reload={reload} />
        <md-divider />
        <Key id={id} field="anthropicKey" label="Anthropic API key" set={s.keys.anthropic} placeholder="sk-ant-…" help={s.keys.anthropic ? 'AI steps use this key, with a spending cap on every call.' : s.claude ? 'Optional: AI steps use your Claude Code login now, with a spending cap on every call.' : 'For AI steps (proposals, the agent test). Or install Claude Code and log in.'} reload={reload} />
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
    <Card title="Figma plugin" icon="plugin" tip="Designers review changes in Figma and send them here. Pair each computer once." actions={conns ? <Status tone="success" icon="check">{conns} paired</Status> : undefined}>
      <div className="stack">
        <ol className="steps body-medium">
          <li>In Figma desktop: <b>Plugins → Development → Import plugin from manifest…</b>, and choose {s.plugin ? <><code className="break">{s.plugin}</code> <md-icon-button aria-label="Copy the path" onClick={() => void copyText(s.plugin!, toast)}><Icon name="copy" size={20} /></md-icon-button></> : <>the <code>manifest.json</code> in the <code>plugin/</code> folder of ds-sync</>}</li>
          <li>Open the plugin in your design system file → <b>Connection</b>, and type the code below.</li>
        </ol>
        <p className="body-small muted row"><Icon name="info" size={16} /> This app is on port <b>{location.port || '80'}</b>. The plugin looks on 4600 to 4609 and finds it there.</p>
        {Number(location.port) > 4609 && <Banner tone="warning">The plugin cannot reach this port. Close another ds-sync app so this one can use a port from 4600 to 4609, or use the plugin's <b>Save as .zip</b>.</Banner>}
        {code && left > 0 ? (
          <div className="pair-code" aria-live="polite">
            <span className="code mono" aria-label={`Pairing code ${code.code.split('').join(' ')}`}>{code.code}</span>
            <span className="body-small muted">Valid {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} · works once</span>
          </div>
        ) : <div className="row"><Button icon="link" onClick={() => void create()}>Create pairing code</Button></div>}
        {conns > 0 && (
          <>
            <p className="label-large">Paired</p>
            <md-list>
              {s.pluginConnections.map((c, i) => (
                <md-list-item key={i}>
                  <Icon name="plugin" slot="start" />
                  <div slot="headline">{c.fileName ?? 'A Figma file'}</div>
                  <div slot="supporting-text">Paired {ago(c.created)}{c.lastSeen ? ` · last seen ${ago(c.lastSeen)}` : ''}</div>
                </md-list-item>
              ))}
            </md-list>
            <div className="row"><Button kind="text" icon="link_off" className="danger" onClick={() => void revoke()}>Remove all connections</Button></div>
          </>
        )}
      </div>
    </Card>
  );
}

function ProjectCard({ id, s }: { id: string; s: ProjectState }) {
  const { toast, refresh, home } = useApp();
  const [name, setName] = useState(s.project.name);
  const [confirm, setConfirm] = useState(false);
  const rename = async () => { try { await post(`/api/projects/${id}/rename`, { name }); toast('Renamed.'); refresh(); } catch (e) { toast((e as Error).message); } };
  const remove = async () => { try { await post(`/api/projects/${id}/remove`); toast('Removed from the list. The folder is unchanged.'); refresh(); go('#/'); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title="Project" icon="folder">
      <div className="stack">
        <dl className="facts"><dt>Folder</dt><dd><code className="break">{s.project.dir}</code></dd><dt>ds-sync</dt><dd>v{s.version}</dd></dl>
        <div className="row"><TextField className="grow" label="Name" value={name} onValue={setName} onEnter={() => void rename()} /><Button kind="tonal" onClick={() => void rename()} disabled={!name.trim() || name === s.project.name}>Rename</Button></div>
        {id !== home && <div className="row"><Button kind="text" icon="delete" className="danger" onClick={() => setConfirm(true)}>Remove from the list</Button></div>}
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} icon="delete" headline="Remove this project from the list?"
        actions={<><Button kind="text" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => void remove()}>Remove</Button></>}>
        <p className="body-medium">The folder and its files stay as they are; only the app forgets it (its change history included). You can add it again later.</p>
      </Dialog>
    </Card>
  );
}

export function SetupScreen({ id }: { id: string }) {
  const { data: s, error, reload } = useApi<ProjectState>(`/api/projects/${id}/state`);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!s) return <Loading />;
  return (
    <>
      <PageHeader title="Project setup" back={href(id)} />
      <ol className="stepper" aria-label="Setup steps">
        {[
          { done: !!s.config, label: 'Connect Figma', hint: s.figma.export?.fileName ?? 'Upload the export' },
          { done: !!s.generated, label: 'Generate', hint: s.generated ? `${s.generated.components} components` : 'Run everything' },
          { done: s.pluginConnections.length > 0, label: 'Pair the plugin', hint: s.pluginConnections.length ? `${s.pluginConnections.length} paired` : 'Optional' },
          { done: s.keys.anthropic || !!s.claude, label: 'AI', hint: s.keys.anthropic ? 'API key set' : s.claude ? 'Claude Code login' : 'Optional' },
        ].map((x, i) => (
          <li key={x.label} className={x.done ? 'done' : ''}>
            <span className="n">{x.done ? <Icon name="check" size={16} /> : i + 1}</span>
            <span className="min0"><span className="title-small" style={{ display: 'block' }}>{x.label}</span><span className="body-small muted ellipsis" style={{ display: 'block' }}>{x.hint}</span></span>
          </li>
        ))}
      </ol>
      <div className="columns">
        <div className="stack">
          <Connect id={id} s={s} reload={reload} />
          <PluginCard id={id} s={s} reload={reload} />
        </div>
        <div className="stack">
          <Keys id={id} s={s} reload={reload} />
          <ProjectCard id={id} s={s} />
        </div>
      </div>
    </>
  );
}
