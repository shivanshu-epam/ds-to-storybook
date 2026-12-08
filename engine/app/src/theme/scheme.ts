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

/** Calm indigo: the default seed. */
export const DEFAULT_SEED = '#5A6596';

/** Seeds offered in Settings: all muted, so any choice stays calm. */
export const SEEDS: { hex: string; name: string }[] = [
  { hex: DEFAULT_SEED, name: 'Indigo' },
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

export function schemeVars(seed: string, dark: boolean): Record<string, string> {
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
  for (const [name, [h, c]] of Object.entries(KINDS)) {
    const p = TonalPalette.fromHueAndChroma(h, c);
    out[`--ds-kind-${name}`] = hexFromArgb(p.tone(dark ? 76 : 52));
    out[`--ds-kind-${name}-container`] = hexFromArgb(p.tone(dark ? 26 : 94));
    out[`--ds-kind-on-${name}-container`] = hexFromArgb(p.tone(dark ? 88 : 30));
  }
  VIZ.forEach(([h, c], i) => {
    const p = i === 0 ? TonalPalette.fromHueAndChroma(hue, clamp(source.chroma, 10, 24)) : TonalPalette.fromHueAndChroma(h, c);
    out[`--ds-viz-${i + 1}`] = hexFromArgb(p.tone(dark ? 72 : 58));
  });
  return out;
}

export const varsCss = (vars: Record<string, string>) => Object.entries(vars).map(([k, v]) => `${k}: ${v};`).join(' ');
