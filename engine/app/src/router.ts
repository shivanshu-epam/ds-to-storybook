// A small hash router: #/ (dashboard), #/settings, #/p/<project>/<screen>/<detail>.
import { useSyncExternalStore } from 'react';

export interface Route { screen: string; project?: string; detail?: string; query: URLSearchParams }

function parse(hash: string): Route {
  const [path = '', q = ''] = hash.replace(/^#\/?/, '').split('?');
  const query = new URLSearchParams(q);
  // The link `ds-sync studio` prints (#t=…) opens the dashboard; initToken() then removes the token from the address.
  if (path.startsWith('t=')) return { screen: 'dashboard', query };
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'p' && parts[1]) return { project: parts[1], screen: parts[2] ?? 'overview', detail: parts[3], query };
  return { screen: parts[0] ?? 'dashboard', query };
}
let route = parse(location.hash);
const subs = new Set<() => void>();
window.addEventListener('hashchange', () => { route = parse(location.hash); subs.forEach((f) => f()); });

export const useRoute = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => route);
export const href = (project: string | undefined, screen = 'overview', detail?: string) =>
  project ? `#/p/${encodeURIComponent(project)}/${screen}${detail ? `/${encodeURIComponent(detail)}` : ''}` : `#/${screen === 'dashboard' ? '' : screen}`;
export const go = (to: string) => { location.hash = to.replace(/^#/, ''); };
