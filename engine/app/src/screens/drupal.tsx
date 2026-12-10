// Drupal: the design system as a Drupal theme, without a terminal. The Web Components become a theme of Single-Directory
// Components and a showcase module, packed as a .zip for the Drupal developer; then, with the Drupal site running, the
// app compares Drupal with Storybook state by state.
import { useEffect, useState } from 'react';

import { post, type ProjectState } from '../api.ts';
import { href } from '../router.ts';
import { useApi, useApp } from '../store.tsx';
import { Banner, Button, Card, copyText, Empty, Icon, Loading, PageHeader, Status, TextField } from '../ui.tsx';
import { runJob } from './overview.tsx';

interface DrupalInfo {
  wc: string | null; generated: boolean; bundled: boolean; defaultTheme: string;
  theme: { name: string; components: number; cases: number; blocks: number; dir: string; zip: string | null } | null;
  parity: { verdicts: Record<string, number>; total: number; compared: number; report: string | null } | null;
}

const VERDICT: Record<string, string> = { same: 'the same', close: 'close (a pixel or anti-aliasing)', differs: 'different', error: 'could not be compared' };

export function DrupalScreen({ id }: { id: string }) {
  const { toast, job, refresh } = useApp();
  const { data: s } = useApi<ProjectState>(`/api/projects/${id}/state`);
  const { data: d, error, reload } = useApi<DrupalInfo>(`/api/projects/${id}/drupal`);
  const [theme, setTheme] = useState('');
  const [site, setSite] = useState('http://localhost:8888');
  useEffect(() => { if (d && !theme) setTheme(d.theme?.name ?? d.defaultTheme); }, [d, theme]);
  if (error) return <Banner tone="error">{error}</Banner>;
  if (!d || !s) return <Loading />;
  const running = job?.status === 'running';
  const addWc = async () => {
    try { const r = await post<{ outDir: string }>(`/api/projects/${id}/targets/web-components`); toast(`Web Components added (${r.outDir}/). Build the theme to generate them.`); reload(); refresh(); } catch (e) { toast((e as Error).message); }
  };
  const t = d.theme;
  const badName = theme.trim() === 'ds_sync_showcase';
  const install = t ? [
    `Copy ${t.name}/ to web/themes/custom/ and ds_sync_showcase/ to web/modules/custom/ in the Drupal site.`,
    `drush theme:enable ${t.name} && drush config:set system.theme default ${t.name} -y`,
    'drush en ds_sync_showcase -y && drush cr',
    'Open /ds-sync/showcase on the site: every component, in every state.',
  ] : [];
  const same = d.parity ? (d.parity.verdicts.same ?? 0) + (d.parity.verdicts.close ?? 0) : 0;

  return (
    <>
      <PageHeader title="Drupal" tip="Your design system as a Drupal theme: one Single-Directory Component per component (Drupal 10.3 and 11), built from the Web Components, so Drupal shows exactly what Storybook shows." />
      {!s.config ? (
        <Card><Empty icon="link" title="Connect the Figma file first" action={<Button href={href(id, 'setup')}>Set up the project</Button>}>Drupal is built from the generated Web Components.</Empty></Card>
      ) : (
        <div className="stack">
          <ol className="stepper" aria-label="Drupal steps">
            {[
              { done: !!d.wc, label: 'Web Components', hint: d.wc ? `${d.wc}/` : 'Not in the outputs yet' },
              { done: !!t, label: 'Drupal theme', hint: t ? `${t.name}: ${t.components} components` : 'Not built yet' },
              { done: !!d.parity?.compared, label: 'Compare with Storybook', hint: d.parity?.compared ? `${same} of ${d.parity.total} states match` : 'Needs the Drupal site running' },
            ].map((x, i) => (
              <li key={x.label} className={x.done ? 'done' : ''}>
                <span className="n">{x.done ? <Icon name="check" size={16} /> : i + 1}</span>
                <span className="min0"><span className="title-small" style={{ display: 'block' }}>{x.label}</span><span className="body-small muted ellipsis" style={{ display: 'block' }}>{x.hint}</span></span>
              </li>
            ))}
          </ol>

          {!d.wc ? (
            <Card title="1. Add the Web Components" icon="code" tip="Drupal (and any other framework) uses the Web Components: standard custom elements that work everywhere.">
              <p className="body-medium">This project generates React only. Drupal needs the Web Components version too; it is generated next to the React one and changes nothing in it.</p>
              <div className="row"><Button icon="add" onClick={() => void addWc()} disabled={running}>Add Web Components</Button></div>
            </Card>
          ) : (
            <Card title="Build the Drupal theme" icon="drupal" tip="Generates the Web Components if needed, bundles them, writes the theme and the showcase module, and packs both as a .zip."
              actions={t ? <Status tone="success" icon="check">{t.components} components · {t.cases} states</Status> : undefined}>
              <div className="row wrap">
                <TextField className="grow" label="Theme name" value={theme} onValue={setTheme} supporting={badName ? 'Taken by the showcase module: pick another, like ds_carbon.' : 'A Drupal machine name: lowercase letters, digits and _.'} icon="drupal" />
                <Button icon="play" onClick={() => void runJob(id, 'drupal', { theme }, toast)} disabled={running || !theme.trim() || badName}>{t ? 'Build again' : 'Build the Drupal theme'}</Button>
              </div>
              {t?.zip && (
                <div className="row wrap">
                  <Button kind="tonal" icon="download" href={t.zip} target="_blank">Download {t.name}.zip</Button>
                  <span className="body-small muted">The theme and the showcase module, for whoever runs the Drupal site.</span>
                </div>
              )}
              {t && t.blocks > 0 && <p className="body-small muted row"><Icon name="info" size={16} /> {t.blocks} building blocks (parts other components use inside them) come along inside those components rather than as Drupal components of their own.</p>}
              {t && (
                <details className="more">
                  <summary>How to install it in Drupal (for the Drupal developer)</summary>
                  <ol className="steps body-medium">{install.map((l) => <li key={l}>{l.startsWith('drush') ? <code className="break">{l}</code> : l}</li>)}</ol>
                  <div className="row"><Button kind="text" icon="copy" onClick={() => void copyText(install.join('\n'), toast)}>Copy the steps</Button></div>
                </details>
              )}
            </Card>
          )}

          {t && (
            <Card title="Compare Drupal with Storybook" icon="compare" tip="Opens every state on the Drupal showcase page and in the Web Components Storybook, and compares them pixel by pixel, with accessibility checks."
              actions={d.parity?.compared ? <Status tone={same === d.parity.total ? 'success' : 'warning'} icon={same === d.parity.total ? 'check_circle' : 'warning'}>{same} of {d.parity.total} match</Status> : undefined}>
              <p className="body-small muted">Needs the Drupal site running with the theme and the showcase module installed (above). It starts the Web Components Storybook in place of the React one.</p>
              <div className="row wrap">
                <TextField className="grow" label="Drupal site address" value={site} onValue={setSite} placeholder="http://localhost:8888" icon="link" />
                <Button icon="play" onClick={() => void runJob(id, 'drupal-check', { url: site.trim() }, toast)} disabled={running || !site.trim()}>Compare</Button>
              </div>
              {d.parity && !d.parity.compared && (
                <Banner tone="warning">The last compare reached no Drupal page: nothing was compared. A Drupal site has to be running at that address with the theme and the showcase module installed. ds-sync builds the theme; it does not run Drupal itself.</Banner>
              )}
              {!!d.parity?.compared && (
                <ul className="gate-details">
                  {Object.entries(d.parity.verdicts).map(([k, n]) => <li key={k}>{n} {VERDICT[k] ?? k}</li>)}
                </ul>
              )}
              {d.parity?.report && <div className="row"><Button kind="text" icon="open_in_new" href={d.parity.report} target="_blank">Full report</Button></div>}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
