// New project: the one way to start a project (from Projects, or the Welcome page). Laid out like every other page
// (same width, same heading), each step one card:
//   1. What you have   three tiles in a row, each with its picture: a Figma design system, one Figma screen, a website
//                      (or a folder that is already a ds-sync project)
//   2. Source          the plugin's export; the screen's link (and export); the website's address
//   3. Details         one form: name and folder on the left, the picture on the right; then what to generate, as tiles
//                      with the React and Web Components logos
//   4. Create          from → to, then the facts as small tiles (folder, code, time, cost) and what happens next
import { FormField, ImageViewer, LinearProgressBar, Stepper, Text, Thumbnail } from '@wix/design-system';
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';

import { post, type ProjectSummary, setCover, uploadZip } from '../api.ts';
import { DesignSystemArt, FigmaLogo, FolderArt, ScreenArt, StorybookLogo, TargetArt, WebsiteArt } from '../art.tsx';
import { FolderField } from '../folder.tsx';
import { go, href, useRoute } from '../router.ts';
import { useApp } from '../store.tsx';
import { Banner, Button, Icon, type IconName, PageHeader, Segmented, Switch, TextField } from '../ui.tsx';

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
      <Icon name="folder_zip" size={32} />
      <Text weight="bold">{title}</Text>
      <Text size="small" secondary>{hint}</Text>
      {busy && <div className="drop-progress"><LinearProgressBar value={Math.round((progress ?? 0) * 100)} light /></div>}
      <input ref={input} type="file" accept=".zip,application/zip" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

/** A file as an address the page can show, while it is chosen. */
function useFileUrl(file: File | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) { setUrl(undefined); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

/** Whether a picture's address loads (a project without a picture or a render answers 404). */
function useLoads(src: string | undefined): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    setOk(false);
    if (!src) return;
    const img = new Image();
    img.onload = () => setOk(true);
    img.src = src;
    return () => { img.onload = null; };
  }, [src]);
  return ok;
}

/** A project's picture, as a form field like the others: chosen here (PNG, JPEG, WebP or GIF, at most 4 MB), or a
 *  render from its design. */
export function PictureField({ file, onFile, current, onReset, height = 172 }: { file: File | null; onFile: (f: File | null) => void; current?: string; onReset?: () => void; height?: number }) {
  const { toast } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const url = useFileUrl(file);
  const loads = useLoads(file ? undefined : current);
  const take = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|gif)$/.test(f.type)) { toast('Choose a PNG, JPEG, WebP or GIF picture.'); return; }
    if (f.size > 4e6) { toast('The picture is larger than 4 MB.'); return; }
    onFile(f);
  };
  const pick = () => input.current?.click();
  const shown = url ?? (current && loads ? current : undefined);
  const remove = file ? () => onFile(null) : onReset;
  return (
    <div className="field picture-field">
      <FormField label="Picture" suffix={<Text size="small" secondary>Optional</Text>}>
        <ImageViewer imageUrl={shown} width="100%" height={height} fit="cover" onAddImage={pick} onUpdateImage={pick}
          onRemoveImage={remove} showRemoveButton={!!remove} addImageInfo="Add a picture" updateImageInfo="Choose another picture"
          removeImageInfo={file ? 'Remove' : 'Use a render from the design'} />
      </FormField>
      <Text size="tiny" secondary tagName="p" className="field-help">{shown && !file && !onReset ? 'Now: a render from the design. ' : ''}Shown on the project's card. PNG, JPEG, WebP or GIF, up to 4 MB.</Text>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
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
export const SOURCES: { id: Source; icon: IconName; title: string; text: string; art: () => ReactNode }[] = [
  { id: 'figma', icon: 'figma_file', title: 'A Figma design system', text: 'Components already made in Figma, exported with the ds-sync plugin.', art: () => <DesignSystemArt /> },
  { id: 'screen', icon: 'web', title: 'One Figma screen', text: 'A design with no components yet. ds-sync finds the parts it repeats.', art: () => <ScreenArt /> },
  { id: 'website', icon: 'language', title: 'A website', text: 'No Figma at all. ds-sync reads the site\'s buttons, fields, cards and colours.', art: () => <WebsiteArt /> },
];

/** The three ways in, as tiles in a row (step 1, Welcome, and a project with no source). */
export function SourceCards({ value, onPick }: { value?: Source; onPick: (s: Source) => void }) {
  return (
    <div className="tiles three" role="radiogroup" aria-label="What do you have?">
      {SOURCES.map((s) => (
        <Thumbnail key={s.id} ariaLabel={s.title} selected={value === s.id} onClick={() => onPick(s.id)} image={s.art()} title={s.title} description={s.text} contentAlignment="top" />
      ))}
    </div>
  );
}

export type Targets = 'react' | 'web-components' | 'both';
const TARGETS: { id: Targets; title: string; text: string }[] = [
  { id: 'react', title: 'React', text: 'Components and stories in React' },
  { id: 'web-components', title: 'Web Components', text: 'Custom elements, for any framework or Drupal' },
  { id: 'both', title: 'Both', text: 'React and Web Components, side by side' },
];
export const targetLabel = (t: Targets) => (t === 'both' ? 'React and Web Components' : t === 'react' ? 'React' : 'Web Components');

/** What to generate, as tiles with the logos. */
export function TargetTiles({ value, onChange }: { value: Targets; onChange: (t: Targets) => void }) {
  return (
    <FormField label="Generate">
      <div className="tiles three" role="radiogroup" aria-label="Generate">
        {TARGETS.map((t) => (
          <Thumbnail key={t.id} ariaLabel={t.title} size="small" selected={value === t.id} onClick={() => onChange(t.id)} image={<TargetArt targets={t.id} size={30} />} title={t.title} description={t.text} />
        ))}
      </div>
    </FormField>
  );
}

/** A step's card: a heading, one line, and the step's content. */
export function StepCard({ title, subtitle, children, actions }: { title: string; subtitle?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="step-card">
      <header className="step-head">
        <span className="grow min0">
          <Text weight="bold" size="medium" tagName="h2" className="step-title">{title}</Text>
          {subtitle && <Text size="small" secondary tagName="p">{subtitle}</Text>}
        </span>
        {actions}
      </header>
      {children}
    </section>
  );
}

/** One fact of the summary, as a small tile: an icon (or a picture), what it is, and its value. */
function Spec({ icon, art, label, children, hint }: { icon?: IconName; art?: ReactNode; label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <li className="spec">
      <span className="spec-icon">{art ?? (icon && <Icon name={icon} size={20} />)}</span>
      <span className="min0">
        <Text size="tiny" secondary>{label}</Text>
        <Text size="small" weight="bold" className="spec-value">{children}</Text>
        {hint && <Text size="tiny" secondary>{hint}</Text>}
      </span>
    </li>
  );
}

const HAPPENS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'code', title: 'Generate', text: 'Components and stories' },
  { icon: 'compare', title: 'Check & fix', text: 'Every layer against the design' },
  { icon: 'fact_check', title: 'Test', text: 'Every story, in every mode' },
  { icon: 'rocket', title: 'Ready', text: 'On the project\'s Home' },
];

export function NewProject() {
  const route = useRoute();
  const { toast, refresh, job, settings, projects, home } = useApp();
  const initial = route.query.get('from') as Source | null;
  const [from, setFrom] = useState<Source | undefined>(initial && ['figma', 'screen', 'website', 'folder'].includes(initial) ? initial : undefined);
  const [step, setStep] = useState(from ? 1 : 0);
  const [file, setFile] = useState<File>();
  const [later, setLater] = useState(false);
  const [link, setLink] = useState('');
  const [ai, setAi] = useState(false);
  const [site, setSite] = useState('');
  const [pages, setPages] = useState('10');
  const [scope, setScope] = useState<'section' | 'site'>('section');
  const [name, setName] = useState('');
  const [dir, setDir] = useState('');
  const [targets, setTargets] = useState<Targets>('react');
  const [picture, setPicture] = useState<File | null>(null);
  const [busy, setBusy] = useState<string>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState<string>();
  const pictureUrl = useFileUrl(picture);
  const running = job?.status === 'running';

  const at = screenLink(link);
  const host = siteHost(site);
  // The part of the site the address points into (labs.google/disco → /disco); none for a home page.
  const sitePart = host ? (() => { try { return new URL(site.trim()).pathname.replace(/\/[^/]*\.[a-z0-9]+$/i, '').replace(/\/+$/, ''); } catch { return ''; } })() : '';
  const zipName = file?.name.replace(/\.zip$/i, '').replace(/[-_]?figma[-_]?export[-_]?/i, '').trim();
  const autoName = from === 'screen' ? (at ? `${at.fileName || 'Figma'} – screen ${at.nodeId}` : '') : from === 'website' ? (host ? `${host}${scope === 'section' ? sitePart : ''} (website)` : '') : from === 'figma' ? (zipName || '') : '';
  const theName = name.trim() || autoName;
  // A folder no project uses yet: labs.google/disco → ~/ds-sync-screens/labs-google-disco (-2, -3… when taken).
  const taken = new Set((projects ?? []).map((p) => (home && p.dir.startsWith(home) ? `~${p.dir.slice(home.length)}` : p.dir)));
  const free = (d: string) => { let x = d; for (let i = 2; d && taken.has(x); i++) x = `${d}-${i}`; return x; };
  const autoDir = free(from === 'screen' ? (at ? `~/ds-sync-screens/${slug(`${at.fileName || 'figma'}-${at.nodeId}`)}` : '') : from === 'website' ? (host ? `~/ds-sync-screens/${slug(`${host}${scope === 'section' ? sitePart : ''}`)}` : '') : from === 'figma' && theName ? `~/ds-sync/${slug(theName)}` : '');
  const theDir = dir.trim() || autoDir;

  const sourceOk = from === 'figma' ? !!file || later : from === 'screen' ? !!at : from === 'website' ? !!host : from === 'folder';
  const whereOk = !!theDir && (from !== 'folder' || !!dir.trim());
  const steps = from === 'folder' ? ['What you have', 'Folder'] : ['What you have', 'Source', 'Details', 'Create'];
  const last = steps.length - 1;
  const canNext = step === 0 ? !!from : from === 'folder' ? whereOk : step === 1 ? sourceOk : step === 2 ? whereOk : true;
  const builds = !(from === 'figma' && !file);
  const sourceAi = (from === 'screen' || from === 'website') && ai;
  const aiCap = (sourceAi ? 0.5 : 0) + (settings?.checkAi ? settings.aiBudgetRun : 0);

  const pick = (s: Source) => { setFrom(s); setError(undefined); setStep(1); };

  const create = async () => {
    if (!from) return;
    setError(undefined);
    try {
      setBusy(from === 'folder' ? 'Adding…' : 'Making the project…');
      const p = await post<ProjectSummary>('/api/projects', { dir: theDir, name: theName || undefined, create: from !== 'folder' });
      if (picture) await setCover(p.id, picture).catch((e: Error) => toast(`The project is made, but its picture was not saved: ${e.message}`));
      refresh();
      if (from === 'folder') { toast(`Added ${p.name}.`); go(href(p.id)); return; }
      const out = { targets, dir: 'storybook' };
      if (from === 'figma') {
        if (!file) { toast(`${p.name} is ready. Next: connect the Figma plugin and send the export.`); go(href(p.id, 'integrations')); return; }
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
        await post(`/api/projects/${p.id}/run`, { job: 'from-website', options: { url: site.trim(), pages: Number(pages) || 10, scope: sitePart ? scope : 'site', ai, budget: 0.5, ...out, everything: true } });
      }
      refresh();
      toast(`${p.name}: building. This takes a few minutes.`);
      go(href(p.id));
    } catch (e) { setError((e as Error).message); } finally { setBusy(undefined); setProgress(undefined); }
  };

  const zipDrop = (title: string, hint: string) => (
    <DropZone title={file ? file.name : title} hint={file ? `${(file.size / 1e6).toFixed(1)} MB · click to choose another` : hint}
      onFile={(f) => (/\.zip$/i.test(f.name) ? setFile(f) : toast('Choose the .zip the ds-sync plugin saved.'))} busy={busy === 'Uploading the export…'} progress={progress} />
  );

  const source = (
    <>
      {from === 'figma' && (
        <StepCard title="The export from Figma" subtitle={<>In your design system file: <b>Plugins → ds-sync → Export for ds-sync</b>, then drop the .zip here. Tick <b>Include variant renders</b> there for the visual check.</>}>
          {!later && zipDrop('Drop figma-export.zip here', 'Or click to choose it.')}
          <Switch selected={later} onChange={(v) => { setLater(v); if (v) setFile(undefined); }} label="I'll send it from the Figma plugin later" />
        </StepCard>
      )}
      {from === 'screen' && (
        <StepCard title="The screen" subtitle={<>In Figma, select the screen's frame, then right-click → <b>Copy link</b>.</>}>
          <TextField label="Screen link" value={link} onValue={setLink} placeholder="https://www.figma.com/design/…?node-id=…" icon="link" autoFocus
            error={link.trim() && !at ? 'This needs a figma.com/design link with ?node-id= (select the frame first, then Copy link).' : undefined} />
          <FormField label="The file's export" suffix={<Text size="small" secondary>Recommended</Text>}>
            {zipDrop('Drop the plugin\'s export here', 'Plugins → ds-sync → Export, with the pages that hold the screen. Without it, ds-sync needs a Figma token.')}
          </FormField>
          <Switch selected={ai} onChange={setAi} label="Claude decides which repeated parts are components and names them (at most $0.50)" />
        </StepCard>
      )}
      {from === 'website' && (
        <StepCard title="The website" subtitle="ds-sync opens it in a browser and measures its design system: components (buttons, chips, tabs, badges, fields, cards…) with their icons, and its colours, type scale, shadows, radii and spacing. Public pages only: nothing is clicked or submitted.">
          <div className="form-grid">
            <TextField label="Address" value={site} onValue={setSite} placeholder="https://example.com" icon="language" autoFocus error={site.trim() && !host ? 'An address like https://example.com.' : undefined} />
            <TextField label="Pages to read" type="number" value={pages} onValue={setPages} supporting="The address and up to this many linked pages (1 to 30)." />
          </div>
          {sitePart && (
            <FormField label="Which pages">
              <Segmented label="Which pages" size="small" value={scope} onChange={setScope} options={[
                { value: 'section', label: `Only ${host}${sitePart}` },
                { value: 'site', label: `All of ${host}` },
              ]} />
            </FormField>
          )}
          <Switch selected={ai} onChange={setAi} label="Claude names and describes the components, colours, type and page sections (at most $0.50; values stay as measured)" />
        </StepCard>
      )}
    </>
  );

  const details = (
    <StepCard title={from === 'folder' ? 'The folder' : 'Details'} subtitle={from === 'folder' ? 'A folder that already has a ds-sync project (a ds-sync.config.json), or any design system repository to set up next.' : 'Its name, where it goes and what to generate.'}>
      <div className="form-grid">
        <div className="stack">
          <TextField label="Name" value={name} onValue={setName} placeholder={autoName || 'My design system'} autoFocus />
          <FolderField value={dir} onValue={setDir} placeholder={autoDir || '/Users/you/design-system'} supporting={autoDir && !dir ? 'A new folder in your home folder, unless you choose one.' : 'Choose… opens your folders; or type the full path.'} />
        </div>
        <PictureField file={picture} onFile={setPicture} height={148} />
      </div>
      {from !== 'folder' && <TargetTiles value={targets} onChange={setTargets} />}
    </StepCard>
  );

  const src = SOURCES.find((s) => s.id === from);
  const fromLine = from === 'figma' ? (file ? `${file.name} · ${(file.size / 1e6).toFixed(1)} MB` : 'Sent from the plugin later') : from === 'screen' ? `${at?.fileName || 'Screen'} · ${at?.nodeId ?? ''}` : from === 'website' ? `${host ?? ''}${scope === 'section' ? sitePart : ''}` : '';
  const summary = (
    <StepCard title="Ready to create" subtitle={builds ? 'It builds in the background. You land on its Home, which shows the progress; you can keep working.' : 'Then connect the Figma plugin and send the export from it.'}>
      <div className="flow">
        <div className="flow-node">
          <span className="flow-art">{from === 'website' ? <Icon name="language" size={28} /> : <FigmaLogo size={30} />}</span>
          <span className="min0"><Text size="tiny" secondary>From</Text><Text weight="bold" ellipsis>{src?.title}</Text><Text size="small" secondary ellipsis>{fromLine}</Text></span>
        </div>
        <span className="flow-arrow" aria-hidden="true"><Icon name="arrow_forward" size={22} /></span>
        <div className="flow-node">
          <span className="flow-art">{pictureUrl ? <img src={pictureUrl} alt="" /> : <StorybookLogo size={30} />}</span>
          <span className="min0"><Text size="tiny" secondary>To</Text><Text weight="bold" ellipsis>{theName}</Text><Text size="small" secondary ellipsis>A Storybook, in storybook/</Text></span>
        </div>
      </div>
      <ul className="specs">
        <Spec icon="folder" label="Folder"><span className="mono break">{theDir}</span></Spec>
        <Spec art={<TargetArt targets={targets} size={20} />} label="Code">{targetLabel(targets)}</Spec>
        {builds && <Spec icon="timer" label="Time" hint="20 min or more for a large system">A few minutes</Spec>}
        {builds && <Spec icon={aiCap ? 'payments' : 'money_off'} label="Cost" hint={aiCap ? 'Claude, within your cap' : 'Fixes are made without AI'}>{aiCap ? `Up to $${aiCap.toFixed(2)}` : 'Free'}</Spec>}
      </ul>
      {builds && (
        <ol className="happens" aria-label="What happens">
          {HAPPENS.map((h) => (
            <li key={h.title}>
              <span className="happens-icon"><Icon name={h.icon} size={20} /></span>
              <Text size="small" weight="bold">{h.title}</Text>
              <Text size="tiny" secondary>{h.text}</Text>
            </li>
          ))}
        </ol>
      )}
      {running && builds && <Banner tone="warning">A job is running. Create this project when it ends: the top bar shows its progress.</Banner>}
    </StepCard>
  );

  return (
    <div className="page">
      <PageHeader title="New project" subtitle="Turn a Figma design system, a Figma screen or a website into a tested Storybook." />
      <div className="wizard-steps">
        <Stepper type="circle" fit="stretched" activeStep={step} onClick={(i) => { if (i < step) setStep(i); }}
          steps={steps.map((t, i) => ({ text: t, type: i < step ? 'completed' : i > step ? 'disabled' : 'normal' }))} />
      </div>
      {step === 0 && (
        <StepCard title="What do you have?" subtitle="Pick where the components come from.">
          <SourceCards value={from} onPick={pick} />
          <button type="button" className="folder-pick" onClick={() => pick('folder')}>
            <span className="folder-pick-art"><FolderArt /></span>
            <span className="grow min0"><Text size="small" weight="bold">A folder already set up</Text><Text size="tiny" secondary>It has a ds-sync.config.json: add it as it is.</Text></span>
            <Icon name="chevron_right" size={20} />
          </button>
        </StepCard>
      )}
      {step === 1 && from !== 'folder' && source}
      {((step === 2 && from !== 'folder') || (step === 1 && from === 'folder')) && details}
      {step === 3 && from !== 'folder' && summary}
      {error && <Banner tone="error">{error}</Banner>}
      <div className="wizard-foot">
        {step > 0 ? <Button kind="outline" size="medium" icon="arrow_back" onClick={() => setStep(step - 1)} disabled={!!busy}>Back</Button> : <Button kind="outline" size="medium" href="#/">Cancel</Button>}
        <span className="grow" />
        {step === 0 ? null : step < last
          ? <Button size="medium" icon="arrow_forward" trailing onClick={() => setStep(step + 1)} disabled={!canNext}>Next</Button>
          : <Button size="medium" icon={from === 'folder' ? 'add' : 'play'} onClick={() => void create()} disabled={!canNext || !!busy || (running && from !== 'folder' && builds)}>{busy ?? (from === 'folder' ? 'Add project' : builds ? 'Create and build' : 'Create project')}</Button>}
      </div>
    </div>
  );
}
