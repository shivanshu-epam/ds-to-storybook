/**
 * The ds-sync palette: Material 3 colour roles (--md-sys-color-*, read by Material Web) built with Google's
 * material-color-utilities, tuned calm. Every palette has a capped chroma, so nothing on screen is sharp:
 *
 *   primary       the seed's hue, chroma 10–24 (M3's tonal spot uses 36)
 *   secondary     same hue, chroma 8            tertiary   hue + 60°, chroma 14
 *   neutral       same hue, chroma 2.5          neutral variant  chroma 5 (surfaces and outlines, faintly tinted)
 *   error         a soft rose-red, chroma 36 (M3's default is 84)
 *
 * Plus status colours (success, warning, info) and the change-kind / chart colours, at similar low chroma, each with
 * a container and an on-container colour for chips. No DOM here: scripts/m3-tokens.mjs uses it too, for the default
 * theme and the Figma plugin.
 */
import { argbFromHex, DynamicScheme, Hct, hexFromArgb, MaterialDynamicColors, TonalPalette, Variant } from '@material/material-color-utilities';

/** Google blue (#174EA6, Google's brand palette): the default, with Google's own colours. */
export const GOOGLE_BLUE = '#174EA6';
export const DEFAULT_SEED = GOOGLE_BLUE;
/** The calm indigo that was the default before 10 Dec: settings saved with it move to Google blue. */
export const OLD_DEFAULT_SEED = '#5A6596';

/** Seeds offered in Settings. Google blue uses Google's palette; the others stay muted and calm. */
export const SEEDS: { hex: string; name: string }[] = [
  { hex: GOOGLE_BLUE, name: 'Google blue' },
  { hex: OLD_DEFAULT_SEED, name: 'Indigo' },
  { hex: '#4F6F8F', name: 'Slate blue' },
  { hex: '#4D7A72', name: 'Teal' },
  { hex: '#5F7A5A', name: 'Sage' },
  { hex: '#8A6A55', name: 'Clay' },
  { hex: '#7A5F7E', name: 'Plum' },
  { hex: '#5E6166', name: 'Graphite' },
];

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
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Status colours: fixed hues people recognise, at low chroma. */
const STATUS: Record<string, [hue: number, chroma: number]> = { success: [150, 26], warning: [75, 30], info: [245, 22] };

/**
 * Change kinds (the same names as the engine's change summary) and chart series. One colour per kind everywhere: the
 * app's chips, the plugin's chips, the charts.
 */
export const KINDS: Record<string, [hue: number, chroma: number]> = {
  added: [150, 24], removed: [20, 28], api: [275, 22], variants: [200, 22], styles: [70, 26], content: [330, 20], docs: [250, 8], tokens: [40, 24],
};
const VIZ: [number, number][] = [[0, 0] /* the seed's hue */, [200, 22], [150, 22], [70, 26], [330, 20], [20, 26]];

/** A soft tonal palette's roles: main, on, container, on-container, for light or dark. */
function soft(prefix: string, name: string, p: TonalPalette, dark: boolean, out: Record<string, string>) {
  const [main, on, container, onContainer] = dark ? [80, 20, 28, 90] : [40, 100, 93, 25];
  out[`--${prefix}-${name}`] = hexFromArgb(p.tone(main));
  out[`--${prefix}-on-${name}`] = hexFromArgb(p.tone(on));
  out[`--${prefix}-${name}-container`] = hexFromArgb(p.tone(container));
  out[`--${prefix}-on-${name}-container`] = hexFromArgb(p.tone(onContainer));
}

/**
 * Google's Material 3 palette (Google Workspace, 2024–): Google blue primary, cool near-white surfaces, light-blue
 * secondary containers, Google red for errors and Google green / yellow for success and warning. The key light roles
 * are Google's published values; the rest comes from the same tonal palettes.
 */
function googleVars(dark: boolean): Record<string, string> {
  const blue = Hct.fromInt(argbFromHex(GOOGLE_BLUE));
  const scheme = new DynamicScheme({
    sourceColorHct: blue, variant: Variant.TONAL_SPOT, contrastLevel: 0, isDark: dark,
    primaryPalette: TonalPalette.fromInt(argbFromHex(GOOGLE_BLUE)),
    secondaryPalette: TonalPalette.fromHueAndChroma(blue.hue - 12, 24),
    tertiaryPalette: TonalPalette.fromInt(argbFromHex('#146C2E')),
    neutralPalette: TonalPalette.fromHueAndChroma(blue.hue, 3),
    neutralVariantPalette: TonalPalette.fromHueAndChroma(blue.hue, 5),
    errorPalette: TonalPalette.fromInt(argbFromHex('#B3261E')),
  });
  const colors = new MaterialDynamicColors() as unknown as Record<string, () => { getArgb: (s: DynamicScheme) => number }>;
  const out: Record<string, string> = {};
  for (const role of ROLES) out[`--md-sys-color-${kebab(role)}`] = hexFromArgb(colors[role]!().getArgb(scheme));
  // Light: Google's own colours (Google brand palette: blue #174EA6, light blue #D2E3FC, light grey #F1F3F4, grey
  // #9AA0A6, black #202124, red #A50E0E / #FAD2CF, green #0D652D / #CEEAD6, orange #E37400, light yellow #FEEFC3).
  // Neutral greys for secondary surfaces, so nothing but the primary carries colour.
  if (!dark) Object.assign(out, {
    '--md-sys-color-primary': '#174ea6', '--md-sys-color-on-primary': '#ffffff', '--md-sys-color-primary-container': '#d2e3fc', '--md-sys-color-on-primary-container': '#174ea6', '--md-sys-color-inverse-primary': '#8ab4f8',
    '--md-sys-color-secondary': '#5f6368', '--md-sys-color-on-secondary': '#ffffff', '--md-sys-color-secondary-container': '#f1f3f4', '--md-sys-color-on-secondary-container': '#202124',
    '--md-sys-color-tertiary': '#0d652d', '--md-sys-color-on-tertiary': '#ffffff', '--md-sys-color-tertiary-container': '#ceead6', '--md-sys-color-on-tertiary-container': '#0d652d',
    '--md-sys-color-error': '#a50e0e', '--md-sys-color-on-error': '#ffffff', '--md-sys-color-error-container': '#fad2cf', '--md-sys-color-on-error-container': '#a50e0e',
    '--md-sys-color-background': '#ffffff', '--md-sys-color-on-background': '#202124', '--md-sys-color-surface': '#ffffff', '--md-sys-color-surface-bright': '#ffffff', '--md-sys-color-surface-dim': '#dadce0',
    '--md-sys-color-on-surface': '#202124', '--md-sys-color-on-surface-variant': '#5f6368', '--md-sys-color-surface-variant': '#f1f3f4',
    '--md-sys-color-surface-container-lowest': '#ffffff', '--md-sys-color-surface-container-low': '#f8f9fa', '--md-sys-color-surface-container': '#f1f3f4',
    '--md-sys-color-surface-container-high': '#e8eaed', '--md-sys-color-surface-container-highest': '#dadce0',
    '--md-sys-color-outline': '#9aa0a6', '--md-sys-color-outline-variant': '#dadce0', '--md-sys-color-inverse-surface': '#202124', '--md-sys-color-inverse-on-surface': '#f1f3f4',
    '--md-sys-color-surface-tint': '#174ea6',
  });
  // Status in Google's colours: green, orange on light yellow, blue.
  const status: Record<string, string> = { success: '#0D652D', warning: '#E37400', info: '#174EA6' };
  for (const [name, hex] of Object.entries(status)) soft('ds-color', name, TonalPalette.fromInt(argbFromHex(hex)), dark, out);
  if (!dark) Object.assign(out, {
    '--ds-color-success': '#0d652d', '--ds-color-success-container': '#ceead6', '--ds-color-on-success-container': '#0d652d',
    '--ds-color-warning': '#b06000', '--ds-color-warning-container': '#feefc3', '--ds-color-on-warning-container': '#7a4100',
    '--ds-color-info': '#174ea6', '--ds-color-info-container': '#d2e3fc', '--ds-color-on-info-container': '#174ea6',
  });
  kindsAndViz(blue.hue, 36, dark, out, [[0, 0], [262, 48], [145, 40], [85, 60], [25, 60], [300, 30]]);
  // Charts: Google's four.
  if (!dark) Object.assign(out, { '--ds-viz-1': '#4285f4', '--ds-viz-2': '#34a853', '--ds-viz-3': '#fbbc04', '--ds-viz-4': '#ea4335', '--ds-viz-5': '#174ea6', '--ds-viz-6': '#9aa0a6' });
  return out;
}

function kindsAndViz(hue: number, chroma: number, dark: boolean, out: Record<string, string>, viz: [number, number][] = VIZ) {
  for (const [name, [h, c]] of Object.entries(KINDS)) {
    const p = TonalPalette.fromHueAndChroma(h, c);
    out[`--ds-kind-${name}`] = hexFromArgb(p.tone(dark ? 76 : 52));
    out[`--ds-kind-${name}-container`] = hexFromArgb(p.tone(dark ? 26 : 94));
    out[`--ds-kind-on-${name}-container`] = hexFromArgb(p.tone(dark ? 88 : 30));
  }
  viz.forEach(([h, c], i) => {
    const p = i === 0 ? TonalPalette.fromHueAndChroma(hue, chroma) : TonalPalette.fromHueAndChroma(h, c);
    out[`--ds-viz-${i + 1}`] = hexFromArgb(p.tone(dark ? 72 : 58));
  });
}

export function schemeVars(seed: string, dark: boolean): Record<string, string> {
  if (seed.toLowerCase() === GOOGLE_BLUE.toLowerCase()) return googleVars(dark);
  const source = Hct.fromInt(argbFromHex(seed));
  const hue = source.hue;
  const scheme = new DynamicScheme({
    sourceColorHct: source, variant: Variant.TONAL_SPOT, contrastLevel: 0, isDark: dark,
    primaryPalette: TonalPalette.fromHueAndChroma(hue, clamp(source.chroma, 10, 24)),
    secondaryPalette: TonalPalette.fromHueAndChroma(hue, 8),
    tertiaryPalette: TonalPalette.fromHueAndChroma((hue + 60) % 360, 14),
    neutralPalette: TonalPalette.fromHueAndChroma(hue, 2.5),
    neutralVariantPalette: TonalPalette.fromHueAndChroma(hue, 5),
    errorPalette: TonalPalette.fromHueAndChroma(20, 36),
  });
  const colors = new MaterialDynamicColors() as unknown as Record<string, () => { getArgb: (s: DynamicScheme) => number }>;
  const out: Record<string, string> = {};
  for (const role of ROLES) out[`--md-sys-color-${kebab(role)}`] = hexFromArgb(colors[role]!().getArgb(scheme));
  for (const [name, [h, c]] of Object.entries(STATUS)) soft('ds-color', name, TonalPalette.fromHueAndChroma(h, c), dark, out);
  kindsAndViz(hue, clamp(source.chroma, 10, 24), dark, out);
  return out;
}

export const varsCss = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ');
