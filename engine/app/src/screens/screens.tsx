// Screen → Storybook: its own section, apart from projects' setup. Paste one Figma screen's link, give ds-sync the
// file (the plugin's export), and it builds a Storybook of the components that screen uses: a new project, read, then
// Run everything. The screens built this way are listed below.
import { useState } from 'react';

import { post, type ProjectSummary, uploadZip } from '../api.ts';
import { go, href } from '../router.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, Card, Empty, Icon, PageHeader, Radio, Status, Switch, TextField } from '../ui.tsx';
import { DropZone } from './setup.tsx';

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
  const [link, setLink] = useState('');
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
  const running = job?.status === 'running';
  const autoName = at ? `${at.fileName || 'Figma'} – screen ${at.nodeId}` : '';
  const theName = name.trim() || autoName;
  const theDir = dir.trim() || (at ? `~/ds-sync-screens/${slug(`${at.fileName || 'figma'}-${at.nodeId}`)}` : '');

  const build = async () => {
    if (!at) return;
    setError(undefined);
    try {
      setBusy('Making the project folder…');
      const p = await post<ProjectSummary>('/api/projects', { dir: theDir, name: theName, create: true });
      if (file) {
        setBusy('Uploading the Figma file…');
        await uploadZip(`/api/projects/${p.id}/screen-source`, file, setProgress);
      }
      setBusy('Starting…');
      await post(`/api/projects/${p.id}/run`, { job: 'from-screen', options: { link: link.trim(), ai, budget: Number(budget) || 0.5, targets, dir: 'storybook', everything: true } });
      refresh();
      toast('Reading the screen, then Run everything.', { label: 'Watch', run: () => go(href(p.id, 'jobs')) });
      go(href(p.id, 'jobs'));
    } catch (e) { setError((e as Error).message); } finally { setBusy(undefined); setProgress(undefined); }
  };

  return (
    <Card title="Build a Storybook from one screen" icon="web" tip="For a design with no design system: ds-sync takes the components one screen uses (every variant, and what they use) and the parts it repeats, and makes a Storybook of them. A project of its own; your other projects are not touched.">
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
        <Step n={4} title="Where it goes" done={!!at}>
          <div className="row wrap" role="radiogroup" aria-label="What to generate">
            <Radio name="screen-targets" value="react" checked={targets === 'react'} onChange={setTargets} label="React" />
            <Radio name="screen-targets" value="web-components" checked={targets === 'web-components'} onChange={setTargets} label="Web Components" />
            <Radio name="screen-targets" value="both" checked={targets === 'both'} onChange={setTargets} label="Both" />
          </div>
          <div className="row wrap">
            <TextField className="grow" label="Name" value={name} onValue={setName} placeholder={autoName || 'Checkout screen'} />
            <TextField className="grow" label="Folder" value={dir} onValue={setDir} placeholder={theDir || '~/ds-sync-screens/…'} />
          </div>
          <p className="body-small muted">Empty: named after the screen{theDir ? <>, in <code>{theDir}</code></> : ''}. A new folder in your home folder.</p>
        </Step>
      </div>
      {error && <Banner tone="error">{error}</Banner>}
      <div className="row wrap">
        <Button icon="play" onClick={() => void build()} disabled={!at || !!busy || running}>{busy ?? 'Build the Storybook'}</Button>
        <span className="body-small muted">{running ? 'Another job is running: wait for it to finish.' : 'Reads the screen, then generates, checks against Figma and opens Storybook.'}</span>
      </div>
    </Card>
  );
}

function Built() {
  const { projects } = useApp();
  const mine = (projects ?? []).filter((p) => p.screen);
  return (
    <Card title="Screens built" icon="history">
      {!mine.length ? <Empty icon="web" title="None yet">The Storybooks you build from a screen are listed here.</Empty> : (
        <ul className="screen-list">
          {mine.map((p) => (
            <li key={p.id}>
              <a className="screen-item" href={href(p.id)}>
                <span className="card-icon"><Icon name="web" /></span>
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
      <PageHeader title="Screen → Storybook" tip="Have a design but no design system? Start from one Figma screen." />
      <div className="screens-page">
        <Build />
        <Built />
      </div>
    </>
  );
}
