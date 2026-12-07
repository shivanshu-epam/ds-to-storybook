// Settings: your name (recorded with approvals), the theme (Material 3 colour from one seed; light, dark or system),
// the Figma plugin, and about.
import { useEffect, useState } from 'react';

import { useApp } from '../store.tsx';
import { SEEDS } from '../theme/scheme.ts';
import { KINDS } from '../viz.tsx';
import { Button, Card, Icon, Loading, PageHeader, Segmented, TextField } from '../ui.tsx';

export function SettingsScreen() {
  const { settings, saveSettings, toast } = useApp();
  const [name, setName] = useState('');
  useEffect(() => { if (settings) setName(settings.name); }, [settings]);
  if (!settings) return <Loading />;
  const saveName = async () => { try { await saveSettings({ name: name.trim() }); toast('Saved.'); } catch (e) { toast((e as Error).message); } };
  const seed = (s: string) => void saveSettings({ seed: s }).catch((e: Error) => toast(e.message));
  return (
    <>
      <PageHeader title="Settings" tip="For this computer." />
      <div className="columns">
        <div className="stack">
          <Card title="You" icon="person" tip="Recorded with your approvals and the jobs you start.">
            <div className="row"><TextField className="grow" label="Your name" value={name} onValue={setName} onEnter={() => void saveName()} maxLength={80} /><Button kind="tonal" onClick={() => void saveName()} disabled={name.trim() === settings.name}>Save</Button></div>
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
          <Card title="Figma plugin" icon="plugin">
            <ol className="steps body-medium">
              <li>In Figma desktop: <b>Plugins → Development → Import plugin from manifest…</b> and choose <code>figma-plugin/manifest.json</code> from the ds-sync package (each project's setup page shows the full path).</li>
              <li>In the plugin, <b>Connection</b>: type the pairing code from the project's setup page.</li>
              <li>The plugin talks only to this app on <code>localhost:4600</code>. Without it, it saves a .zip you upload here.</li>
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
