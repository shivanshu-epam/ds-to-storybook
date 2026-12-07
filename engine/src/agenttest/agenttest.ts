/**
 * Agent build test: can an AI coding agent build real screens with this design system?
 *
 * The design system's own example screens in Figma ("Example / Standard" frames) are the test set. For each one, Claude
 * runs headless in the generated React Storybook with the screen's Figma render and the agent-ready material
 * (AGENTS.md, contract.json, the Storybook MCP server), and writes one story that rebuilds the screen. Each result is
 * scored on its own, never averaged:
 * - builds: the project still typechecks with the story in it (an invented prop or value fails here);
 * - on-system: only the design system's components, no raw colours or inline styles;
 * - looks right: the rendered story against Figma's render, with the visual check's compare();
 * - accessible: axe on the rendered story.
 * --baseline runs the same screens without AGENTS.md, contract.json and the MCP server, to show what they add.
 *
 * It costs money (one capped Claude call per screen), so it runs only when someone asks, never in generate or CI.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';

import ts from 'typescript';

import { spawnClaude, type ClaudeRunner } from '../ai/interpret.ts';
import type { Discovery } from '../discover/discover.ts';
import { compare, type Cause, type VisualSource } from '../visual/visual.ts';

export interface Screen {
  /** Figma node id of the frame. */
  id: string;
  /** "Breadcrumb / Example / Standard". */
  name: string;
  /** PascalCase file name: "BreadcrumbExampleStandard". */
  slug: string;
}

export type Mode = 'agent-ready' | 'baseline';

export interface ScreenResult {
  screen: Screen;
  mode: Mode;
  costUsd: number;
  /** The agent wrote the story file. */
  written: boolean;
  /** Why the agent stopped without a story, or the run failed. */
  error?: string;
  /** Typecheck errors in the story (empty: it builds). */
  typeErrors: string[];
  /** Things that are not the design system: foreign imports, raw colours, inline styles, unknown components. */
  offSystem: string[];
  /** The design system's components the story uses. */
  components: string[];
  look?: { diff: number; verdict: 'match' | 'close' | 'differs'; cause?: Cause; detail?: string; figmaSize: [number, number]; codeSize: [number, number] };
  /** axe violations: rule id and how many nodes. */
  a11y?: { id: string; nodes: number }[];
}

export interface AgentTestSummary {
  fileKey: string;
  version: string;
  date: string;
  model: string;
  budgetUsd: number;
  results: ScreenResult[];
}

const EXAMPLE_NAME = /^examples?\b/i;
const pascal = (s: string) => s.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('');
const pageLabel = (page: string) => page.replace(/^[^A-Za-z0-9]+/, '').trim().replace(/^./, (c) => c.toUpperCase());

/**
 * The screens to rebuild: example frames named "Example ..." or "Examples ...", or the configured node ids or names.
 * "Responsive / Live viewport previews" sheets are not screens: they repeat one component at three widths.
 */
export function selectScreens(d: Pick<Discovery, 'frames'>, o: { screens?: string[]; only?: string[] } = {}): Screen[] {
  const picked = o.screens?.length
    ? d.frames.filter((f) => o.screens!.includes(f.id) || o.screens!.includes(f.name))
    : d.frames.filter((f) => f.kind === 'example' && EXAMPLE_NAME.test(f.name.trim()));
  const used = new Set<string>();
  const out: Screen[] = [];
  for (const f of picked) {
    const name = `${pageLabel(f.page)} / ${f.name.trim()}`;
    let slug = pascal(name) || 'Screen';
    for (let i = 2; used.has(slug); i++) slug = `${pascal(name)}${i}`;
    used.add(slug);
    out.push({ id: f.id, name, slug });
  }
  return o.only?.length ? out.filter((s) => o.only!.some((x) => [s.id, s.name, s.slug].includes(x) || s.name.toLowerCase().includes(x.toLowerCase()))) : out;
}

export const storyPath = (s: Screen) => `src/agent-test/${s.slug}.stories.tsx`;

/** What the agent is asked. The baseline asks the same, without pointing at the agent-ready material. */
export function agentPrompt(s: Screen, image: string, mode: Mode): string {
  return [
    `Build this screen with the design system in this folder: ${s.name}.`,
    `Figma's render of the screen is the PNG at ${image} (2x scale): read it first.`,
    mode === 'agent-ready'
      ? 'Read AGENTS.md first and follow it. Use contract.json and the Storybook MCP tools to find components, props and values.'
      : 'Find the components in src/components.',
    `Write exactly one file, ${storyPath(s)}: a Storybook CSF story file (React) whose default export has title "Agent test/${s.slug}" and one story export named Screen.`,
    'The story renders the whole screen inside one root element with the attribute data-agent-screen.',
    'Import components from "../components/<Name>/<Name>". Use only this design system: no other libraries, no raw colour values, no inline styles. Plain div wrappers for layout are fine.',
    'Do not change any other file. When the file is written, stop.',
  ].join('\n');
}

export interface AgentRunOptions {
  model: string;
  budget: number;
  maxTurns?: number;
  /** The running Storybook, for its MCP server (agent-ready runs). */
  url?: string;
  extraArgs?: string[];
}

/**
 * Headless Claude arguments: read anything, write only the one story file (an Edit rule covers every file-writing
 * tool), no MCP server but the Storybook's, no shell. In dontAsk mode anything else is refused.
 */
export function agentArgs(prompt: string, s: Screen, mode: Mode, o: AgentRunOptions): string[] {
  const allowed = ['Read', 'Glob', 'Grep', `Edit(${storyPath(s)})`];
  const mcp = mode === 'agent-ready' && o.url ? { mcpServers: { storybook: { type: 'http', url: `${o.url.replace(/\/$/, '')}/mcp` } } } : undefined;
  return [
    '-p', prompt,
    '--output-format', 'json',
    '--permission-mode', 'dontAsk',
    '--allowedTools', [...allowed, ...(mcp ? ['mcp__storybook'] : [])].join(' '),
    ...(mode === 'baseline' ? ['--disallowedTools', 'Read(AGENTS.md) Read(contract.json) Read(CLAUDE.md)'] : []),
    ...(mcp ? ['--mcp-config', JSON.stringify(mcp), '--strict-mcp-config'] : ['--strict-mcp-config']),
    '--max-turns', String(o.maxTurns ?? 30),
    '--model', o.model,
    '--max-budget-usd', String(o.budget),
    ...(o.extraArgs ?? []),
  ];
}

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

/**
 * What in the story is not the design system: imports from anywhere but its components (React and Storybook types are
 * fine), raw colours, inline styles, and components that are not in the contract. Returns those and the components used.
 */
export function offSystem(source: string, known: Set<string>): { offSystem: string[]; components: string[] } {
  const sf = ts.createSourceFile('story.tsx', source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const used = new Set<string>();
  const imported = new Map<string, string>();
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
      const from = n.moduleSpecifier.text;
      const ok = /^react(\/|$)|^@storybook\//.test(from) || /^\.\.\/components\/|^\.\.\/icons\//.test(from);
      if (!ok) out.push(`imports "${from}"`);
      const names = n.importClause?.namedBindings && ts.isNamedImports(n.importClause.namedBindings) ? n.importClause.namedBindings.elements.map((e) => e.name.text) : [];
      for (const x of names) imported.set(x, from);
    }
    if (ts.isJsxAttribute(n) && n.name.getText(sf) === 'style') out.push(`inline style at line ${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const tag = n.tagName.getText(sf);
      if (/^[A-Z]/.test(tag)) {
        const base = tag.split('.')[0]!;
        if (known.has(base)) used.add(base);
        else if (imported.get(base)?.startsWith('../components/')) out.push(`<${tag}> is not in contract.json`);
      }
    }
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && COLOUR.test(n.text) && !ts.isImportDeclaration(n.parent)) {
      out.push(`raw colour "${n.text.slice(0, 40)}" at line ${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return { offSystem: [...new Set(out)], components: [...used].sort() };
}

/** Errors tsc reports in the agent's story files, keyed by story path ("src/agent-test/X.stories.tsx"). */
export function tscErrors(output: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const line of output.split('\n')) {
    const m = /^(src\/agent-test\/[^(]+)\((\d+),\d+\): error (TS\d+: .*)$/.exec(line.trim());
    if (m) out.set(m[1]!, [...(out.get(m[1]!) ?? []), `line ${m[2]}: ${m[3]}`]);
  }
  return out;
}

const lookVerdict = (diff: number, sizeOk: boolean): 'match' | 'close' | 'differs' => (diff <= 2 && sizeOk ? 'match' : diff <= 10 ? 'close' : 'differs');

/** Rebuilt correctly: it builds, it is all design system, it is accessible, and it looks like Figma (close or a match). */
export const rebuilt = (r: ScreenResult) => r.written && !r.typeErrors.length && !r.offSystem.length && !r.a11y?.length && (r.look?.verdict === 'match' || r.look?.verdict === 'close');

export function agentTestMarkdown(s: AgentTestSummary): string {
  const modes = [...new Set(s.results.map((r) => r.mode))];
  const line = (m: Mode) => {
    const rs = s.results.filter((r) => r.mode === m);
    const cost = rs.reduce((n, r) => n + r.costUsd, 0);
    return `| ${m === 'agent-ready' ? 'With ds-sync (AGENTS.md, contract.json, MCP)' : 'Baseline (source code only)'} | ${rs.filter(rebuilt).length}/${rs.length} | ${rs.filter((r) => r.written && !r.typeErrors.length).length}/${rs.length} | ${rs.filter((r) => r.written && !r.offSystem.length).length}/${rs.length} | ${rs.filter((r) => r.look && r.look.verdict !== 'differs').length}/${rs.length} | ${rs.filter((r) => r.a11y && !r.a11y.length).length}/${rs.length} | $${cost.toFixed(2)} |`;
  };
  const cell = (r: ScreenResult) => (r.error && !r.written ? `✗ ${r.error}` : [
    r.typeErrors.length ? `✗ build: ${r.typeErrors[0]}` : '✓ builds',
    r.offSystem.length ? `✗ off-system: ${r.offSystem.slice(0, 3).join('; ')}` : '✓ on-system',
    r.look ? `${r.look.verdict === 'differs' ? '✗' : '✓'} ${r.look.diff}% different (${r.look.verdict}${r.look.cause ? `, ${r.look.cause}` : ''})` : '– not rendered',
    r.a11y ? (r.a11y.length ? `✗ a11y: ${r.a11y.map((a) => a.id).join(', ')}` : '✓ accessible') : '– a11y not run',
  ].join('<br>'));
  return [
    '# Agent build test',
    '',
    `Can an AI coding agent rebuild this design system's own Figma example screens with it? Figma file ${s.fileKey}, version ${s.version}; ${s.date}; model ${s.model}, at most $${s.budgetUsd.toFixed(2)} per screen.`,
    '',
    '"Rebuilt" means all four: it builds, it uses only the design system, it is accessible, and it is within 10% of Figma\'s render.',
    '',
    '| Run | Rebuilt | Builds | On-system | Looks right | Accessible | Cost |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...modes.map(line),
    '',
    '## Screens',
    '',
    `| Screen | ${modes.map((m) => (m === 'agent-ready' ? 'With ds-sync' : 'Baseline')).join(' | ')} |`,
    `| --- | ${modes.map(() => '---').join(' | ')} |`,
    ...[...new Map(s.results.map((r) => [r.screen.id, r.screen])).values()].map((sc) => `| ${sc.name} | ${modes.map((m) => { const r = s.results.find((x) => x.screen.id === sc.id && x.mode === m); return r ? cell(r) : '–'; }).join(' | ')} |`),
    '',
  ].join('\n');
}

export interface AgentTestOptions {
  /** Generated React Storybook folder. */
  dir: string;
  /** Running Storybook (for the MCP server and the renders). */
  url: string;
  outDir: string;
  discovery: Discovery;
  screens?: string[];
  only?: string[];
  model?: string;
  budget?: number;
  baseline?: boolean;
  concurrency?: number;
  dryRun?: boolean;
  extraArgs?: string[];
  log: (m: string) => void;
  source: VisualSource;
  runner?: ClaudeRunner;
  /** Injectable for tests: tsc output for the project. */
  typecheck?: (dir: string) => Promise<string>;
  /** Injectable for tests: renders each story and returns its screenshot and axe result. */
  render?: (stories: { screen: Screen; file: string }[], o: { dir: string; url: string }) => Promise<Map<string, { png: Buffer; size: [number, number]; a11y: { id: string; nodes: number }[] } | { error: string }>>;
}

const run = (cmd: string, args: string[], cwd: string) => new Promise<string>((done) => {
  const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d: Buffer) => (out += d.toString()));
  child.stderr.on('data', (d: Buffer) => (out += d.toString()));
  child.on('error', (e) => done(`${out}${e.message}`));
  child.on('close', () => done(out));
});

const projectTsc = (dir: string) => run(join(dir, 'node_modules', '.bin', 'tsc'), ['--noEmit', '-p', '.'], dir);

/** Renders each agent story in the running Storybook with the project's Playwright, on white, and runs axe on it. */
async function playwrightRender(stories: { screen: Screen; file: string }[], o: { dir: string; url: string }): Promise<Map<string, { png: Buffer; size: [number, number]; a11y: { id: string; nodes: number }[] } | { error: string }>> {
  const req = createRequire(join(o.dir, 'package.json'));
  const { chromium } = req('playwright') as { chromium: { launch: () => Promise<any> } };
  const axe = req.resolve('axe-core/axe.min.js');
  const base = o.url.replace(/\/$/, '');
  // Storybook indexes new story files on its own; wait until every agent story is in the index.
  let entries: Record<string, { id: string; importPath: string; type: string }> = {};
  for (let i = 0; i < 30; i++) {
    entries = ((await (await fetch(`${base}/index.json`)).json()) as { entries: typeof entries }).entries;
    if (stories.every((s) => Object.values(entries).some((e) => e.type === 'story' && e.importPath.endsWith(s.file.replace(/^src\//, '/src/'))))) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const out = new Map<string, { png: Buffer; size: [number, number]; a11y: { id: string; nodes: number }[] } | { error: string }>();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });
    for (const s of stories) {
      const entry = Object.values(entries).find((e) => e.type === 'story' && e.importPath.endsWith(s.file.replace(/^src\//, '/src/')));
      if (!entry) { out.set(s.screen.id, { error: 'Storybook did not index the story (it may not compile).' }); continue; }
      try {
        await page.goto(`${base}/iframe.html?id=${entry.id}&viewMode=story`, { waitUntil: 'networkidle' });
        await page.waitForSelector('[data-agent-screen]', { state: 'attached', timeout: 15000 });
        await page.evaluate('document.fonts.ready');
        await page.addStyleTag({ content: 'html, body, #storybook-root { background: #ffffff !important; } *, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }' });
        const el = page.locator('[data-agent-screen]').first();
        const box = (await el.boundingBox()) as { width: number; height: number } | null;
        if (!box) throw new Error('The screen has no box (hidden or empty).');
        const png = (await el.screenshot({ animations: 'disabled' })) as Buffer;
        await page.addScriptTag({ path: axe });
        const res = (await page.evaluate(`axe.run('[data-agent-screen]', { runOnly: ['wcag2a', 'wcag2aa'] }).then((r) => r.violations.map((v) => ({ id: v.id, nodes: v.nodes.length })))`)) as { id: string; nodes: number }[];
        out.set(s.screen.id, { png, size: [Math.round(box.width), Math.round(box.height)], a11y: res });
      } catch (err) {
        out.set(s.screen.id, { error: err instanceof Error ? err.message.split('\n')[0]! : String(err) });
      }
    }
  } finally {
    await browser.close();
  }
  return out;
}

export async function runAgentTest(o: AgentTestOptions): Promise<AgentTestSummary | undefined> {
  const screens = selectScreens(o.discovery, { ...(o.screens ? { screens: o.screens } : {}), ...(o.only ? { only: o.only } : {}) });
  const model = o.model ?? 'sonnet';
  const budget = o.budget ?? 0.5;
  const modes: Mode[] = o.baseline ? ['agent-ready', 'baseline'] : ['agent-ready'];
  if (!screens.length) throw new Error('No example screens found. Name Figma frames "Example / ..." or list node ids in agentTest.screens in ds-sync.config.json.');
  o.log(`Agent test: ${screens.length} screen(s) × ${modes.length} run(s), model ${model}, at most $${budget.toFixed(2)} each: at most $${(screens.length * modes.length * budget).toFixed(2)} in all`);
  for (const s of screens) o.log(`  ${s.name} (${s.id})`);
  if (o.dryRun) return undefined;

  const contract = JSON.parse(readFileSync(join(o.dir, 'contract.json'), 'utf8')) as { designSystem: { figma: { fileKey: string; version: string } }; components: { name: string }[] };
  const known = new Set(contract.components.map((c) => c.name));
  const { fileKey, version } = contract.designSystem.figma;

  // 1. Figma's renders of the screens, at 2x, from the version the Storybook was generated from.
  mkdirSync(o.outDir, { recursive: true });
  const urls = (await o.source.images(fileKey, screens.map((s) => s.id), 'png', version, 2)).images;
  const figma = new Map<string, Buffer>();
  for (const s of screens) {
    const url = urls[s.id];
    if (!url) { o.log(`Agent test: Figma did not render ${s.name}; skipped.`); continue; }
    const png = await o.source.fetchBinary(url);
    mkdirSync(join(o.outDir, s.slug), { recursive: true });
    writeFileSync(join(o.outDir, s.slug, 'figma.png'), png);
    figma.set(s.id, png);
  }

  const results: ScreenResult[] = [];
  const runner = o.runner ?? spawnClaude;
  for (const mode of modes) {
    const todo = screens.filter((s) => figma.has(s.id));
    const written: { screen: Screen; file: string }[] = [];
    const byScreen = new Map<string, ScreenResult>();
    try {
      // 2. The agents, a few at a time; each writes only its own story file.
      const queue = [...todo];
      const worker = async () => {
        for (let s = queue.shift(); s; s = queue.shift()) {
          const file = storyPath(s);
          rmSync(join(o.dir, file), { force: true });
          const res = await runner(agentArgs(agentPrompt(s, join(o.outDir, s.slug, 'figma.png'), mode), s, mode, { model, budget, url: o.url, ...(o.extraArgs ? { extraArgs: o.extraArgs } : {}) }), o.dir);
          let out: { total_cost_usd?: number; is_error?: boolean; result?: string; subtype?: string } | undefined;
          try { out = JSON.parse(res.stdout) as typeof out; } catch { /* reported below */ }
          const ok = existsSync(join(o.dir, file));
          const r: ScreenResult = { screen: s, mode, costUsd: out?.total_cost_usd ?? 0, written: ok, typeErrors: [], offSystem: [], components: [] };
          if (!ok) r.error = (out?.subtype && out.subtype !== 'success' ? out.subtype : out?.result ?? res.stderr ?? `exit ${res.code}`).split('\n')[0]!.slice(0, 200);
          else {
            const keep = join(o.outDir, s.slug, `${mode}.stories.tsx`);
            copyFileSync(join(o.dir, file), keep);
            Object.assign(r, offSystem(readFileSync(keep, 'utf8'), known));
            written.push({ screen: s, file });
          }
          byScreen.set(s.id, r);
          o.log(`Agent test (${mode}): ${s.name}: ${ok ? 'story written' : `no story (${r.error})`}, $${r.costUsd.toFixed(2)}`);
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, o.concurrency ?? 3) }, worker));

      // 3. Builds: one typecheck of the project with every agent story in it.
      if (written.length) {
        const errors = tscErrors(await (o.typecheck ?? projectTsc)(o.dir));
        for (const w of written) byScreen.get(w.screen.id)!.typeErrors = errors.get(w.file) ?? [];
        // 4. Looks right and accessible: render each story and compare with Figma.
        const renders = await (o.render ?? playwrightRender)(written, { dir: o.dir, url: o.url });
        for (const w of written) {
          const r = byScreen.get(w.screen.id)!;
          const shot = renders.get(w.screen.id);
          if (!shot) continue;
          if ('error' in shot) { r.error = shot.error; continue; }
          const fig = figma.get(w.screen.id)!;
          const c = compare(fig, shot.png);
          const figmaSize: [number, number] = [Math.round(c.figma.width / 2), Math.round(c.figma.height / 2)];
          const sizeOk = Math.abs(figmaSize[0] - shot.size[0]) <= 1 && Math.abs(figmaSize[1] - shot.size[1]) <= 1;
          writeFileSync(join(o.outDir, w.screen.slug, `${mode}-code.png`), shot.png);
          writeFileSync(join(o.outDir, w.screen.slug, `${mode}-diff.png`), c.diffPng);
          r.look = { diff: c.diff, verdict: lookVerdict(c.diff, sizeOk), ...(sizeOk ? { cause: c.cause.cause, ...(c.cause.detail ? { detail: c.cause.detail } : {}) } : { cause: 'size' as Cause, detail: `Figma ${figmaSize.join('×')}, code ${shot.size.join('×')}` }), figmaSize, codeSize: shot.size };
          r.a11y = shot.a11y;
        }
      }
    } finally {
      // The agents' stories are test output, not part of the generated Storybook: they are kept in outDir only.
      rmSync(join(o.dir, 'src', 'agent-test'), { recursive: true, force: true });
    }
    results.push(...todo.map((s) => byScreen.get(s.id)).filter((r): r is ScreenResult => Boolean(r)));
  }

  const summary: AgentTestSummary = { fileKey, version, date: new Date().toISOString().slice(0, 10), model, budgetUsd: budget, results };
  writeFileSync(join(o.outDir, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  writeFileSync(join(o.outDir, 'report.md'), agentTestMarkdown(summary));
  for (const m of modes) {
    const rs = results.filter((r) => r.mode === m);
    o.log(`Agent test (${m}): ${rs.filter(rebuilt).length}/${rs.length} screens rebuilt, $${rs.reduce((n, r) => n + r.costUsd, 0).toFixed(2)}`);
  }
  o.log(`Report → ${relative(process.cwd(), join(o.outDir, 'report.md'))}`);
  return summary;
}
