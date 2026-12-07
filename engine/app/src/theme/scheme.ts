/**
 * Material 3 colour roles from one seed colour, with Google's material-color-utilities (the library behind Material
 * Theme Builder): a tonal-spot scheme, light and dark, as the CSS custom properties Material Web reads
 * (--md-sys-color-*). Plus three status colours (success, warning, info) harmonised with the seed, M3's "custom
 * colours". No DOM here: scripts/m3-tokens.mjs uses it too, for the default theme and the Figma plugin.
 */
import { argbFromHex, Blend, Hct, hexFromArgb, MaterialDynamicColors, SchemeTonalSpot, TonalPalette } from '@material/material-color-utilities';

export const DEFAULT_SEED = '#6750A4';

const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer', 'inversePrimary',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'background', 'onBackground', 'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant',
  'surfaceDim', 'surfaceBright', 'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'inverseSurface', 'inverseOnSurface', 'outline', 'outlineVariant', 'shadow', 'scrim', 'surfaceTint',
] as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Status colours, harmonised towards the seed so they sit with the palette. */
const CUSTOM: Record<string, string> = { success: '#1b873f', warning: '#b26a00', info: '#0b6bcb' };

export function schemeVars(seed: string, dark: boolean): Record<string, string> {
  const source = argbFromHex(seed);
  const scheme = new SchemeTonalSpot(Hct.fromInt(source), dark, 0);
  const colors = new MaterialDynamicColors() as unknown as Record<string, () => { getArgb: (s: SchemeTonalSpot) => number }>;
  const out: Record<string, string> = {};
  for (const role of ROLES) out[`--md-sys-color-${kebab(role)}`] = hexFromArgb(colors[role]!().getArgb(scheme));
  for (const [name, hex] of Object.entries(CUSTOM)) {
    const palette = TonalPalette.fromInt(Blend.harmonize(argbFromHex(hex), source));
    const [main, on, container, onContainer] = dark ? [80, 20, 30, 90] : [40, 100, 90, 10];
    out[`--ds-color-${name}`] = hexFromArgb(palette.tone(main));
    out[`--ds-color-on-${name}`] = hexFromArgb(palette.tone(on));
    out[`--ds-color-${name}-container`] = hexFromArgb(palette.tone(container));
    out[`--ds-color-on-${name}-container`] = hexFromArgb(palette.tone(onContainer));
  }
  return out;
}

export const varsCss = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ');
