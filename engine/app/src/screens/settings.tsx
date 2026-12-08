// Settings: your profile (name and role, recorded with approvals, fixes, acceptances and reverts), Check & fix's
// defaults (fix rounds, the AI and its budgets, sharing what the brain learned), the theme (Material 3 colour from one
// seed; light, dark or system), the Figma plugin, and about.
import { useEffect, useState } from 'react';

import { api, post } from '../api.ts';

import { useApp } from '../store.tsx';
import { SEEDS } from '../theme/scheme.ts';
import { KINDS } from '../viz.tsx';
import { Button, Card, Icon, Loading, PageHeader, Segmented, Select, Switch, TextField } from '../ui.tsx';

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
  const seed = (s: string) => void saveSettings({ seed: s }).catch((e: Error) => toast(e.message));
  return (
    <>
      <PageHeader title="Settings" tip="For this computer." />
      <div className="columns">
        <div className="stack">
          <Card title="You" icon="person" tip="Recorded with your approvals, the fixes you accept or revert, and the jobs you start. The terminal (ds-sync) reads the same name, or DS_SYNC_USER.">
            <div className="stack">
              <div className="row"><TextField className="grow" label="Your name" value={name} onValue={setName} onEnter={() => void saveName()} maxLength={80} /><Button kind="tonal" onClick={() => void saveName()} disabled={name.trim() === settings.name}>Save</Button></div>
              <Select label="Your role" value={settings.role} onValue={(role) => void save({ role })}
                options={[{ value: '', label: 'Not set' }, ...(settings.roles ?? []).map((r) => ({ value: r.id, label: r.label }))]} />
            </div>
          </Card>
          <Card title="Check & fix" icon="fact_check" tip="The defaults for Check & fix: how many fix rounds, and whether the AI looks at what the brain's strategies could not close.">
            <div className="stack">
              <div className="row">
                <TextField className="grow" type="number" label="Fix rounds" value={rounds} onValue={setRounds} supporting="1 to 10. Each round fixes, regenerates and measures again." />
              </div>
              <Switch selected={settings.checkAi} onChange={(checkAi) => void save({ checkAi }, checkAi ? 'Check & fix will ask the AI, within your budgets.' : 'Check & fix will not use the AI.')}
                label={<>Ask the AI for what the strategies leave <span className="muted">(Claude Code; costs money)</span></>} />
              <div className="row">
                <TextField className="grow" type="number" label="Budget per AI call (USD)" value={call} onValue={setCall} supporting="One call per component. At most $5." />
                <TextField className="grow" type="number" label="Budget per run (USD)" value={run} onValue={setRun} supporting="The run stops asking at this total." />
              </div>
              <div className="row"><Button kind="tonal" onClick={() => void saveCheck()} disabled={!changed.call && !changed.run && !changed.rounds}>Save</Button></div>
              <Switch selected={settings.shareLearning} onChange={(shareLearning) => void save({ shareLearning }, shareLearning ? 'The engine report will hold what the brain learned (counts only).' : 'The engine report will not hold what the brain learned.')}
                label={<>Share what the brain learned in the engine report <span className="muted">(counts per kind of difference; no names or values; nothing is sent)</span></>} />
            </div>
          </Card>
          <Card title="Theme" icon="palette" tip="Material 3: every colour comes from one seed, kept calm (low chroma) in light and dark.">
            <div className="stack">
              <Segmented label="Theme" value={settings.theme} onChange={(theme) => void saveSettings({ theme })}
                options={[{ value: 'light', label: 'Light', icon: 'light_mode' }, { value: 'dark', label: 'Dark', icon: 'dark_mode' }, { value: 'system', label: 'System', icon: 'auto_mode' }]} />
              <div className="seeds" role="radiogroup" aria-label="Seed colour">
                {SEEDS.map((x) => (
                  <button key={x.hex} type="button" role="radio" aria-checked={settings.seed.toLowerCase() === x.hex.toLowerCase()} className="seed" onClick={() => seed(x.hex)}>
                    <md-ripple />
                    <span className="seed-dot" style={{ background: x.hex }} />{x.name}
                  </button>
                ))}
                <label className="seed custom" title="Any colour (kept calm)">
                  <span className="seed-dot" />{SEEDS.some((x) => x.hex.toLowerCase() === settings.seed.toLowerCase()) ? 'Custom' : <code>{settings.seed}</code>}
                  <input type="color" value={settings.seed} onChange={(e) => seed(e.target.value)} aria-label="Custom seed colour" />
                </label>
              </div>
              <div className="palette-row" aria-label="Change kinds">{Object.entries(KINDS).filter(([k]) => k !== 'collection').map(([k, v]) => <span key={k} className={`kind k-${v.color}`}><Icon name={v.icon} size={14} />{v.label}</span>)}</div>
              <div className="swatches" aria-hidden="true">
                {['primary', 'secondary', 'tertiary', 'error', 'primary-container', 'secondary-container', 'tertiary-container', 'surface-container-highest'].map((r) => (
                  <span key={r} className="swatch" style={{ background: `var(--md-sys-color-${r})`, color: `var(--md-sys-color-on-${r.replace('surface-container-highest', 'surface')})` }}>{r}</span>
                ))}
              </div>
            </div>
          </Card>
        </div>
        <div className="stack">
          <LauncherCard />
          <Card title="Figma plugin" icon="plugin">
            <ol className="steps body-medium">
              <li>In Figma desktop: <b>Plugins → Development → Import plugin from manifest…</b> and choose <code>figma-plugin/manifest.json</code> from the ds-sync package (each project's setup page shows the full path).</li>
              <li>In the plugin, <b>Connection</b>: type the pairing code from the project's setup page.</li>
              <li>The plugin talks only to this app, on this computer (ports 4600 to 4609; it finds the port itself). Without it, it saves a .zip you upload here.</li>
            </ol>
          </Card>
          <Card title="About" icon="info">
            <dl className="facts">
              <dt>ds-sync</dt><dd>v{settings.version}</dd>
              <dt>Data</dt><dd>Projects, change sets and history in <code>~/.ds-sync/studio.db</code>; approved state in each project's git (<code>ds-sync.baseline.json</code>).</dd>
              <dt>Network</dt><dd>This app listens on 127.0.0.1 only and loads nothing from the internet.</dd>
            </dl>
          </Card>
        </div>
      </div>
    </>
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
    <Card title="Open without the terminal" icon="desktop" tip="A file on your Desktop that opens this app. Double-clicking it again while the app runs just shows the app.">
      <p className="body-medium">{info.exists ? <>Double-click <b>{name}</b> on your Desktop to open ds-sync.{info.os === 'darwin' ? ' Drag it to the Dock to keep it at hand.' : ''}</> : <>Save <b>{name}</b> on your Desktop: next time, double-click it instead of typing a command.</>}</p>
      <p className="body-small muted">It opens the app for <code className="break">{info.folder}</code>. A window stays open while the app runs; close it to stop the app.</p>
      <div className="row wrap">
        <Button kind={info.exists ? 'outlined' : 'filled'} icon="desktop" onClick={() => void create()}>{info.exists ? 'Save again' : 'Create on Desktop'}</Button>
        {info.exists && info.os !== 'linux' && <Button kind="text" icon="folder_open" onClick={() => void reveal()}>{info.os === 'darwin' ? 'Show in Finder' : 'Show the file'}</Button>}
      </div>
    </Card>
  );
}
