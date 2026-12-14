/** Scenario 2: Figma design system -> a fresh, tested Storybook project. */
import { fillFromSource, composition, designReviewPage, docsPage, isBuildingBlock, polishStories, templateSections } from './docs.ts';
import { activeDecisions, activeFixes, decidedCode, decidedDescription as decidedPropDescription, decidedInternal, decidedSetDescription, decidedUsage, decisionsReport, DECISIONS_FILE, loadDecisions, setActiveDecisions, setActiveFixes, validateDecisions, type ApplyLevel, type DecisionsFile } from '../decisions/decisions.ts';
import { asHex, rgba } from '../check/compare.ts';
import type { CheckManifest } from '../check/manifest.ts';
import { buildDocSpec, coverageReport, loadReferences, pickReference } from '../docspec/build.ts';
import { matchExport, moduleExports, readComponentApis } from '../code/api.ts';
import { codeMapReport, mapComponent, setActiveCodeMap, type CodeMapEntry } from '../code/map.ts';
import type { ComponentApi } from '../code/api.ts';
import type { UsageDecision } from '../decisions/decisions.ts';
import { codeStories, type KnownIssue } from './code/stories.ts';
import { codeMapEvidence } from '../ai/codemap.ts';
import { VERSION } from '../version.ts';
import { readAccuracy } from '../check/report.ts';
import { accuracyByComponent, agentsGuide, contractJson, CONTRACT_VERSION, customElementsManifest, metaDoc, usageOf, type Contract, type ContractComponent } from './agents.ts';
import { usageEvidence } from '../ai/usage.ts';
import { enhance } from '../enhance/enhance.ts';
import { findStoryFiles, readStoriesFile } from '../enhance/existing.ts';
import { BEHAVIOUR, buildCodeScorecard, buildScorecard, scorecardLines, scorecardReport, type Scorecard } from './scorecard.ts';
import { leadSentence } from './templates/common.ts';
import { baseFont, fontFaceCss, fontsReport, httpFontSource, planFonts, usedFonts, type FontOverride, type FontPlan } from './fonts.ts';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { LoadedConfig } from '../config.ts';
import type { FigmaReader, FigmaRenderer } from '../figma/client.ts';
import type { FigmaIR, IRComponentSet } from '../ir/types.ts';
import { expandHome, readJson, writeText } from '../util/core.ts';
import { exportIcons, exportShapes, iconRefs, type IconAsset } from './icons.ts';
import { addStyles, foundationPages, fromTokens, type StyleNodes } from './foundations.ts';
import { guideFiles } from './guides.ts';
import { changelogMarkdown, HISTORY_FILE, release, tokenNames, type History } from './release.ts';
import { handEditsMarkdown, INCOMING_DIR, writeOutput } from './handedits.ts';
import { brandOf, modeAffected, projectFiles, tagStories, vitestConfig } from './project.ts';
import { accordionTemplate } from './templates/accordion.ts';
import { actionTemplate } from './templates/action.ts';
import { checkboxTemplate } from './templates/checkbox.ts';
import { genericTemplate, instanceRef, propPlan, setBreakpoints, type RegistryEntry } from './templates/generic.ts';
import type { Overrides } from '../discover/discover.ts';
import type { ComponentReport, GeneratedFile, TemplateContext, TemplateResult } from './templates/common.ts';
import { bindUnboundText, promoteOverriddenText } from './promote.ts';
import { exportFromRest, loadTokens, setFontStacks, TokenResolver, tokensCss, tokensDtcg, tokensTs, type TokenSet } from './tokens.ts';
import { tagFor, wcAccordion, wcAction, wcCheckbox, wcGeneric, type WcResult } from './wc/components.ts';
import { wcProjectFiles } from './wc/project.ts';
import type { ExportReader } from '../figma/export.ts';
import { siteIntroFiles } from '../website/intro.ts';
import { isWebsiteKey } from '../website/build.ts';
import { websiteWording } from '../website/wording.ts';
import type { AccordionCore } from './templates/accordion.ts';
import type { ActionCore } from './templates/action.ts';
import type { CheckboxCore } from './templates/checkbox.ts';
import type { GenericCore } from './templates/generic.ts';

/** react-code: a Storybook of the team's own components (code mode), set up from Figma through the code map. */
export type Target = 'react' | 'web-components' | 'react-code';

export interface TargetConfig {
  target: Target;
  /** Output folder, relative to the config file. */
  outDir: string;
  packageName?: string;
}

export interface GenerateConfig {
  /** Sidebar categories (STANDARD.md section 2): category -> component names. Unassigned components stay under Components. */
  categories?: Record<string, string[]>;
  /** Components Figma marks as building blocks ("_", "." or "Base") that are public anyway, and components to treat as internal. */
  publicComponents?: string[];
  internalComponents?: string[];
  /**
   * Fonts: by default each Figma family is loaded from its open-source npm package (Fontsource) when one exists.
   * Map a family to your own package ({ package, family?, imports? }) or to false; false for the whole setting skips the lookup.
   */
  fonts?: Record<string, FontOverride> | false;
  /**
   * Interpretation decisions (code names and descriptions for Figma properties), see docs/HYBRID.md.
   * file defaults to ds-sync.decisions.json next to the config; apply defaults to "accepted".
   */
  decisions?: { file?: string; apply?: ApplyLevel };
  /**
   * Code mode: components that already exist in code. Their API (prop names, value names, shapes) comes from the
   * module they are imported from; visuals and tokens still come from Figma. root: the folder whose node_modules
   * resolve the module (default: the config folder). names: generated component -> export, where the names differ.
   */
  code?: { from: string; root?: string; names?: Record<string, string>; /** CSS the components need, e.g. "@carbon/styles/css/styles.css" (react-code target). */ styles?: string[]; /** Module of icon components for icon slots, e.g. "@carbon/icons-react" (react-code target). */ icons?: string; /** Enhance mode: the team's existing stories folder (relative to the config). Each run checks them against Figma and previews the stories to add in .ds-sync/enhance/ ("ds-sync enhance apply" adds them). */ stories?: string; /** Example props Figma does not have, per generated component (react-code target), e.g. { "PaginationNav": { "totalItems": 10 } }. Reviewed like code. */ examples?: Record<string, Record<string, string | number | boolean>>; /** Parent export a component is rendered inside, where the name does not say it, e.g. { "ListItem": "UnorderedList" }. */ parents?: Record<string, string>; /** Reviewed accessibility issues in the code's own components, per generated component: the axe rules not checked (in one story, or all), and why. Shown on the docs page. */ knownIssues?: Record<string, KnownIssue[]> };
  /**
   * Viewport values of Figma "Screen Size" / "Device" / "Breakpoint" axes -> CSS media conditions, e.g.
   * { "Mobile": "(max-width: 767px)" }. Such an axis then follows the viewport when its prop is not set.
   * Figma does not say at which width a layout changes, so nothing is assumed without this.
   */
  breakpoints?: Record<string, string>;
  /** Output directory for the default target, relative to the config file. */
  outDir: string;
  /** Default output target (react: React + TypeScript + CSS Modules; web-components: Lit, works in any framework). */
  target?: Target;
  /** Several outputs from one run, e.g. React for the web app and Web Components for everything else. */
  targets?: TargetConfig[];
  /** Custom element tag prefix (web-components target), e.g. "ds" -> <ds-button>. */
  tagPrefix?: string;
  /** Package name of the generated project. */
  packageName?: string;
  /**
   * Figma variables export file (from the ds-sync Figma plugin). Optional: without it the
   * Variables REST API is used (Enterprise plans); without either, values stay raw.
   */
  variablesExport?: string;
  /** Variable collection -> HTML attribute that selects its non-default modes. */
  modeAttributes?: Record<string, string>;
  /**
   * Components to generate. Omit (or set mode "auto") to discover every component set in the file.
   * Each entry maps template roles to engine target ids.
   */
  components?: PlannedComponent[];
  mode?: 'auto' | 'config';
  /** Corrections to discovery (exclude sets, rename, force a template, reclassify frames). */
  overrides?: Overrides;
}

export interface PlannedComponent {
  name: string;
  template: 'action' | 'checkbox' | 'checkbox-single' | 'radio-single' | 'combobox' | 'disclosure' | 'button' | 'link' | 'accordion' | 'switch' | 'radio' | 'radio-field' | 'radio-group' | 'input' | 'dialog' | 'generic';
  sets: Record<string, string>;
  /** Storybook title; default Components/<name>. */
  title?: string;
}

const SPECIALISED: Record<'action' | 'checkbox' | 'accordion', (ctx: TemplateContext, name: string) => TemplateResult> = {
  action: actionTemplate,
  checkbox: checkboxTemplate,
  accordion: accordionTemplate,
};

/** "theme=dark project=b" -> { theme: 'dark', project: 'b' }; "default" -> {} (the default modes). */
export function parseModeKey(key: string): Record<string, string> {
  if (/^(default|defaults)$/i.test(key.trim())) return {};
  return Object.fromEntries(key.trim().split(/\s+/).map((pair) => pair.split('=') as [string, string]));
}

/** Adds the accepted issue to a stories file: axe reports instead of failing, in every mode or only in the listed ones. */
export function acceptKnownIssue(stories: string, issue: string | Record<string, string>): string {
  const clean = (t: string) => t.replace(/\*\//g, '').replace(/\n/g, ' ');
  if (typeof issue === 'string') {
    return stories.replace(/parameters: \{ ?/, `parameters: {\n    // Known design issue (ds-sync.config.json overrides.knownIssues): ${clean(issue)}\n    a11y: { test: 'todo' },\n    `);
  }
  const lines = Object.entries(issue).map(([mode, why]) => `    //   ${mode}: ${clean(why)}`);
  const modes = Object.keys(issue).map((k) => JSON.stringify(parseModeKey(k))).join(', ');
  const withImport = stories.replace(/^(import [^\n]*'storybook\/test';|import [^\n]*from 'lit';|import type \{ Meta, StoryObj \} from '@storybook\/react-vite';)\n/m, `$1\nimport { inModes } from '../../storybook/modes';\n`);
  return withImport.replace(/parameters: \{ ?/, `parameters: {\n    // Known design issues (ds-sync.config.json overrides.knownIssues), accepted only in these Figma modes:\n${lines.join('\n')}\n    a11y: { test: inModes(${modes}) ? 'todo' : 'error' },\n    `);
}

/**
 * The accepted design issues that apply to a component: its own, and those of every component it renders (a page of
 * buttons in the orange brand fails where the button does). Each inherited reason names the component it comes from.
 * Mode-specific issues stay mode-specific; an issue accepted in every mode makes the result apply in every mode.
 */
export function inheritedIssue(name: string, issues: Record<string, string | Record<string, string>>, nested: Iterable<string>): string | Record<string, string> | undefined {
  const own = issues[name];
  const parts = [...new Set(nested)].filter((n) => n !== name && issues[n]).sort().map((n) => [n, issues[n]!] as const);
  if (!parts.length) return own;
  const all = [...(own ? [[name, own] as const] : []), ...parts];
  const label = (n: string, why: string) => (n === name ? why : `${n}: ${why}`);
  if (all.some(([, i]) => typeof i === 'string')) {
    return all.map(([n, i]) => (typeof i === 'string' ? label(n, i) : Object.entries(i).map(([m, w]) => `${m}: ${label(n, w)}`).join('; '))).join('; ');
  }
  const merged: Record<string, string> = {};
  for (const [n, i] of all) for (const [m, w] of Object.entries(i as Record<string, string>)) merged[m] = merged[m] ? `${merged[m]}; ${label(n, w)}` : label(n, w);
  return merged;
}

function knownIssueNotes(issue: string | Record<string, string>): string[] {
  return typeof issue === 'string'
    ? [`Known design issue (accessibility checks report instead of failing): ${issue}`]
    : Object.entries(issue).map(([mode, why]) => `Known design issue in ${mode} (accessibility checks report instead of failing there): ${why}`);
}

/** The sidebar section for the parts other components are made of (Figma's "_" / "." / "Base" sets). */
export const BUILDING_BLOCKS = 'Building blocks';

/** Storybook's story id: "Components/Radio/RadioControl" + "FigmaVariants" -> "components-radio-radiocontrol--figma-variants". */
export function storyId(title: string, exportName: string): string {
  const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${slug(title)}--${slug(exportName.replace(/([a-z0-9])([A-Z])/g, '$1-$2'))}`;
}

/** What "ds-sync visual" compares: per component, the Figma variants and the story that renders them. */
function visualManifest(ir: FigmaIR, results: { c: PlannedComponent; result: TemplateResult }[]) {
  return {
    note: 'Written by ds-sync generate; read by ds-sync visual. Figma renders come from this file key and version.',
    fileKey: ir.fileKey,
    version: ir.version,
    components: results.flatMap(({ c, result }) => {
      const visual = (result.core as GenericCore | undefined)?.visual;
      return visual ? [{ name: c.name, story: storyId(c.title ?? `Components/${c.name}`, 'FigmaVariants'), variants: visual }] : [];
    }),
    notCovered: results.filter(({ result }) => !(result.core as GenericCore | undefined)?.visual).map(({ c }) => c.name),
  };
}

/** What "ds-sync check" measures: per component, every Figma variant's layers and Figma's values for them. */
function checkManifest(ir: FigmaIR, results: { c: PlannedComponent; result: TemplateResult }[], tokens: TokenSet): CheckManifest {
  // Every colour variable's value in every mode: a story test in the dark theme paints these, not the layers' own.
  const palette = new Set<string>();
  for (const row of tokens.rows) {
    if (row.type !== 'C') continue;
    for (const v of row.value !== null && typeof row.value === 'object' ? Object.values(row.value as Record<string, unknown>) : [row.value]) {
      const c = typeof v === 'string' ? rgba(v) : undefined;
      if (c) palette.add(asHex(c));
    }
  }
  return {
    note: 'Written by ds-sync generate; read by ds-sync check. Per Figma variant, every rendered layer\'s box and Figma\'s values for it, from the IR.',
    fileKey: ir.fileKey,
    version: ir.version,
    components: results.flatMap(({ c, result }) => {
      const check = (result.core as GenericCore | undefined)?.check;
      return check ? [{ name: c.name, story: storyId(c.title ?? `Components/${c.name}`, 'FigmaVariants'), ...check }] : [];
    }),
    palette: [...palette].sort(),
    tokens: tokens.rows.filter((r) => r.type !== 'S').map((r) => r.cssVar),
    notChecked: results.filter(({ result }) => !(result.core as GenericCore | undefined)?.check).map(({ c }) => ({ name: c.name, reason: `the ${c.template} template draws its own markup, without data-layer hooks` })),
  };
}

/** Generated folders are replaced; files are only written under them, so the target stays clean between runs. */
const OWNED = ['src', '.storybook', 'types', 'docspec'];

/** This build's package version and changelog, from what the last build of the target wrote (contract.json, tokens.css,
 * package.json and changelog.json, read before anything is rewritten). */
function releaseFor(outDir: string, contract: Contract, tokensCssNow: string) {
  const read = (f: string) => { try { return readFileSync(join(outDir, f), 'utf8'); } catch { return undefined; } };
  const json = <T,>(f: string): T | undefined => { const x = read(f); try { return x ? (JSON.parse(x) as T) : undefined; } catch { return undefined; } };
  const before = read('src/tokens/tokens.css');
  const prevContract = json<Contract>('contract.json');
  const pkg = json<Record<string, unknown>>('package.json');
  const version = typeof pkg?.version === 'string' ? pkg.version : undefined;
  const history = json<History>(HISTORY_FILE);
  return Object.assign(release({
    contract, tokens: tokenNames(tokensCssNow), date: new Date().toISOString().slice(0, 10),
    previous: { ...(prevContract ? { contract: prevContract } : {}), ...(before ? { tokens: tokenNames(before) } : {}), ...(version ? { version } : {}), ...(history ? { history } : {}) },
  }), { packageJson: pkg });
}

/** What a team sets in the package's package.json to publish it, which no sync writes: kept as they left it. */
const TEAM_FIELDS = ['publishConfig', 'repository', 'homepage', 'bugs', 'license', 'author', 'contributors', 'maintainers', 'keywords', 'funding', 'engines'];

/** The generated package.json with the team's own choices from the last one: "private" as they set it (false, or
 * removed, once they publish) and the publishing fields. Everything else is the generator's, as before. */
export function keepTeamFields(generated: string, previous: Record<string, unknown> | undefined): string {
  if (!previous) return generated;
  let pkg: Record<string, unknown>;
  try { pkg = JSON.parse(generated) as Record<string, unknown>; } catch { return generated; }
  if (!('private' in previous)) delete pkg.private;
  else pkg.private = previous.private;
  for (const k of TEAM_FIELDS) if (k in previous && !(k in pkg)) pkg[k] = previous[k];
  return JSON.stringify(pkg, null, 2) + '\n';
}

/** The release's files: the version in package.json, changelog.json (the history) and CHANGELOG.md (in the package). */
function withRelease(files: GeneratedFile[], name: string, rel: ReturnType<typeof releaseFor>): void {
  const pkg = files.find((f) => f.path === 'package.json');
  if (pkg && typeof pkg.content === 'string') pkg.content = keepTeamFields(pkg.content.replace(/"version": "[^"]*"/, `"version": "${rel.version}"`), rel.packageJson);
  files.push({ path: HISTORY_FILE, content: JSON.stringify(rel.history, null, 2) + '\n' }, { path: 'CHANGELOG.md', content: changelogMarkdown(name, rel.history) });
}

/** Descriptions by code prop, and the component description, from the applied decisions. */
function decisionDocs(sets: IRComponentSet[]): { descriptions?: Record<string, string>; decidedDescription?: string; usage?: UsageDecision } {
  const descriptions: Record<string, string> = {};
  for (const set of sets) {
    const plan = propPlan(set);
    for (const a of plan.axes) if (a.description) descriptions[a.prop] = a.description;
    for (const b of [...plan.booleans, ...plan.texts]) if (b.description) descriptions[b.prop] = b.description;
  }
  const decided = sets.map((s) => decidedSetDescription(s)).find(Boolean);
  const usage = sets.map((s) => decidedUsage(s)).find(Boolean);
  return { ...(Object.keys(descriptions).length ? { descriptions } : {}), ...(decided ? { decidedDescription: decided } : {}), ...(usage ? { usage } : {}) };
}

export interface GenerateOptions {
  /** Write only the files whose content changed, and delete only the generated files no longer made: a running
   * Storybook takes the change as a hot update instead of losing its story index (ds-sync check regenerates this way). */
  incremental?: boolean;
}

export async function generateStorybook(config: LoadedConfig, gen: GenerateConfig, ir: FigmaIR, renderer: FigmaRenderer, log: (m: string) => void, plan: PlannedComponent[] = gen.components ?? [], options: GenerateOptions = {}) {
  let check: CheckManifest | undefined;
  let source: { variables?: Record<string, unknown[]>; ids?: Record<string, string> } = { variables: {} };
  if (gen.variablesExport) {
    source = readJson(resolve(config.baseDir, expandHome(gen.variablesExport)));
    log(`Variables: ${gen.variablesExport}`);
  } else {
    try {
      source = exportFromRest(await (renderer as unknown as FigmaReader).localVariables(ir.fileKey));
      log(`Variables: ${Object.keys(source.ids ?? {}).length} read from ${'manifest' in (renderer as object) ? 'the ds-sync plugin export' : 'the Figma Variables API'}`);
    } catch {
      log('Variables: not available (the Variables API needs an Enterprise plan). Export them with the ds-sync Figma plugin and set generate.variablesExport; values stay raw until then.');
    }
  }
  const tokens = loadTokens(source);
  const resolver = new TokenResolver(tokens, source.ids ?? {});
  // Mode attributes: light/dark collections drive data-theme; others data-<collection>. Config can override.
  const autoModes = Object.fromEntries(Object.entries(tokens.modes).map(([c, modes]) => [c, modes.some((m) => /dark/i.test(m)) ? 'data-theme' : `data-${c.replace(/^(primitives|semantic)\./, '').replace(/\W+/g, '-')}`]));
  const modeAttributes = { ...autoModes, ...(gen.modeAttributes ?? {}) };
  // Story tests run once per mode only for collections whose modes change colours (themes, brands): contrast can only
  // differ there. Sizes and layouts (breakpoints, grids) would multiply the runs without testing anything new.
  const testCollections = [...new Set(tokens.rows.filter((r) => r.type === 'C' && tokens.modes[r.collection]).map((r) => r.collection))];

  const setsById = new Map(ir.components.map((c) => [c.targetId, c]));
  // Decisions: validated against this IR; entries with errors are left out and reported, never half-applied.
  const decisionsFile = loadDecisions(resolve(config.baseDir, gen.decisions?.file ?? DECISIONS_FILE));
  const decisionLevel: ApplyLevel = gen.decisions?.apply ?? 'accepted';
  const decisionProblems = decisionsFile ? validateDecisions(decisionsFile, ir) : [];
  if (decisionsFile) {
    const usable: DecisionsFile = JSON.parse(JSON.stringify(decisionsFile)) as DecisionsFile;
    for (const pr of decisionProblems.filter((x) => x.severity === 'error')) {
      if (pr.prop) delete usable.sets[pr.set]?.props?.[pr.prop];
      else delete usable.sets[pr.set];
    }
    setActiveDecisions(activeDecisions(usable, decisionLevel));
    // Style fixes from ds-sync check restate Figma's values: applied whatever the decisions level.
    setActiveFixes(activeFixes(decisionsFile, decisionProblems));
    for (const pr of decisionProblems) log(`Decisions ${pr.severity}: ${pr.set}${pr.prop ? ` › ${pr.prop}` : ''}: ${pr.message}`);
    const active = activeDecisions(usable, decisionLevel);
    log(`Decisions: ${Object.keys(decisionsFile.sets).length} set(s) in ${gen.decisions?.file ?? DECISIONS_FILE}; applying ${decisionLevel} → ${active.size} set(s)`);
  } else { setActiveDecisions(new Map()); setActiveFixes(new Map()); }
  // Code mode (docs/DOCS-ENGINE.md, decision 2): map each component's Figma properties to its API in code.
  let codeMap: CodeMapEntry[] = [];
  let codeComponents: { c: PlannedComponent; sets: IRComponentSet[]; entry: CodeMapEntry; api: ComponentApi }[] = [];
  let codeVersion: string | undefined;
  let codeExports: string[] = [];
  setActiveCodeMap([]);
  if (gen.code) {
    const src = { from: gen.code.from, root: resolve(config.baseDir, gen.code.root ?? '.') };
    const exportsList = moduleExports(src);
    const exportOf = (name: string) => gen.code!.names?.[name] ?? matchExport(name, exportsList);
    const wanted = plan.map((c) => exportOf(c.name)).filter((e): e is string => Boolean(e));
    // The component an item is rendered inside: configured, or the export without "Item" (AccordionItem -> Accordion).
    const parentOf = (name: string, exp: string | undefined) => gen.code!.parents?.[name] ?? (exp && /Item$/.test(exp) && exportsList.includes(exp.replace(/Item$/, '')) ? exp.replace(/Item$/, '') : undefined);
    const parents = plan.map((c) => parentOf(c.name, exportOf(c.name))).filter((e): e is string => Boolean(e));
    const apis = readComponentApis(src, [...new Set([...wanted, ...parents])]);
    const mapped = plan.map((c) => {
      const sets = Object.values(c.sets).map((id) => setsById.get(id)!).filter(Boolean);
      const exp = exportOf(c.name);
      const api = exp ? apis.get(exp)! : { export: c.name, found: false, props: [], inherited: [], accepts: { children: false } };
      const decided = sets.map((st) => decidedCode(st)).find(Boolean);
      const parent = parentOf(c.name, exp);
      const parentApi = parent ? apis.get(parent) : undefined;
      return { sets, parentApi, entry: mapComponent(c.name, sets, api, exportsList, { ...(decided ? { decided } : {}), ...(parentApi ? { parent: parentApi } : {}) }) };
    });
    setActiveCodeMap(mapped);
    codeMap = mapped.map((m) => m.entry);
    // One Figma component per code export: the exact name first, then "Default", then other names; a Figma
    // building block ("NumberInputBase") is not documented as the code component another Figma set already is.
    const rank = (name: string, exp: string) => (name === exp ? 0 : /Default$/.test(name) ? 1 : /Base$/.test(name) ? 3 : 2);
    const best = new Map<string, number>();
    mapped.forEach((m, i) => { if (m.entry.found) { const b = best.get(m.entry.export); if (b === undefined || rank(plan[i]!.name, m.entry.export) < rank(plan[b]!.name, m.entry.export)) best.set(m.entry.export, i); } });
    codeComponents = mapped.flatMap((m, i) => (m.entry.found && best.get(m.entry.export) === i ? [{ c: plan[i]!, sets: m.sets, entry: m.entry, api: apis.get(m.entry.export)! }] : []));
    codeExports = exportsList;
    // Evidence for the map-code skill ("ds-sync map"): what name matching left open, next to the code's API.
    const mapDir = join(config.baseDir, '.ds-sync', 'code-map');
    rmSync(mapDir, { recursive: true, force: true });
    for (const { c, sets, entry, api } of codeComponents) {
      const m = mapped[plan.indexOf(c)]!;
      const accepted = sets.map((st) => decisionsFile?.sets[st.name]?.code).find((x) => x?.status === 'accepted')?.props;
      const ev = codeMapEvidence({ name: c.name, sets, entry, api, from: gen.code.from, exportsList, ...(m.parentApi ? { parent: m.parentApi } : {}), ...(accepted ? { accepted } : {}) });
      writeText(join(mapDir, `${c.name}.json`), JSON.stringify(ev, null, 2) + '\n');
    }
    const open = codeComponents.filter((x) => x.entry.mappings.some((mm) => !mm.confirmed && (mm.shape === 'none' || Object.values(mm.values ?? {}).some((t) => t === null)))).length;
    if (open) log(`Code map: ${open} component(s) have Figma properties name matching could not map; "ds-sync map" proposes mappings (evidence in .ds-sync/code-map/)`);
    if (gen.code.stories) {
      // Enhance mode: the team's own stories against Figma; additions previewed in .ds-sync/enhance/.
      const storiesRoot = resolve(config.baseDir, gen.code.stories);
      const existing = findStoryFiles(storiesRoot).map((f) => readStoriesFile(f, storiesRoot));
      const res = enhance({ existing, root: storiesRoot, from: gen.code.from, components: codeComponents.map((x) => ({ name: x.c.name, sets: x.sets, entry: x.entry, api: x.api })) });
      const preview = join(config.baseDir, '.ds-sync', 'enhance');
      rmSync(preview, { recursive: true, force: true });
      writeText(join(preview, 'ENHANCE-REPORT.md'), res.report);
      for (const f of res.files) writeText(join(preview, 'stories', f.path), f.content);
      writeText(join(preview, 'manifest.json'), JSON.stringify({ root: storiesRoot, files: res.files.map((f) => f.path) }, null, 2) + '\n');
      const n = (st: string) => res.components.reduce((k, c) => k + c.items.filter((i) => i.status === st).length, 0);
      log(`Enhance: ${existing.length} story file(s) of yours; Figma values shown ${n('shown')}, control only ${n('control')}, missing ${n('missing')}; ${res.files.length} file(s) to add → ${preview} ("ds-sync enhance apply" adds them)`);
    }
    try { codeVersion = (readJson(join(src.root, 'node_modules', gen.code.from, 'package.json')) as { version?: string }).version; } catch { codeVersion = undefined; }
    const found = codeMap.filter((e) => e.found);
    log(`Code: ${found.length}/${codeMap.length} components found in ${gen.code.from}; ${found.reduce((n, e) => n + e.mappings.filter((m) => m.shape !== 'none').length, 0)}/${found.reduce((n, e) => n + e.mappings.length, 0)} Figma properties mapped to code props (CODE-MAP.md)`);
  }
  const usedTargets = plan.flatMap((c) => Object.values(c.sets));
  const missing = usedTargets.filter((t) => !setsById.has(t));
  if (missing.length) throw new Error(`Component sets missing from the IR: ${missing.join(', ')}. Run "extract" first.`);

  // Fonts: loaded from npm packages; system and missing families are reported.
  // A Figma file's fonts are the builds Figma draws with (Inter 3.19); a website's are the ones it loads.
  const figmaFonts = !isWebsiteKey(ir.fileKey);
  const fonts = await planFonts(usedFonts(ir), gen.fonts === false ? undefined : httpFontSource(join(config.baseDir, '.ds-sync', 'fonts.json')), gen.fonts || {}, config.baseDir, { figma: figmaFonts });
  const baseFontFiles = baseFont(figmaFonts);
  // Inter is also the Storybook's own font: unless the configuration sets it, its stack is the base font's.
  setFontStacks(Object.fromEntries(fonts.map((f) => [f.family, f.family === 'Inter' && f.status !== 'configured' ? baseFontFiles.stack : f.stack])));
  // Storybook's frame takes the design's main font (the first one it uses), when the viewer's machine has it.
  const brandFont = fonts[0] ? (fonts[0].family === 'Inter' && fonts[0].status !== 'configured' ? baseFontFiles.stack : fonts[0].stack) : baseFontFiles.stack;
  setBreakpoints(gen.breakpoints);
  const fontPackages = fonts.filter((f) => f.package);
  const fontDeps = Object.fromEntries(fontPackages.filter((f) => f.version).map((f) => [f.package!, f.version!]));
  // The team's own font files: copied into src/fonts/ and declared there; base.css imports them with the packages.
  const fontFaces = fontFaceCss(fonts);
  const fontFiles: GeneratedFile[] = fontFaces ? [{ path: 'src/fonts/fonts.css', content: fontFaces }, ...fonts.flatMap((f) => (f.files ?? []).map((x) => ({ path: `src/${x.to}`, content: '', copyFrom: x.from })))] : [];
  const fontImports = [...new Set([...fontPackages.flatMap((f) => f.imports ?? []), ...(fontFaces ? ['../fonts/fonts.css'] : [])])];
  for (const f of fonts.filter((x) => x.status === 'missing' || x.status === 'substitute')) log(`Font ${f.family}: ${f.status} (${f.note ?? ''})`);
  log(`Fonts: ${fonts.filter((f) => f.status === 'package' || f.status === 'configured').length} loaded, ${fonts.filter((f) => f.status === 'substitute').length} substituted, ${fonts.filter((f) => f.status === 'system').length} system, ${fonts.filter((f) => f.status === 'missing').length} missing`);

  const icons: IconAsset[] = await exportIcons(renderer, ir, iconRefs(ir, usedTargets));
  log(`Icons: ${icons.length} exported as SVG`);
  await exportShapes(renderer, ir, usedTargets, log);
  const iconMap = new Map(icons.map((i) => [i.figmaName, i]));

  // Fixed text that other components change where they place a component becomes a text prop, and a text property
  // Figma binds to no layer reaches the nested component whose text it names (see promote.ts).
  const promotable = new Set(plan.filter((c) => c.template === 'generic' || c.template === 'combobox').map((c) => c.sets.main));
  for (const b of bindUnboundText([...setsById.values()], (set) => promotable.has(set.targetId))) {
    log(`${b.set.name}: text property "${b.property}" is bound to no layer in Figma; it is passed to ${b.nested.name}'s "${b.layer}" text`);
  }
  for (const p of promoteOverriddenText([...setsById.values()], (set) => promotable.has(set.targetId))) {
    log(`${p.set.name}: text layer "${p.layer}" is a "${p.property}" prop (other components change it: ${p.examples.map((x) => JSON.stringify(x)).join(', ')})`);
  }

  // Nested instances: a variant node id of a generated set -> the component that renders it.
  const registry = new Map<string, RegistryEntry>();
  for (const c of plan) {
    // A checkbox is placed as its field (label and box); its other sets are its own building blocks.
    const field = c.template === 'checkbox' ? setsById.get(c.sets.field ?? '') : undefined;
    if (field) {
      const entry: RegistryEntry = { component: c.name, importPath: `../${c.name}/${c.name}`, kind: 'checkbox', set: field, template: c.template };
      for (const v of field.variants) registry.set(v.nodeId, entry);
      continue;
    }
    if (c.template === 'checkbox' || c.template === 'accordion') continue;
    const set = setsById.get(c.sets.main ?? '');
    if (!set) continue;
    const entry: RegistryEntry = { component: c.name, importPath: `../${c.name}/${c.name}`, kind: c.template === 'checkbox-single' || c.template === 'radio-single' ? 'switch' : c.template, set, template: c.template };
    for (const v of set.variants) registry.set(v.nodeId, entry);
  }
  const lookupEntry = (id: string) => registry.get(id);
  // Every component a component renders, through nested instances at any depth.
  const nestedComponents = (sets: IRComponentSet[]) => {
    const out = new Set<string>();
    const seen = new Set<IRComponentSet>();
    const queue = [...sets];
    for (let st = queue.pop(); st; st = queue.pop()) {
      if (seen.has(st)) continue;
      seen.add(st);
      for (const v of st.variants) for (const part of v.parts) {
        const e = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined;
        if (e && !out.has(e.component)) { out.add(e.component); queue.push(e.set); }
      }
    }
    return out;
  };
  const issueOf = (name: string, sets: IRComponentSet[]) => inheritedIssue(name, gen.overrides?.knownIssues ?? {}, nestedComponents(sets));

  // Sidebar: category titles from configuration, and building blocks (Figma's "_" / "." / "Base" convention, or configuration).
  for (const c of plan) {
    const cat = Object.entries(gen.categories ?? {}).find(([, names]) => names.includes(c.name))?.[0];
    if (!c.title && cat) c.title = `Components/${cat}/${c.name}`;
  }
  const titleOf = (c: PlannedComponent) => c.title ?? `Components/${c.name}`;
  const blockOf = (c: PlannedComponent) => !gen.publicComponents?.includes(c.name) && (Boolean(gen.internalComponents?.includes(c.name)) || isBuildingBlock(setsById.get(c.sets.main ?? '')?.name ?? c.name));
  // Building blocks get their own section after Components, so a developer's list holds only what they use. They stay in
  // Storybook: the checks render them, and a designer reviews them there. A category set in configuration wins.
  const categorised = new Set(Object.values(gen.categories ?? {}).flat());
  for (const c of plan) if (blockOf(c) && !categorised.has(c.name)) c.title = `${BUILDING_BLOCKS}/${c.name}`;

  const files: GeneratedFile[] = [];
  const reports: ComponentReport[] = [];
  const results: { c: PlannedComponent; ctx: TemplateContext; result: TemplateResult }[] = [];
  for (const c of plan) {
    const sets: Record<string, IRComponentSet> = Object.fromEntries(Object.entries(c.sets).map(([role, id]) => [role, setsById.get(id)!]));
    const ctx: TemplateContext = { fileKey: ir.fileKey, version: ir.version, sets, resolver, icons: iconMap };
    const radioControl = plan.find((x) => x.template === 'radio');
    const radioSet = radioControl ? setsById.get(radioControl.sets.main ?? '') : undefined;
    const result = c.template !== 'action' && c.template !== 'checkbox' && c.template !== 'accordion'
      ? genericTemplate(ctx, c.name, {
          title: c.title ?? `Components/${c.name}`,
          ...(c.template !== 'generic' ? { behavior: c.template } : {}),
          ...(radioControl && radioSet ? { related: { control: { name: radioControl.name, set: radioSet } } } : {}),
          instance: (part) => {
            const entry = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined;
            return entry ? instanceRef(entry, part, iconMap, lookupEntry, c.template) : undefined;
          },
          lookup: lookupEntry,
        })
      : SPECIALISED[c.template](ctx, c.name);
    for (const set of Object.values(ctx.sets)) for (const p of set.properties) {
      if (p.promotedFrom) result.report.assumptions.push(`Figma has no text property for the "${p.promotedFrom}" layer, but other components change its text where they place ${c.name}: it is a text prop ("${p.name}", default "${p.default}"). Binding the layer to a text property in Figma makes this official.`);
      if (p.passesTo) result.report.assumptions.push(`Figma's "${p.name}" text property is not bound to any layer. Its default is the text of "${p.passesTo.part}/${p.passesTo.layer}", so code passes it there (the nested component's "${p.passesTo.prop}" prop). Binding that layer to "${p.name}" in Figma makes this official.`);
    }
    const issue = issueOf(c.name, Object.values(ctx.sets));
    if (issue) {
      // Accepted design issue: axe still runs and reports, but does not fail the story tests (in the listed modes).
      for (const f of result.files) if (f.path.endsWith('.stories.tsx')) f.content = acceptKnownIssue(f.content, issue);
      result.report.gaps.push(...knownIssueNotes(issue));
    }
    files.push(...result.files);
    reports.push(result.report);
    results.push({ c, ctx, result });
    log(`${c.name}: template ${c.template}`);
  }

  // Documentation pass (STANDARD.md): story names, sidebar visibility, tiered docs page. Same for every target.
  const byId = new Map<string, PlannedComponent>();
  for (const c of plan) for (const v of setsById.get(c.sets.main ?? '')?.variants ?? []) byId.set(v.nodeId, c);
  const componentOf = (id: string) => { const c = byId.get(id); return c ? { name: c.name, title: titleOf(c), buildingBlock: blockOf(c) } : undefined; };
  const compositions = new Map(results.map(({ c, result }) => [c.name, composition(result.core as GenericCore | undefined, componentOf)]));
  let visual: Record<string, { match: number; total: number; worst: number }> = {};
  try {
    const summary = readJson(join(config.baseDir, '.ds-sync', 'visual', 'summary.json')) as { version?: string; results?: { component: string; verdict: string; diff: number }[] };
    if (summary.version === ir.version) for (const r of summary.results ?? []) {
      const v = (visual[r.component] ??= { match: 0, total: 0, worst: 0 });
      v.total++;
      if (r.verdict === 'match') v.match++;
      v.worst = Math.max(v.worst, r.diff);
    }
  } catch { visual = {}; }
  const modeNames = [...new Set(Object.values(tokens.modes).flat())];
  // Scorecards (QUALITY.md section 3): per component, one status per measure.
  const issueCount = (i: string | Record<string, string> | undefined) => (!i ? 0 : typeof i === 'string' ? 1 : Object.keys(i).length);
  // Effective behaviour per component: a template, a collection the generic template recognised, or a trigger disclosure.
  const effectiveOf = (c: PlannedComponent, core?: GenericCore) => (core?.collection ? `collection:${core.collection.role}` : core?.trigger ? 'disclosure' : c.template === 'combobox' ? (core?.combo ? (core.combo.kind === 'combobox' ? 'combobox' : 'menu-button') : 'generic') : c.template);
  const effective = new Map(results.map(({ c, result }) => [c.name, effectiveOf(c, result.core as GenericCore | undefined)]));
  const cards = results.map(({ c, ctx, result }) => {
    const sets = Object.values(ctx.sets);
    const docs = decisionDocs(sets);
    const core = result.core as GenericCore | undefined;
    const template = effective.get(c.name)!;
    // A composite gets its behaviour from its parts: repeated items, or a nested component with a behaviour (a menu holding a listbox).
    const itemTemplate = core?.repeats?.length ? effective.get(core.repeats[0]!.component) : undefined;
    const nestedTemplate = (core?.layers ?? []).map((l) => (l.part.type === 'INSTANCE' && l.part.instanceComponentId ? registry.get(l.part.instanceComponentId)?.component : undefined)).map((n) => (n && n !== c.name ? effective.get(n) : undefined)).find((t) => t && BEHAVIOUR[t]);
    const itemBehaviour = itemTemplate ? BEHAVIOUR[itemTemplate] : undefined;
    const nestedBehaviour = nestedTemplate ? BEHAVIOUR[nestedTemplate] : undefined;
    return buildScorecard({
      name: c.name, template, sets, report: result.report, ...(itemBehaviour ? { itemBehaviour } : {}), ...(nestedBehaviour ? { nestedBehaviour } : {}),
      css: (result.core as GenericCore | undefined)?.css ?? result.files.find((f) => f.path.endsWith('.module.css'))?.content ?? '',
      buildingBlock: blockOf(c), ...(visual[c.name] ? { visual: visual[c.name] } : {}),
      knownIssues: issueCount(issueOf(c.name, sets)),
      questions: sets.reduce((n, s) => n + (decisionsFile?.sets[s.name]?.questions?.length ?? 0), 0),
      described: sets.some((s) => s.description.trim()) || Boolean(leadSentence(sets.flatMap((s) => s.docFrames))) || Boolean(docs.decidedDescription),
      describedProps: Object.keys(docs.descriptions ?? {}).length,
    });
  });
  const cardOf = new Map(cards.map((x) => [x.component, x]));

  // Usage evidence (roadmap phase 5): one file per public component, numbered sources the write-usage skill cites.
  {
    const refs = loadReferences();
    const kinds = new Map(results.map(({ c, ctx }) => [c.name, pickReference(refs, effective.get(c.name), [Object.values(ctx.sets)[0]!.name, c.name]).ref]));
    const usageDir = join(config.baseDir, '.ds-sync', 'usage');
    rmSync(usageDir, { recursive: true, force: true });
    for (const { c, ctx } of results) {
      if (blockOf(c)) continue;
      const sets = Object.values(ctx.sets);
      const ref = kinds.get(c.name)!;
      const code = codeComponents.find((x) => x.c.name === c.name);
      const accepted = sets.map((st) => decisionsFile?.sets[st.name]?.usage).find((u) => u?.status === 'accepted');
      const descriptions = Object.fromEntries(sets.flatMap((st) => st.properties.flatMap((p) => { const d = decidedPropDescription(st, p.name); return d ? [[p.name, d]] : []; })));
      const ev = usageEvidence({
        name: c.name, title: titleOf(c), sets, ref, descriptions,
        siblings: results.filter((x) => x.c.name !== c.name && !blockOf(x.c) && kinds.get(x.c.name)?.id === ref.id && ref.id !== 'component').map((x) => x.c.name),
        ...(code ? { code: { entry: code.entry, props: code.api.props, from: gen.code!.from } } : {}),
        ...(accepted ? { accepted } : {}),
        internal: new Set(sets.flatMap((st) => st.properties.filter((p) => decidedInternal(st, p.name)).map((p) => p.name))),
      });
      writeText(join(usageDir, `${c.name}.json`), JSON.stringify(ev, null, 2) + '\n');
    }
  }
  // What a component is for: Figma's description, a decided one, or the lead sentence of its documentation frames;
  // and its usage guidance with its review status (agent-ready output: stories' meta, AGENTS.md, contract.json).
  const aboutOf = (sets: IRComponentSet[]) => {
    const dd = decisionDocs(sets);
    const description = sets.map((s) => s.description).find((x) => x?.trim()) ?? dd.decidedDescription ?? leadSentence(sets.flatMap((s) => s.docFrames));
    const usage = usageOf(dd.usage);
    return { ...(description ? { description } : {}), ...(usage ? { usage } : {}), descriptions: dd.descriptions ?? {} };
  };
  // How each component matched Figma in the last check (for this Figma version): agents trust the accurate ones.
  const accuracyOf = accuracyByComponent(readAccuracy(config.baseDir, ir.version), results.map(({ c }) => c.name));
  const agentFiles = (contract: Contract): GeneratedFile[] => [
    { path: 'AGENTS.md', content: agentsGuide(contract) },
    { path: 'contract.json', content: contractJson(contract) },
  ];
  const applyDocs = (list: GeneratedFile[], framework: 'react' | 'wc', packageName: string): GeneratedFile[] => {
    const reviews: GeneratedFile[] = [];
    for (const { c, ctx, result } of results) {
      const dir = `src/components/${c.name}/`;
      const page = list.find((f) => f.path.startsWith(dir) && f.path.endsWith('.mdx'));
      const source = framework === 'react' ? list.find((f) => f.path === `${dir}${c.name}.tsx`) : undefined;
      if (source && typeof source.content === 'string') fillFromSource(result.report, c.name, source.content);
      const stories = list.find((f) => f.path.startsWith(dir) && /\.stories\.tsx?$/.test(f.path));
      const block = blockOf(c);
      const title = titleOf(c);
      const sections = page ? templateSections(page.content) : [];
      if (stories) {
        const about = aboutOf(Object.values(ctx.sets));
        stories.content = polishStories(stories.content.replace(`title: 'Components/${c.name}',`, `title: ${JSON.stringify(title)},`), { name: c.name, documented: new Set(sections.map((x) => x.story)), buildingBlock: block, metaDoc: metaDoc({ ...about, buildingBlock: block }) });
      }
      if (!page) continue;
      const core = result.core as GenericCore | undefined;
      const comp = compositions.get(c.name) ?? [];
      const exposed = (core?.exposed ?? []).map((e) => ({ prop: e.prop, layer: e.exposed!.name, figma: e.figma, component: e.exposed!.entry.component }));
      const issue = issueOf(c.name, Object.values(ctx.sets));
      const docsInput: Parameters<typeof docsPage>[0] = {
        name: c.name, title, framework,
        tier: c.template === 'accordion' || comp.length || exposed.length ? 3 : c.template === 'generic' ? 1 : 2,
        sets: Object.values(ctx.sets), fileKey: ir.fileKey, version: ir.version, report: result.report,
        composition: comp, exposed, templateMdx: page.content, buildingBlock: block,
        usedIn: results.filter((x) => (compositions.get(x.c.name) ?? []).some((r) => r.component === c.name)).map((x) => ({ name: x.c.name, title: titleOf(x.c) })),
        knownIssues: issue ? knownIssueNotes(issue) : [], modes: modeNames, packageName,
        ...(visual[c.name] ? { visual: visual[c.name] } : {}),
        ...decisionDocs(Object.values(ctx.sets)),
        ...(cardOf.get(c.name) ? { scorecard: scorecardLines(cardOf.get(c.name)!) } : {}),
      };
      page.content = docsPage(docsInput);
      reviews.push({ path: `${dir}${c.name}.review.mdx`, content: designReviewPage(docsInput) });
    }
    return reviews;
  };

  // Foundations: variables first; the file's local styles add what variables lack (shadows, or everything without them).
  const foundations = fromTokens(tokens);
  const styleNeeds = (ir.styles ?? []).filter((s) => s.type === 'EFFECT' || (s.type === 'FILL' && !foundations.sources.colors) || (s.type === 'TEXT' && !foundations.sources.typography));
  const reader = renderer as unknown as Partial<FigmaReader>;
  if (styleNeeds.length && typeof reader.nodes === 'function') {
    const nodes: StyleNodes = {};
    try {
      for (let i = 0; i < styleNeeds.length; i += 100) {
        const res = await reader.nodes(ir.fileKey, styleNeeds.slice(i, i + 100).map((s) => s.id), ir.version);
        for (const [id, e] of Object.entries(res.nodes)) nodes[id] = e?.document;
      }
      addStyles(foundations, styleNeeds, nodes);
    } catch (e) {
      log(`Foundations: could not read the file's styles (${(e as Error).message.slice(0, 120)}); pages use variables only.`);
    }
  }
  // A design system read from a website: its Introduction page, and foundations that say where their values come from.
  const site = 'manifest' in (renderer as object) ? (renderer as unknown as ExportReader).manifest.website : undefined;
  const siteHost = site ? (() => { try { const u = new URL(site.url); return `${u.host}${site.scope && site.scope !== '/' ? site.scope : ''}`; } catch { return site.url; } })() : undefined;
  const foundationPagesList = foundationPages(foundations, { ...(siteHost ? { website: siteHost } : {}), icons });
  log(`Foundations: ${foundationPagesList.map((p) => p.title).join(', ') || 'none (no variables or styles)'}`);
  const page = {
    background: tokens.rows.find((r) => r.collection === 'semantic.color' && /^surface\/bg\/default$/.test(r.name))?.cssVar,
    text: tokens.rows.find((r) => r.collection === 'semantic.color' && /^text\/(primary|default)$/.test(r.name))?.cssVar,
  };
  // Platform-neutral tokens, the same for every target.
  const tokenFiles: GeneratedFile[] = [
    { path: 'src/tokens/tokens.css', content: tokensCss(tokens, modeAttributes) },
    { path: 'src/tokens/tokens.json', content: tokensDtcg(tokens) },
    { path: 'src/tokens/tokens.ts', content: tokensTs(tokens) },
  ];

  const decisions = resolver.decisions;
  const tokenMap = {
    note: 'How each Figma value became CSS. "bound-by-id": bound to a variable in Figma and mapped to the token of that same variable (variable ids known: Variables API or the ds-sync plugin export). "bound": bound to a variable and matched to a token by value (variable ids not known). "raw-in-figma": not bound in Figma, kept as a raw value. "no-matching-token": bound in Figma, but no token has that value.',
    counts: {
      bound: decisions.filter((d) => d.reason === 'bound' || d.reason === 'bound-by-id').length,
      rawInFigma: decisions.filter((d) => d.reason === 'raw-in-figma').length,
      noMatchingToken: decisions.filter((d) => d.reason === 'no-matching-token').length,
    },
    decisions,
  };
  const shared: GeneratedFile[] = [
    ...tokenFiles,
    { path: 'token-map.json', content: JSON.stringify(tokenMap, null, 2) + '\n' },
    { path: 'GENERATION-REPORT.md', content: report(ir, reports, tokenMap.counts, icons, fonts, [...scorecardReport(cards), ...decisionsReport(decisionsFile, decisionLevel, decisionProblems)]) },
    ...(gen.code ? [{ path: 'CODE-MAP.md', content: codeMapReport(codeMap, gen.code.from) }, { path: 'code-map.json', content: JSON.stringify({ from: gen.code.from, components: codeMap }, null, 2) + '\n' }] : []),
    { path: 'scorecard.json', content: JSON.stringify({ fileKey: ir.fileKey, version: ir.version, components: cards }, null, 2) + '\n' },
  ];

  const targets: TargetConfig[] = gen.targets?.length ? gen.targets : [{ target: gen.target ?? 'react', outDir: gen.outDir, ...(gen.packageName ? { packageName: gen.packageName } : {}) }];
  const written: { target: Target; outDir: string; files: string[] }[] = [];
  for (const t of targets) {
    const outFiles: GeneratedFile[] = [...shared, ...fontFiles];
    const packageName = t.packageName ?? gen.packageName ?? 'figma-storybook';
    if (t.target === 'react-code') {
      if (!gen.code) throw new Error('The react-code target needs "generate.code" (the module the components are imported from).');
      const from = gen.code.from;
      // The team's own components: one copy of each Figma component found in code, rendered by the code component.
      // No Figma mode toolbars: the team's components are themed by their own CSS, not by the Figma variables.
      const project = projectFiles({ name: packageName, figma: { fileKey: ir.fileKey, fileName: ir.fileName, version: ir.version }, modes: {}, modeAttributes: {}, testCollections: [], components: [], icons, foundations: foundationPagesList, page, fonts: { deps: fontDeps, imports: fontImports, base: baseFontFiles }, library: false });
      for (const f of project) {
        if (f.path === 'package.json' && codeVersion) {
          const pkg = JSON.parse(f.content) as { dependencies: Record<string, string>; description: string };
          pkg.dependencies[from] = codeVersion;
          pkg.description = `Storybook of ${from} components, set up from the Figma file "${ir.fileName}" (${ir.fileKey}) by ds-sync.`;
          f.content = JSON.stringify(pkg, null, 2) + '\n';
        }
        if (f.path === '.storybook/preview.tsx') f.content = f.content.replace("import '../src/styles/base.css';", ["import '../src/styles/base.css';", ...(gen.code.styles ?? []).map((x) => `import ${JSON.stringify(x)};`)].join('\n'));
      }
      outFiles.push(...project);
      const iconModule = gen.code.icons;
      const iconComponents = iconModule ? { from: iconModule, names: new Set(moduleExports({ from: iconModule, root: resolve(config.baseDir, gen.code.root ?? '.') })) } : undefined;
      const refs = loadReferences();
      const specs: ReturnType<typeof buildDocSpec>[] = [];
      const codeCards: Scorecard[] = [];
      for (const k of Object.keys(gen.code.knownIssues ?? {})) if (!codeComponents.some((x) => x.c.name === k)) log(`react-code: code.knownIssues names "${k}", which is not a component with a code counterpart`);
      for (const { c, sets, entry, api } of codeComponents) {
        const parent = gen.code.parents?.[c.name] ?? (/Item$/.test(api.export) && codeExports.includes(api.export.replace(/Item$/, '')) ? api.export.replace(/Item$/, '') : undefined);
        // Confirmed by a reviewed decision: code has no counterpart (a whole property, or some of its values).
        const notInCode: Record<string, { reason: string; values?: string[] }> = {};
        for (const m of entry.mappings) {
          if (m.confirmed) notInCode[m.figma] = { reason: m.reason };
          else if (m.decided) { const vs = Object.entries(m.values ?? {}).filter(([, t]) => t === null).map(([v]) => v); if (vs.length) notInCode[m.figma] = { reason: m.reason, values: vs }; }
        }
        const kindRef = pickReference(refs, effective.get(c.name), [sets[0]!.name, c.name]).ref;
        const usage = sets.map((st) => decidedUsage(st)).find(Boolean);
        const known = gen.code.knownIssues?.[c.name];
        const r = codeStories({ name: c.name, title: titleOf(c), from, sets, entry, api, fileKey: ir.fileKey, accessibility: kindRef.accessibility, ...(usage ? { usage } : {}), ...(parent ? { parent } : {}), ...(gen.code.examples?.[c.name] ? { examples: gen.code.examples[c.name] } : {}), ...(iconComponents ? { icons: iconComponents } : {}), ...(known ? { knownIssues: known } : {}) });
        if (r.needsData.length) log(`react-code: ${c.name} needs example data (${r.needsData.join(', ')}); its stories are not in the test run`);
        if (r.copied.length) log(`react-code: ${c.name}: from Figma copy, ${r.copied.join('; ')}`);
        for (const st of r.unknownIssues) log(`react-code: code.knownIssues.${c.name} names story "${st}", which ${c.name} does not have`);
        outFiles.push(...r.files);
        const docs = decisionDocs(sets);
        codeCards.push(buildCodeScorecard({
          name: c.name, template: effective.get(c.name) ?? c.template, sets, entry, from, knownIssues: known?.length ?? 0,
          questions: sets.reduce((n, s) => n + (decisionsFile?.sets[s.name]?.questions?.length ?? 0), 0),
          described: sets.some((s) => s.description.trim()) || Boolean(leadSentence(sets.flatMap((s) => s.docFrames))) || Boolean(docs.decidedDescription),
          describedProps: Object.keys(docs.descriptions ?? {}).length,
        }));
        specs.push(buildDocSpec({
          name: c.name, title: titleOf(c), behaviour: effective.get(c.name), buildingBlock: false, sets, fileKey: ir.fileKey, version: ir.version, refs,
          report: { name: c.name, figmaSets: sets.map((x) => x.nodeId), files: [], props: entry.mappings.filter((m) => m.code).map((m) => ({ prop: m.code!, figma: m.figma })), assumptions: [], gaps: [], dependencies: {} },
          stories: r.files[0]!.content, mdx: r.files[1]!.content, interactive: r.interactive, ...(Object.keys(notInCode).length ? { notInCode } : {}),
        }));
      }
      // The scorecards of the components these stories render (the generated ones are not in this Storybook).
      for (let i = outFiles.length - 1; i >= 0; i--) if (outFiles[i]!.path === 'scorecard.json' || outFiles[i]!.path === 'GENERATION-REPORT.md') outFiles.splice(i, 1);
      outFiles.push(
        { path: 'scorecard.json', content: JSON.stringify({ fileKey: ir.fileKey, version: ir.version, mode: 'code', components: codeCards }, null, 2) + '\n' },
        { path: 'GENERATION-REPORT.md', content: report(ir, reports, tokenMap.counts, icons, fonts, [...scorecardReport(codeCards), ...decisionsReport(decisionsFile, decisionLevel, decisionProblems)]) },
      );
      outFiles.push(
        ...specs.map((x) => ({ path: `docspec/${x.component}.json`, content: JSON.stringify(x, null, 2) + '\n' })),
        { path: 'DOCS-COVERAGE.md', content: coverageReport(specs) },
        ...agentFiles({
          $schema: 'https://raw.githubusercontent.com/shivanshu-epam/ds-to-storybook/main/engine/schemas/contract.schema.json', version: CONTRACT_VERSION, mode: 'code',
          designSystem: { name: ir.fileName, package: from, figma: { fileKey: ir.fileKey, fileName: ir.fileName, version: ir.version }, generatedBy: `ds-sync ${VERSION}` },
          components: codeComponents.map(({ c, sets, entry, api }, i): ContractComponent => {
            const about = aboutOf(sets);
            const figmaOf = new Map(entry.mappings.filter((m) => m.code && m.on !== 'parent').map((m) => [m.code!, m.figma]));
            const typeText = (t: (typeof api.props)[number]['type']) => (t.kind === 'enum' ? t.options.map((o) => `'${o}'`).join(' | ') : t.kind === 'other' ? t.text : t.kind === 'node' ? 'ReactNode' : t.kind);
            return {
              name: api.export, title: titleOf(c), import: `import { ${api.export} } from '${from}';`, buildingBlock: false,
              ...(about.description ? { description: about.description } : {}), ...(about.usage ? { usage: about.usage } : {}),
              props: api.props.filter((p) => !/^on[A-Z]/.test(p.name) || !p.optional).map((p) => ({ name: p.name, type: typeText(p.type), required: !p.optional, ...(figmaOf.get(p.name) ? { figma: figmaOf.get(p.name)! } : {}), ...(p.description ? { description: p.description.replace(/\s+/g, ' ').slice(0, 300) } : {}) })),
              figma: { fileKey: sets[0]?.fileKey ?? ir.fileKey, nodeIds: sets.map((s) => s.nodeId) }, complete: specs[i]!.coverage.complete,
              ...(gen.code!.knownIssues?.[c.name]?.length ? { knownIssues: gen.code!.knownIssues[c.name]!.map((k) => `${k.story ?? 'every story'}: ${k.rules.join(', ')}: ${k.reason}`) } : {}),
            };
          }),
        }),
        { path: 'README.md', content: `# ${packageName}\n\nStorybook of the \`${from}\`${codeVersion ? ` ${codeVersion}` : ''} components that the Figma file "${ir.fileName}" designs, generated by ds-sync in code mode. Each story renders the real component; Figma decides what is shown (every property, value and designed variant), and the code decides how it is set (CODE-MAP.md).\n\n${codeComponents.length} of ${plan.length} Figma components are in ${from}; the others are listed in CODE-MAP.md.\n` },
      );
      log(`react-code: ${codeComponents.length} components render ${from}; docs coverage ${specs.filter((x) => x.coverage.complete).length}/${specs.length}`);
    } else if (t.target === 'react') {
      outFiles.push(...applyDocs(files, 'react', packageName));
      // Component Doc Spec v1 for every component, checked against the stories and docs page just written.
      const refs = loadReferences();
      const specs = results.map(({ c, ctx, result }) => {
        const dir = `src/components/${c.name}/`;
        const sets = Object.values(ctx.sets);
        return buildDocSpec({
          name: c.name, title: titleOf(c), behaviour: effective.get(c.name), buildingBlock: blockOf(c), sets,
          fileKey: ir.fileKey, version: ir.version, report: result.report, refs,
          stories: files.find((f) => f.path.startsWith(dir) && f.path.endsWith('.stories.tsx'))?.content,
          mdx: files.find((f) => f.path.startsWith(dir) && f.path.endsWith('.mdx'))?.content,
          ...decisionDocs(sets),
        });
      });
      outFiles.push(...specs.map((s) => ({ path: `docspec/${s.component}.json`, content: JSON.stringify(s, null, 2) + '\n' })), { path: 'DOCS-COVERAGE.md', content: coverageReport(specs) });
      const contract: Contract = {
        $schema: 'https://raw.githubusercontent.com/shivanshu-epam/ds-to-storybook/main/engine/schemas/contract.schema.json', version: CONTRACT_VERSION, mode: 'generate',
        designSystem: { name: ir.fileName, package: packageName, figma: { fileKey: ir.fileKey, fileName: ir.fileName, version: ir.version }, generatedBy: `ds-sync ${VERSION}`, framework: 'react' },
        tokens: { css: `${packageName}/tokens.css`, json: `${packageName}/tokens.json` },
        components: results.map(({ c, ctx, result }, i): ContractComponent => {
          const sets = Object.values(ctx.sets);
          const about = aboutOf(sets);
          const issue = issueOf(c.name, sets);
          return {
            name: c.name, title: titleOf(c), import: `import { ${c.name} } from '${packageName}';`, buildingBlock: blockOf(c),
            ...(about.description ? { description: about.description } : {}), ...(about.usage ? { usage: about.usage } : {}),
            // The docs table's rows, as props: "checked / defaultChecked" is two props; CSS states and "—" rows are not props.
            props: [...new Map(result.report.props.flatMap((p) => p.prop.split(/\s*\/\s*/).filter((n) => /^[A-Za-z][\w-]*$/.test(n)).map((n) => [n, { name: n, ...(p.type && !p.prop.includes('/') ? { type: p.type } : {}), ...(p.default && !p.prop.includes('/') ? { default: p.default } : {}), figma: p.figma, ...(about.descriptions[n] ? { description: about.descriptions[n] } : {}) }] as const))).values()],
            figma: { fileKey: sets[0]?.fileKey ?? ir.fileKey, nodeIds: sets.map((s) => s.nodeId) }, complete: specs[i]!.coverage.complete,
            ...(issue ? { knownIssues: knownIssueNotes(issue) } : {}),
            ...(accuracyOf.get(c.name) ? { accuracy: accuracyOf.get(c.name)! } : {}),
          };
        }),
      };
      outFiles.push(...agentFiles(contract));
      // The package's version and changelog: a new release when the API, the tokens or the Figma version changed.
      const rel = releaseFor(resolve(config.baseDir, t.outDir), contract, String(tokenFiles[0]!.content));
      if (rel.released && rel.history.releases.length > 1) log(`${t.target}: version ${rel.version} (${rel.released.changes.length} change${rel.released.changes.length === 1 ? '' : 's'}${rel.released.changes.some((c) => c.breaking) ? ', breaking' : ''}; CHANGELOG.md)`);
      // Guides: Introduction, Installation, How to use, Theming, For AI agents, Changelog (a website keeps its own Introduction › About).
      outFiles.push(...guideFiles({
        contract, tokens: tokens.rows, modes: tokens.modes, modeAttributes, website: !!site, version: rel.version, history: rel.history,
        figmaNames: new Map(results.map(({ c, ctx }) => [c.name, [...new Set(Object.values(ctx.sets).map((x) => x.name))]])),
      }));
      const done = specs.filter((s) => s.coverage.complete).length;
      log(`Docs coverage: ${done}/${specs.length} components have every Figma item in Storybook (DOCS-COVERAGE.md)`);
      outFiles.push(
        ...files,
        ...projectFiles({ name: packageName, brand: brandOf(ir.fileName, tokens.rows, brandFont), figma: { fileKey: ir.fileKey, fileName: ir.fileName, version: ir.version }, modes: tokens.modes, modeAttributes, testCollections, components: plan.map((c) => c.name), icons, foundations: foundationPagesList, page, fonts: { deps: fontDeps, imports: fontImports, base: baseFontFiles } }),
        { path: 'README.md', content: readme(ir, plan, 'react') },
        { path: 'visual-manifest.json', content: JSON.stringify(visualManifest(ir, results), null, 2) + '\n' },
      );
      withRelease(outFiles, ir.fileName, rel);
      // Large (every variant's layers): kept with the project's working files, not in the Storybook.
      check = checkManifest(ir, results, tokens);
      writeText(join(config.baseDir, '.ds-sync', 'check', 'manifest.json'), JSON.stringify(check) + '\n');
    } else {
      const prefix = gen.tagPrefix ?? 'ds';
      const o = { prefix, packageName };
      const tagOf = (component: string) => tagFor(prefix, component);
      const wc: { name: string; r: WcResult }[] = [];
      for (const { c, ctx, result } of results) {
        let r: WcResult;
        if (c.template !== 'action' && c.template !== 'checkbox' && c.template !== 'accordion') {
          r = wcGeneric(ctx, c.name, result.core as GenericCore, o, (part) => {
            const entry = part.instanceComponentId ? registry.get(part.instanceComponentId) : undefined;
            return entry ? instanceRef(entry, part, iconMap, lookupEntry, c.template) : undefined;
          }, tagOf);
        } else if (c.template === 'action') r = wcAction(ctx, c.name, result.core as ActionCore, o);
        else if (c.template === 'checkbox') r = wcCheckbox(ctx, c.name, result.core as CheckboxCore, o);
        else r = wcAccordion(ctx, c.name, result.core as AccordionCore, o);
        const issue = issueOf(c.name, Object.values(ctx.sets));
        if (issue) for (const f of r.files) if (f.path.endsWith('.stories.ts')) f.content = acceptKnownIssue(f.content, issue);
        wc.push({ name: c.name, r });
        outFiles.push(...r.files);
      }
      outFiles.push(...applyDocs(wc.flatMap((x) => x.r.files), 'wc', packageName));
      // Agent-ready, as for React: the contract and AGENTS.md, plus the Custom Elements Manifest. Completeness is the
      // same docs-coverage check, on the Web Components stories and pages.
      const wcFiles = wc.flatMap((x) => x.r.files);
      const wcRefs = loadReferences();
      const wcComplete = new Map(results.map(({ c, ctx, result }) => {
        const dir = `src/components/${c.name}/`;
        const sets = Object.values(ctx.sets);
        const spec = buildDocSpec({
          name: c.name, title: titleOf(c), behaviour: effective.get(c.name), buildingBlock: blockOf(c), sets, fileKey: ir.fileKey, version: ir.version, report: result.report, refs: wcRefs,
          stories: wcFiles.find((f) => f.path.startsWith(dir) && f.path.endsWith('.stories.ts'))?.content, mdx: wcFiles.find((f) => f.path.startsWith(dir) && f.path.endsWith('.mdx'))?.content,
          ...decisionDocs(sets),
        });
        return [c.name, spec.coverage.complete] as const;
      }));
      const wcContract: Contract = {
        $schema: 'https://raw.githubusercontent.com/shivanshu-epam/ds-to-storybook/main/engine/schemas/contract.schema.json', version: CONTRACT_VERSION, mode: 'generate',
        designSystem: { name: ir.fileName, package: packageName, figma: { fileKey: ir.fileKey, fileName: ir.fileName, version: ir.version }, generatedBy: `ds-sync ${VERSION}`, framework: 'web-components' },
        tokens: { css: `${packageName}/tokens.css`, json: `${packageName}/tokens.json` },
        components: results.map(({ c, ctx, result }): ContractComponent => {
          const sets = Object.values(ctx.sets);
          const about = aboutOf(sets);
          const issue = issueOf(c.name, sets);
          const typing = wc.find((x) => x.name === c.name)?.r.typings[0];
          const figmaOf = new Map(result.report.props.flatMap((p) => p.prop.split(/\s*\/\s*/).map((n) => [n, p.figma] as const)));
          return {
            name: c.name, ...(typing ? { tag: typing.tag } : {}), title: titleOf(c), import: `import '${packageName}';`, buildingBlock: blockOf(c),
            ...(about.description ? { description: about.description } : {}), ...(about.usage ? { usage: about.usage } : {}),
            props: (typing?.props ?? []).map((p) => ({ name: p.name, type: p.type, ...(figmaOf.get(p.name) ? { figma: figmaOf.get(p.name)! } : {}), ...(about.descriptions[p.name] ? { description: about.descriptions[p.name] } : {}) })),
            figma: { fileKey: sets[0]?.fileKey ?? ir.fileKey, nodeIds: sets.map((s) => s.nodeId) }, complete: wcComplete.get(c.name) ?? false,
            ...(issue ? { knownIssues: knownIssueNotes(issue) } : {}),
            ...(accuracyOf.get(c.name) ? { accuracy: accuracyOf.get(c.name)! } : {}),
          };
        }),
      };
      const wcRel = releaseFor(resolve(config.baseDir, t.outDir), wcContract, String(tokenFiles[0]!.content));
      outFiles.push(...guideFiles({
        contract: wcContract, tokens: tokens.rows, modes: tokens.modes, modeAttributes, website: !!site, framework: 'wc', version: wcRel.version, history: wcRel.history,
        labelled: new Set(results.filter(({ result }) => result.report.props.some((p) => p.prop === 'children')).map(({ c }) => c.name)),
        figmaNames: new Map(results.map(({ c, ctx }) => [c.name, [...new Set(Object.values(ctx.sets).map((x) => x.name))]])),
      }));
      outFiles.push(...agentFiles(wcContract), {
        path: 'custom-elements.json',
        content: customElementsManifest({ components: wc.map((x) => {
          const res = results.find((y) => y.c.name === x.name);
          const about = res ? aboutOf(Object.values(res.ctx.sets)) : undefined;
          return {
            name: x.name, module: x.r.module, typings: x.r.typings, source: x.r.files.filter((f) => f.path.endsWith('.ts') && !f.path.endsWith('.stories.ts')).map((f) => f.content).join('\n'),
            figma: Object.fromEntries((res?.result.report.props ?? []).map((p) => [p.prop, p.figma])), ...(about?.description ? { description: about.description } : {}),
          };
        }) }),
      });
      outFiles.push(
        ...wcProjectFiles({
          name: packageName,
          brand: brandOf(ir.fileName, tokens.rows, brandFont),
          figma: { fileKey: ir.fileKey, fileName: ir.fileName },
          modes: tokens.modes,
          modeAttributes,
          testCollections,
          components: wc.map((x) => ({ name: x.name, tags: x.r.tags, module: x.r.module })),
          icons,
          foundations: foundationPagesList,
          page,
          fonts: { deps: fontDeps, imports: fontImports, base: baseFontFiles },
          typings: wc.flatMap((x) => x.r.typings),
        }),
        { path: 'README.md', content: readme(ir, plan, 'web-components', prefix) },
      );
      withRelease(outFiles, ir.fileName, wcRel);
    }
    if (site) {
      const reader = renderer as unknown as ExportReader;
      const file = (f?: string) => (f ? reader.fetchBinary(`export:${f}`).catch(() => undefined) : Promise.resolve(undefined));
      const picture = await file(site.shot);
      const sectionPictures = await Promise.all((site.sections ?? []).map((x) => file(x.file)));
      outFiles.push(...siteIntroFiles(site, { components: plan.map((c) => c.name), exportedAt: reader.manifest.exportedAt, sectionPictures, ...(picture ? { picture } : {}) }));
      // Its docs speak of the website, not of Figma.
      const worded = websiteWording(outFiles);
      outFiles.splice(0, outFiles.length, ...worded);
    }
    // Story tests per Figma mode: a mode other than the defaults runs only the components it can change (a library with
    // many modes, like Carbon's 23, would otherwise run every story in each and exhaust the test runner).
    const vitest = outFiles.find((f) => f.path === 'vitest.config.ts');
    if (vitest && typeof vitest.content === 'string') {
      const toolbars = Object.entries(tokens.modes).filter(([c]) => modeAttributes[c] && testCollections.includes(c)).map(([collection, modes]) => ({ key: modeAttributes[collection]!.replace(/^data-/, ''), collection, modes }));
      if (toolbars.length && vitest.content === vitestConfig(toolbars)) {
        const texts = outFiles.filter((f): f is GeneratedFile & { content: string } => typeof f.content === 'string');
        const affected = modeAffected(texts, toolbars);
        for (const f of texts) { const m = /^src\/components\/([^/]+)\/\1\.stories\.tsx?$/.exec(f.path); if (m) f.content = tagStories(f.content, m[1]!); }
        vitest.content = vitestConfig(toolbars, affected);
        const runs = [...affected.values()];
        log(`${t.target}: story tests in ${runs.filter((x) => x.length).length + 1} of ${runs.length + 1} Figma mode runs; a mode runs only the components its tokens change (${runs.reduce((n, x) => n + x.length, 0)} component runs instead of ${runs.length * plan.length})`);
      }
    }
    const outDir = resolve(config.baseDir, t.outDir);
    // Written with the hand edits kept (handedits.ts): a developer's change to a generated file survives the sync.
    const { changed, edits } = writeOutput(outDir, outFiles, OWNED, { ...(options.incremental ? { incremental: true } : {}) });
    if (edits.length) {
      const reportFile = join(outDir, 'GENERATION-REPORT.md');
      if (existsSync(reportFile)) writeFileSync(reportFile, readFileSync(reportFile, 'utf8').replace(/\n## Your edits\n[\s\S]*$/, '\n') + handEditsMarkdown(edits));
      const n = (k: string) => edits.filter((e) => e.kind === k).length;
      log(`${t.target}: your edits kept: ${[n('kept') + n('merged') + n('orphan') ? `${n('kept') + n('merged') + n('orphan')} changed file(s)${n('merged') ? `, ${n('merged')} merged with the design's changes` : ''}` : '', n('added') ? `${n('added')} added file(s)` : '', n('conflict') ? `${n('conflict')} changed in the design on the same lines (the new version is in ${INCOMING_DIR}/ to merge by hand)` : ''].filter(Boolean).join('; ')}`);
    }
    if (options.incremental) log(`${t.target}: ${changed} of ${outFiles.length} files changed`);
    written.push({ target: t.target, outDir, files: outFiles.map((f) => f.path) });
    log(`${t.target}: ${outFiles.length} files → ${outDir}`);
  }
  return { outDir: written[0]!.outDir, targets: written, files: written.flatMap((w) => w.files), reports, tokenCounts: tokenMap.counts, ...(check ? { check } : {}) };
}

function report(ir: FigmaIR, reports: ComponentReport[], counts: Record<string, number>, icons: IconAsset[], fonts: FontPlan[] = [], decisionLines: string[] = []): string {
  const lines = [
    '# Generation report',
    '',
    `Generated by ds-sync from Figma "${ir.fileName}" (\`${ir.fileKey}\`), version ${ir.version}.`,
    '',
    '## Tokens',
    '',
    `- Bound in Figma and mapped to a token: ${counts.bound}`,
    `- Raw in Figma (kept raw): ${counts.rawInFigma}`,
    `- Bound in Figma but no token with that value: ${counts.noMatchingToken}`,
    '',
    'Details are in `token-map.json`.',
    '',
    `## Icons`,
    '',
    ...icons.map((i) => `- \`${i.name}\` from ${i.figmaName} (${i.nodeId})`),
    '',
    ...fontsReport(fonts),
    ...decisionLines,
  ];
  const nested = reports.filter((r) => r.nested);
  if (nested.length) {
    const checked = nested.reduce((n, r) => n + r.nested!.checked, 0);
    const matched = nested.reduce((n, r) => n + r.nested!.matched, 0);
    lines.push(
      '## Nested consistency',
      '',
      'For each nested component and each parent variant in its base state, the props the generated parent gives the nested component, compared with the Figma instance (its variant, booleans, texts and exposed nested instances).',
      '',
      `Overall: ${matched}/${checked} values match${checked ? ` (${Math.round((matched / checked) * 1000) / 10}%)` : ''}.`,
      '',
      '| Component | Nested layers | Match | Not compared (state variants) |',
      '| --- | --- | --- | --- |',
      ...nested.map((r) => `| ${r.name} | ${r.nested!.layers} | ${r.nested!.matched}/${r.nested!.checked} | ${r.nested!.stateVariants} |`),
      '',
    );
  }
  for (const r of reports) {
    lines.push(`## ${r.name}`, '', `Figma: ${r.figmaSets.join(', ')}`, '', '| Figma | Prop | Note |', '| --- | --- | --- |');
    for (const p of r.props) lines.push(`| ${p.figma} | \`${p.prop}\` | ${p.note ?? ''} |`);
    lines.push('', '**Not from Figma (archetype defaults or decisions):**', '', ...r.assumptions.map((a) => `- ${a}`), '');
    if (r.gaps.length) lines.push('**Gaps:**', '', ...r.gaps.map((g) => `- ${g}`), '');
    if (r.nested?.mismatches.length) {
      lines.push('<details><summary>Nested values Figma sets that the generated props cannot express</summary>', '', '| Layer | Parent variant | Prop | Code | Figma |', '| --- | --- | --- | --- | --- |',
        ...r.nested.mismatches.map((m) => `| ${m.layer}${m.copy ? ` (copy ${m.copy})` : ''} | ${m.variant} | \`${m.prop}\` | ${m.code} | ${m.figma} |`), '', '</details>', '');
    }
    lines.push('<details><summary>Which Figma axes each style depends on</summary>', '', ...Object.entries(r.dependencies).map(([k, v]) => `- \`${k}\`: ${v.length ? v.join(', ') : 'none (same in every variant)'}`), '', '</details>', '');
  }
  return lines.join('\n');
}

function readme(ir: FigmaIR, plan: PlannedComponent[], target: Target, prefix = 'ds'): string {
  const list = plan.map((c) => `${c.name}${c.template === 'generic' ? '' : ` (${c.template})`}`).join(', ');
  const common = `Generated by the ds-sync engine from the Figma file "${ir.fileName}" (\`${ir.fileKey}\`), version ${ir.version}.
Components (${plan.length}): ${list}.
Components marked with an archetype have behaviour from WAI-ARIA patterns; the others are generated by the generic template (visuals only).`;
  const files = `- \`src/tokens/\`: every Figma variable as CSS custom properties (\`tokens.css\`, modes as \`data-*\` attributes), W3C DTCG JSON (\`tokens.json\`, for any platform or tool) and typed TypeScript (\`tokens.ts\`).
- \`GENERATION-REPORT.md\`: what came from Figma, what came from archetype defaults, and the gaps.
- \`token-map.json\`: how each Figma value was mapped to a token.

Everything under \`src/\` and \`.storybook/\` is regenerated. To change it, change Figma or the generator, not these files.`;
  if (target === 'react') {
    return `# Storybook generated from Figma (React)

${common}

\`\`\`bash
npm install
npm run storybook    # http://localhost:6006
npm test             # every story: render, interactions, accessibility (axe)
npm run typecheck
\`\`\`

- \`src/components/*\`: React components, CSS modules, stories, MDX docs and the Figma docs text (\`*.figma.json\`).
${files}
`;
  }
  return `# Web Components generated from Figma

${common}

Standard custom elements built with [Lit](https://lit.dev): they work in React, Vue, Angular, Svelte or plain HTML. Each component's docs page shows how to use it in each framework.

\`\`\`bash
npm install
npm run storybook    # http://localhost:6007
npm test             # every story: render, interactions, accessibility (axe, inside Shadow DOM)
npm run typecheck
\`\`\`

\`\`\`html
<script type="module">import 'your-package';</script>
<link rel="stylesheet" href="your-package/tokens.css" />
<${prefix}-button variant="primary">Save</${prefix}-button>
\`\`\`

- \`src/components/*\`: custom elements (\`<${prefix}-…>\`), their CSS (the same CSS as the React output), stories and MDX docs.
- \`types/react.d.ts\`: JSX typings for React 19 apps.
${files}
`;
}
