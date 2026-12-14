// Settings, for you on this computer, laid out like Wix's Account Settings: on the left who you are and the sections;
// on the right one section at a time.
//   Profile           your name and role (recorded with approvals, fixes and jobs)
//   AI & spending     whether Rebuild & check asks Claude, and the caps every paid button names
//   Appearance        light, dark or the system's
//   Open ds-sync      the Desktop launcher, so the terminal is needed only once
//   About             version, where the data is, the network
// A project's own settings (its source, the plugin, keys) are on its Settings page.
import { Avatar, Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { api, post } from '../api.ts';
import type { SETTINGS } from '../router.ts';
import { useApp } from '../store.tsx';
import { Button, Card, Icon, type IconName, Loading, PageHeader, Segmented, Select, Switch, TextField } from '../ui.tsx';

type Section = typeof SETTINGS[number];
const SECTIONS: { id: Section; label: string; icon: IconName; title: string; sub: string }[] = [
  { id: 'profile', label: 'Profile', icon: 'person', title: 'Profile', sub: 'Your name and role are recorded with the changes you approve, the fixes you accept and the jobs you start.' },
  { id: 'ai', label: 'AI & spending', icon: 'ai', title: 'AI & spending', sub: 'Claude is used only within these caps. Every button that can spend says so, and how much, before it starts.' },
  { id: 'appearance', label: 'Appearance', icon: 'palette', title: 'Appearance', sub: 'How ds-sync looks on this computer.' },
  { id: 'launcher', label: 'Open ds-sync', icon: 'desktop', title: 'Open ds-sync without the terminal', sub: 'A file on your Desktop that starts this app with a double-click.' },
  { id: 'about', label: 'About', icon: 'info', title: 'About', sub: 'This version, where its data is kept, and what it connects to.' },
];

export function SettingsScreen({ section }: { section: string }) {
  const { settings } = useApp();
  if (!settings) return <Loading />;
  const at = SECTIONS.find((x) => x.id === section) ?? SECTIONS[0]!;
  const role = settings.role ? settings.roles?.find((r) => r.id === settings.role)?.label ?? settings.role : 'No role set';
  return (
    <div className="settings-layout">
      <aside className="settings-side" aria-label="Settings">
        <div className="settings-you">
          <Avatar size="size60" name={settings.name || 'You'} />
          <Text weight="bold">{settings.name || 'You'}</Text>
          <Text size="small" secondary>{role}</Text>
        </div>
        <nav className="side-list">
          {SECTIONS.map((x) => (
            <a key={x.id} className={`side-item${x.id === at.id ? ' active' : ''}`} href={`#/settings/${x.id}`} aria-current={x.id === at.id ? 'page' : undefined}>
              <Icon name={x.icon} size={20} /><span className="side-label">{x.label}</span>
            </a>
          ))}
        </nav>
      </aside>
      <div className="page settings-page">
        <PageHeader title={at.title} subtitle={at.sub} />
        {at.id === 'profile' && <Profile />}
        {at.id === 'ai' && <Spending />}
        {at.id === 'appearance' && <Appearance />}
        {at.id === 'launcher' && <LauncherCard />}
        {at.id === 'about' && <About />}
      </div>
    </div>
  );
}

function useSave() {
  const { saveSettings, toast } = useApp();
  return async (s: Parameters<typeof saveSettings>[0], said = 'Saved.') => { try { await saveSettings(s); toast(said); } catch (e) { toast((e as Error).message); } };
}

function Profile() {
  const { settings } = useApp();
  const save = useSave();
  const [name, setName] = useState(settings!.name);
  useEffect(() => setName(settings!.name), [settings]);
  const saveName = () => save({ name: name.trim() });
  return (
    <Card title="You" icon="person">
      <div className="stack">
        <div className="row align-end"><TextField className="grow" label="Your name" value={name} onValue={setName} onEnter={() => void saveName()} maxLength={80} /><Button kind="tonal" onClick={() => void saveName()} disabled={name.trim() === settings!.name}>Save</Button></div>
        <Select label="Your role" value={settings!.role} onValue={(role) => void save({ role })}
          options={[{ value: '', label: 'Not set' }, ...(settings!.roles ?? []).map((r) => ({ value: r.id, label: r.label }))]} />
      </div>
    </Card>
  );
}

function Spending() {
  const { settings } = useApp();
  const s = settings!;
  const save = useSave();
  const [call, setCall] = useState(String(s.aiBudgetCall));
  const [run, setRun] = useState(String(s.aiBudgetRun));
  const [rounds, setRounds] = useState(String(s.checkRounds));
  useEffect(() => { setCall(String(s.aiBudgetCall)); setRun(String(s.aiBudgetRun)); setRounds(String(s.checkRounds)); }, [s]);
  const changed = Number(call) !== s.aiBudgetCall || Number(run) !== s.aiBudgetRun;
  return (
    <>
      <Card title="Claude" subtitle="What Claude may do, and how much it may spend. To connect Claude, open a project's Settings → Claude → Set up Claude (or press any AI button)." icon="ai">
        <div className="stack">
          <Switch selected={s.aiVerdicts} onChange={(aiVerdicts) => void save({ aiVerdicts }, aiVerdicts ? 'After each check, Claude suggests what to do with the new differences.' : 'Claude will not suggest verdicts.')}
            label="After each check, Claude suggests accept or fix for each new difference" />
          <Switch selected={s.aiAutoAccept} onChange={(aiAutoAccept) => void save({ aiAutoAccept }, aiAutoAccept ? 'Claude accepts small differences it judged right; the rest waits for you.' : 'Every difference waits for you.')}
            label="Claude accepts on its own the small differences it judged right (2px, a barely visible shade, under 5% of pixels); you decide the rest and can reopen any" />
          <Switch selected={s.checkAi} onChange={(checkAi) => void save({ checkAi }, checkAi ? 'Rebuild & check will ask Claude, within your caps.' : 'Rebuild & check will not use Claude.')}
            label="Rebuild & check asks Claude to fix what the built-in fixes leave open" />
          <div className="field-pair">
            <TextField type="number" label="At most per call (USD)" value={call} onValue={setCall} supporting="Per component or screen: fixes, AI suggestions, the agent test. At most $5." />
            <TextField type="number" label="At most per run (USD)" value={run} onValue={setRun} supporting="Rebuild & check stops asking Claude at this total." />
          </div>
          <div className="row"><Button kind="tonal" onClick={() => void save({ aiBudgetCall: Number(call), aiBudgetRun: Number(run) })} disabled={!changed}>Save</Button></div>
        </div>
      </Card>
      <Card title="Advanced: the fixer" subtitle="How Rebuild & check fixes the layers that differ from the design." icon="tune">
        <div className="stack">
          <div className="field-pair">
            <TextField type="number" label="Fix rounds" value={rounds} onValue={setRounds} supporting="1 to 10. Each round fixes, regenerates and measures again." />
          </div>
          <div className="row"><Button kind="tonal" onClick={() => void save({ checkRounds: Number(rounds) })} disabled={Number(rounds) === s.checkRounds}>Save</Button></div>
          <Switch selected={s.shareLearning} onChange={(shareLearning) => void save({ shareLearning }, shareLearning ? 'The engine report will include what the fixer learned (counts only).' : 'The engine report will not include what the fixer learned.')}
            label="Include what the fixer learned in the engine report (counts only, no names or values; nothing is sent)" />
        </div>
      </Card>
    </>
  );
}

function Appearance() {
  const { settings, saveSettings } = useApp();
  return (
    <Card title="Theme" icon="palette">
      <Segmented label="Theme" value={settings!.theme} onChange={(theme) => void saveSettings({ theme })}
        options={[{ value: 'light', label: 'Light', icon: 'light_mode' }, { value: 'dark', label: 'Dark', icon: 'dark_mode' }, { value: 'system', label: 'Same as the system', icon: 'auto_mode' }]} />
    </Card>
  );
}

function About() {
  const { settings } = useApp();
  return (
    <Card title="ds-sync" icon="info">
      <dl className="facts">
        <dt>Version</dt><dd>v{settings!.version}</dd>
        <dt>Data</dt><dd>Projects, change sets and history in <code>~/.ds-sync/studio.db</code>; the approved state in each project's git (<code>ds-sync.baseline.json</code>).</dd>
        <dt>Network</dt><dd>This app listens on 127.0.0.1 only and loads nothing from the internet.</dd>
      </dl>
    </Card>
  );
}

interface LauncherInfo { file: string; exists: boolean; os: string; folder: string }

/** Open ds-sync with a double-click: a file on the Desktop that starts this app, so the terminal is needed only once. */
export function LauncherCard() {
  const { toast } = useApp();
  const [info, setInfo] = useState<LauncherInfo>();
  const load = () => void api<LauncherInfo>('/api/launcher').then(setInfo).catch(() => {});
  useEffect(load, []);
  if (!info) return <Loading />;
  const name = info.file.split(/[\\/]/).pop();
  const create = async () => { try { await post('/api/launcher'); toast(`Saved ${name} on your Desktop. Double-click it next time.`); load(); } catch (e) { toast((e as Error).message); } };
  const reveal = async () => { try { await post('/api/launcher/reveal'); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title={info.exists ? 'On your Desktop' : 'Not on your Desktop yet'} icon="desktop">
      <div className="stack">
        <Text size="small" tagName="p">{info.exists ? <>Double-click <b>{name}</b> on your Desktop to open ds-sync.{info.os === 'darwin' ? ' Drag it to the Dock to keep it at hand.' : ''}</> : <>Save <b>{name}</b> on your Desktop: next time, double-click it instead of typing a command.</>}</Text>
        <Text size="small" secondary tagName="p">It opens the app for <code className="break">{info.folder}</code>. A window stays open while the app runs; close it to stop the app.</Text>
        <div className="row wrap">
          <Button kind={info.exists ? 'tonal' : 'filled'} icon="desktop" onClick={() => void create()}>{info.exists ? 'Save again' : 'Create on Desktop'}</Button>
          {info.exists && info.os !== 'linux' && <Button kind="text" icon="folder_open" onClick={() => void reveal()}>{info.os === 'darwin' ? 'Show in Finder' : 'Show the file'}</Button>}
        </div>
      </div>
    </Card>
  );
}
