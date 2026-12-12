// Settings, for this computer: you (name and role, recorded with approvals and fixes), Check & fix's defaults (fix
// rounds, the AI and its budgets, sharing what the fixer learned), the theme, opening ds-sync without the terminal, and
// about. Each project's own settings (source, plugin, keys) are on its Settings tab.
import { Text } from '@wix/design-system';
import { useEffect, useState } from 'react';

import { api, post } from '../api.ts';
import { useApp } from '../store.tsx';
import { Button, Card, Loading, PageHeader, Segmented, Select, Switch, TextField } from '../ui.tsx';

export function SettingsScreen() {
  const { settings, saveSettings, toast } = useApp();
  const [name, setName] = useState('');
  const [call, setCall] = useState('');
  const [run, setRun] = useState('');
  const [rounds, setRounds] = useState('');
  useEffect(() => {
    if (!settings) return;
    setName(settings.name); setCall(String(settings.aiBudgetCall)); setRun(String(settings.aiBudgetRun)); setRounds(String(settings.checkRounds));
  }, [settings]);
  if (!settings) return <Loading />;
  const save = async (s: Parameters<typeof saveSettings>[0], said = 'Saved.') => { try { await saveSettings(s); toast(said); } catch (e) { toast((e as Error).message); } };
  const saveName = () => save({ name: name.trim() });
  const changed = { call: Number(call) !== settings.aiBudgetCall, run: Number(run) !== settings.aiBudgetRun, rounds: Number(rounds) !== settings.checkRounds };
  const saveCheck = () => save({ aiBudgetCall: Number(call), aiBudgetRun: Number(run), checkRounds: Number(rounds) });
  return (
    <div className="page">
      <PageHeader title="Settings" subtitle="For you on this computer. A project's source, plugin and keys are on its own Settings tab." />
      <div className="columns">
        <div className="stack">
          <Card title="You" subtitle="Recorded with your approvals, the fixes you accept or undo, and the jobs you start." icon="person">
            <div className="stack">
              <div className="row align-end"><TextField className="grow" label="Your name" value={name} onValue={setName} onEnter={() => void saveName()} maxLength={80} /><Button kind="tonal" onClick={() => void saveName()} disabled={name.trim() === settings.name}>Save</Button></div>
              <Select label="Your role" value={settings.role} onValue={(role) => void save({ role })}
                options={[{ value: '', label: 'Not set' }, ...(settings.roles ?? []).map((r) => ({ value: r.id, label: r.label }))]} />
            </div>
          </Card>
          <Card title="Check & fix" subtitle="How Run everything fixes the layers that differ from the design." icon="fact_check">
            <div className="stack">
              <TextField type="number" label="Fix rounds" value={rounds} onValue={setRounds} supporting="1 to 10. Each round fixes, regenerates and measures again." />
              <Switch selected={settings.checkAi} onChange={(checkAi) => void save({ checkAi }, checkAi ? 'Check & fix will ask Claude, within your budgets.' : 'Check & fix will not use Claude.')}
                label="Ask Claude about what the built-in fixes leave open (costs money)" />
              {settings.checkAi && (
                <div className="row wrap">
                  <TextField className="grow" type="number" label="At most per call (USD)" value={call} onValue={setCall} supporting="One call per component. At most $5." />
                  <TextField className="grow" type="number" label="At most per run (USD)" value={run} onValue={setRun} supporting="The run stops asking at this total." />
                </div>
              )}
              <div className="row"><Button kind="tonal" onClick={() => void saveCheck()} disabled={!changed.call && !changed.run && !changed.rounds}>Save</Button></div>
              <Switch selected={settings.shareLearning} onChange={(shareLearning) => void save({ shareLearning }, shareLearning ? 'The engine report will include what the fixer learned (counts only).' : 'The engine report will not include what the fixer learned.')}
                label="Include what the fixer learned in the engine report (counts only, no names or values; nothing is sent)" />
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="Theme" icon="palette">
            <Segmented label="Theme" value={settings.theme} onChange={(theme) => void saveSettings({ theme })}
              options={[{ value: 'light', label: 'Light', icon: 'light_mode' }, { value: 'dark', label: 'Dark', icon: 'dark_mode' }, { value: 'system', label: 'Same as the system', icon: 'auto_mode' }]} />
          </Card>
          <LauncherCard />
          <Card title="About" icon="info">
            <dl className="facts">
              <dt>ds-sync</dt><dd>v{settings.version}</dd>
              <dt>Data</dt><dd>Projects, change sets and history in <code>~/.ds-sync/studio.db</code>; the approved state in each project's git (<code>ds-sync.baseline.json</code>).</dd>
              <dt>Network</dt><dd>This app listens on 127.0.0.1 only and loads nothing from the internet.</dd>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

interface LauncherInfo { file: string; exists: boolean; os: string; folder: string }

/** Open ds-sync with a double-click: a file on the Desktop that starts this app, so the terminal is needed only once. */
export function LauncherCard() {
  const { toast } = useApp();
  const [info, setInfo] = useState<LauncherInfo>();
  const load = () => void api<LauncherInfo>('/api/launcher').then(setInfo).catch(() => {});
  useEffect(load, []);
  if (!info) return null;
  const name = info.file.split(/[\\/]/).pop();
  const create = async () => { try { await post('/api/launcher'); toast(`Saved ${name} on your Desktop. Double-click it next time.`); load(); } catch (e) { toast((e as Error).message); } };
  const reveal = async () => { try { await post('/api/launcher/reveal'); } catch (e) { toast((e as Error).message); } };
  return (
    <Card title="Open without the terminal" subtitle="A file on your Desktop that opens this app." icon="desktop">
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
