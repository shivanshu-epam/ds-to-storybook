import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-700.css';
import './theme/tokens.css';
import './theme/default-scheme.css';
import './app.css';
import './material.ts';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { hasToken, initToken } from './api.ts';
import { useRoute } from './router.ts';
import { AiScreen } from './screens/ai.tsx';
import { ChangesScreen } from './screens/changes.tsx';
import { ComponentsScreen } from './screens/components.tsx';
import { Dashboard } from './screens/dashboard.tsx';
import { JobsScreen } from './screens/jobs.tsx';
import { Overview } from './screens/overview.tsx';
import { DrupalScreen } from './screens/drupal.tsx';
import { QualityScreen } from './screens/quality.tsx';
import { ScreensScreen } from './screens/screens.tsx';
import { SettingsScreen } from './screens/settings.tsx';
import { SetupScreen } from './screens/setup.tsx';
import { SyncScreen } from './screens/sync.tsx';
import { Shell } from './shell.tsx';
import { AppProvider, useApp } from './store.tsx';
import { Empty, Icon } from './ui.tsx';

initToken();

function Screen() {
  const route = useRoute();
  const { home, projects } = useApp();
  if (route.screen === 'dashboard') return <Dashboard />;
  if (route.screen === 'settings') return <SettingsScreen />;
  if (route.screen === 'screens') return <ScreensScreen />;
  const id = route.project ?? home;
  if (!id) return null;
  if (projects && !projects.some((p) => p.id === id)) return <Empty icon="folder_open" title="This project is not in the list" action={<a href="#/">All projects</a>}>It may have been removed.</Empty>;
  switch (route.screen) {
    case 'overview': return <Overview id={id} />;
    case 'setup': return <SetupScreen id={id} />;
    case 'changes': return <ChangesScreen id={id} changeSet={route.detail} />;
    case 'components': return <ComponentsScreen id={id} name={route.detail} />;
    case 'sync': return <SyncScreen id={id} />;
    case 'quality': return <QualityScreen id={id} />;
    case 'drupal': return <DrupalScreen id={id} />;
    case 'ai': return <AiScreen id={id} />;
    case 'jobs': return <JobsScreen id={id} />;
    default: return <Empty icon="search" title="Nothing here" action={<a href="#/">All projects</a>} />;
  }
}

function NoToken() {
  return (
    <div className="no-token">
      <span className="brand-mark large" aria-hidden="true">ds</span>
      <h1 className="headline-small">Open ds-sync from its link</h1>
      <p className="body-large muted">For safety, the app only answers the link <code>ds-sync studio</code> printed in your terminal (it carries a key for this session). Run it again if you closed it:</p>
      <pre className="code-block">npx @shivanshu.mathur/ds-sync studio</pre>
      <p className="body-medium muted"><Icon name="info" size={16} /> Then open the <code>http://127.0.0.1:4600/#t=…</code> link it prints.</p>
    </div>
  );
}

function App() {
  if (!hasToken()) return <NoToken />;
  return (
    <AppProvider>
      <Shell><Screen /></Shell>
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
