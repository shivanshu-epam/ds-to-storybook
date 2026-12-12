// Screens: Storybooks built from one Figma screen or from a website, for designs with no design system yet. Each is a
// project of its own; New opens the New project wizard on that kind of source.
import { Text } from '@wix/design-system';

import { href } from '../router.ts';
import { useApp } from '../store.tsx';
import { Button, Card, Empty, Icon, PageHeader, plural, PROJECT_STATUS, Status } from '../ui.tsx';
import { SOURCES } from './new-project.tsx';

export function ScreensScreen() {
  const { projects } = useApp();
  const mine = (projects ?? []).filter((p) => p.screen || p.website);
  const kinds = SOURCES.filter((s) => s.id !== 'figma');
  return (
    <div className="page">
      <PageHeader title="Screens" subtitle="A design or a live site, but no design system? ds-sync finds the components a Figma screen or a website uses and builds a Storybook of them."
        actions={<Button size="medium" icon="add" href="#/new?from=screen">New from a screen</Button>} />
      <div className="stack">
        <div className="source-cards two">
          {kinds.map((k) => (
            <a key={k.id} className="source-card" href={`#/new?from=${k.id}`}>
              <span className="source-icon"><Icon name={k.icon} size={24} /></span>
              <Text weight="bold">{k.title}</Text>
              <Text size="small" secondary>{k.text}</Text>
            </a>
          ))}
        </div>
        <Card title="Built from screens and websites" icon="history" flush={mine.length > 0}>
          {!mine.length ? <Empty icon="web" title="None yet">The Storybooks you build from a screen or a website are listed here.</Empty> : (
            <ul className="screen-list">
              {mine.map((p) => {
                const st = PROJECT_STATUS[p.status];
                return (
                  <li key={p.id}>
                    <a className="screen-item" href={href(p.id)}>
                      <span className="source-icon small"><Icon name={p.website ? 'language' : 'web'} size={18} /></span>
                      <span className="grow min0">
                        <Text size="small" weight="bold" ellipsis>{p.name}</Text>
                        <Text size="tiny" secondary ellipsis>{p.fileName ?? 'Not read yet'}</Text>
                      </span>
                      <Text size="small">{plural(p.components, 'component')}</Text>
                      <Status tone={p.failedJob ? 'error' : st.tone} icon={p.failedJob ? 'error' : st.icon} size="tiny">{p.failedJob ? 'Last run failed' : st.label}</Status>
                      <Icon name="chevron_right" size={18} />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
