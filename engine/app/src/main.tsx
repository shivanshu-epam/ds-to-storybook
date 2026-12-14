import '@wix/design-system/styles.css';
import '@wix/design-system/themes/bm-light.global.css';
import '@wix/design-system/themes/bm-dark.global.css';
import './theme/fonts.css';
import './theme/tokens.css';
import './app.css';
import './theme/runtime.ts';

import { Heading, Text, WixDesignSystemProvider } from '@wix/design-system';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { hasToken, initToken, type ProjectState } from './api.ts';
import { useRoute } from './router.ts';
import { ActivityScreen } from './screens/activity.tsx';
import { ChangesScreen } from './screens/changes.tsx';
import { ComponentsScreen } from './screens/components.tsx';
import { Dashboard } from './screens/dashboard.tsx';
import { IntegrationsScreen } from './screens/integrations.tsx';
import { NewProject } from './screens/new-project.tsx';
import { Overview } from './screens/overview.tsx';
import { QualityScreen } from './screens/quality.tsx';
import { SettingsScreen } from './screens/settings.tsx';
import { SetupScreen } from './screens/setup.tsx';
import { ProjectFrame, Shell } from './shell.tsx';
import { AppProvider, useApi, useApp } from './store.tsx';
import { Button, copyText, Empty, Loading, ScreenBoundary } from './ui.tsx';

initToken();

function ProjectPage({ id }: { id: string }) {
  const route = useRoute();
  const { projects } = useApp();
  const p = projects?.find((x) => x.id === id);
  const { data: state } = useApi<ProjectState>(p ? `/api/projects/${id}/state` : null);
  if (!projects) return <Loading />;
  if (!p) return <Empty page icon="folder_open" title="This project is not in the list" action={<Button href="#/">All projects</Button>}>It may have been removed from the list. Its folder is untouched.</Empty>;
  const tab = route.tab ?? 'overview';
  return (
    <ProjectFrame p={p} tab={tab} s={state} detail={route.detail}>
      <ScreenBoundary key={`${tab}/${route.detail ?? ''}`}>
      {tab === 'overview' && <Overview p={p} state={state} />}
      {tab === 'changes' && <ChangesScreen id={id} changeSet={route.detail} />}
      {tab === 'components' && <ComponentsScreen id={id} name={route.detail} />}
      {tab === 'quality' && <QualityScreen id={id} detail={route.detail} />}
      {tab === 'activity' && <ActivityScreen id={id} />}
      {tab === 'integrations' && <IntegrationsScreen id={id} />}
      {tab === 'settings' && <SetupScreen id={id} />}
      </ScreenBoundary>
    </ProjectFrame>
  );
}

function Screen() {
  const route = useRoute();
  if (route.screen === 'project' && route.project) return <ProjectPage key={route.project} id={route.project} />;
  if (route.screen === 'settings') return <SettingsScreen section={route.detail ?? 'profile'} />;
  if (route.screen === 'new') return <NewProject />;
  return <Dashboard />;
}

const COMMAND = 'npx @shivanshu.mathur/ds-sync studio';

function NoToken() {
  return (
    <div className="start-page">
      <img src="/assets/brand/logo-192.png" alt="" width={112} height={112} />
      <Heading size="extraLarge" as="h1">ds-sync</Heading>
      <Text size="medium" secondary tagName="p">Turns a Figma design system, a Figma screen or a website into a tested Storybook, and keeps it in sync.</Text>
      <div className="start-card">
        <Text weight="bold" tagName="p">Open it from the link it prints</Text>
        <Text size="small" secondary tagName="p">For your safety the app only answers the link <code>ds-sync studio</code> printed in your terminal; it carries a key for this session. To start it again:</Text>
        <div className="command"><code>{COMMAND}</code><Button kind="text" icon="copy" onClick={() => void copyText(COMMAND, () => {})}>Copy</Button></div>
        <Text size="small" secondary tagName="p">Then open the <code>http://127.0.0.1:4600/#t=…</code> link it shows. If you saved the Desktop launcher, double-click <b>ds-sync.command</b> instead.</Text>
      </div>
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WixDesignSystemProvider as="div" className="wds-root">
      <App />
    </WixDesignSystemProvider>
  </StrictMode>,
);
