// New project: one wizard for every way in (Projects, Screens, the Welcome page, the switcher).
//   1. What do you have?   a Figma design system, one Figma screen, a website, or a folder already set up
//   2. The source          the plugin's export; the screen's link (and export); the website's address
//   3. Where               name, folder (Choose…), React / Web Components / both
//   4. Create & build      makes the folder and the project, reads the source, runs everything, opens Activity
import { Box, Heading, LinearProgressBar, Stepper, Text } from '@wix/design-system';
import { type DragEvent, type ReactNode, useRef, useState } from 'react';

import { post, type ProjectSummary, uploadZip } from '../api.ts';
import { FolderField } from '../folder.tsx';
import { go, href, useRoute } from '../router.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, Choice, Icon, type IconName, Switch, TextField } from '../ui.tsx';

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
      <Icon name="upload_file" size={32} />
      <Text weight="bold">{title}</Text>
      <Text size="small" secondary>{hint}</Text>
      {busy && <div className="drop-progress"><LinearProgressBar value={Math.round((progress ?? 0) * 100)} light /></div>}
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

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

/** https://example.com/… → example.com (only http and https). */
export function siteHost(s: string): string | undefined {
  try { const u = new URL(s.trim()); return (/^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname === 'localhost')) ? u.host : undefined; } catch { return undefined; }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';

export type Source = 'figma' | 'screen' | 'website' | 'folder';
export const SOURCES: { id: Source; icon: IconName; title: string; text: string }[] = [
  { id: 'figma', icon: 'figma_file', title: 'A Figma design system', text: 'Components already exist in Figma. Export them with the ds-sync plugin.' },
  { id: 'screen', icon: 'web', title: 'One Figma screen', text: 'A design with no components yet. ds-sync finds the ones the screen uses.' },
  { id: 'website', icon: 'language', title: 'A website', text: 'A live site, no Figma at all. ds-sync reads its buttons, fields, cards and colours.' },
];

/** The three ways in, as cards (step 1, and the Welcome page). */
export function SourceCards({ value, onPick }: { value?: Source; onPick: (s: Source) => void }) {
  return (
    <div className="source-cards" role="radiogroup" aria-label="What do you have?">
      {SOURCES.map((s) => (
        <button key={s.id} type="button" role="radio" aria-checked={value === s.id} className={`source-card ${value === s.id ? 'on' : ''}`} onClick={() => onPick(s.id)}>
          <span className="source-icon"><Icon name={s.icon} size={24} /></span>
          <Text weight="bold">{s.title}</Text>
          <Text size="small" secondary>{s.text}</Text>
        </button>
      ))}
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <section className="wizard-section">
      <Heading size="small" as="h3">{title}</Heading>
      {subtitle && <Text size="small" secondary tagName="p">{subtitle}</Text>}
      <div className="stack">{children}</div>
    </section>
  );
}

export function NewProject() {
  const route = useRoute();
  const { toast, refresh, job } = useApp();
  const initial = route.query.get('from') as Source | null;
  const [from, setFrom] = useState<Source | undefined>(initial && ['figma', 'screen', 'website', 'folder'].includes(initial) ? initial : undefined);
  const [step, setStep] = useState(from ? 1 : 0);
  const [file, setFile] = useState<File>();
  const [later, setLater] = useState(false);
  const [link, setLink] = useState('');
  const [ai, setAi] = useState(false);
  const [site, setSite] = useState('');
  const [pages, setPages] = useState('10');
  const [name, setName] = useState('');
  const [dir, setDir] = useState('');
  const [targets, setTargets] = useState<'react' | 'web-components' | 'both'>('react');
  const [busy, setBusy] = useState<string>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const running = job?.status === 'running';

  const at = screenLink(link);
  const host = siteHost(site);
  const zipName = file?.name.replace(/\.zip$/i, '').replace(/[-_]?figma[-_]?export[-_]?/i, '').trim();
  const autoName = from === 'screen' ? (at ? `${at.fileName || 'Figma'} – screen ${at.nodeId}` : '') : from === 'website' ? (host ? `${host} (website)` : '') : from === 'figma' ? (zipName || '') : '';
  const theName = name.trim() || autoName;
  const autoDir = from === 'screen' ? (at ? `~/ds-sync-screens/${slug(`${at.fileName || 'figma'}-${at.nodeId}`)}` : '') : from === 'website' ? (host ? `~/ds-sync-screens/${slug(host)}` : '') : from === 'figma' && theName ? `~/ds-sync/${slug(theName)}` : '';
  const theDir = dir.trim() || autoDir;

  const sourceOk = from === 'figma' ? !!file || later : from === 'screen' ? !!at : from === 'website' ? !!host : from === 'folder';
  const whereOk = !!theDir && (from !== 'folder' || !!dir.trim());
  const steps = from === 'folder' ? ['What you have', 'Folder'] : ['What you have', 'Source', 'Where', 'Create'];
  const last = steps.length - 1;
  const canNext = step === 0 ? !!from : from === 'folder' ? whereOk : step === 1 ? sourceOk : step === 2 ? whereOk : true;

  const pick = (s: Source) => { setFrom(s); setError(undefined); setStep(1); };

  const create = async () => {
    if (!from) return;
    setError(undefined);
    try {
      setBusy(from === 'folder' ? 'Adding…' : 'Making the project…');
      const p = await post<ProjectSummary>('/api/projects', { dir: theDir, name: theName || undefined, create: from !== 'folder' });
      refresh();
      if (from === 'folder') { toast(`Added ${p.name}.`); go(href(p.id, p.status === 'not-set-up' ? 'settings' : 'overview')); return; }
      const out = { targets, dir: 'storybook' };
      if (from === 'figma') {
        if (!file) { toast(`${p.name} is ready. Pair the Figma plugin to send its components.`); go(href(p.id, 'settings')); return; }
        setBusy('Uploading the export…');
        await uploadZip(`/api/projects/${p.id}/export?${new URLSearchParams(out)}`, file, setProgress);
        setBusy('Starting…');
        await post(`/api/projects/${p.id}/run`, { job: 'check', options: {} });
      } else if (from === 'screen') {
        if (file) { setBusy('Uploading the export…'); await uploadZip(`/api/projects/${p.id}/screen-source`, file, setProgress); }
        setBusy('Starting…');
        await post(`/api/projects/${p.id}/run`, { job: 'from-screen', options: { link: link.trim(), ai, budget: 0.5, ...out, everything: true } });
      } else {
        setBusy('Starting…');
        await post(`/api/projects/${p.id}/run`, { job: 'from-website', options: { url: site.trim(), pages: Number(pages) || 10, ...out, everything: true } });
      }
      refresh();
      toast(`${p.name}: building. This takes a few minutes.`);
      go(href(p.id, 'activity'));
    } catch (e) { setError((e as Error).message); } finally { setBusy(undefined); setProgress(undefined); }
  };

  const source = (
    <>
      {from === 'figma' && (
        <Section title="The export from Figma" subtitle={<>In your design system file: <b>Plugins → ds-sync → Export for ds-sync</b>, then drop the .zip here. Tick <b>Include variant renders</b> there for the visual check.</>}>
          {!later && <DropZone title={file ? file.name : 'Drop figma-export.zip here'} hint={file ? `${(file.size / 1e6).toFixed(1)} MB · click to choose another` : 'Or click to choose it.'}
            onFile={(f) => (/\.zip$/i.test(f.name) ? setFile(f) : toast('Choose the .zip the ds-sync plugin saved.'))} busy={busy === 'Uploading the export…'} progress={progress} />}
          <Switch selected={later} onChange={(v) => { setLater(v); if (v) setFile(undefined); }} label="I'll send it from the plugin later (pair it in the project's Settings)" />
        </Section>
      )}
      {from === 'screen' && <>
        <Section title="The screen's link" subtitle={<>In Figma, select the screen's frame, then right-click → <b>Copy link</b>.</>}>
          <TextField label="Screen link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link" autoFocus
            error={link.trim() && !at ? 'This needs a figma.com/design link with ?node-id= (select the frame first, then Copy link).' : undefined} />
        </Section>
        <Section title="The file (recommended)" subtitle={<>In the same file: <b>Plugins → ds-sync → Export</b> with the pages that hold the screen and its components. Without it, ds-sync reads Figma through its API, which needs a Figma token and allows only a few reads on Starter plans.</>}>
          <DropZone title={file ? file.name : 'Drop the plugin\'s export here'} hint={file ? `${(file.size / 1e6).toFixed(1)} MB · click to choose another` : 'Optional. Or click to choose it.'}
            onFile={(f) => (/\.zip$/i.test(f.name) ? setFile(f) : toast('Choose the .zip the ds-sync plugin saved.'))} busy={busy === 'Uploading the export…'} progress={progress} />
          <Switch selected={ai} onChange={setAi} label="Claude decides which repeated parts are components and names them (at most $0.50)" />
        </Section>
      </>}
      {from === 'website' && (
        <Section title="The website" subtitle="ds-sync opens it in a browser and reads its buttons, links, fields, badges and cards, with every look they come in, and its colours and spacing. Public pages only: nothing is clicked or submitted. The first time, it downloads a browser (about 150 MB).">
          <TextField label="Address" value={site} onValue={setSite} placeholder="https://example.com" icon="language" autoFocus error={site.trim() && !host ? 'An address like https://example.com.' : undefined} />
          <TextField label="Pages to read" type="number" value={pages} onValue={setPages} supporting="The address and up to this many linked pages on the same site (1 to 30)." />
        </Section>
      )}
    </>
  );

  const where = (
    <Section title={from === 'folder' ? 'The folder' : 'Where it goes'} subtitle={from === 'folder' ? 'A folder that already has a ds-sync project (a ds-sync.config.json), or any design system repository to set up next.' : 'A new folder in your home folder, unless you choose one.'}>
      <TextField label="Name" value={name} onValue={setName} placeholder={autoName || 'My design system'} supporting={autoName && !name ? `Empty: "${autoName}"` : undefined} />
      <FolderField value={dir} onValue={setDir} placeholder={autoDir || '/Users/you/design-system'} supporting={autoDir && !dir ? `Empty: ${autoDir}` : 'Choose… opens your folders; or type the full path.'} />
      {from !== 'folder' && <Choice label="Generate" value={targets} onChange={setTargets} options={[{ value: 'react', label: 'React' }, { value: 'web-components', label: 'Web Components' }, { value: 'both', label: 'Both' }]} />}
    </Section>
  );

  const src = SOURCES.find((s) => s.id === from);
  const summary = (
    <Section title="Ready to create" subtitle="ds-sync makes the project, reads the source, then runs everything: generate, check every layer and fix what differs, story tests, visual check. It opens Activity so you can watch.">
      <dl className="facts">
        <dt>Source</dt><dd>{src?.title}{from === 'figma' ? ` · ${file?.name ?? 'sent from the plugin later'}` : from === 'screen' ? ` · ${at?.fileName || 'screen'} ${at?.nodeId ?? ''}` : from === 'website' ? ` · ${host}` : ''}</dd>
        <dt>Name</dt><dd>{theName}</dd>
        <dt>Folder</dt><dd><code className="break">{theDir}</code></dd>
        <dt>Generate</dt><dd>{targets === 'both' ? 'React and Web Components' : targets === 'react' ? 'React' : 'Web Components'}, in <code>storybook/</code></dd>
      </dl>
      {running && <Banner tone="info">Another job is running. This one starts when it ends.</Banner>}
    </Section>
  );

  return (
    <div className="wizard">
      <div className="wizard-head">
        <Heading size="large" as="h1">New project</Heading>
        <Text secondary tagName="p">Turn a Figma design system, a Figma screen or a website into a tested Storybook.</Text>
      </div>
      <div className="wizard-steps">
        <Stepper type="circle" fit="stretched" activeStep={step} onClick={(i) => { if (i < step) setStep(i); }}
          steps={steps.map((t, i) => ({ text: t, type: i < step ? 'completed' : i > step ? 'disabled' : 'normal' }))} />
      </div>
      <div className="wizard-body">
        {step === 0 && (
          <Section title="What do you have?">
            <SourceCards value={from} onPick={pick} />
            <Text size="small" secondary tagName="p">Or <a href="#/new?from=folder" onClick={(e) => { e.preventDefault(); pick('folder'); }}>add a folder that is already set up</a>.</Text>
          </Section>
        )}
        {step === 1 && from !== 'folder' && source}
        {((step === 2 && from !== 'folder') || (step === 1 && from === 'folder')) && where}
        {step === 3 && from !== 'folder' && summary}
        {error && <Banner tone="error">{error}</Banner>}
      </div>
      <div className="wizard-foot">
        {step > 0 ? <Button kind="tonal" size="medium" icon="arrow_back" onClick={() => setStep(step - 1)} disabled={!!busy}>Back</Button> : <Button kind="tonal" size="medium" href="#/">Cancel</Button>}
        <span className="grow" />
        {step === 0 ? null : step < last
          ? <Button size="medium" onClick={() => setStep(step + 1)} disabled={!canNext}>Next</Button>
          : <Button size="medium" icon={from === 'folder' ? 'add' : 'play'} onClick={() => void create()} disabled={!canNext || !!busy}>{busy ?? (from === 'folder' ? 'Add project' : from === 'figma' && !file ? 'Create project' : 'Create and build')}</Button>}
      </div>
      <Box />
    </div>
  );
}
