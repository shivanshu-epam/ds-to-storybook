// A small hash router.
//   #/            Projects (Welcome when there are none)      #/settings/<section>   Settings (you, AI, …)
//   #/new         New project (?from=figma|screen|website|folder): the one way to start a project
//   #/p/<id>/<tab>/<detail>   a project's tab: overview, changes, components, quality, activity, integrations, settings
// Older links (sync, jobs, drupal, ai, agents, setup, the Screens page, and project pages without a project) lead to where
// those things are now.
import { useSyncExternalStore } from 'react';

export const TABS = ['overview', 'changes', 'components', 'quality', 'activity', 'integrations', 'settings'] as const;
export type ProjectTab = typeof TABS[number];

export interface Route { screen: string; project?: string; tab?: ProjectTab; detail?: string; query: URLSearchParams }

/** Where the pages of earlier versions went. */
const MOVED: Record<string, ProjectTab> = { sync: 'changes', jobs: 'activity', drupal: 'integrations', ai: 'integrations', agents: 'integrations', setup: 'settings' };
const GLOBAL = new Set(['', 'settings', 'new']);
export const SETTINGS = ['profile', 'ai', 'appearance', 'launcher', 'about'] as const;

function parse(hash: string): { route: Route; redirect?: string } {
  const [path = '', q = ''] = hash.replace(/^#\/?/, '').split('?');
  const query = new URLSearchParams(q);
  // The link `ds-sync studio` prints (#t=…) opens Projects; initToken() then removes the token from the address.
  if (path.startsWith('t=')) return { route: { screen: 'dashboard', query } };
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'p' && parts[1]) {
    const raw = parts[2] ?? 'overview';
    const tab = (TABS as readonly string[]).includes(raw) ? raw as ProjectTab : MOVED[raw];
    if (!tab) return { route: { screen: 'project', project: parts[1], tab: 'overview', query }, redirect: href(parts[1], 'overview') };
    const route: Route = { screen: 'project', project: parts[1], tab, detail: tab === raw ? parts[3] : undefined, query };
    return tab === raw ? { route } : { route, redirect: href(parts[1], tab) };
  }
  const first = parts[0] ?? '';
  if (!GLOBAL.has(first)) return { route: { screen: 'dashboard', query }, redirect: '#/' };
  if (first === 'settings') {
    const section = (SETTINGS as readonly string[]).includes(parts[1] ?? '') ? parts[1]! : 'profile';
    return section === parts[1] ? { route: { screen: 'settings', detail: section, query } } : { route: { screen: 'settings', detail: section, query }, redirect: `#/settings/${section}` };
  }
  return { route: { screen: first || 'dashboard', query } };
}

function read(): Route {
  const { route, redirect } = parse(location.hash);
  if (redirect && redirect !== location.hash) history.replaceState(null, '', `${location.pathname}${redirect}`);
  return route;
}
let route = read();
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => { route = read(); subs.forEach((f) => f()); });

export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => route);
export function href(project: string, tab: ProjectTab = 'overview', detail?: string): string {
  return `#/p/${encodeURIComponent(project)}/${tab}${detail ? `/${encodeURIComponent(detail)}` : ''}`;
}
export const go = (to: string) => { location.hash = to.replace(/^#/, ''); };
