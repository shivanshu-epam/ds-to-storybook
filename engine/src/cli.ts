#!/usr/bin/env node
import { homedir } from 'node:os';
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { parseArgs } from 'node:util';

import { figmaFiles, loadConfig, type FigmaFileRef } from './config.ts';
import { FigmaClient, type FigmaReader, type FigmaRenderer } from './figma/client.ts';
import { discover, discoveryMarkdown, targetsFromDiscovery, type Discovery } from './discover/discover.ts';
import { mergeDiscoveries, ProjectReader, projectView, type FileIR, type ProjectRecord } from './ir/project.ts';
import { generateStorybook, type PlannedComponent } from './generate/index.ts';
import { markWritten } from './generate/handedits.ts';
import { runInit } from './init.ts';
import { runVisual, verdict } from './visual/visual.ts';
import { changeImages, changesMarkdown, diffIR, type ChangeSet } from './changes/changes.ts';
import { triage, triageMarkdown } from './changes/triage.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** The most components a Figma page can hold and still be one family (one group) in the sidebar. */
const FAMILY_MAX = 15;

const writeBinary = (path: string, data: Buffer) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
};
import type { FigmaIR } from './ir/types.ts';
import { existsSync as exists, readFileSync } from 'node:fs';
import { extractIR } from './ir/extract.ts';
import { loadIR, paths, stepAnalyze, stepExtract, stepReport, stepSpecs } from './pipeline.ts';
import { loadDotEnv, writeJson, writeText } from './util/core.ts';
import { baselineOf, checkMarkdown, checkSpecs, loadSpecs, type Baseline, type CheckResult } from './docspec/check.ts';
import { addLessons, decide, emptyDecisions, hasProposals, activeDecisions, DECISIONS_FILE, loadDecisions, setActiveDecisions, validateDecisions, type ApplyLevel, type Lesson } from './decisions/decisions.ts';
import { buildReview, writeReview } from './review/review.ts';
import { lintDocs, lintMarkdown } from './docs/lint.ts';
import { VERSION } from './version.ts';
import { ExportReader } from './figma/export.ts';
import { claudeAvailable, interpret } from './ai/interpret.ts';
import { currentVerdicts, judge, readVerdicts } from './ai/verdicts.ts';
import { applyAutoAccept, autoDecisions } from './ai/autoaccept.ts';
import { mergeUsage, toUsageDecision, writeUsage, type UsageEvidence, type UsageProposal } from './ai/usage.ts';
import { recordCodeMap, sortedDecisions, writeCodeMap, type CodeMapEvidence, type CodeMapProposal } from './ai/codemap.ts';
import { qualityGates, qualityMarkdown, statusMdx, type QualityInput } from './quality/quality.ts';
import { evalMarkdown, evaluate } from './eval/eval.ts';
import { auditMarkdown, loadScorecards, testTallies, withTests, withVisual } from './audit/audit.ts';
import { runAgentTest, type AgentTestSummary } from './agenttest/agenttest.ts';
import { openBrowser, startStudio } from './studio/server.ts';
import { studioHome } from './studio/store.ts';
import { freePort, StorybookServer } from './studio/jobs.ts';
import { clearRunning, findRunning, recordRunning, writeLauncher } from './studio/launcher.ts';
import { checkLoop } from './check/loop.ts';
import { runBrainCommand } from './brain/cli.ts';
import { machineName, writeDrupal, type ShowcaseCase } from './generate/drupal/index.ts';
import { drupalParity } from './generate/drupal/parity.ts';
import { cliProfile } from './studio/profile.ts';
import { agentsInit, componentsText, componentText, findComponent, readContract, readTokens, searchTokens, tokensText } from './agents/lookup.ts';
import { Brain, brainDir } from './brain/memory.ts';
import type { AiOptions } from './brain/ai.ts';
import { checkDir, readAccuracy, updateLedger, writeAccuracy } from './check/report.ts';
import { runStyleCheck } from './check/style.ts';

const USAGE = `ds-sync — generate and sync a tested Storybook from a Figma design system

Usage: npx @shivanshu.mathur/ds-sync <command> [options]

Commands:
  studio [folder]  Open the ds-sync app in your browser: projects, components, Figma changes reviewed per
            component (only approved ones reach code), build and verify with live progress, quality, AI
            review. Pairs with the Figma plugin. The first project is this folder (--port <n>, default
            4600, or the next free one up to 4609, where the plugin finds it; --no-open). Local only.
            Started again for the same folder, it opens the app that runs.
  from-screen <link>  One Figma screen's components: the components its instances use (whole sets) and the parts it
            repeats that are not components yet (--ai: Claude picks and names those, capped by --budget). Writes
            screen-export.zip (--export). Reads the plugin's export (--from) or, without one, the API (FIGMA_TOKEN).
  from-website <url>  Read a website's design system in a browser: its components (buttons, icon buttons, chips, tabs,
            badges, fields, cards…) with their real icons, and its colours, type scale, shadows, radii and spacing. Reads
            the URL and up to --pages linked pages (default 10) in the same part of the site (--scope section; --scope
            site for the whole host). --ai: Claude (read-website skill) names and describes it, one call capped by
            --budget (default 0.50), reused for the same reading (--refresh asks again). Writes figma-export.zip
            (--export), which generate reads like the Figma plugin's export; the screenshots are its "Figma renders".
  launcher [folder]  Save ds-sync.command (macOS; .cmd on Windows) on the Desktop (--dir <folder>): double-click it to
            open the app for this folder, with no terminal.
  init      Set up this folder: Figma link, token, stack detection → ds-sync.config.json
  extract   Read Figma (REST) into out/figma-ir.json        (needs FIGMA_TOKEN)
  spec      Build out/specs/*.spec.yaml from the IR
  analyze   Read the code repo into out/code-ir.json
  report    Diff specs against code → out/report.html + report.json
  run       All of the above, in order
  discover  Find every component set and classify frames → out/discovery.md
  generate  Build a fresh Storybook project from Figma (auto-discovers components
            unless "generate.components" is set in the config)
  status    Is Figma newer than the generated output? (one API call; for CI)
  changes   What changed in Figma since a version → out/changes.md (+ .json); generate writes it too
  triage    May this Figma update merge on its own? From the change summary, the API change (contract.json against
            --before <folder>), the checks (--checks success|failure) and the quality report → out/triage.md (for CI)
  visual    Compare every Figma variant with the generated Storybook, pixel by pixel
            → out/visual/report.html (needs a running React Storybook: --url)
  check     Measure every layer of every Figma variant in the generated React Storybook against Figma (size, position,
            spacing, radius, colours, text); with --fix, write style fixes that restate Figma's values, regenerate and
            measure again until nothing a fix can restate is left → <storybook>/ACCURACY.md, .ds-sync/check/
            (starts Storybook unless --url is given; story tests and the visual check are added by "ds-sync quality").
            The brain picks each fix's strategy from what worked before and learns from every result → .ds-sync/brain/
  drupal    The Web Components as a Drupal theme of Single-Directory Components, and a showcase module (Drupal 10.3+ / 11)
            (--from <web-components Storybook> after its "npm run build:lib"; --dir <output, default drupal>; --theme <machine name>)
  drupal check  Drupal against Storybook: every showcase state upgrades, axe, pixels (--url <Drupal> --storybook <WC Storybook URL>)
  brain     What the fix loop's brain learned: status | share (counts only, for you to send) | prior --from <a,b> | reset --yes
  component <Name>  One component for an AI agent: import, props and values with their Figma source, usage, accuracy (--json)
  components        Every component, with what it is for and whether it matches Figma (--json)
  tokens [query]    Design tokens whose name or value matches, with their CSS variable and per-mode values (--json)
  agents init       Add a ds-sync section to your app's AGENTS.md (or CLAUDE.md): the rules and these lookups
                    (--dir <app folder>, default here; --from <generated Storybook folder>)
  review    Write the interpretation work list: one evidence file per component → out/review/
            (from the last generate; no Figma calls)
  interpret Answer the open review files with Claude (headless claude -p + the ds-sync plugin)
  enhance apply  Add the previewed .figma.stories files next to your existing stories (generate.code.stories)
  usage     Draft usage guidance with Claude, every sentence citing the component's evidence (--only, --all, --from <answer.json>)
  judge     Suggest with Claude what to do with each variant that differs (accept, fix the code, fix the design), from
            its differences and pictures; only new ones, never past --budget-total <usd> (--budget per variant, --only, --all).
            --auto-accept: the AI accepts alone what it judged right whose differences are all small (src/ai/autoaccept.ts);
            the rest waits for a person. Run quality after it to count them.
  quality   The accuracy gates (complete, works, looks right, sourced, matches Figma) from the results on disk → QUALITY.md, and a "Component status" guide in each Storybook (--dir, --tests <vitest json>)
  map       Code mode: propose with Claude how the Figma properties name matching left open are set in code, checked against the code's API (--only, --all, --from <answer.json>)
            → proposals in ds-sync.decisions.json (optional; needs Claude Code)
  decisions validate | accept | reject: check ds-sync.decisions.json against Figma, or change
            the status of entries (--only A,B; --by <name>). Accepting is a person's call.
  eval      Compare the generated API with a reference library: --reference <components folder>
  agent-test  Can an AI agent rebuild the Figma example screens with this design system? Claude rebuilds each
            screen as a story; scored on builds, on-system, looks right, accessible → out/agent-test/report.md
            (costs money: one capped Claude call per screen; --dry-run lists screens and the cap first)
  docs lint Check every generated docs page against the documentation standard → out/docs-lint.md
  docs check  Fail on documentation gaps not in the reviewed baseline (--update-baseline, --strict) → out/docs-check.md
            (--dir <generated project>; --strict fails on any error)
  audit     Scorecards of the generated project, one status per fidelity measure → out/audit.md
            (--tests <vitest json report> adds real test results; --strict fails on any ✗)

Options:
  --version, -v     Print the ds-sync version
  --source <auto|api|export>  Read Figma from the REST API or from the ds-sync plugin's export
                    (figma.export in the config); auto uses the export when it is there
  --config <file>   Config file (default: ds-sync.config.json)
  --out <dir>       Working directory for reports and cache (default: .ds-sync)
  --figma-version <id>  Read this Figma version instead of the latest (discover, generate)
  changes: --since <version> (default: the version of the generated output)  --figma-version <to>
  visual: --url <storybook url> (default http://localhost:6006)  --dir <React Storybook folder>  --only <A,B>
  check: --fix  --rounds <n> (default 3)  --url <running Storybook>  --dir <React Storybook folder>  --only <A,B>  --strict
         --ai (Claude proposes fixes for what the strategies could not close; kept only when measured)
         --budget <usd per call> (default 0.30)  --budget-total <usd for the run> (required with --ai)  --model <id>
  generate, eval: --decisions accepted|proposed|none (default accepted)
  interpret: --only <A,B>  --all  --building-blocks  --concurrency <n>  --model <id>  --budget <usd per call>
  agent-test: --url <storybook url>  --dir <React Storybook folder>  --only <screens>  --model <id>  --budget <usd per screen>
            --baseline (also run without AGENTS.md, contract.json and MCP)  --concurrency <n>  --dry-run
  studio: --port <n>  --no-open
  init:  --figma <link>  --target react|web-components|both  --dir <folder>  --variables <file>  --ci  --yes
  --refresh         Ignore the Figma response cache
  --help            Show this help
`;

/** Where Figma is read from: the ds-sync plugin's export when it is configured and present (no API limits, any
 * plan), otherwise the REST API. --source api|export forces one. */
function figmaClient(): FigmaClient | ExportReader | ProjectReader {
  if (CTX.files.length > 1) {
    // Several Figma files, one design system: each read as its own (export or API); calls go to the file owning the node.
    const reader = new ProjectReader(CTX.files.map((ref) => ({ ref, reader: readerFor(ref.export ?? '', ref.fileKey, `${ref.id}: `) })), { tokenPrecedence: CTX.tokenPrecedence });
    const irFile = join(CTX.out, 'figma-ir.auto.json');
    if (existsSync(irFile)) reader.learn(JSON.parse(readFileSync(irFile, 'utf8')) as FigmaIR);
    const rec = join(CTX.out, 'project.json');
    if (existsSync(rec)) for (const [id, ids] of Object.entries((JSON.parse(readFileSync(rec, 'utf8')) as ProjectRecord).frames ?? {})) reader.learnNodes(id, ids);
    return reader;
  }
  return readerFor(CTX.exportPath, CTX.fileKey);
}

function readerFor(exportPath: string, fileKey: string, label = ''): FigmaClient | ExportReader {
  const wantExport = CTX.source === 'export' || (CTX.source !== 'api' && exportPath !== '' && existsSync(exportPath));
  if (wantExport) {
    const reader = new ExportReader(exportPath || 'figma-export.zip');
    if (reader.manifest.fileKey && reader.manifest.fileKey !== fileKey) CTX.log(`${label}Figma export is of file ${reader.manifest.fileKey}, the configuration names ${fileKey}: using the export.`);
    CTX.log(`${label}Figma: reading the plugin export ${exportPath} ("${reader.manifest.fileName}", exported ${reader.manifest.exportedAt}).`);
    return reader;
  }
  const token = process.env.FIGMA_TOKEN;
  if (!token) throw new Error(`${label}FIGMA_TOKEN is not set. Add a Figma personal access token to .env, or export the file with the ds-sync Figma plugin and set "figma.export"${CTX.files.length > 1 ? ' (each file\'s "export" in figma.files)' : ''} in ds-sync.config.json.`);
  return new FigmaClient({ token, cacheDir: CTX.cache, log: CTX.log, ...(CTX.refresh ? { refresh: true } : {}) });
}

/** Several Figma files: discover and extract each (as for one file), then one project view for the generator. */
async function projectIR(client: ProjectReader, config: ReturnType<typeof loadConfig>, log: (m: string) => void): Promise<{ ir: FigmaIR; discovery: Discovery; prefixOf: (fileId: string) => string }> {
  const per: FileIR[] = [];
  const found: { ref: FigmaFileRef; d: Discovery; prefix: string }[] = [];
  const prefixOf = (id: string) => (id === client.primary.ref.id ? '' : `${id}.`);
  for (const f of client.files) {
    const prefix = prefixOf(f.ref.id);
    log(`${f.ref.id} (${f.ref.role}): discovering`);
    const d = await discover(f.reader, f.ref.fileKey, CTX.overrides, log, undefined);
    const targets = targetsFromDiscovery(d).map((t) => ({ ...t, id: `auto.${prefix}${t.id.replace(/^auto\./, '')}` }));
    const ir = await extractIR(f.reader, { ...config, figma: { ...config.figma, fileKey: f.ref.fileKey }, components: targets }, log);
    log(`${f.ref.id}: "${ir.fileName}" version ${ir.version}: ${ir.components.length} component set(s), ${Object.keys(ir.variables.byName).length} variable(s)`);
    per.push({ ref: f.ref, ir });
    found.push({ ref: f.ref, d, prefix });
  }
  const view = projectView(per, { tokenPrecedence: CTX.tokenPrecedence, ...(CTX.duplicates ? { duplicates: CTX.duplicates } : {}) });
  client.learn(view.ir);
  for (const { ref, d } of found) client.learnNodes(ref.id, d.frames.map((x) => x.id));
  const kept = new Set(view.ir.components.map((c) => c.targetId));
  const discovery = mergeDiscoveries(found, (t) => kept.has(t));
  const record: ProjectRecord = { snapshot: view.snapshot, files: view.ir.files!, conflicts: view.conflicts, library: view.library, frames: Object.fromEntries(found.map(({ ref, d }) => [ref.id, d.frames.map((x) => x.id)])) };
  writeJson(join(CTX.out, 'project.json'), record);
  writeJson(join(CTX.out, 'discovery.json'), discovery);
  writeText(join(CTX.out, 'discovery.md'), discoveryMarkdown(discovery));
  log(`Project: ${Object.entries(view.snapshot).map(([id, v]) => `${id}@${v}`).join(', ')}; ${view.ir.components.length} component set(s); library instances: ${view.library.resolved} found by key${view.library.unresolved.length ? `, ${view.library.unresolved.length} not in any file (${view.library.unresolved.slice(0, 3).map((u) => `${u.set} › ${u.layer}`).join('; ')})` : ''}`);
  for (const c of view.conflicts) log(`Project ${c.kind} conflict: ${c.name}: ${c.detail}`);
  return { ir: view.ir, discovery, prefixOf };
}

/** "↳ Date Picker" -> "Date Picker". */
function pageLabel(page: string): string {
  const t = page.replace(/^[^A-Za-z0-9]+/, '').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const CTX = { files: [] as FigmaFileRef[], tokenPrecedence: undefined as string[] | undefined, duplicates: undefined as 'error' | 'prefer-first' | undefined, source: 'auto' as string, exportPath: '', cache: '', out: '', fileKey: '', version: undefined as string | undefined, refresh: false, overrides: {} as NonNullable<NonNullable<ReturnType<typeof loadConfig>['generate']>['overrides']>, log: (_m: string) => {} };

async function runDiscovery(client: FigmaReader): Promise<Discovery> {
  const d = await discover(client, CTX.fileKey, CTX.overrides, CTX.log, CTX.version);
  writeJson(join(CTX.out, 'discovery.json'), d);
  writeText(join(CTX.out, 'discovery.md'), discoveryMarkdown(d));
  CTX.log(`Discovery → ${join(CTX.out, 'discovery.md')} (${d.proposals.length} components, ${d.review.length} to review)`);
  return d;
}

/** The Figma version the generated output was built from (its GENERATION-REPORT.md), if any. */
function generatedVersion(config: ReturnType<typeof loadConfig>): string | undefined {
  const g = config.generate;
  const dirs = g?.targets?.length ? g.targets.map((t) => t.outDir) : g ? [g.outDir] : [];
  for (const d of dirs) {
    const f = join(config.baseDir, d, 'GENERATION-REPORT.md');
    // A Figma version is a number; an export's is export-<hash> (the plugin's zip has no version history).
    const m = exists(f) ? /version (\d+|export-[0-9a-f]+)/.exec(readFileSync(f, 'utf8')) : null;
    if (m) return m[1];
  }
  return undefined;
}

/** Diffs the Figma file at an earlier version against an IR already read at the new one; writes changes.md and .json. */
/** The IR of each Figma version generated recently: an export has no version history, so changes compare with these. */
const irHistory = (version: string) => join(CTX.out, 'ir-history', `${version.replace(/[^A-Za-z0-9._-]+/g, '_')}.json`);
function keepIR(ir: FigmaIR): void {
  writeJson(irHistory(ir.version), ir);
  const dir = join(CTX.out, 'ir-history');
  const files = readdirSync(dir).map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const { f } of files.slice(3)) rmSync(join(dir, f));
}

async function writeChanges(client: FigmaReader & FigmaRenderer, config: ReturnType<typeof loadConfig>, since: string, after: FigmaIR, names: Record<string, string>): Promise<ChangeSet> {
  let before: FigmaIR;
  if (client instanceof ExportReader) {
    // An export is one moment of the file: the earlier version comes from the IR kept when it was generated.
    if (!existsSync(irHistory(since))) {
      CTX.log(`Changes: version ${since} is not in ${join(CTX.out, 'ir-history')}; the change summary needs the earlier generation's IR. Skipped.`);
      return { fileKey: after.fileKey, fileName: after.fileName, from: since, to: after.version, components: [], labels: [] };
    }
    CTX.log(`Changes: comparing with the IR kept for version ${since}`);
    before = JSON.parse(readFileSync(irHistory(since), 'utf8')) as FigmaIR;
  } else {
    CTX.log(`Changes: reading Figma version ${since} to compare`);
    const quiet = () => {};
    const old = await discover(client, CTX.fileKey, CTX.overrides, quiet, since);
    before = await extractIR(client, { ...config, components: targetsFromDiscovery(old) }, quiet, since);
  }
  const changes = diffIR(before, after, names);
  const imagesDir = join(CTX.out, 'changes');
  const shown = await changeImages(client, changes, imagesDir, (path, data) => (typeof data === 'string' ? writeText(path, data) : writeBinary(path, data)));
  if (shown) CTX.log(`Changes: before/after Figma renders of ${shown} variant(s) → ${join(imagesDir, 'changes.html')}`);
  writeJson(join(CTX.out, 'changes.json'), changes);
  writeText(join(CTX.out, 'changes.md'), changesMarkdown(changes));
  CTX.log(`Changes → ${join(CTX.out, 'changes.md')}: ${changes.components.length ? changes.components.map((c) => `${c.component} (${c.kinds.join(', ')})`).join('; ') : 'no component changes'}`);
  return changes;
}

/** IR and discovery saved by the last generate (auto mode). */
function lastRun(out: string): { ir: FigmaIR; discovery: Discovery } {
  const irFile = join(out, 'figma-ir.auto.json');
  const dFile = join(out, 'discovery.json');
  if (!exists(irFile) || !exists(dFile)) throw new Error(`No saved Figma data in ${out}. Run "ds-sync generate" first.`);
  return { ir: JSON.parse(readFileSync(irFile, 'utf8')) as FigmaIR, discovery: JSON.parse(readFileSync(dFile, 'utf8')) as Discovery };
}

/** What generate needs: the Figma reader, the IR and, in auto mode, the components discovery found (with archetype
 * decisions applied). */
async function prepareGenerate(config: ReturnType<typeof loadConfig>, p: ReturnType<typeof paths>, refresh: boolean, log: (m: string) => void): Promise<{ client: FigmaClient | ExportReader | ProjectReader; ir: FigmaIR; plan: PlannedComponent[] | undefined }> {
  const client = figmaClient();
  const auto = config.generate!.mode === 'auto' || !config.generate!.components?.length;
  if (client instanceof ProjectReader && !auto) throw new Error('figma.files (several Figma files) works with generate.mode "auto" only: discovery finds each file\'s components.');
  let ir;
  let plan: PlannedComponent[] | undefined;
  if (auto) {
    let d: Discovery;
    if (client instanceof ProjectReader) {
      ({ ir, discovery: d } = await projectIR(client, config, log));
    } else {
      d = await runDiscovery(client);
      const targets = targetsFromDiscovery(d);
      ir = await extractIR(client, { ...config, components: targets }, log, CTX.version);
    }
    writeJson(join(p.out, 'figma-ir.auto.json'), ir);
    keepIR(ir);
    const perPage = new Map<string, number>();
    for (const x of d.proposals) perPage.set(x.page, (perPage.get(x.page) ?? 0) + 1);
    const fromWebsite: boolean = (ir as FigmaIR).fileKey.startsWith('website-');
    plan = d.proposals.map((x) => ({
      name: x.name,
      template: x.template,
      sets: Object.fromEntries(Object.entries(x.sets).map(([role, id]) => [role, `auto.${id}`])),
      // A Figma page with a family on it (Radio: RadioControl, RadioField, RadioGroup) is a group in the sidebar. A page
      // holding most of the file (Carbon's "Button" page: 196 components) is not a family: those are listed flat. A website's
      // components are one page of the export: flat too (Components/Button).
      title: (perPage.get(x.page) ?? 0) > 1 && (perPage.get(x.page) ?? 0) <= FAMILY_MAX && !fromWebsite ? `Components/${pageLabel(x.page)}/${x.name}` : `Components/${x.name}`,
    }));
    // Archetype decisions choose the behaviour template where structure and names cannot tell (single-set components only).
    const archetypes = activeDecisions(loadDecisions(resolve(config.baseDir, config.generate!.decisions?.file ?? DECISIONS_FILE)), config.generate!.decisions?.apply ?? 'accepted');
    const TEMPLATE = { generic: 'generic', button: 'button', link: 'link', checkbox: 'checkbox-single', switch: 'switch', disclosure: 'disclosure', combobox: 'combobox' } as const;
    for (const c of plan) {
      const setName = c.sets.main ? ir.components.find((x) => x.targetId === c.sets.main)?.name : undefined;
      const a = setName ? archetypes.get(setName)?.archetype : undefined;
      if (!a || Object.keys(c.sets).length !== 1 || TEMPLATE[a] === c.template) continue;
      log(`Decision: ${c.name} uses the ${TEMPLATE[a]} template (archetype "${a}"; discovery chose ${c.template})`);
      c.template = TEMPLATE[a];
    }
    if (ir.missing.length) log(`Not extracted: ${ir.missing.map((m) => m.targetId).join(', ')}`);
  } else {
    ir = refresh ? await stepExtract(config, p, { refresh: true, log }) : loadIR(p);
  }
  return { client, ir, plan };
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      config: { type: 'string', default: 'ds-sync.config.json' },
      out: { type: 'string', default: '.ds-sync' },
      figma: { type: 'string' },
      target: { type: 'string' },
      'figma-version': { type: 'string' },
      dir: { type: 'string' },
      url: { type: 'string' },
      pages: { type: 'string' },
      scope: { type: 'string' },
      export: { type: 'string' },
      only: { type: 'string' },
      since: { type: 'string' },
      variables: { type: 'string' },
      decisions: { type: 'string' },
      reference: { type: 'string' },
      all: { type: 'boolean', default: false },
      'building-blocks': { type: 'boolean', default: false },
      concurrency: { type: 'string' },
      model: { type: 'string' },
      budget: { type: 'string' },
      from: { type: 'string' },
      by: { type: 'string' },
      tests: { type: 'string' },
      fix: { type: 'boolean', default: false },
      rounds: { type: 'string' },
      ai: { type: 'boolean', default: false },
      'budget-total': { type: 'string' },
      'auto-accept': { type: 'boolean', default: false },
      theme: { type: 'string' },
      storybook: { type: 'string' },
      json: { type: 'boolean', default: false },
      strict: { type: 'boolean', default: false },
      'update-baseline': { type: 'boolean', default: false },
      yes: { type: 'boolean', default: false },
      ci: { type: 'boolean', default: false },
      refresh: { type: 'boolean', default: false },
      baseline: { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
      before: { type: 'string' },
      checks: { type: 'string' },
      port: { type: 'string' },
      'no-open': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
      source: { type: 'string' },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
  const command = positionals[0];
  if (values.version) {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (values.help || !command) {
    process.stdout.write(USAGE);
    return;
  }
  const log = (m: string) => process.stderr.write(`· ${m}\n`);
  if (command === 'init') {
    await runInit({ ...(values.figma ? { figma: values.figma } : {}), ...(values.target ? { target: values.target } : {}), ...(values.dir ? { dir: values.dir } : {}), ...(values.variables ? { variables: values.variables } : {}), yes: values.yes!, ci: values.ci!, log });
    return;
  }
  if (command === 'studio') {
    // Works in an empty folder: the page sets the project up.
    const port = values.port ? Number(values.port) : await freePort(4600);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('--port must be a port number.');
    // The project folder: the one named (created when it does not exist yet), else this one.
    const folder = resolve(positionals[1] ?? '.');
    mkdirSync(folder, { recursive: true });
    // Already open for this folder (a second double-click on the launcher): show that app instead of starting another.
    const running = values.port ? undefined : await findRunning(studioHome(), folder);
    if (running) {
      process.stdout.write(`ds-sync is already open for this folder: ${running}\n`);
      if (!values['no-open']) openBrowser(running);
      return;
    }
    const studio = await startStudio({ cwd: folder, port, open: !values['no-open'], log, registerCwd: 'if-configured' });
    recordRunning(studioHome(), { port: studio.port, token: studio.token, pid: process.pid, folder });
    process.once('exit', () => clearRunning(studioHome()));
    process.stdout.write(`ds-sync studio ${VERSION}\n\n  Open: ${studio.url}\n\n  Folder: ${folder}\n  Stop: Ctrl-C (also stops the Storybook it started)\n`);
    if (studio.port > 4609) process.stdout.write(`\n  Note: ports 4600 to 4609 are taken, so the Figma plugin cannot reach this app (it looks on those ports only). Close another ds-sync app, or use the plugin's .zip export.\n`);
    else if (studio.port !== 4600) process.stdout.write(`\n  Note: port 4600 was taken, so this app is on ${studio.port}. The Figma plugin finds it there.\n`);
    const quit = () => { void studio.close().finally(() => process.exit(0)); };
    process.once('SIGINT', quit);
    process.once('SIGTERM', quit);
    await new Promise(() => {});
  }
  if (command === 'from-screen') {
    // One Figma screen's components (what its instances use, and what it repeats) as a Figma export.
    const link = positionals[1];
    const { parseScreenLink, screenExport } = await import('./fromscreen/screen.ts');
    const at = link ? parseScreenLink(link) : undefined;
    if (!at) throw new Error('Usage: ds-sync from-screen <figma.com/design/…?node-id=… link of the screen> [--from figma-export.zip] [--ai --budget 0.5 --model sonnet] [--export screen-export.zip]');
    // The plugin's export of the file when there is one (no API calls, no rate limit); else the Figma API.
    const from = values.from ? resolve(values.from) : undefined;
    const token = process.env.FIGMA_TOKEN;
    if (!from && !token) throw new Error('Reading a screen needs the plugin\'s export of the file (--from figma-export.zip) or a Figma token (FIGMA_TOKEN in .env).');
    const { spawnClaude } = await import('./ai/interpret.ts');
    const reader: FigmaReader & FigmaRenderer = from ? new ExportReader(from) : new FigmaClient({ token: token!, cacheDir: resolve('.ds-sync', 'cache'), log });
    if (from) log(`Reading the screen from ${from} (the plugin's export).`);
    const r = await screenExport({ ...at, reader, log, ...(from ? { maxRenders: 3000 } : {}), ...(values.ai ? { ai: { runner: spawnClaude, cwd: process.cwd(), budget: values.budget ? Number(values.budget) : 0.5, ...(values.model ? { model: values.model } : {}) } } : {}) });
    const file = resolve(values.export ?? 'screen-export.zip');
    if (from && file === from) throw new Error('--export would overwrite the export it reads: pick another file name.');
    writeFileSync(file, r.zip);
    log(r.summary);
    log(`Saved ${file}. Next: ds-sync init --export ${relative(process.cwd(), file) || file} (or the app's Setup), then ds-sync generate.`);
    return;
  }
  if (command === 'from-website') {
    // A website's components as a Figma export: the rest of ds-sync reads it like the plugin's.
    const url = positionals[1] ?? values.url;
    if (!url) throw new Error('Usage: ds-sync from-website <url> [--pages 10] [--scope section|site] [--ai --budget 0.5 --model sonnet] [--refresh] [--export figma-export.zip]');
    if (values.scope && values.scope !== 'section' && values.scope !== 'site') throw new Error('--scope is "section" (the start page\'s part of the site, the default) or "site" (the whole site).');
    const { crawlSite } = await import('./website/crawl.ts');
    const { siteExport } = await import('./website/build.ts');
    const read = await crawlSite({ url, pages: values.pages ? Number(values.pages) : 10, scope: (values.scope as 'section' | 'site' | undefined) ?? 'section', browserDirs: [resolve('.'), join(studioHome(), 'browser')], log });
    let understood: Awaited<ReturnType<typeof import('./website/understand.ts')['understandSite']>> | undefined;
    if (values.ai) {
      // Claude names and describes what the browser measured (one capped call, kept for the same reading).
      const { understandSite } = await import('./website/understand.ts');
      const { spawnClaude } = await import('./ai/interpret.ts');
      if (!(await claudeAvailable())) log('Naming: Claude Code is not installed here (npm i -g @anthropic-ai/claude-code); ds-sync\'s own names are used.');
      else understood = await understandSite({
        read, dir: resolve('.ds-sync', 'website'), runner: spawnClaude, cwd: process.cwd(), log, fresh: values.refresh,
        budget: Math.max(0.05, Math.min(2, values.budget ? Number(values.budget) : 0.5)),
        ...(values.model ? { model: values.model } : {}),
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
    }
    const r = siteExport(read, understood?.understanding ? { understanding: understood.understanding, named: { by: 'claude', cost: understood.cost } } : {});
    const file = resolve(values.export ?? 'figma-export.zip');
    writeFileSync(file, r.zip);
    log(r.summary);
    log(`Saved ${file}. Next: ds-sync init --export ${relative(process.cwd(), file) || file} (or the app's Setup), then ds-sync generate.`);
    return;
  }
  if (command === 'launcher') {
    // A file to double-click that opens the app for this folder: no terminal needed after this once.
    const folder = resolve(positionals[1] ?? '.');
    const file = writeLauncher({ dir: resolve(values.dir ?? join(homedir(), 'Desktop')), folder, cli: { cmd: process.execPath, args: [...process.execArgv, process.argv[1]!] } });
    process.stdout.write(`Saved ${file}\nDouble-click it to open the ds-sync app for ${folder}.${process.platform === 'darwin' ? ' Drag it to the Dock to keep it at hand.' : ''}\n`);
    return;
  }
  if (command === 'component' || command === 'components' || command === 'tokens' || (command === 'agents' && positionals[1] === 'init')) {
    // Read the generated Storybook's own files: no Figma, works in CI and for agents without a token.
    const cfg = existsSync(values.config!) ? loadConfig(values.config!) : undefined;
    const outOf = (target: string) => cfg?.generate?.targets?.find((t) => t.target === target)?.outDir;
    const sbDir = resolve(command === 'agents' ? values.from ?? outOf('react') ?? outOf('web-components') ?? cfg?.generate?.outDir ?? 'storybook' : values.dir ?? outOf('react') ?? outOf('web-components') ?? cfg?.generate?.outDir ?? '.');
    if (command === 'agents') {
      const r = agentsInit({ appDir: resolve(values.dir ?? '.'), storybookDir: sbDir });
      log(`${r.file}: ${r.action === 'unchanged' ? 'the ds-sync section is already up to date' : `${r.action} the ds-sync section`}`);
      return;
    }
    if (command === 'tokens') {
      const all = readTokens(sbDir);
      const rows = searchTokens(all, positionals.slice(1).join(' '));
      process.stdout.write(values.json ? `${JSON.stringify(rows, null, 2)}\n` : tokensText(rows, all.length));
      return;
    }
    const contract = readContract(sbDir);
    if (command === 'components') { process.stdout.write(values.json ? `${JSON.stringify(contract.components, null, 2)}\n` : componentsText(contract)); return; }
    const name = positionals[1];
    if (!name) throw new Error('ds-sync component <Name>: which component (ds-sync components lists them).');
    const x = findComponent(contract, name);
    if (!x) throw new Error(`No component "${name}" in ${sbDir}/contract.json (ds-sync components lists them).`);
    process.stdout.write(values.json ? `${JSON.stringify(x, null, 2)}\n` : componentText(contract, x));
    return;
  }
  if (command === 'drupal') {
    // From the generated Web Components (no Figma call): the theme, its components and the showcase module.
    const cfg = existsSync(values.config!) ? loadConfig(values.config!) : undefined;
    const wcOut = cfg?.generate?.targets?.find((t) => t.target === 'web-components')?.outDir;
    const from = resolve(cfg && !values.from ? cfg.baseDir : '.', values.from ?? wcOut ?? 'storybook-web-components');
    const contract = existsSync(join(from, 'contract.json')) ? (JSON.parse(readFileSync(join(from, 'contract.json'), 'utf8')) as { designSystem: { package: string } }) : undefined;
    const theme = machineName(values.theme ?? `ds_${(contract?.designSystem.package ?? 'design_system').replace(/^@[^/]+\//, '')}`);
    const out = resolve(values.dir ?? 'drupal');
    if (positionals[1] === 'check') {
      // The parity test: a Drupal site with the theme and the showcase module, and the WC Storybook, both running.
      if (!values.url || !values.storybook) throw new Error('ds-sync drupal check --url <Drupal site> --storybook <Web Components Storybook URL> [--dir <where drupal wrote the module>] [--only A,B]');
      const { cases } = JSON.parse(readFileSync(join(out, 'ds_sync_showcase', 'cases.json'), 'utf8')) as { cases: ShowcaseCase[] };
      const outDir = join(resolve(values.out!), 'drupal');
      const r = await drupalParity({ drupal: values.url, storybook: values.storybook, cases, wcDir: from, outDir, ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}), log });
      log(r.report.split('\n').slice(2, 7).filter(Boolean).join(' '));
      log(`Drupal parity → ${join(outDir, 'DRUPAL-PARITY.md')}`);
      return;
    }
    const r = writeDrupal({ from, out, theme });
    log(`Drupal: theme ${theme} with ${r.components} components and the ds_sync_showcase module (${r.cases} states) → ${out}`);
    log(`Copy ${theme} to web/themes/custom and ds_sync_showcase to web/modules/custom, then: drush theme:enable ${theme} && drush config:set system.theme default ${theme} -y && drush en ds_sync_showcase -y. Open /ds-sync/showcase.`);
    return;
  }
  if (command === 'brain') {
    // Needs no Figma and no config: the project folder is the config's.
    const baseDir = existsSync(values.config!) ? loadConfig(values.config!).baseDir : process.cwd();
    runBrainCommand({ action: positionals[1] ?? 'status', baseDir, ...(values.from ? { from: values.from } : {}), ...(values.dir ? { dir: values.dir } : {}), yes: values.yes!, version: VERSION, log, out: (t) => process.stdout.write(t) });
    return;
  }
  if (!existsSync(values.config!)) throw new Error(`${values.config} not found. Run "npx @shivanshu.mathur/ds-sync init" first.`);
  const config = loadConfig(values.config!);
  loadDotEnv(join(config.baseDir, '.env'));
  const p = paths(config, values.out);
  if (values.source && !['auto', 'api', 'export'].includes(values.source)) throw new Error('--source must be auto, api or export.');
  Object.assign(CTX, { files: figmaFiles(config).map((f) => ({ ...f, ...(f.export ? { export: resolve(config.baseDir, f.export) } : {}) })), tokenPrecedence: config.figma.tokenPrecedence, duplicates: config.figma.duplicates, source: values.source ?? 'auto', exportPath: config.figma.export ? resolve(config.baseDir, config.figma.export) : '', cache: p.cache, out: p.out, fileKey: config.figma.fileKey, version: values['figma-version'], refresh: values.refresh!, overrides: config.generate?.overrides ?? {}, log });

  switch (command) {
    case 'extract': {
      const ir = await stepExtract(config, p, { refresh: values.refresh!, log });
      log(`IR: ${ir.components.length} component set(s), ${ir.missing.length} missing → ${p.ir}`);
      break;
    }
    case 'spec': {
      const specs = stepSpecs(config, p, loadIR(p));
      log(`Specs: ${specs.length} → ${p.specs}`);
      break;
    }
    case 'analyze': {
      const codeIR = stepAnalyze(config, p);
      log(`Code IR: ${codeIR.components.filter((c) => c.found).length}/${codeIR.components.length} component(s) found, ${codeIR.tokenVars.length} token vars → ${p.codeIr}`);
      break;
    }
    case 'report':
    case 'run': {
      const ir = command === 'run' ? await stepExtract(config, p, { refresh: values.refresh!, log }) : loadIR(p);
      const specs = stepSpecs(config, p, ir);
      const codeIR = stepAnalyze(config, p);
      const drifts = stepReport(config, p, ir, specs, codeIR);
      for (const d of drifts) {
        const n = (s: string) => d.findings.filter((f) => f.severity === s).length;
        log(`${d.name.padEnd(18)} errors ${n('error')}  warnings ${n('warning')}  info ${n('info')}`);
      }
      log(`Report → ${p.reportHtml}`);
      break;
    }
    case 'outputs': {
      // For CI: the generated folders, in GitHub Actions output format.
      const g = config.generate;
      const dirs = g?.targets?.length ? g.targets.map((t) => t.outDir) : g ? [g.outDir] : [];
      const react = g?.targets?.find((t) => t.target === 'react')?.outDir ?? (g && (g.target ?? 'react') === 'react' ? g.outDir : '');
      const changesFile = join(p.out, 'changes.json');
      const labels = exists(changesFile) ? (JSON.parse(readFileSync(changesFile, 'utf8')) as ChangeSet).labels : [];
      const summary = join(p.out, 'changes.md');
      process.stdout.write(`dirs=${dirs.join(' ')}\nreact_dir=${react}\nlabels=${labels.join(',')}\nsummary=${exists(summary) ? summary : ''}\npaths<<EOF\n${dirs.map((d) => `${d}/**`).join('\n')}\nEOF\n`);
      break;
    }
    case 'triage': {
      // For CI: how much this Figma update may do on its own (see changes/triage.ts). Prints level= and labels=.
      const g = config.generate;
      const react = g?.targets?.find((t) => t.target === 'react')?.outDir ?? (g && (g.target ?? 'react') === 'react' ? g.outDir : undefined);
      const dir = resolve(config.baseDir, values.dir ?? react ?? 'storybook');
      const read = <T,>(f: string | undefined): T | undefined => (f && exists(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : undefined);
      if (!exists(join(dir, 'contract.json'))) throw new Error(`No contract.json in ${dir}. Run "ds-sync generate" first.`);
      if (values.checks && !['success', 'failure'].includes(values.checks)) throw new Error('--checks must be success or failure.');
      const decisions = loadDecisions(resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE));
      const t = triage({
        ...(read<ChangeSet>(join(p.out, 'changes.json')) ? { changes: read<ChangeSet>(join(p.out, 'changes.json'))! } : {}),
        contract: { before: read(values.before && join(values.before, 'contract.json')), after: read(join(dir, 'contract.json'))! },
        quality: { before: read(values.before && join(values.before, 'quality.json')), after: read(join(dir, 'quality.json')) },
        ...(values.checks ? { checks: values.checks as 'success' | 'failure' } : {}),
        autoKinds: config.sync?.autoMerge?.kinds ?? [],
        proposals: decisions ? Object.entries(decisions.sets).filter(([, d]) => hasProposals(d)).map(([n]) => n) : [],
      });
      writeText(join(p.out, 'triage.md'), triageMarkdown(t));
      writeJson(join(p.out, 'triage.json'), t);
      log(`Triage: ${t.level}. ${t.reasons.join(' ')}`);
      process.stdout.write(`level=${t.level}\nlabels=${t.labels.join(',')}\n`);
      break;
    }
    case 'status': {
      // For CI: one cheap call (no document tree) to see whether Figma moved since the last generation.
      const source = figmaClient();
      if (source instanceof ProjectReader) {
        // Several files: each file's version against the snapshot the last generate read.
        const rec = join(p.out, 'project.json');
        const before = existsSync(rec) ? (JSON.parse(readFileSync(rec, 'utf8')) as ProjectRecord).snapshot : {};
        const now: Record<string, string> = {};
        for (const f of source.files) now[f.ref.id] = f.reader instanceof ExportReader ? f.reader.version : (await new FigmaClient({ token: process.env.FIGMA_TOKEN ?? '', cacheDir: CTX.cache, refresh: true }).file(f.ref.fileKey, 1)).version;
        const moved = Object.keys(now).filter((id) => now[id] !== before[id]);
        for (const id of Object.keys(now)) log(`${id}: Figma version ${now[id]}; generated from ${before[id] ?? 'nothing yet'}${moved.includes(id) ? ': changed' : ''}`);
        log(moved.length ? `Regenerate: ${moved.join(', ')} changed.` : 'No file changed since the last generate: nothing to do.');
        process.stdout.write(`${Object.entries(now).map(([id, v]) => `figma_version_${id}=${v}\n`).join('')}changed=${moved.length > 0}\nchanged_files=${moved.join(',')}\n`);
        break;
      }
      const latest = source instanceof ExportReader ? source.version : (await new FigmaClient({ token: process.env.FIGMA_TOKEN ?? '', cacheDir: CTX.cache, refresh: true }).file(CTX.fileKey, 1)).version;
      const generated = generatedVersion(config) ?? '';
      const changed = latest !== generated;
      log(changed ? `Figma version ${latest}; generated from ${generated || 'nothing yet'}: regenerate.` : `Figma is still at version ${latest}, the generated version: nothing to do.`);
      process.stdout.write(`figma_version=${latest}\ngenerated_version=${generated}\nchanged=${changed}\n`);
      break;
    }
    case 'discover': {
      const client = figmaClient();
      const d = client instanceof ProjectReader ? (await projectIR(client, config, log)).discovery : await runDiscovery(client);
      for (const r of d.review) log(`review: ${r.item}: ${r.question}`);
      break;
    }
    case 'review': {
      const { ir, discovery } = lastRun(p.out);
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      const index = writeReview(p.out, buildReview(ir, discovery, loadDecisions(decisionsPath)), loadDecisions(decisionsPath));
      const open = index.filter((x) => !x.decided);
      log(`Review: ${index.length} component(s), ${open.length} without a current decision (${open.filter((x) => !x.buildingBlock).length} public) → ${join(p.out, 'review')}`);
      break;
    }
    case 'interpret': {
      const { ir } = lastRun(p.out);
      if (!exists(join(p.out, 'review', 'index.json'))) throw new Error('No review files. Run "ds-sync review" first.');
      if (!(await claudeAvailable())) throw new Error('Claude Code (the "claude" command) is not available. Install it, or answer the review files in a Claude Code session or by hand.');
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      const res = await interpret({
        reviewDir: join(p.out, 'review'), decisionsPath, ir, cwd: config.baseDir, log,
        ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}),
        all: values.all!, includeBuildingBlocks: values['building-blocks']!,
        ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
        ...(values.model ? { model: values.model } : {}),
        ...(values.budget ? { budget: Number(values.budget) } : {}),
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
      log(`Interpret: ${res.done.length} answered, ${res.failed.length} failed, about $${res.costUsd.toFixed(2)} → ${decisionsPath} (proposed; accept with "ds-sync decisions accept")`);
      if (res.failed.length) process.exitCode = 1;
      break;
    }
    case 'enhance': {
      // Adds the previewed .figma.stories files next to the team's stories; never touches their other files.
      if ((positionals[1] ?? 'apply') !== 'apply') throw new Error(`Unknown enhance action "${positionals[1]}" (apply).`);
      const preview = join(p.out, 'enhance');
      const manifestFile = join(preview, 'manifest.json');
      if (!exists(manifestFile)) throw new Error('Nothing to add: set "generate.code.stories" and run "ds-sync generate" first.');
      const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as { root: string; files: string[] };
      for (const f of manifest.files) {
        if (!/\.figma\.stories\.[jt]sx?$/.test(f)) continue;
        writeText(join(manifest.root, f), readFileSync(join(preview, 'stories', f), 'utf8'));
        log(`Enhance: added ${join(manifest.root, f)}`);
      }
      log(`Enhance: ${manifest.files.length} file(s) added; the report is ${join(preview, 'ENHANCE-REPORT.md')}`);
      break;
    }
    case 'usage': {
      // Usage guidance (roadmap phase 5): drafts in which every sentence cites the component's evidence.
      const dir = join(p.out, 'usage');
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      const ir = exists(join(p.out, 'figma-ir.auto.json')) ? lastRun(p.out).ir : undefined;
      if (values.from) {
        // An answer written elsewhere (an interactive session, another tool): checked and merged the same way.
        const only = values.only?.split(',').map((x) => x.trim()) ?? [];
        if (only.length !== 1) throw new Error('With --from, name one component: --only <Component>.');
        const evFile = join(dir, `${only[0]}.json`);
        if (!exists(evFile)) throw new Error(`No usage evidence for ${only[0]} (${evFile}): run "ds-sync generate" first.`);
        const ev = JSON.parse(readFileSync(evFile, 'utf8')) as UsageEvidence;
        const { usage, dropped } = toUsageDecision(ev, JSON.parse(readFileSync(resolve(values.from), 'utf8')) as UsageProposal, `ai:${values.model ?? 'claude'}`);
        for (const d of dropped) log(`Usage: ${ev.component}: dropped ${d}`);
        const file = loadDecisions(decisionsPath) ?? { version: 1 as const, sets: {} };
        const merged = mergeUsage(file, ev.set, usage);
        const problems = validateDecisions(file, ir).filter((x) => x.severity === 'error' && x.set === ev.set);
        if (problems.length) { for (const pr of problems) log(`error: ${pr.set}: ${pr.message}`); throw new Error('The usage proposal is not valid; nothing written.'); }
        writeJson(decisionsPath, file);
        log(`Usage: ${ev.component}: ${merged} → ${decisionsPath} (proposed; accept with "ds-sync decisions accept --only ${ev.set}")`);
        break;
      }
      if (!(await claudeAvailable())) throw new Error('Claude Code (the "claude" command) is not available. Install it, or write the guidance in a Claude Code session (the write-usage skill) and record it with --from.');
      const res = await writeUsage({
        dir, decisionsPath, ir, cwd: config.baseDir, log, all: values.all!,
        ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}),
        ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
        ...(values.model ? { model: values.model } : {}),
        ...(values.budget ? { budget: Number(values.budget) } : {}),
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
      log(`Usage: ${res.done.length} drafted, ${res.failed.length} failed, about $${res.costUsd.toFixed(2)} → ${decisionsPath} (proposed; accept with "ds-sync decisions accept")`);
      if (res.failed.length) process.exitCode = 1;
      break;
    }
    case 'judge': {
      // The AI's suggestion for each variant a person has to decide on (accept, fix the code, fix the design), from its
      // differences and its pictures: only the variants not judged yet, and never past --budget-total.
      const acc = readAccuracy(config.baseDir);
      if (!acc) throw new Error('Nothing checked yet: run "ds-sync check" (or "ds-sync quality" after a visual check) first.');
      const total = Number(values['budget-total']);
      if (!values['budget-total'] || !(total > 0)) throw new Error('judge needs --budget-total <usd>: the most this run may spend on Claude.');
      const budget = values.budget ? Number(values.budget) : 0.15;
      if (!(budget > 0) || budget > total) throw new Error('--budget (per variant, in USD) must be positive and at most --budget-total.');
      if (!(await claudeAvailable())) throw new Error('Claude Code (the "claude" command) is not available: https://docs.claude.com/claude-code');
      const res = await judge({
        checkDir: checkDir(config.baseDir), visualDir: join(p.out, 'visual'), accuracy: acc, budget, budgetTotal: total, cwd: config.baseDir, log, all: values.all!,
        ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}),
        ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
        ...(values.model ? { model: values.model } : {}),
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
      if (values['auto-accept']) {
        // Of every variant with a current verdict, what the AI may accept alone (small differences it judged right);
        // the rest is for a person. Written as a person's acceptance would be, with the AI's reason.
        const now = readAccuracy(config.baseDir) ?? acc;
        const open = now.findings.filter((f) => f.status === 'open');
        const decided = autoDecisions(open, currentVerdicts(readVerdicts(checkDir(config.baseDir)), now));
        const setByComponent = new Map(now.findings.filter((f) => f.set).map((f) => [f.component, f.set!]));
        const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
        const d = loadDecisions(decisionsPath) ?? emptyDecisions();
        const accepted = applyAutoAccept(d, decided, (f) => f.set ?? setByComponent.get(f.component), new Date().toISOString().slice(0, 10));
        if (accepted) writeFileSync(decisionsPath, `${JSON.stringify(d, null, 2)}\n`);
        const alone = decided.filter((x) => !x.person).length;
        log(`AI approvals: ${alone} variant${alone === 1 ? '' : 's'} accepted by the AI (${accepted} small difference${accepted === 1 ? '' : 's'}), ${decided.length - alone} left for a person`);
      }
      if (res.stopped || (res.failed && !res.judged)) process.exitCode = 1;
      break;
    }
    case 'quality': {
      // The accuracy gates of each generated Storybook, from what is already on disk: doc specs, story-test results,
      // the visual check and the decisions. Written as the Storybook's first page, and as QUALITY.md / quality.json.
      const g = config.generate;
      const dirs = values.dir ? [values.dir] : g?.targets?.length ? g.targets.filter((t) => t.target !== 'web-components').map((t) => t.outDir) : g ? [g.outDir] : [];
      const baselineFile = resolve(config.baseDir, 'ds-sync.docs-baseline.json');
      const baseline: Baseline = exists(baselineFile) ? (JSON.parse(readFileSync(baselineFile, 'utf8')) as Baseline) : { version: 1, targets: {} };
      const visualFile = join(p.out, 'visual', 'summary.json');
      const visualRun = exists(visualFile) ? (JSON.parse(readFileSync(visualFile, 'utf8')) as QualityInput['visual']) : undefined;
      const decisions = loadDecisions(resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE));
      const agentsFile = join(p.out, 'agent-test', 'summary.json');
      const agents = exists(agentsFile) ? (JSON.parse(readFileSync(agentsFile, 'utf8')) as AgentTestSummary) : undefined;
      let failing = 0;
      for (const d of dirs) {
        const dir = resolve(config.baseDir, d);
        const specs = loadSpecs(dir);
        if (!specs?.length) { log(`Quality: no docspec/ in ${d} (run ds-sync generate first)`); continue; }
        const testsFile = values.tests ? resolve(values.tests) : join(dir, 'test-results.json');
        const first = specs[0]!.figma;
        const contract = exists(join(dir, 'contract.json')) ? (JSON.parse(readFileSync(join(dir, 'contract.json'), 'utf8')) as { designSystem?: { name?: string } }) : undefined;
        const name = contract?.designSystem?.name;
        // The accuracy account (ds-sync check), recounted with the latest story tests and visual check: the generated
        // React Storybook only (the one with Figma's variants in it).
        const accuracy = exists(join(dir, 'visual-manifest.json')) ? writeAccuracy({ baseDir: config.baseDir, storybookDir: dir, dsSyncVersion: VERSION, date: new Date().toISOString().slice(0, 10), ...(decisions ? { decisions } : {}) }) : undefined;
        const input: QualityInput = {
          ...(accuracy ? { accuracy } : {}),
          name: name ? `${name} (${d})` : d, figma: { fileKey: first.fileKey, ...(name ? { fileName: name } : {}), version: first.version }, specs,
          docsCheck: checkSpecs(d, specs, baseline.targets[d]),
          ...(exists(testsFile) ? { tests: JSON.parse(readFileSync(testsFile, 'utf8')) as QualityInput['tests'] } : {}),
          // The visual check runs on the generated React Storybook only.
          ...(visualRun && exists(join(dir, 'visual-manifest.json')) ? { visual: visualRun } : {}),
          ...(decisions ? { decisions } : {}),
          ...(agents && exists(join(dir, 'contract.json')) ? { agents } : {}),
          sets: specs.flatMap((sp) => sp.figma.sets.map((st) => st.name)),
        };
        const gates = qualityGates(input);
        mkdirSync(join(dir, 'src', 'storybook'), { recursive: true });
        // In Storybook: Guides › Component status (the full report is in the app, QUALITY.md and quality.json).
        rmSync(join(dir, 'src', 'storybook', 'Quality.mdx'), { force: true });
        const status = statusMdx(input, gates);
        writeText(join(dir, 'src', 'guides', 'ComponentStatus.mdx'), status);
        // ds-sync's own page, not a hand edit: the next build writes over it.
        markWritten(dir, 'src/guides/ComponentStatus.mdx', status);
        writeText(join(dir, 'QUALITY.md'), qualityMarkdown(input, gates));
        writeJson(join(dir, 'quality.json'), { figma: input.figma, gates });
        for (const gate of gates) log(`Quality (${d}): ${gate.title}: ${gate.status}, ${gate.value}`);
        failing += gates.filter((gate) => gate.status === 'fail').length;
      }
      if (values.strict && failing) process.exitCode = 1;
      break;
    }
    case 'map': {
      // Code mode: what name matching could not map, proposed by the map-code skill and checked against the API.
      const dir = join(p.out, 'code-map');
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      const ir = exists(join(p.out, 'figma-ir.auto.json')) ? lastRun(p.out).ir : undefined;
      if (values.from) {
        const only = values.only?.split(',').map((x) => x.trim()) ?? [];
        if (only.length !== 1) throw new Error('With --from, name one component: --only <Component>.');
        const evFile = join(dir, `${only[0]}.json`);
        if (!exists(evFile)) throw new Error(`No code map evidence for ${only[0]} (${evFile}): run "ds-sync generate" with generate.code first.`);
        const ev = JSON.parse(readFileSync(evFile, 'utf8')) as CodeMapEvidence;
        const file = loadDecisions(decisionsPath) ?? { version: 1 as const, sets: {} };
        const res = recordCodeMap(file, ev, JSON.parse(readFileSync(resolve(values.from), 'utf8')) as CodeMapProposal, `ai:${values.model ?? 'claude'}`, ir, log);
        if (/^(nothing|invalid)/.test(res)) throw new Error(`Code map: ${ev.component}: ${res}; nothing written.`);
        writeJson(decisionsPath, sortedDecisions(file));
        log(`Code map: ${ev.component}: ${res} → ${decisionsPath} (proposed; accept with "ds-sync decisions accept --only ${ev.set}")`);
        break;
      }
      if (!(await claudeAvailable())) throw new Error('Claude Code (the "claude" command) is not available. Install it, or map in a Claude Code session (the map-code skill) and record it with --from.');
      const res = await writeCodeMap({
        dir, decisionsPath, ir, cwd: config.baseDir, log, all: values.all!,
        ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}),
        ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
        ...(values.model ? { model: values.model } : {}),
        ...(values.budget ? { budget: Number(values.budget) } : {}),
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
      log(`Code map: ${res.done.length} proposed, ${res.failed.length} failed, about $${res.costUsd.toFixed(2)} → ${decisionsPath} (proposed; accept with "ds-sync decisions accept")`);
      if (res.failed.length) process.exitCode = 1;
      break;
    }
    case 'decisions': {
      const action = positionals[1] ?? 'validate';
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      const file = loadDecisions(decisionsPath);
      if (!file) throw new Error(`${decisionsPath} not found.`);
      if (action === 'validate') {
        const ir = exists(join(p.out, 'figma-ir.auto.json')) ? lastRun(p.out).ir : undefined;
        const problems = validateDecisions(file, ir);
        for (const pr of problems) log(`${pr.severity}: ${pr.set}${pr.prop ? ` › ${pr.prop}` : ''}: ${pr.message}`);
        log(`Decisions: ${Object.keys(file.sets).length} set(s), ${problems.filter((x) => x.severity === 'error').length} error(s), ${problems.filter((x) => x.severity === 'warning').length} warning(s)${ir ? '' : ' (no IR: names not checked against Figma)'}`);
        if (problems.some((x) => x.severity === 'error')) process.exitCode = 1;
      } else if (action === 'accept' || action === 'reject') {
        if (!values.only) throw new Error('Name the sets: --only "<Figma set>,<Figma set>" (or --only all).');
        const names = values.only === 'all' ? Object.keys(file.sets).filter((n) => hasProposals(file.sets[n]!)) : values.only.split(',').map((x) => x.trim());
        const date = new Date().toISOString().slice(0, 10);
        // Who decides: --by, else the profile (DS_SYNC_USER, the studio's name, the computer's user).
        const by = values.by ?? (await cliProfile()).name;
        const lessons: Lesson[] = [];
        for (const n of names) {
          const d = file.sets[n];
          if (!d) { log(`Not in the file: ${n}`); continue; }
          // Where the person changed or rejected what the AI proposed, later proposals learn from it.
          lessons.push(...decide(d, action, { set: n, by, date }));
          d.by = `${d.by ? `${d.by}; ` : ''}${action}ed by ${by}`;
        }
        addLessons(file, lessons);
        writeText(decisionsPath, JSON.stringify(file, null, 2) + '\n');
        log(`Decisions: ${names.length} set(s) ${action}ed.${lessons.length ? ` ${lessons.length} correction(s) of AI proposals kept as lessons for later proposals.` : ''}`);
      } else throw new Error(`Unknown decisions action "${action}" (validate, accept, reject).`);
      break;
    }
    case 'docs': {
      const action = positionals[1] ?? 'lint';
      if (action !== 'lint' && action !== 'check') throw new Error(`Unknown docs action "${action}" (lint, check).`);
      const g = config.generate;
      if (action === 'check') {
        // The documentation gate: doc specs against the reviewed baseline; new gaps fail.
        const dirs = values.dir ? [values.dir] : g?.targets?.length ? g.targets.map((t) => t.outDir) : g ? [g.outDir] : [];
        // Next to the config, committed: gaps accepted for now are reviewed in the pull request like decisions.
        const baselineFile = resolve(config.baseDir, 'ds-sync.docs-baseline.json');
        const baseline: Baseline = exists(baselineFile) ? (JSON.parse(readFileSync(baselineFile, 'utf8')) as Baseline) : { version: 1, targets: {} };
        const results: CheckResult[] = [];
        for (const d of dirs) {
          const specs = loadSpecs(resolve(config.baseDir, d));
          if (!specs) { log(`Docs check: no docspec/ in ${d} (run ds-sync generate first)`); continue; }
          if (values['update-baseline']) baseline.targets[d] = baselineOf(specs);
          results.push(checkSpecs(d, specs, values.strict ? {} : baseline.targets[d]));
        }
        if (values['update-baseline']) { writeJson(baselineFile, baseline); log(`Docs check: baseline updated → ${baselineFile} (review it in the pull request)`); }
        const file = join(p.out, 'docs-check.md');
        writeText(file, checkMarkdown(results, Boolean(values.strict)));
        for (const r of results) {
          log(`Docs check (${r.dir}): ${r.complete}/${r.components} complete; ${r.added.length} new gap(s), ${r.known} known, ${r.fixed.length} closed`);
          for (const a of r.added.slice(0, 10)) log(`  ✗ ${a.component}: ${a.message}`);
        }
        log(`Docs check → ${file}`);
        if (results.some((r) => r.added.length)) process.exitCode = 1;
        break;
      }
      const dirs = values.dir ? [values.dir] : g?.targets?.length ? g.targets.map((t) => t.outDir) : g ? [g.outDir] : [];
      const results = dirs.map((d) => ({ ...lintDocs(resolve(config.baseDir, d)), dir: d }));
      const file = join(p.out, 'docs-lint.md');
      writeText(file, lintMarkdown(results));
      for (const r of results) {
        const errors = r.findings.filter((f) => f.severity === 'error');
        log(`Docs lint (${r.dir}): ${r.pages} pages, ${errors.length} error(s), ${r.findings.length - errors.length} warning(s)`);
        for (const f of errors.slice(0, 10)) log(`  ✗ ${f.component}: ${f.rule}: ${f.message}`);
      }
      log(`Docs lint → ${file}`);
      if (values.strict && results.some((r) => r.findings.some((f) => f.severity === 'error'))) process.exitCode = 1;
      break;
    }
    case 'audit': {
      // Scorecards of each generated target, optionally with real story-test results (--tests <vitest json>).
      const g = config.generate;
      const dirs = values.dir ? [values.dir] : g?.targets?.length ? g.targets.map((t) => t.outDir) : g ? [g.outDir] : [];
      const parts: string[] = [];
      const summaries: string[] = [];
      let failingTotal = 0;
      const visualFile = join(p.out, 'visual', 'summary.json');
      for (const d of dirs) {
        const sc = loadScorecards(resolve(config.baseDir, d));
        if (!sc) { log(`Audit: no scorecard.json in ${d} (run ds-sync generate first)`); continue; }
        const tallies = values.tests ? testTallies(resolve(values.tests)) : undefined;
        const visualRun = exists(visualFile) ? (JSON.parse(readFileSync(visualFile, 'utf8')) as { version?: string; results?: { component: string; verdict: string; diff: number }[] }) : undefined;
        const fresh = visualRun?.version === sc.version ? visualRun.results ?? [] : [];
        const cards = sc.components.map((c) => withTests(withVisual(c, fresh), tallies?.get(c.component)));
        const { text, summary, failing } = auditMarkdown(d, sc.version, cards);
        parts.push(text);
        summaries.push(summary);
        failingTotal += failing.length;
        log(`Audit (${d}): ${cards.filter((c) => !c.buildingBlock).length} public components, ${failing.length} failing measure(s)${tallies ? ' (with test results)' : ''}`);
        for (const f of failing.slice(0, 15)) log(`  ✗ ${f.component}: ${f.measure}: ${f.value}`);
      }
      const file = join(p.out, 'audit.md');
      writeText(file, parts.join('\n\n'));
      writeText(join(p.out, 'audit-summary.md'), summaries.join('\n'));
      log(`Audit → ${file}`);
      if (values.strict && failingTotal) process.exitCode = 1;
      break;
    }
    case 'eval': {
      if (!values.reference) throw new Error('--reference <folder with one subfolder per component> is required.');
      const { ir, discovery } = lastRun(p.out);
      const level = (values.decisions ?? 'accepted') as ApplyLevel;
      const decisionsPath = resolve(config.baseDir, config.generate?.decisions?.file ?? DECISIONS_FILE);
      setActiveDecisions(activeDecisions(loadDecisions(decisionsPath), level));
      // The generated React components are the truth when they exist (slots, behaviour and exposed props included).
      const reactDir = config.generate?.targets?.find((x) => x.target === 'react')?.outDir ?? ((config.generate?.target ?? 'react') === 'react' ? config.generate?.outDir : undefined);
      const generated = values.dir ? resolve(values.dir) : reactDir ? resolve(config.baseDir, reactDir, 'src', 'components') : undefined;
      if (generated && exists(generated)) log(`Eval: reading the generated API from ${generated} (run generate with the same --decisions level first)`);
      const res = evaluate(ir, discovery, resolve(values.reference), generated && exists(generated) ? generated : undefined);
      const file = join(p.out, `eval-${level}.md`);
      writeText(file, evalMarkdown(res, `decisions: ${level}`));
      log(`Eval (${level}): ${res.rows.length} component(s), ${res.matched}/${res.reference} reference props matched (${res.reference ? Math.round((100 * res.matched) / res.reference) : 0}%) → ${file}`);
      break;
    }
    case 'generate': {
      if (!config.generate) throw new Error('No "generate" section in the config.');
      if (values.decisions) config.generate.decisions = { ...config.generate.decisions, apply: values.decisions as ApplyLevel };
      const { client, ir, plan } = await prepareGenerate(config, p, values.refresh!, log);
      const previous = generatedVersion(config);
      const res = await generateStorybook(config, config.generate, ir, client, log, plan);
      if (client instanceof ProjectReader) {
        // Token values two files define differently (read with the variables, during generate): kept with the project.
        const recFile = join(p.out, 'project.json');
        if (client.conflicts.length && existsSync(recFile)) {
          const rec = JSON.parse(readFileSync(recFile, 'utf8')) as ProjectRecord;
          writeJson(recFile, { ...rec, conflicts: [...rec.conflicts, ...client.conflicts] });
          for (const c of client.conflicts) log(`Project token conflict: ${c.name}: ${c.detail}`);
        }
        log('Changes: per-file change summaries are not made yet for several Figma files; the versions read are in .ds-sync/project.json.');
      }
      else if (previous && previous !== ir.version && plan) {
        const names = Object.fromEntries(plan.flatMap((c) => Object.values(c.sets).map((id) => [id.replace(/^auto\./, ''), c.name])));
        await writeChanges(client, config, previous, ir, names);
      }
      log(`Tokens: ${res.tokenCounts.bound} bound, ${res.tokenCounts.rawInFigma} raw in Figma, ${res.tokenCounts.noMatchingToken} unmatched`);
      log(`Storybook project: ${res.files.length} files → ${res.outDir}`);
      break;
    }
    case 'changes': {
      const since = values.since ?? generatedVersion(config);
      if (!since) throw new Error('No --since version, and no generated output to read it from.');
      const client = figmaClient();
      if (client instanceof ProjectReader) throw new Error('ds-sync changes reads one Figma file; with figma.files, "ds-sync status" says which files changed.');
      const d = await runDiscovery(client);
      const after = await extractIR(client, { ...config, components: targetsFromDiscovery(d) }, log, CTX.version);
      const names = Object.fromEntries(d.proposals.flatMap((x) => Object.values(x.sets).map((id) => [id, x.name])));
      if (since === after.version) log(`Figma is still at version ${since}: nothing changed.`);
      await writeChanges(client, config, since, after, names);
      break;
    }
    case 'agent-test': {
      const g = config.generate;
      const react = g?.targets?.find((t) => t.target === 'react')?.outDir ?? (g && (g.target ?? 'react') === 'react' ? g.outDir : undefined);
      const dir = resolve(config.baseDir, values.dir ?? react ?? 'storybook');
      const { discovery } = lastRun(p.out);
      const dry = values['dry-run']!;
      if (!dry && !(await claudeAvailable())) throw new Error('Claude Code (the "claude" command) is not available. Install it to run the agent test.');
      const at = config.agentTest ?? {};
      await runAgentTest({
        dir, url: values.url ?? 'http://localhost:6006', outDir: join(p.out, 'agent-test'), discovery, log, dryRun: dry,
        source: dry ? { images: async () => ({ images: {} }), fetchBinary: async () => Buffer.alloc(0) } : figmaClient(),
        ...(at.screens ? { screens: at.screens } : {}),
        ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}),
        ...(values.model ?? at.model ? { model: values.model ?? at.model! } : {}),
        ...(values.budget ?? at.budget ? { budget: Number(values.budget ?? at.budget) } : {}),
        ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
        baseline: values.baseline!,
        ...(process.env.DS_SYNC_CLAUDE_ARGS ? { extraArgs: process.env.DS_SYNC_CLAUDE_ARGS.split(/\s+/).filter(Boolean) } : {}),
      });
      break;
    }
    case 'check': {
      // The validation and fix loop (docs/GETTING-STARTED.md, "Check & fix"): measure, fix what Figma's values can
      // restate, regenerate, measure again.
      const g = config.generate;
      if (!g) throw new Error('No "generate" section in the config.');
      const react = g.targets?.find((t) => t.target === 'react')?.outDir ?? ((g.target ?? 'react') === 'react' && !g.targets?.length ? g.outDir : undefined);
      if (!react && !values.dir) throw new Error('ds-sync check measures the generated React Storybook: the config has no "react" target.');
      const dir = resolve(config.baseDir, values.dir ?? react!);
      const decisionsPath = resolve(config.baseDir, g.decisions?.file ?? DECISIONS_FILE);
      const rounds = values.rounds ? Number(values.rounds) : 3;
      if (!Number.isInteger(rounds) || rounds < 1 || rounds > 10) throw new Error('--rounds must be a whole number from 1 to 10.');
      const only = values.only?.split(',').map((x) => x.trim()).filter(Boolean);
      const date = new Date().toISOString().slice(0, 10);
      const { client, ir, plan } = await prepareGenerate(config, p, values.refresh!, log);
      let url = values.url;
      let server: StorybookServer | undefined;
      const ctrl = new AbortController();
      try {
        // The AI arm spends money: only with --ai, a total budget, and Claude Code installed.
        let ai: AiOptions | undefined;
        if (values.ai) {
          if (!values.fix) throw new Error('--ai needs --fix: the AI proposes fixes, which the loop then measures.');
          const total = Number(values['budget-total']);
          if (!values['budget-total'] || !(total > 0)) throw new Error('--ai needs --budget-total <usd>: the most this run may spend on Claude.');
          const budget = values.budget ? Number(values.budget) : 0.3;
          if (!(budget > 0)) throw new Error('--budget must be a positive amount in USD (per call).');
          if (!(await claudeAvailable())) throw new Error('--ai needs Claude Code (the claude command): https://docs.claude.com/claude-code');
          const cssOf = (name: string) => { const f = join(dir, 'src', 'components', name, `${name}.module.css`); return exists(f) ? readFileSync(f, 'utf8') : undefined; };
          const extra = process.env.DS_SYNC_CLAUDE_ARGS?.split(' ').filter(Boolean);
          ai = { budget: Math.min(budget, total), total, dir: join(brainDir(config.baseDir), 'ai'), cwd: config.baseDir, cssOf, ...(values.model ? { model: values.model } : {}), ...(extra?.length ? { extraArgs: extra } : {}) };
        }
        const result = await checkLoop({ fix: values.fix!, rounds, ...(only?.length ? { only } : {}), ...(ai ? { ai } : {}) }, {
          date, log,
          generate: async (round) => {
            const res = await generateStorybook(config, g, ir, client, log, plan, { incremental: true });
            if (!res.check) throw new Error('Generate wrote no check manifest: only the generated React Storybook is checked.');
            // Storybook's file watcher takes a moment to see the changed CSS.
            if (round > 0 && url) await new Promise((ok) => setTimeout(ok, 1500));
            return res.check;
          },
          measure: async (manifest, some) => {
            // The Storybook this run started can stop between rounds (on a machine short of memory): start it again
            // rather than lose the rounds so far.
            if (server && !server.running) {
              log('Storybook stopped: starting it again');
              url = undefined;
            }
            if (!url) {
              if (!existsSync(join(dir, 'node_modules'))) throw new Error(`Install the Storybook's dependencies first: npm install in ${dir}`);
              server = new StorybookServer();
              url = await server.start(dir, join(config.baseDir, '.ds-sync', 'storybook.log'), log, ctrl.signal);
            }
            return runStyleCheck({ dir, url, manifest, ...(some?.length ? { only: some } : {}), date, log });
          },
          readDecisions: () => loadDecisions(decisionsPath) ?? emptyDecisions(),
          writeDecisions: (f) => writeJson(decisionsPath, f),
          brain: Brain.open(brainDir(config.baseDir)),
        });
        writeJson(join(checkDir(config.baseDir), 'style.json'), { ...result.run, by: (await cliProfile()).name, rounds: result.rounds, stopped: result.stopped, added: result.added.length, failed: result.failed, asked: result.asked, ...(result.ai ? { ai: result.ai } : {}) });
        if (result.ai) log(`AI: ${result.ai.calls.length} call${result.ai.calls.length === 1 ? '' : 's'}, $${result.ai.spent.toFixed(2)}: ${result.ai.kept} of ${result.ai.tried} fixes kept${result.ai.design.length ? `, ${result.ai.design.length} finding(s) judged the design's (for a person)` : ''}`);
        if (result.episodes.length) {
          const kept = result.episodes.filter((e) => e.outcome === 'kept').length;
          const by = (o: string) => result.episodes.filter((e) => e.outcome === o).length;
          log(`Brain: ${result.episodes.length} attempt${result.episodes.length === 1 ? '' : 's'}: ${kept} kept, ${by('no-change')} changed nothing, ${by('regression')} broke something (removed); ${result.asked} finding${result.asked === 1 ? '' : 's'} left to a person → .ds-sync/brain/ ("ds-sync brain status")`);
        }
        updateLedger(config.baseDir, result.run);
        const profile = await cliProfile();
        const a = writeAccuracy({ baseDir: config.baseDir, storybookDir: dir, dsSyncVersion: VERSION, date, shareLearning: profile.shareLearning, ...(() => { const d = loadDecisions(decisionsPath); return d ? { decisions: d } : {}; })() });
        log(`Check: stopped (${result.stopped}). ${result.added.length} style fix${result.added.length === 1 ? '' : 'es'} added${result.failed.length ? `, ${result.failed.length} removed again (they changed nothing, or broke more than they fixed)` : ''}.`);
        if (a) {
          for (const [id, d] of Object.entries(a.dimensions)) if (d.run) log(`Accuracy ${id}: ${d.matching}/${d.checked} matching, ${d.fixed} fixed, ${d.explained + d.accepted} explained, ${d.open} open`);
          log(`${a.accurate ? 'Accurate: every finding is fixed or explained' : `Not yet accurate: ${a.findings.filter((f) => f.status === 'open').length} open`} → ${join(dir, 'ACCURACY.md')}`);
          if (values.strict && !a.accurate) process.exitCode = 1;
        }
      } finally {
        ctrl.abort();
        server?.stop();
      }
      break;
    }
    case 'visual': {
      const g = config.generate;
      const react = g?.targets?.find((t) => t.target === 'react')?.outDir ?? (g && (g.target ?? 'react') === 'react' ? g.outDir : undefined);
      const dir = resolve(config.baseDir, values.dir ?? react ?? 'storybook');
      const { results } = await runVisual(figmaClient(), { dir, url: values.url ?? 'http://localhost:6006', outDir: join(p.out, 'visual'), ...(values.only ? { only: values.only.split(',').map((x) => x.trim()) } : {}), log });
      const counts: Record<'match' | 'check' | 'differs' | 'error', number> = { match: 0, check: 0, differs: 0, error: 0 };
      for (const r of results) counts[verdict(r)]++;
      log(`Visual: ${results.length} variants: ${counts.match} match, ${counts.check} to check, ${counts.differs + counts.error} differ`);
      break;
    }
    default:
      process.stderr.write(`Unknown command "${command}".\n\n${USAGE}`);
      process.exitCode = 2;
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`ds-sync: ${message}\n`);
  // In GitHub Actions, also emit an annotation so the reason shows on the run page and in the API.
  if (process.env.GITHUB_ACTIONS) process.stdout.write(`::error title=ds-sync::${message.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}\n`);
  process.exitCode = 1;
});
