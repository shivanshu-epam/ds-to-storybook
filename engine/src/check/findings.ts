/**
 * Findings: every way the generated Storybook differs from Figma, each with a class (whose it is), a status (fixed,
 * explained, accepted, still open, or not measured here) and a reason in plain words. "Accurate" means none is open.
 *
 *   generator       the generated code differs from Figma: a style fix restates Figma's value, or it is reported to ds-sync
 *   design          Figma itself breaks a rule (its colours fail WCAG contrast): explained; fix it in Figma
 *   renderer        Figma and the browser draw the same thing differently (anti-aliasing, sub-pixel text): explained
 *   setup           the check cannot measure it here: the browser lacks a font the design uses. A font that can be loaded
 *                   keeps it open until it is; text in a platform font no Storybook may ship (Apple's SF Pro) leaves it
 *                   unmeasured (status "unmeasured": counted neither as matching nor as open, its cause named)
 *   needs-decision  the check cannot tell: a person accepts it or fixes it (the AI tier will propose decisions here)
 *
 * Honest by design: a value that matches only because a fix pins a size Figma works out (see pinsSize) is open, not
 * fixed; a value Figma takes from a variable must follow the token (the Tokens check); a layer sized by its content
 * must still hold longer content (the Flexibility check).
 */
import { createHash } from 'node:crypto';

import { pinsSize, type AcceptedFinding, type DecisionsFile, type StyleFix } from '../decisions/decisions.ts';
import { platformFont } from '../generate/fonts.ts';
import { RENDERER_CAUSES, type Cause } from '../visual/visual.ts';
import { fontSized, rgba, type Difference, type VariantStats } from './compare.ts';
import type { CheckManifest } from './manifest.ts';

export type Dimension = 'structure' | 'layout' | 'style' | 'tokens' | 'flexible' | 'visual' | 'behaviour' | 'a11y';
export type FindingClass = 'generator' | 'design' | 'renderer' | 'setup' | 'needs-decision';
/** unmeasured: this browser cannot compare it (text in a platform font it lacks): neither matching nor open, and left
 * out of what was checked, until a check runs where the font is installed. */
export type FindingStatus = 'open' | 'fixed' | 'explained' | 'accepted' | 'unmeasured';

export const DIMENSIONS: { id: Dimension; title: string; unit: string; what: string }[] = [
  { id: 'structure', title: 'Structure', unit: 'layers', what: 'every Figma layer is rendered, and shown or hidden as in Figma' },
  { id: 'layout', title: 'Layout', unit: 'sizes and positions', what: 'each layer has Figma\'s size and sits where Figma puts it' },
  { id: 'style', title: 'Style', unit: 'values', what: 'spacing, corner radius, opacity, fills and text have Figma\'s values' },
  { id: 'tokens', title: 'Tokens', unit: 'values', what: 'values Figma takes from a variable use its token, so they follow the theme' },
  { id: 'flexible', title: 'Flexibility', unit: 'layers', what: 'layers Figma sizes by their content still hold it when the text gets longer' },
  { id: 'visual', title: 'Pixels', unit: 'variants', what: 'each variant\'s render matches Figma\'s own render' },
  { id: 'behaviour', title: 'Behaviour', unit: 'story tests', what: 'every story renders and its interactions pass' },
  { id: 'a11y', title: 'Accessibility', unit: 'story tests', what: 'axe finds no violations, in every Figma mode' },
];

export interface Finding {
  id: string;
  dimension: Dimension;
  component: string;
  /** Figma component set name. */
  set?: string;
  /** Figma variant name, or the story test. */
  variant?: string;
  nodeId?: string;
  /** Figma variant values. */
  values?: Record<string, string>;
  /** Figma layer path ("" = the root). */
  layer?: string;
  role?: string;
  copy?: number;
  type?: string;
  property: string;
  expected?: string;
  actual?: string;
  /** Figma's value, when a style fix can restate it. */
  figma?: number | string;
  /** The font the browser lacks that explains it (class "setup"). */
  font?: string;
  class: FindingClass;
  fix: 'override' | 'none';
  status: FindingStatus;
  reason: string;
  /** It matches only because a fix pins a size Figma works out (see pinsSize): open until the generator gets it right. */
  debt?: 'pinned';
}

/** Whether a style fix (the brain's arms, or the AI's) can act on a finding. Not on a value that should follow a token,
 * nor on a layer that does not hold longer content: both are the generator's to get right, and a fix that only matches
 * Figma's value would hide them. */
export const styleFixReaches = (f: Pick<Finding, 'dimension'>) => f.dimension !== 'tokens' && f.dimension !== 'flexible';

export const findingId = (...parts: (string | number | undefined)[]) => `f${createHash('sha1').update(parts.map((p) => p ?? '').join('|')).digest('hex').slice(0, 12)}`;

/**
 * Why a difference that text in a font the browser lacks explains is not judged. A font that can be loaded keeps it open:
 * load it, then check again. A platform font (Apple's SF Pro) cannot ship with any Storybook, and the generated CSS
 * already falls back to the system's own font, which is right for the people who use the components: the difference
 * is in this browser's stand-in, not in the generated code. It is unmeasured until a check runs where the font is
 * installed. Only differences the font can cause get here (a size within 4px or 12%, from text in it; see compare.ts).
 */
export function fontCause(font: string, what = 'text set in a fallback font has other sizes'): { status: FindingStatus; reason: string } {
  const platform = platformFont(font);
  if (!platform) return { status: 'open', reason: `Not measured yet: the browser does not have the font "${font}", and ${what}. Load the font, then check again.` };
  return {
    status: 'unmeasured',
    reason: `Not measured here: ${font} is ${platform.maker}'s font, which no Storybook may ship. ${platform.maker}'s systems have it, and the Storybook draws it there; this browser does not, so ${what}. Not a difference in the generated code: install ${font} on this computer${platform.get ? ` (${platform.get})` : ''} and check again to measure it.`,
  };
}

/** A difference from the style check, as a finding. */
export function fromDifference(d: Difference, at: { component: string; set: string; variant: string; nodeId: string; values: Record<string, string> }): Finding {
  const base = {
    id: findingId(at.component, at.nodeId, d.layer, d.copy, d.property), dimension: d.dimension, component: at.component, set: at.set,
    variant: at.variant, nodeId: at.nodeId, values: at.values, layer: d.layer, role: d.role, copy: d.copy, type: d.type, property: d.property,
    expected: d.expected, actual: d.actual, ...(d.figma !== undefined ? { figma: d.figma } : {}),
  };
  if (d.font) return { ...base, class: 'setup', fix: 'none', font: d.font, ...fontCause(d.font) };
  if (d.dimension === 'tokens') return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'Figma takes this value from a variable; the CSS has it as a fixed value, so it does not follow the theme or a change to the token.' };
  if (d.dimension === 'flexible') return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'Figma sizes this layer by its content; with longer text the content no longer fits, so its size is fixed somewhere. Reported to ds-sync.' };
  if ((d.property === 'column-gap' || d.property === 'row-gap') && typeof d.figma === 'number' && d.figma < 0) return { ...base, class: 'generator', fix: 'none', status: 'open', reason: `Figma overlaps the items (spacing ${d.figma}px), and CSS gap cannot be negative: ds-sync has to draw the overlap another way. Reported to ds-sync.` };
  if (d.figma !== undefined && d.copy > 0) return { ...base, class: 'generator', fix: 'override', status: 'open', reason: 'A repeated copy of a layer differs from the first one: a style fix restates Figma\'s value on that copy only.' };
  if (d.figma !== undefined && (d.property === 'width' || d.property === 'height') && d.type === 'INSTANCE') return { ...base, class: 'generator', fix: 'override', status: 'open', reason: 'Figma gives this nested component another size than its own: a style fix sizes it as Figma does.' };
  if (d.figma !== undefined) return { ...base, class: 'generator', fix: 'override', status: 'open', reason: 'The generated CSS differs from Figma: a style fix restates Figma\'s value.' };
  if (d.property === 'present') return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'Figma shows this layer here; the generated component does not render it. Reported to ds-sync.' };
  if (d.property === 'display') return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'Figma shows this layer; the generated component hides it here. Reported to ds-sync.' };
  if (d.property === 'x' || d.property === 'y') return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'The layer and the layers before it have Figma\'s sizes, so its alignment or spacing differs. Reported to ds-sync.' };
  if (/\(hug\)/.test(d.expected)) return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'Its size follows its content, and its content has Figma\'s sizes: spacing, a border or an extra element differs. Reported to ds-sync.' };
  return { ...base, class: 'generator', fix: 'none', status: 'open', reason: 'It fills the layer around it, which has Figma\'s size. Reported to ds-sync.' };
}

/** One run of the style check over some components. */
export interface StyleRun {
  /** Per component, everything compared ("nodeId|layer|copy|property"), whether it matched or not: kept in memory for
   * the brain, which tells a fix that broke something (a difference on a value that matched) from one that only
   * uncovered a difference another hid. Not written to style.json. */
  compared?: Record<string, string[]>;
  fileKey: string;
  version: string;
  date: string;
  components: { name: string; set: string; variants: number; measured: number; fontsMissing: string[]; stats: VariantStats; error?: string }[];
  findings: Finding[];
}

/** A later run of some components replaces their results; the others stay. */
export function mergeRuns(a: StyleRun, b: StyleRun): StyleRun {
  const redone = new Set(b.components.map((c) => c.name));
  return { ...b, components: [...a.components.filter((c) => !redone.has(c.name)), ...b.components], findings: [...a.findings.filter((f) => !redone.has(f.component)), ...b.findings] };
}

// ---- story tests and the visual check --------------------------------------------------------------------------

/** Vitest's JSON report. */
export interface TestReport { testResults?: { name: string; assertionResults?: { status: string; title?: string; fullName?: string; ancestorTitles?: string[]; failureMessages?: string[] }[] }[] }
/** ds-sync visual's summary.json. */
export interface VisualSummary { version?: string; results?: { component: string; nodeId?: string; name: string; verdict: string; diff: number; cause?: string; detail?: string; error?: string }[] }

const ANSI = /\u001b\[[0-9;]*m/g;

/** Findings from failed story tests: axe violations (accessibility) and everything else (behaviour). A contrast
 * failure between two colours Figma itself uses is the palette's, not the code's: design, explained. */
/**
 * Whether a colour axe reports is one Figma paints: an opaque Figma colour, or a translucent one as the browser blends
 * it over the colour behind (axe reports the blended colour: Ant's secondary text, black at 45%, is #8c8c8c on white).
 */
export function figmaPalette(figmaColours: Set<string>): (colour: string, behind?: string) => boolean {
  const all = [...figmaColours].map((c) => rgba(c)).filter((c): c is [number, number, number, number] => Boolean(c) && c![3] > 0);
  const opaque = all.filter((c) => c[3] >= 0.99);
  const translucent = all.filter((c) => c[3] < 0.99);
  const over = (t: number[], b: number[]) => [0, 1, 2].map((i) => t[i]! * t[3]! + b[i]! * (1 - t[3]!));
  const near = (a: number[], b: number[]) => [0, 1, 2].every((i) => Math.abs(a[i]! - b[i]!) <= 2);
  const white = [255, 255, 255];
  // Backgrounds: Figma's opaque colours, and its translucent ones over the page (white) or over an opaque one.
  const grounds = [...opaque, ...translucent.flatMap((t) => [over(t, white), ...opaque.map((o) => over(t, o))])];
  return (colour, behind) => {
    const c = rgba(colour);
    if (!c) return false;
    if (opaque.some((o) => near(o, c))) return true;
    const b = behind ? rgba(behind) : undefined;
    const under = b ? [b] : grounds;
    if (translucent.some((t) => under.some((u) => near(over(t, u), c)))) return true;
    return !behind && grounds.some((g) => near(g, c));
  };
}

export function testFindings(report: TestReport, figmaColours: Set<string>): { findings: Finding[]; total: number; failed: number } {
  const fromFigma = figmaPalette(figmaColours);
  const out = new Map<string, Finding>();
  let total = 0;
  let failed = 0;
  for (const file of report.testResults ?? []) {
    const component = /\/components\/([^/]+)\/[^/]+\.stories\.[jt]sx?$/.exec(file.name)?.[1] ?? file.name.split('/').pop() ?? file.name;
    for (const a of file.assertionResults ?? []) {
      total++;
      if (a.status === 'passed' || a.status === 'skipped' || a.status === 'pending' || a.status === 'todo') continue;
      failed++;
      const story = a.title ?? a.fullName ?? '';
      const text = (a.failureMessages ?? []).join('\n').replace(ANSI, '');
      const rules = [...text.matchAll(/"[^"\n]*\(([a-z0-9-]+)\)"/g)].map((m) => m[1]!);
      if (!rules.length) {
        const id = findingId(component, story, 'behaviour');
        out.set(id, { id, dimension: 'behaviour', component, variant: story, property: 'story test', expected: 'passes', actual: text.split('\n').find((l) => l.trim())?.trim().slice(0, 200) ?? 'fails', class: 'generator', fix: 'none', status: 'open', reason: 'The story fails: rendering or its interaction test. Reported to ds-sync.' });
        continue;
      }
      for (const rule of new Set(rules)) {
        if (rule === 'color-contrast') {
          for (const m of text.matchAll(/contrast of ([\d.]+) \(foreground color: (#[0-9a-f]{6}), background color: (#[0-9a-f]{6}).*?Expected contrast ratio of ([\d.]+:1)/gi)) {
            const [ratio, fg, bg, want] = [m[1]!, m[2]!.toLowerCase(), m[3]!.toLowerCase(), m[4]!];
            const id = findingId(component, story, rule, fg, bg);
            const figma = fromFigma(bg) && fromFigma(fg, bg);
            out.set(id, {
              id, dimension: 'a11y', component, variant: story, property: rule, expected: `contrast ${want}`, actual: `${ratio}:1 (${fg} on ${bg})`,
              class: figma ? 'design' : 'generator', fix: 'none', status: figma ? 'explained' : 'open',
              reason: figma ? `Both colours are Figma's own: the design's palette fails WCAG 1.4.3 here. Fix it in Figma (or accept it as a known issue).` : 'The colours are not the ones Figma uses here. Reported to ds-sync.',
            });
          }
          continue;
        }
        const id = findingId(component, story, rule);
        out.set(id, { id, dimension: 'a11y', component, variant: story, property: rule, expected: 'no violation', actual: `axe: ${rule}`, class: 'generator', fix: 'none', status: 'open', reason: 'An accessibility rule fails in the generated component. Reported to ds-sync.' });
      }
    }
  }
  return { findings: [...out.values()], total, failed };
}

/** Findings from the visual check: renderer causes are explained; the rest point at the layer findings of the same
 * variant, or, when its layers all match, to a person (strokes, shadows, icons and images are not measured per layer). */
export function visualFindings(summary: VisualSummary, style: StyleRun | undefined): { findings: Finding[]; total: number; matching: number } {
  const results = summary.results ?? [];
  // Only what the layer check compares can explain pixels: not a value that should follow a token (it matches Figma's
  // value), nor a layer that does not hold longer text (the render has the design's text).
  // Not those a missing font explains (class "setup"): they do not say the generated code is wrong.
  const openOn = new Set((style?.findings ?? []).filter((f) => f.status === 'open' && f.class !== 'setup' && styleFixReaches(f)).map((f) => f.nodeId));
  const missingFont = new Map((style?.components ?? []).filter((c) => c.fontsMissing.length).map((c) => [c.name, c.fontsMissing]));
  const findings: Finding[] = [];
  let matching = 0;
  for (const r of results) {
    if (r.verdict === 'match') { matching++; continue; }
    const base = { id: findingId(r.component, r.nodeId ?? r.name, 'pixels'), dimension: 'visual' as const, component: r.component, variant: r.name, ...(r.nodeId ? { nodeId: r.nodeId } : {}), property: 'pixels', expected: 'matches Figma\'s render', actual: r.error ? r.error : `${r.diff}% of pixels differ${r.cause ? ` (${r.cause}${r.detail ? `: ${r.detail}` : ''})` : ''}`, fix: 'none' as const };
    // A missing font changes text, so sizes by a little: not colours, nor a size far from Figma's.
    const sizes = /Figma ([\d.]+)×([\d.]+), Storybook ([\d.]+)×([\d.]+)/.exec(r.detail ?? '');
    const near = !sizes || (fontSized(Number(sizes[1]), Number(sizes[3])) && fontSized(Number(sizes[2]), Number(sizes[4])));
    if (r.cause && RENDERER_CAUSES.has(r.cause as Cause)) findings.push({ ...base, class: 'renderer', status: 'explained', reason: 'Figma and Chrome draw edges, text and sub-pixel positions differently.' });
    // A layer the generated code gets wrong comes first: a missing font in the same variant does not hide it.
    else if (r.nodeId && openOn.has(r.nodeId)) findings.push({ ...base, class: 'generator', status: 'open', reason: 'The layer findings on this variant explain it: it closes when they do.' });
    else if (missingFont.has(r.component) && r.cause !== 'colour' && near) {
      // A loadable font first: it is the one to act on.
      const fonts = missingFont.get(r.component)!;
      const font = fonts.find((f) => !platformFont(f)) ?? fonts[0]!;
      findings.push({ ...base, class: 'setup', font, ...fontCause(font, 'its text is drawn in a stand-in whose letters have other widths, and the pixels cannot be compared') });
    }
    else if (r.cause === 'size') findings.push({ ...base, class: 'generator', status: 'open', reason: 'The render has another size than Figma\'s, from something the layer check does not measure (inside a nested component, or a rotated layer). Reported to ds-sync.' });
    else findings.push({ ...base, class: 'needs-decision', status: 'open', reason: 'Its layers match Figma, so the difference is in what the layer check does not measure (strokes, shadows, icons, images): look at it, then accept it or report it.' });
  }
  return { findings, total: results.length, matching };
}

// ---- the accuracy summary --------------------------------------------------------------------------------------

/** checked: what this browser could compare (unmeasured ones are not in it, nor in matching or open). */
export interface DimensionCount { checked: number; matching: number; fixed: number; explained: number; accepted: number; open: number; unmeasured?: number; run: boolean }

export interface Accuracy {
  figma: { fileKey: string; version: string };
  date: string;
  /** True when every dimension that ran has no open finding. */
  accurate: boolean;
  dimensions: Record<Dimension, DimensionCount>;
  /** Every finding: open, explained, accepted, and fixed (from the fixes in force). */
  findings: Finding[];
  /** Style fixes in force, by component. */
  fixes: (StyleFix & { component: string; set: string })[];
  notChecked: { name: string; reason: string }[];
}

/**
 * Everything on disk, as one account: the last style check (with the fixes and acceptances in the decisions file), the
 * story tests and the visual check. ledger: findings seen before, by id (a fixed finding is described from it).
 */
export function accuracy(o: { manifest: CheckManifest; style?: StyleRun; decisions?: DecisionsFile; ledger?: Record<string, Finding>; tests?: TestReport; visual?: VisualSummary; date: string }): Accuracy {
  const nameOf = new Map(o.manifest.components.map((c) => [c.set, c.name]));
  const accepted = new Map<string, AcceptedFinding>();
  for (const sf of Object.values(o.decisions?.fixes ?? {})) for (const a of sf.accepted ?? []) accepted.set(a.finding, a);
  // In force: what generate applies (not rejected, and not an automatic fix that pins a size: see activeFixes).
  const fixes = Object.entries(o.decisions?.fixes ?? {}).flatMap(([set, sf]) => (sf.styles ?? []).filter((x) => x.status !== 'rejected' && !(x.status === 'auto' && pinsSize(x))).map((x) => ({ ...x, set, component: nameOf.get(set) ?? set })));
  const rejected = new Map(Object.values(o.decisions?.fixes ?? {}).flatMap((sf) => (sf.styles ?? []).filter((x) => x.status === 'rejected').flatMap((x) => x.findings.map((id) => [id, x] as const))));

  const findings: Finding[] = [...(o.style?.findings ?? [])].map((f) => {
    if (accepted.has(f.id) && f.status === 'open') return { ...f, status: 'accepted' as const, reason: `Accepted${accepted.get(f.id)!.by ? ` by ${accepted.get(f.id)!.by}` : ''}: ${accepted.get(f.id)!.reason}` };
    if (rejected.has(f.id) && f.status === 'open') return { ...f, class: 'needs-decision' as const, fix: 'none' as const, reason: 'A person reverted the style fix: accept the difference, or change Figma.' };
    return f;
  });
  const seen = new Set(findings.map((f) => f.id));
  // Fixed: a fix in force whose findings no longer show.
  for (const fx of fixes) {
    for (const id of fx.findings) {
      if (seen.has(id)) continue;
      seen.add(id);
      const was = o.ledger?.[id];
      const pinned = pinsSize(fx);
      findings.push({
        ...(was ?? { id, dimension: fx.property === 'display' ? 'structure' : fx.property === 'width' || fx.property === 'height' ? 'layout' : 'style', component: fx.component, set: fx.set, layer: fx.layer, property: fx.property }),
        expected: was?.expected ?? String(fx.figma), actual: fx.was ?? was?.actual ?? '', class: 'generator', fix: 'override',
        ...(pinned
          ? { status: 'open' as const, debt: 'pinned' as const, reason: `Matches only because a fix pins ${fx.property} at ${fx.value}, where Figma works it out from the ${fx.signature?.split('|')[2] === 'fill' ? 'space the layer fills' : 'content'}: with other content it keeps the old size. The generator has to get it right (accepted fix in ds-sync.decisions.json).` }
          : { status: 'fixed' as const, reason: `Fixed: ${fx.property} restated as ${fx.value} (${fx.status === 'accepted' ? 'accepted' : 'automatic'} style fix in ds-sync.decisions.json).` }),
      });
    }
  }
  let testCount = { total: 0, failed: 0 };
  if (o.tests) {
    const colours = new Set<string>(o.manifest.palette ?? []);
    for (const c of o.manifest.components) for (const v of c.variants) for (const l of v.layers) for (const p of ['background-color', 'color'] as const) { const x = l.styles[p]; if (typeof x === 'string' && x.startsWith('#')) colours.add(x.toLowerCase()); }
    const t = testFindings(o.tests, colours);
    testCount = { total: t.total, failed: t.failed };
    for (const f of t.findings) findings.push(accepted.has(f.id) && f.status === 'open' ? { ...f, status: 'accepted', reason: `Accepted: ${accepted.get(f.id)!.reason}` } : f);
  }
  let visualCount = { total: 0, matching: 0 };
  if (o.visual && o.visual.version === o.manifest.version) {
    const v = visualFindings(o.visual, o.style);
    visualCount = { total: v.total, matching: v.matching };
    for (const f of v.findings) findings.push(accepted.has(f.id) && f.status === 'open' ? { ...f, status: 'accepted', reason: `Accepted: ${accepted.get(f.id)!.reason}` } : f);
  }

  const sum = (k: keyof VariantStats) => (o.style?.components ?? []).reduce((n, c) => n + (c.stats[k] ?? 0), 0);
  // Style runs before the Tokens and Flexibility checks existed have no counts for them: not run.
  const measured = (k: keyof VariantStats) => (o.style?.components ?? []).some((c) => c.stats[k] !== undefined);
  const checked: Record<Dimension, [number, number, boolean]> = {
    structure: [sum('layers'), sum('layersMatching'), Boolean(o.style)],
    layout: [sum('boxes'), sum('boxesMatching'), Boolean(o.style)],
    style: [sum('values'), sum('valuesMatching'), Boolean(o.style)],
    tokens: [sum('tokens'), sum('tokensMatching'), measured('tokens')],
    flexible: [sum('flex'), sum('flexMatching'), measured('flex')],
    visual: [visualCount.total, visualCount.matching, visualCount.total > 0],
    behaviour: [testCount.total, testCount.total - testCount.failed, Boolean(o.tests)],
    a11y: [testCount.total, testCount.total - testCount.failed, Boolean(o.tests)],
  };
  const dimensions = Object.fromEntries(DIMENSIONS.map(({ id }) => {
    const fs = findings.filter((f) => f.dimension === id);
    const count = (s: FindingStatus) => fs.filter((f) => f.status === s).length;
    // What this browser could not compare is not part of what was checked: neither a match nor a difference.
    const unmeasured = count('unmeasured');
    return [id, { checked: Math.max(checked[id][1], checked[id][0] - unmeasured), matching: checked[id][1], fixed: count('fixed'), explained: count('explained'), accepted: count('accepted'), open: count('open'), unmeasured, run: checked[id][2] }];
  })) as Record<Dimension, DimensionCount>;
  const ran = Object.values(dimensions).filter((d) => d.run);
  return {
    figma: { fileKey: o.manifest.fileKey, version: o.manifest.version }, date: o.date,
    accurate: ran.length > 0 && ran.every((d) => d.open === 0),
    dimensions, findings, fixes, notChecked: o.manifest.notChecked,
  };
}

const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const esc = (s: string | undefined) => (s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
const where = (f: Pick<Finding, 'component' | 'layer' | 'variant'>) => `${f.component}${f.layer ? ` › ${f.layer}` : f.layer === '' ? ' › (root)' : ''}${f.variant ? ` (${f.variant})` : ''}`;
const when = (w: Record<string, string>) => (Object.keys(w).length ? Object.entries(w).map(([k, v]) => `${k}=${v}`).join(', ') : 'every variant');

/** ACCURACY.md: the account per dimension, the fixes applied, what needs a person, and what is reported to ds-sync. */
export function accuracyMarkdown(a: Accuracy): string {
  const open = a.findings.filter((f) => f.status === 'open');
  const review = open.filter((f) => f.class === 'needs-decision');
  const setup = open.filter((f) => f.class === 'setup');
  const engine = open.filter((f) => f.class !== 'needs-decision' && f.class !== 'setup');
  const pinned = open.filter((f) => f.debt === 'pinned').length;
  const explained = a.findings.filter((f) => f.status === 'explained' || f.status === 'accepted');
  // Not measured here: text in a platform font this browser lacks (fontCause), by font.
  const unmeasured = a.findings.filter((f) => f.status === 'unmeasured');
  const byFont = new Map<string, Finding[]>();
  for (const f of unmeasured) byFont.set(f.font ?? 'a font', [...(byFont.get(f.font ?? 'a font') ?? []), f]);
  const notHere = unmeasured.length ? ` ${unmeasured.length} more ${unmeasured.length === 1 ? 'is' : 'are'} not measured here: text in ${[...byFont.keys()].join(', ')}, which this browser does not have (below).` : '';
  const list = (fs: Finding[], n = 200) => [...fs.slice(0, n).map((f) => `- ${where(f)}: **${f.property}** ${f.expected ? `Figma ${f.expected}` : ''}${f.actual ? `, Storybook ${f.actual}` : ''}. ${f.reason}`), ...(fs.length > n ? [`- and ${fs.length - n} more (all in .ds-sync/check/findings.json).`] : [])];
  return [
    '# Accuracy: Figma → Storybook',
    '',
    `Figma file \`${a.figma.fileKey}\`, version ${a.figma.version}. Checked ${a.date} by \`ds-sync check\`.`,
    '',
    a.accurate ? `**Accurate**: every finding is fixed or explained.${notHere}` : `**Not yet accurate**: ${open.length} finding${open.length === 1 ? '' : 's'} open (${review.length} for a person to decide, ${engine.length} reported to ds-sync${setup.length ? `, ${setup.length} not measured until the fonts are loaded` : ''}).${notHere}`,
    '',
    ...(pinned ? [`${pinned} of the open findings match only because a fix pins a size Figma works out from the content or the space it fills: a component like that breaks with other content, so they count as open.`, ''] : []),
    ...(unmeasured.length ? [
      `## Not measured here (${unmeasured.length})`,
      '',
      ...[...byFont].flatMap(([font, fs]) => {
        const p = platformFont(font);
        const sizes = fs.filter((f) => f.dimension !== 'visual').length;
        return [`- **${font}** (${p?.maker ?? 'a system'}'s font): ${plural(fs.length, 'difference')} in ${plural(new Set(fs.map((f) => f.component)).size, 'component')}${sizes ? ` (${plural(sizes, 'size')}, ${plural(fs.length - sizes, 'picture')})` : ''}. To measure ${fs.length === 1 ? 'it' : 'them'}, install ${font} on this computer${p?.get ? ` (${p.get})` : ''} and check again.`];
      }),
      '',
      'No Storybook may ship these fonts, and this browser does not have them, so text in them is drawn in a stand-in whose letters have other widths. The generated CSS names the font, then the system\'s own, so it draws as designed where the font is installed. Only differences the font can cause are set aside here (a size within 4px or 12%, from text in the font; a picture whose layers otherwise match): they count neither as matching nor as open, and the table\'s Checked leaves them out. Anything else in the same components is still checked and listed.',
      '',
    ] : []),
    ...(setup.length ? [`## Not measured yet (${setup.length})`, '', 'The browser does not have a font the design uses, so text and every size that follows it cannot be compared. Load the font (ds-sync generate adds published fonts on its own; others go under "fonts" in ds-sync.config.json), then check again.', ''] : []),
    '| Dimension | What it checks | Checked | Matching | Fixed | Explained | Accepted | Open |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...DIMENSIONS.map(({ id, title, unit, what }) => {
      const d = a.dimensions[id];
      return d.run ? `| ${title} | ${what} | ${d.checked} ${unit} | ${d.matching} | ${d.fixed} | ${d.explained} | ${d.accepted} | ${d.open} |` : `| ${title} | ${what} | not run | | | | | |`;
    }),
    '',
    ...(a.notChecked.length ? [`Not measured layer by layer (their templates draw their own markup): ${a.notChecked.map((x) => x.name).join(', ')}.`, ''] : []),
    `## Style fixes applied (${a.fixes.length})`,
    '',
    'Each restates Figma\'s value where the generated CSS differed. They are in `ds-sync.decisions.json` ("fixes"); revert one in the app, or set its status to "rejected".',
    '',
    ...(a.fixes.length ? a.fixes.map((x) => `- ${x.component} › ${x.layer || '(root)'} (${when(x.when)}): \`${x.property}: ${x.value}\`${x.was ? ` (was ${x.was})` : ''}${x.status === 'accepted' ? ', accepted' : ''}`) : ['None.']),
    '',
    `## Needs a decision (${review.length})`,
    '',
    ...(review.length ? list(review) : ['Nothing.']),
    '',
    `## Reported to ds-sync (${engine.length})`,
    '',
    'Differences in the generated code a style fix cannot restate. They are in `.ds-sync/check/engine-report.json`, which you can send to the ds-sync team (it holds layer names and values, no files).',
    '',
    ...(engine.length ? list(engine) : ['Nothing.']),
    '',
    `## Explained or accepted (${explained.length})`,
    '',
    ...(explained.length ? list(explained, 100) : ['Nothing.']),
    '',
  ].join('\n');
}

/** What to send the ds-sync team: the open generator findings, with only the names and values that locate them. */
export function engineReport(a: Accuracy, version: string, brain?: object): object {
  return {
    ...(brain ? { brain } : {}),
    note: 'Findings the generated code could not fix itself. Layer names and values only: no files, tokens or keys. Sent only if you choose to.',
    dsSync: version,
    figma: a.figma,
    findings: a.findings.filter((f) => f.status === 'open' && f.class !== 'needs-decision' && f.class !== 'setup').map((f) => ({ component: f.component, set: f.set, variant: f.variant, layer: f.layer, type: f.type, dimension: f.dimension, property: f.property, expected: f.expected, actual: f.actual, reason: f.reason })),
  };
}
