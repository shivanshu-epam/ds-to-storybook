// Settings: your name (recorded with approvals), the theme (Material 3 colour from one seed; light, dark or system),
// the Figma plugin, and about.
import { useEffect, useState } from 'react';

import { useApp } from '../store.tsx';
import { DEFAULT_SEED } from '../theme/scheme.ts';
import { Button, Card, Loading, PageHeader, Segmented, TextField } from '../ui.tsx';

const SEEDS = [DEFAULT_SEED, '#0B57D0', '#146C2E', '#9C4146', '#8A5100', '#006A6A', '#5B5F71'];

export function SettingsScreen() {
  const { settings, saveSettings, toast } = useApp();
  const [name, setName] = useState('');
  useEffect(() => { if (settings) setName(settings.name); }, [settings]);
  if (!settings) return <Loading />;
  const saveName = async () => { try { await saveSettings({ name: name.trim() }); toast('Saved.'); } catch (e) { toast((e as Error).message); } };
  const seed = (s: string) => void saveSettings({ seed: s }).catch((e: Error) => toast(e.message));
  return (
    <>
      <PageHeader title="Settings" subtitle="For this computer." />
      <div className="columns">
        <div className="stack">
          <Card title="You" icon="person" subtitle="Recorded with your approvals and the jobs you start.">
            <div className="row"><TextField className="grow" label="Your name" value={name} onValue={setName} onEnter={() => void saveName()} maxLength={80} /><Button kind="tonal" onClick={() => void saveName()} disabled={name.trim() === settings.name}>Save</Button></div>
          </Card>
          <Card title="Theme" icon="palette" subtitle="Material 3: every colour role comes from one seed colour, in light and dark.">
            <div className="stack">
              <Segmented label="Theme" value={settings.theme} onChange={(theme) => void saveSettings({ theme })}
                options={[{ value: 'light', label: 'Light', icon: 'light_mode' }, { value: 'dark', label: 'Dark', icon: 'dark_mode' }, { value: 'system', label: 'System', icon: 'auto_mode' }]} />
              <div className="row wrap seeds" role="radiogroup" aria-label="Seed colour">
                {SEEDS.map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={settings.seed.toLowerCase() === s.toLowerCase()} aria-label={`Seed colour ${s}`} className="seed" style={{ background: s }} onClick={() => seed(s)}>
                    <md-ripple />
                  </button>
                ))}
                <label className="seed custom" title="Choose any colour">
                  <input type="color" value={settings.seed} onChange={(e) => seed(e.target.value)} aria-label="Custom seed colour" />
                </label>
                <code>{settings.seed}</code>
              </div>
              <div className="swatches" aria-hidden="true">
                {['primary', 'secondary', 'tertiary', 'error', 'primary-container', 'secondary-container', 'tertiary-container', 'surface-container-highest'].map((r) => (
                  <span key={r} className="swatch" style={{ background: `var(--md-sys-color-${r})`, color: `var(--md-sys-color-on-${r.replace('surface-container-highest', 'surface')})` }}>{r}</span>
                ))}
              </div>
            </div>
          </Card>
        </div>
        <div className="stack">
          <Card title="Figma plugin" icon="plugin" variant="outlined">
            <ol className="steps body-medium">
              <li>In Figma desktop: <b>Plugins → Development → Import plugin from manifest…</b> and choose <code>figma-plugin/manifest.json</code> from the ds-sync package (each project's setup page shows the full path).</li>
              <li>In the plugin, <b>Connection</b>: type the pairing code from the project's setup page.</li>
              <li>The plugin talks only to this app on <code>localhost:4600</code>. Without it, it saves a .zip you upload here.</li>
            </ol>
          </Card>
          <Card title="About" icon="info" variant="outlined">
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
