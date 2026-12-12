// Light, dark or following the system. Wix's Business Manager themes: bm-light at :root, bm-dark at :root.dark
// (vite.config.ts scopes the dark tokens to the class), so switching is one class on <html>.
export type ThemeMode = 'light' | 'dark' | 'system';
const media = matchMedia('(prefers-color-scheme: dark)');
let mode: ThemeMode = (localStorage.getItem('ds-sync.theme') as ThemeMode | null) ?? 'system';

function paint(): void {
  const dark = mode === 'dark' || (mode === 'system' && media.matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

export function applyTheme(m: ThemeMode | undefined): void {
  mode = m ?? 'system';
  localStorage.setItem('ds-sync.theme', mode); // the first paint of the next visit, before settings arrive
  paint();
}
export const isDark = () => document.documentElement.classList.contains('dark');
media.addEventListener('change', () => { if (mode === 'system') paint(); });
paint();
