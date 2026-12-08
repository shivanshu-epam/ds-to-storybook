// Applies the M3 theme at runtime: colour roles from the seed in Settings, light or dark (or following the system).
// The default theme is in default-scheme.css for the first paint; this overrides it once settings are known.
import { DEFAULT_SEED, schemeVars, varsCss } from './scheme.ts';

export type ThemeMode = 'light' | 'dark' | 'system';
const media = matchMedia('(prefers-color-scheme: dark)');
let current = { seed: DEFAULT_SEED, mode: 'system' as ThemeMode };

function paint(): void {
  const dark = current.mode === 'dark' || (current.mode === 'system' && media.matches);
  let el = document.getElementById('m3-scheme') as HTMLStyleElement | null;
  if (!el) { el = document.createElement('style'); el.id = 'm3-scheme'; document.head.append(el); }
  // `:root.dark` too, so this wins over the default scheme's dark block.
  el.textContent = `:root, :root.dark { ${varsCss(schemeVars(current.seed, dark))} }`;
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

export function applyTheme(seed: string | undefined, mode: ThemeMode | undefined): void {
  current = { seed: seed && /^#[0-9a-f]{6}$/i.test(seed) ? seed : DEFAULT_SEED, mode: mode ?? 'system' };
  paint();
}
media.addEventListener('change', () => { if (current.mode === 'system') paint(); });
paint();
