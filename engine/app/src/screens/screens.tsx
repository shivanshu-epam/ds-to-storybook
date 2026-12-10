// Screen → Storybook: its own section, apart from projects' setup. Paste one Figma screen's link, give ds-sync the
// file (the plugin's export), and it builds a Storybook of the components that screen uses: a new project, read, then
// Run everything. The screens built this way are listed below.
import { useState } from 'react';

import { post, type ProjectSummary, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, Card, Empty, Icon, PageHeader, Radio, Status, Switch, TextField } from '../ui.tsx';
import { DropZone } from './setup.tsx';
import { FolderField } from '../folder.tsx';

/** figma.com/design/<key>/<name>?node-id=1-2 → its parts (the same rule as the engine's). */
export function screenLink(link: string): { fileKey: string; nodeId: string; fileName: string } | undefined {
  try {
    const u = new URL(link.trim());
    if (!/(^|\.)figma\.com$/.test(u.hostname)) return undefined;
    const m = /\/(?:design|file|proto)\/([A-Za-z0-9]+)(?:\/branch\/([A-Za-z0-9]+))?(?:\/([^/?]+))?/.exec(u.pathname);
    const node = u.searchParams.get('node-id');
    if (!m || !node) return undefined;
    return { fileKey: m[2] ?? m[1]!, nodeId: node.replace(/-/g, ':'), fileName: decodeURIComponent(m[3] ?? '').replace(/-+/g, ' ').trim() };
  } catch { return undefined; }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'screen';

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="flow-step">
      <span className={`flow-num${done ? ' done' : ''}`} aria-hidden="true">{done ? <Icon name="check" size={18} /> : n}</span>
      <div className="flow-body">
        <h3 className="title-medium">{title}</h3>
        {children}
      </div>
    </section>
  );
}

function Build() {
  const { toast, refresh, job } = useApp();
  const [from, setFrom] = useState<'figma' | 'website'>('figma');
  const [link, setLink] = useState('');
  const [site, setSite] = useState('');
  const [pages, setPages] = useState('10');
  const [file, setFile] = useState<File>();
  const [name, setName] = useState('');
  const [dir, setDir] = useState('');
  const [targets, setTargets] = useState('react');
  const [ai, setAi] = useState(false);
  const [budget, setBudget] = useState('0.5');
  const [busy, setBusy] = useState<string>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const at = screenLink(link);
  const host = siteHost(site);
  const ready = from === 'figma' ? !!at : !!host;
  const running = job?.status === 'running';
  const autoName = from === 'figma' ? (at ? `${at.fileName || 'Figma'} – screen ${at.nodeId}` : '') : host ? `${host} (website)` : '';
  const theName = name.trim() || autoName;
  const autoDir = from === 'figma' ? (at ? `~/ds-sync-screens/${slug(`${at.fileName || 'figma'}-${at.nodeId}`)}` : '') : host ? `~/ds-sync-screens/${slug(host)}` : '';
  const theDir = dir.trim() || autoDir;

  const build = async () => {
    if (!ready) return;
    setError(undefined);
    try {
      setBusy('Making the project folder…');
      const p = await post<ProjectSummary>('/api/projects', { dir: theDir, name: theName, create: true });
      if (from === 'figma' && file) {
        setBusy('Uploading the Figma file…');
        await uploadZip(`/api/projects/${p.id}/screen-source`, file, setProgress);
      }
      setBusy('Starting…');
      if (from === 'figma') await post(`/api/projects/${p.id}/run`, { job: 'from-screen', options: { link: link.trim(), ai, budget: Number(budget) || 0.5, targets, dir: 'storybook', everything: true } });
      else await post(`/api/projects/${p.id}/run`, { job: 'from-website', options: { url: site.trim(), pages: Number(pages) || 10, targets, dir: 'storybook', everything: true } });
      refresh();
      toast(`${from === 'figma' ? 'Reading the screen' : 'Reading the website'}, then Run everything.`, { label: 'Watch', run: () => go(href(p.id, 'jobs')) });
      go(href(p.id, 'jobs'));
    } catch (e) { setError((e as Error).message); } finally { setBusy(undefined); setProgress(undefined); }
  };

  return (
    <Card title="Build a Storybook" icon="web" tip="For a design with no design system: ds-sync finds the components one Figma screen uses, or the components of a live website, and makes a Storybook of them. A project of its own; your other projects are not touched.">
      <div className="source-pick two" role="radiogroup" aria-label="Start from">
        {([
          ['figma', 'figma_file', 'A Figma screen', 'Paste the screen\'s link'],
          ['website', 'language', 'A website', 'Paste its address: no Figma needed'],
        ] as const).map(([v, icon, title, hint]) => (
          <button key={v} type="button" role="radio" aria-checked={from === v} className={`source${from === v ? ' on' : ''}`} onClick={() => { setFrom(v); setError(undefined); }}>
            <Icon name={icon} size={24} /><span className="title-small">{title}</span><span className="body-small muted">{hint}</span>
          </button>
        ))}
      </div>
      {from === 'figma' ? (
        <div className="flow">
          <Step n={1} title="The screen" done={!!at}>
            <p className="body-small muted">In Figma, select the screen's frame, then right-click → <b>Copy link</b>.</p>
            <TextField label="Screen link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link"
              error={link.trim() && !at ? 'This needs a figma.com/design link with ?node-id= (select the frame first, then Copy link).' : undefined} />
          </Step>
          <Step n={2} title="The Figma file" done={!!file}>
            <p className="body-small muted">In the same file: <b>Plugins → ds-sync → Export</b>, with the pages that hold the screen and its components, then drop the .zip here. Without it, ds-sync reads Figma through its API (needs a Figma token; Figma allows only a few reads on Starter plans).</p>
            <DropZone title={file ? file.name : 'Drop the plugin\'s export here'} hint={file ? `${(file.size / 1e6).toFixed(1)} MB · click to choose another` : 'Or click to choose it.'}
              onFile={(f) => (/\.zip$/i.test(f.name) ? setFile(f) : toast('Choose the .zip the ds-sync plugin saved.'))} busy={busy === 'Uploading the Figma file…'} progress={progress} />
          </Step>
          <Step n={3} title="New parts (optional)" done={ai}>
            <p className="body-small muted">Parts the screen repeats that are not components yet (a tag, a card, a list row…) are found either way. Claude can decide which of them really are components and name them, in one call with a spending cap. It uses your Claude Code login, or the Anthropic key in Settings.</p>
            <div className="row wrap">
              <Switch selected={ai} onChange={setAi} label="Claude picks and names the new parts" />
              {ai && <TextField label="At most (USD)" type="number" value={budget} onValue={setBudget} supporting="0.05 to 2" />}
            </div>
          </Step>
          <Where n={4} done={!!at} {...{ targets, setTargets, name, setName, dir, setDir, autoName, autoDir }} />
        </div>
      ) : (
        <div className="flow">
          <Step n={1} title="The website" done={!!host}>
            <p className="body-small muted">ds-sync opens the site in a browser, reads its buttons, links, fields, selects, checkboxes, badges, cards… with every look they come in, and its colours and spacing as tokens. Screenshots of the site are what the Storybook is then checked against. Public pages only: nothing is clicked or submitted.</p>
            <TextField label="Website address" value={site} onValue={setSite} placeholder="https://example.com" icon="language"
              error={site.trim() && !host ? 'An address like https://example.com.' : undefined} />
          </Step>
          <Step n={2} title="How much of it" done={!!host}>
            <div className="row wrap">
              <TextField label="Pages" type="number" value={pages} onValue={setPages} supporting="The address and up to this many linked pages on the same site (1–30)." icon="description" />
            </div>
            <p className="body-small muted">The first time, ds-sync also downloads a browser to read websites with (about 150 MB, once).</p>
          </Step>
          <Where n={3} done={!!host} {...{ targets, setTargets, name, setName, dir, setDir, autoName, autoDir }} />
        </div>
      )}
      {error && <Banner tone="error">{error}</Banner>}
      <div className="row wrap">
        <Button icon="play" onClick={() => void build()} disabled={!ready || !!busy || running}>{busy ?? 'Build the Storybook'}</Button>
        <span className="body-small muted">{running ? 'Another job is running: wait for it to finish.' : `Reads the ${from === 'figma' ? 'screen' : 'website'}, then generates, checks and opens Storybook.`}</span>
      </div>
    </Card>
  );
}

/** https://example.com/… → example.com (only http and https). */
function siteHost(s: string): string | undefined {
  try { const u = new URL(s.trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') || u.hostname === 'localhost' ? u.host : undefined; } catch { return undefined; }
}

function Where({ n, done, targets, setTargets, name, setName, dir, setDir, autoName, autoDir }: {
  n: number; done: boolean; targets: string; setTargets: (v: string) => void; name: string; setName: (v: string) => void; dir: string; setDir: (v: string) => void; autoName: string; autoDir: string;
}) {
  return (
    <Step n={n} title="Where it goes" done={done}>
      <div className="row wrap" role="radiogroup" aria-label="What to generate">
        <Radio name="screen-targets" value="react" checked={targets === 'react'} onChange={setTargets} label="React" />
        <Radio name="screen-targets" value="web-components" checked={targets === 'web-components'} onChange={setTargets} label="Web Components" />
        <Radio name="screen-targets" value="both" checked={targets === 'both'} onChange={setTargets} label="Both" />
      </div>
      <div className="row wrap">
        <TextField className="grow" label="Name" value={name} onValue={setName} placeholder={autoName || 'Checkout screen'} />
        <FolderField className="grow" value={dir} onValue={setDir} placeholder={autoDir || '~/ds-sync-screens/…'} />
      </div>
      <p className="body-small muted">Empty: named after it{autoDir ? <>, in <code>{autoDir}</code></> : ''}. A new folder in your home folder.</p>
    </Step>
  );
}

function Built() {
  const { projects } = useApp();
  const mine = (projects ?? []).filter((p) => p.screen || p.website);
  return (
    <Card title="Built here" icon="history">
      {!mine.length ? <Empty icon="web" title="None yet">The Storybooks you build from a screen or a website are listed here.</Empty> : (
        <ul className="screen-list">
          {mine.map((p) => (
            <li key={p.id}>
              <a className="screen-item" href={href(p.id)}>
                <span className="card-icon"><Icon name={p.website ? 'language' : 'web'} /></span>
                <span className="grow min0">
                  <span className="title-small ellipsis">{p.name}</span>
                  <span className="body-small muted ellipsis">{p.fileName ?? 'Not read yet'}</span>
                </span>
                <span className="body-small"><b>{p.components}</b> components</span>
                {p.failedJob ? <Status tone="error" icon="error">Failed</Status> : p.gates.length ? <Status tone="success" icon="check">Checked</Status> : <Status tone="neutral" icon="pending">Not run yet</Status>}
                <Icon name="chevron_right" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ScreensScreen() {
  return (
    <>
      <PageHeader title="Screen or website → Storybook" tip="Have a design or a live site but no design system? Start from one Figma screen, or from a website." />
      <div className="screens-page">
        <Build />
        <Built />
      </div>
    </>
  );
}
