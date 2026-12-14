// The quality report: the accuracy gates of a generated Storybook, from the results already on disk, as QUALITY.md /
// quality.json next to it, and in the Storybook as Guides › Component status (one row per component, statusMdx).
//
//   Complete     every Figma property, value and designed variant is in Storybook, or reviewed as not needed
//   Works        every story renders, its interactions pass, and axe finds no violations, in every Figma mode
//   Looks right  every designed variant matches Figma's render, or its difference has a known cause
//   Sourced      every description and usage sentence comes from Figma, code or a person's accepted decision
//   Matches      every layer of every variant matches Figma (ds-sync check), or its difference is fixed or explained
//
// It reads, never recomputes: doc specs (generate), a Vitest JSON report (npm run test:report in the generated project), the visual
// check's summary (ds-sync visual), the docs gate's baseline, and the decisions file.
import { rebuilt, type AgentTestSummary } from '../agenttest/agenttest.ts';
import type { CheckResult } from '../docspec/check.ts';
import type { DocSpec } from '../docspec/types.ts';
import type { DecisionsFile } from '../decisions/decisions.ts';
import { RENDERER_CAUSES, type Cause } from '../visual/visual.ts';
import { DIMENSIONS, type Accuracy } from '../check/findings.ts';

export type GateStatus = 'pass' | 'fail' | 'not run';

export interface Gate {
  id: 'complete' | 'works' | 'looks' | 'sourced' | 'accurate';
  title: string;
  status: GateStatus;
  /** The headline number, e.g. "43/44 components". */
  value: string;
  details: string[];
  /** What is left, for a person. */
  open: string[];
  /** Everything left, by kind (the app words each kind for a designer): `open` lists the first few, these count all. */
  groups?: GateGroup[];
}

/** One kind of open item in a check, e.g. every story test axe fails for colour contrast. */
export interface GateGroup {
  /** What kind: a docs item (section:usage, description, variants, value, property), an axe rule (axe:<rule>) or
   * "error", a visual cause, or for layers <class>:<dimension>:<property>. */
  kind: string;
  /** How many open items of this kind (gaps, story tests, variants or layer values). */
  count: number;
  /** How many components have one. */
  componentCount: number;
  /** Their names, the first 60 alphabetically. */
  components: string[];
  /** One item, as an example ("Figma #ffffff, Storybook #525252"). */
  example?: string;
}

/** Groups open items by kind, most first. */
export function gateGroups<T>(items: T[], kind: (t: T) => string, component: (t: T) => string, example?: (t: T) => string | undefined): GateGroup[] {
  const by = new Map<string, { count: number; components: Set<string>; example?: string }>();
  for (const t of items) {
    const k = kind(t);
    const g = by.get(k) ?? { count: 0, components: new Set<string>(), example: example?.(t) };
    g.count++; g.components.add(component(t)); by.set(k, g);
  }
  return [...by].map(([k, g]) => ({ kind: k, count: g.count, componentCount: g.components.size, components: [...g.components].sort().slice(0, 60), ...(g.example ? { example: g.example } : {}) }))
    .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

/** A docs gap's kind, from its item (see docspec/build.ts). */
export const docGapKind = (item: string) => item.startsWith('section:') || item === 'description' || item === 'variants' ? item : item.includes('=') ? 'value' : 'property';

export interface QualityInput {
  name: string;
  figma: { fileKey: string; fileName?: string; version: string };
  specs: DocSpec[];
  docsCheck?: CheckResult;
  /** Vitest JSON report. */
  tests?: { testResults?: { name: string; assertionResults?: { status: string; title?: string; fullName?: string; failureMessages?: string[] }[] }[] };
  visual?: { version?: string; results?: { component: string; nodeId?: string; name: string; verdict: string; diff: number; cause?: string; detail?: string; error?: string; explained?: boolean }[] };
  decisions?: DecisionsFile;
  /** Component set names in this Storybook (decisions are counted for these only). */
  sets?: string[];
  /** The last agent build test (ds-sync agent-test): shown for information, not a gate, as it costs money to run. */
  agents?: AgentTestSummary;
  /** The accuracy account (ds-sync check, with the story tests and the visual check). */
  accuracy?: Accuracy;
}

/** One line per run of the last agent build test, or nothing. */
export function agentLines(a: AgentTestSummary | undefined): string[] {
  if (!a?.results.length) return [];
  const modes = [...new Set(a.results.map((r) => r.mode))];
  return modes.map((m) => {
    const rs = a.results.filter((r) => r.mode === m);
    return `${m === 'agent-ready' ? 'With this Storybook' : 'Baseline (source code only)'}: an agent (${a.model}) rebuilt ${rs.filter(rebuilt).length} of ${rs.length} Figma example screens correctly (builds, on-system, accessible, within 10% of Figma), ${a.date}, Figma version ${a.version}.`;
  });
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 1000) / 10}%` : '—');

export function qualityGates(x: QualityInput): Gate[] {
  const gates: Gate[] = [];
  const pub = x.specs.filter((s) => !s.buildingBlock);
  const sum = (f: (s: DocSpec) => number) => x.specs.reduce((n, s) => n + f(s), 0);

  // Complete: everything in code, and the docs page has what the docs gate asks for (a gap there is not complete).
  const docGaps = new Set((x.docsCheck?.added ?? []).map((a) => a.component));
  const complete = x.specs.filter((s) => s.coverage.complete && !docGaps.has(s.component)).length;
  const missingValues = sum((s) => s.coverage.values.missing);
  const variants = sum((s) => s.coverage.variants.total);
  const shownVariants = sum((s) => s.coverage.variants.rendered + (s.coverage.variants.interactive ?? 0) + (s.coverage.variants.notInCode ?? 0));
  gates.push({
    id: 'complete', title: 'Complete',
    status: x.docsCheck ? (x.docsCheck.added.length ? 'fail' : 'pass') : complete === x.specs.length ? 'pass' : 'fail',
    value: `${complete}/${x.specs.length} components`,
    details: [
      `Figma properties in Storybook: ${sum((s) => s.coverage.properties.covered)}/${sum((s) => s.coverage.properties.total)}`,
      `Property values shown or reachable: ${sum((s) => s.coverage.values.shown + s.coverage.values.control)}/${sum((s) => s.coverage.values.total)} (${missingValues} missing)`,
      `Designed variants rendered, shown by interaction or reviewed as not in code: ${shownVariants}/${variants}`,
      ...(x.docsCheck ? [`Documentation gate: ${x.docsCheck.added.length} new gap(s), ${x.docsCheck.known} accepted in the reviewed baseline`] : []),
    ],
    open: x.docsCheck ? x.docsCheck.added.slice(0, 20).map((a) => `${a.component}: ${a.message}`) : x.specs.filter((s) => !s.coverage.complete).slice(0, 20).map((s) => `${s.component}: ${s.gaps[0]?.message ?? 'incomplete'}`),
    groups: x.docsCheck
      ? gateGroups(x.docsCheck.added, (a) => docGapKind(a.item), (a) => a.component, (a) => a.message)
      : gateGroups(x.specs.filter((s) => !s.coverage.complete).flatMap((s) => s.gaps.map((g) => ({ ...g, component: s.component }))), (g) => docGapKind(g.item), (g) => g.component, (g) => g.message),
  });

  // Works.
  if (x.tests?.testResults) {
    const all = x.tests.testResults.flatMap((f) => (f.assertionResults ?? []).map((a) => ({ file: f.name, ...a })));
    const passed = all.filter((a) => a.status === 'passed').length;
    const failed = all.filter((a) => a.status === 'failed');
    const comp = (file: string) => /src\/components\/([^/]+)\//.exec(file)?.[1] ?? file;
    const why = (m: string | undefined) => {
      const t = (m ?? '').replace(/\x1b\[[0-9;]*m/g, '');
      const rule = /\(([a-z-]+)\)"/.exec(t)?.[1];
      return rule ? `axe: ${rule}` : t.split('\n').find((l) => /Error|expected/i.test(l))?.trim().slice(0, 140) ?? 'failed';
    };
    const rules = failed.map((f) => ({ component: comp(f.file), why: why(f.failureMessages?.[0]) }));
    gates.push({
      id: 'works', title: 'Works', status: failed.length ? 'fail' : 'pass', value: `${passed}/${passed + failed.length} story tests`,
      details: ['Every story renders and runs its interactions, and axe checks accessibility, once per Figma mode.'],
      open: [...new Map(failed.map((f) => [`${comp(f.file)} › ${f.title ?? f.fullName}: ${why(f.failureMessages?.[0])}`, 1])).keys()].slice(0, 20),
      groups: gateGroups(rules, (r) => r.why.startsWith('axe: ') ? `axe:${r.why.slice(5)}` : 'error', (r) => r.component, (r) => r.why.startsWith('axe: ') ? undefined : r.why),
    });
  } else gates.push({ id: 'works', title: 'Works', status: 'not run', value: 'not run', details: ['Run the story tests in the Storybook folder: npm run test:report (writes test-results.json)'], open: [] });

  // Looks right.
  const seen = x.visual?.version === x.figma.version ? x.visual.results ?? [] : [];
  // A variant this browser cannot compare (text in a platform font it lacks, like Apple's SF Pro) is neither a match nor
  // a difference: left out, as Layer match leaves out its layers (check/findings.ts, "unmeasured").
  const unmeasured = unmeasuredVariants(x);
  const vis = seen.filter((r) => !(r.nodeId && unmeasured.has(r.nodeId)) || r.verdict === 'match');
  const notHere = seen.length - vis.length;
  if (vis.length) {
    const matched = vis.filter((r) => r.verdict === 'match').length;
    // Decided here from each variant's cause (not a stored flag): matched, different only because the two renderers
    // differ, or a person looked and accepted it (its pixels finding is accepted in the accuracy account).
    const acceptedVariants = new Set((x.accuracy?.findings ?? []).filter((f) => f.dimension === 'visual' && f.status === 'accepted' && f.nodeId).map((f) => f.nodeId!));
    const ok = (r: (typeof vis)[number]) => !r.error && (r.verdict === 'match' || (r.cause !== undefined && RENDERER_CAUSES.has(r.cause as Cause)) || (!!r.nodeId && acceptedVariants.has(r.nodeId)));
    const explained = vis.filter(ok).length;
    const causes = new Map<string, number>();
    for (const r of vis) if (r.cause) causes.set(r.cause, (causes.get(r.cause) ?? 0) + 1);
    const open = vis.filter((r) => !ok(r));
    gates.push({
      id: 'looks', title: 'Looks right', status: open.length ? 'fail' : 'pass', value: `${explained}/${vis.length} variants matched, explained or accepted (${pct(explained, vis.length)})`,
      details: [
        `Match Figma's render within 2% of pixels and 1px of size: ${matched}/${vis.length} (${pct(matched, vis.length)})`,
        ...(notHere ? [`Not measured here: ${notHere} variant${notHere === 1 ? '' : 's'} with text in a font this computer does not have (${[...new Set(unmeasured.values())].join(', ')}); install it and check again to measure ${notHere === 1 ? 'it' : 'them'}`] : []),
        ...(causes.size ? [`Differences by cause: ${[...causes.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ')}`] : []),
        'The full comparison, with Figma and Storybook images side by side: .ds-sync/visual/report.html',
      ],
      open: open.sort((a, b) => b.diff - a.diff).slice(0, 25).map((r) => `${r.component} › ${r.name}: ${r.error ?? `${r.diff}% different, ${r.cause ?? 'cause not found'}${r.detail ? ` (${r.detail})` : ''}`}`),
      groups: gateGroups(open, (r) => r.error ? 'error' : r.cause ?? 'unknown', (r) => r.component, (r) => r.error ?? r.detail),
    });
  } else gates.push({ id: 'looks', title: 'Looks right', status: 'not run', value: x.visual?.results?.length ? 'out of date' : 'not run', details: [x.visual?.results?.length ? `The last visual check was for Figma version ${x.visual.version}; this Storybook is from ${x.figma.version}. Run ds-sync visual again.` : 'Run the visual check with Storybook running: ds-sync visual'], open: [] });

  // Sourced.
  const sets = new Set(x.sets ?? Object.keys(x.decisions?.sets ?? {}));
  const ds = Object.entries(x.decisions?.sets ?? {}).filter(([k]) => sets.has(k)).map(([, d]) => d);
  const usage = { accepted: ds.filter((d) => d.usage?.status === 'accepted').length, proposed: ds.filter((d) => d.usage?.status === 'proposed').length };
  const code = { accepted: ds.filter((d) => d.code?.status === 'accepted').length, proposed: ds.filter((d) => d.code?.status === 'proposed').length };
  const names = { accepted: ds.filter((d) => d.status === 'accepted' && Object.keys(d.props ?? {}).length).length, proposed: ds.filter((d) => d.status === 'proposed' && Object.keys(d.props ?? {}).length).length };
  // Described: the doc spec raises a "description" gap when neither Figma (description or docs frames) nor a decision gives one.
  const described = pub.filter((s) => !s.gaps.some((g) => g.item === 'description')).length;
  const proposed = usage.proposed + code.proposed + names.proposed;
  gates.push({
    id: 'sourced', title: 'Sourced', status: proposed ? 'fail' : 'pass',
    value: `${usage.accepted}/${pub.length} components with reviewed usage guidance`,
    details: [
      `Described from Figma (description or documentation frames) or an accepted decision: ${described}/${pub.length}`,
      `Usage guidance: ${usage.accepted} accepted, ${usage.proposed} drafted and waiting for review (every sentence cites its source)`,
      ...(names.accepted + names.proposed ? [`Names and descriptions: ${names.accepted} accepted, ${names.proposed} proposed`] : []),
      ...(code.accepted + code.proposed ? [`Figma-to-code maps: ${code.accepted} accepted, ${code.proposed} proposed`] : []),
    ],
    open: proposed ? [`${proposed} decision(s) proposed by AI and not yet reviewed: ds-sync decisions accept --only <set>, after reading them in ds-sync.decisions.json`] : [],
  });

  // Matches Figma, layer by layer: every finding of ds-sync check, the story tests and the visual check is fixed or explained.
  const acc = x.accuracy?.figma.version === x.figma.version ? x.accuracy : undefined;
  if (acc) {
    // Of every layer value measured (each layer rendered, its size and place, its styles, tokens and flexibility), how
    // many match Figma or are fixed, explained or accepted. Pixels, story tests and accessibility have checks of their
    // own (Visual match, Story tests), so they are not counted here.
    const layerDims = ['layout', 'style', 'tokens', 'flexible'] as const;
    const st = acc.dimensions.structure;
    const ran = layerDims.filter((d) => acc.dimensions[d].run);
    const ok = ran.reduce((n, d) => { const c = acc.dimensions[d]; return n + c.matching + c.fixed + c.explained + c.accepted; }, st.run ? st.checked - st.open : 0);
    const measured = ran.reduce((n, d) => n + acc.dimensions[d].checked, st.run ? st.checked : 0);
    const mine = new Set<string>(['structure', ...layerDims]);
    const open = acc.findings.filter((f) => f.status === 'open' && mine.has(f.dimension));
    const fixed = acc.findings.filter((f) => f.status === 'fixed').length;
    gates.push({
      id: 'accurate', title: 'Matches Figma', status: open.length ? 'fail' : 'pass',
      value: measured ? `${Math.min(ok, measured)}/${measured} layer values match (${pct(Math.min(ok, measured), measured)})` : 'no layers measured',
      details: [
        ...DIMENSIONS.filter(({ id }) => acc.dimensions[id].run).map(({ id, title, unit }) => { const d = acc.dimensions[id]; return `${title}: ${d.matching}/${d.checked} ${unit} match; ${d.fixed} fixed, ${d.explained + d.accepted} explained, ${d.open} open`; }),
        `Style fixes in force: ${acc.fixes.length} (${fixed} finding${fixed === 1 ? '' : 's'} fixed), in ds-sync.decisions.json. The full account: ACCURACY.md`,
      ],
      open: open.slice(0, 25).map((f) => `${f.component}${f.layer ? ` › ${f.layer}` : ''}${f.variant ? ` (${f.variant})` : ''}: ${f.property}, Figma ${f.expected ?? '—'}, Storybook ${f.actual ?? '—'}`),
      groups: gateGroups(open, (f) => `${f.class ?? 'generator'}:${f.dimension}:${f.property}`, (f) => f.component, (f) => `Figma ${f.expected ?? '—'}, Storybook ${f.actual ?? '—'}`),
    });
  } else gates.push({ id: 'accurate', title: 'Matches Figma', status: 'not run', value: 'not run', details: ['Measure every layer of every variant against Figma, and fix what Figma\'s own values can restate: ds-sync check --fix (Check & fix in the app).'], open: [] });
  return gates;
}

const ICON: Record<GateStatus, string> = { pass: '✓', fail: '✗', 'not run': '–' };

export function qualityMarkdown(x: QualityInput, gates: Gate[]): string {
  return [
    `# Quality report: ${x.name}`,
    '',
    `Figma file "${x.figma.fileName ?? x.figma.fileKey}", version ${x.figma.version}. Generated by ds-sync from the results on disk.`,
    '',
    '| Gate | Status | Result |',
    '| --- | --- | --- |',
    ...gates.map((g) => `| ${g.title} | ${ICON[g.status]} ${g.status} | ${g.value} |`),
    '',
    ...gates.flatMap((g) => [`## ${ICON[g.status]} ${g.title}`, '', ...g.details.map((d) => `- ${d}`), ...(g.open.length ? ['', 'Open:', '', ...g.open.map((o) => `- ${o}`)] : []), '']),
    ...(agentLines(x.agents).length ? ['## Agents (for information, not a gate)', '', ...agentLines(x.agents).map((l) => `- ${l}`), '- Details: `.ds-sync/agent-test/report.md` (run `ds-sync agent-test`; it costs money, so it runs only when asked).', ''] : []),
  ].join('\n');
}

/** One component's status, as the Component status guide shows it. */
export interface ComponentStatus {
  component: string;
  title: string;
  buildingBlock: boolean;
  /** Variants that look like Figma (match, or a difference explained), of those compared. */
  visual?: { match: number; total: number };
  /** Open differences (layers, pictures, behaviour, accessibility) from ds-sync check. */
  open: number;
  /** Story tests: failed of run. */
  tests?: { failed: number; total: number };
  status: 'Ready' | 'Differences open' | 'Tests failing' | 'Not checked';
}

const testComponent = (file: string) => /src\/components\/([^/]+)\//.exec(file)?.[1];

/** The variants whose picture is not measured here (their visual finding is "unmeasured"), with the font named. */
function unmeasuredVariants(x: QualityInput): Map<string, string> {
  const m = new Map<string, string>();
  for (const f of x.accuracy?.findings ?? []) {
    if (f.dimension !== 'visual' || f.status !== 'unmeasured' || !f.nodeId) continue;
    m.set(f.nodeId, /^Not measured here: (.+?) is /.exec(f.reason ?? '')?.[1] ?? 'a platform font');
  }
  return m;
}

/** Each component's status from the checks on disk: visual match, open differences and story tests. */
export function componentStatus(x: QualityInput): ComponentStatus[] {
  const visual = new Map<string, { match: number; total: number }>();
  const unmeasured = unmeasuredVariants(x);
  for (const r of x.visual?.results ?? []) {
    if (r.verdict !== 'match' && r.nodeId && unmeasured.has(r.nodeId)) continue;
    const v = visual.get(r.component) ?? { match: 0, total: 0 };
    v.total++;
    if (r.verdict === 'match' || r.explained) v.match++;
    visual.set(r.component, v);
  }
  const open = new Map<string, number>();
  for (const f of x.accuracy?.findings ?? []) if (f.status === 'open') open.set(f.component, (open.get(f.component) ?? 0) + 1);
  const tests = new Map<string, { failed: number; total: number }>();
  for (const f of x.tests?.testResults ?? []) {
    const c = testComponent(f.name);
    if (!c) continue;
    const t = tests.get(c) ?? { failed: 0, total: 0 };
    for (const a of f.assertionResults ?? []) { t.total++; if (a.status === 'failed') t.failed++; }
    tests.set(c, t);
  }
  return x.specs.map((sp) => {
    const v = visual.get(sp.component);
    const t = tests.get(sp.component);
    const n = open.get(sp.component) ?? 0;
    const checked = !!v || !!t || !!x.accuracy;
    const status: ComponentStatus['status'] = t?.failed ? 'Tests failing' : n || (v && v.match < v.total) ? 'Differences open' : checked ? 'Ready' : 'Not checked';
    return { component: sp.component, title: sp.title, buildingBlock: sp.buildingBlock, ...(v ? { visual: v } : {}), open: n, ...(t ? { tests: t } : {}), status };
  }).sort((a, b) => Number(a.buildingBlock) - Number(b.buildingBlock) || a.component.localeCompare(b.component));
}

/** The Storybook's Guides › Component status page: one row per component, and the checks behind it in one line each.
 * The full quality report lives in the app (Quality) and in QUALITY.md. Plain MDX: every text is a string in braces. */
export function statusMdx(x: QualityInput, gates: Gate[], rows: ComponentStatus[] = componentStatus(x)): string {
  const s = (t: string) => `{${JSON.stringify(t)}}`;
  const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const colour: Record<ComponentStatus['status'], string> = { Ready: '#1a7f37', 'Differences open': '#9a6700', 'Tests failing': '#cf222e', 'Not checked': '#6e7781' };
  const pctOf = (a: number, b: number) => `${b ? Math.floor((a / b) * 1000) / 10 : 0}%`;
  const ready = rows.filter((r) => !r.buildingBlock && r.status === 'Ready').length;
  const pub = rows.filter((r) => !r.buildingBlock).length;
  const row = (r: ComponentStatus) => `    <tr><td style={td}><a href=${s(`./?path=/docs/${slug(r.title)}--docs`)} target="_top">${s(r.component)}</a>${r.buildingBlock ? ` <span style={muted}>${s('(building block)')}</span>` : ''}</td><td style={{ ...td, color: '${colour[r.status]}', fontWeight: 600 }}>${s(r.status)}</td><td style={td}>${s(r.visual ? `${pctOf(r.visual.match, r.visual.total)} (${r.visual.match}/${r.visual.total})` : '—')}</td><td style={td}>${s(String(r.open))}</td><td style={td}>${s(r.tests ? `${r.tests.total - r.tests.failed}/${r.tests.total}` : '—')}</td></tr>`;
  return `{/* Generated by ds-sync quality from the results on disk. Do not edit by hand: run ds-sync quality again. */}
import { Meta } from '@storybook/addon-docs/blocks';

<Meta title="Guides/Component status" tags={['!manifest']} />

export const table = { borderCollapse: 'collapse', width: '100%', fontSize: 14, margin: '8px 0 24px' };
export const th = { textAlign: 'left', borderBottom: '2px solid #d0d7de', padding: '6px 10px', whiteSpace: 'nowrap' };
export const td = { borderBottom: '1px solid #d0d7de', padding: '6px 10px', verticalAlign: 'top' };
export const muted = { color: '#57606a' };

# Component status

<p>${s(`${ready} of ${pub} components are ready: they look like Figma in every variant (or each difference is explained), and their story tests pass in every mode. Figma file "${x.figma.fileName ?? x.figma.fileKey}", version ${x.figma.version}.`)}</p>

<ul>${gates.map((g) => `<li><strong>${s(g.title)}</strong>${s(`: ${g.status === 'pass' ? '✓' : g.status === 'fail' ? '✗' : '–'} ${g.value}`)}</li>`).join('')}</ul>

<table style={table}>
  <thead><tr>${['Component', 'Status', 'Looks like Figma', 'Open differences', 'Story tests'].map((h) => `<th style={th}>${s(h)}</th>`).join('')}</tr></thead>
  <tbody>
${rows.map(row).join('\n')}
  </tbody>
</table>

<p style={muted}>${s('Looks like Figma: variants whose picture matches Figma, or whose difference is explained. Open differences: layer values, pictures, behaviour or accessibility that do not match yet. The design-system team reviews each one in ds-sync (Quality), and each component\'s Design review page has the detail.')}</p>
`;
}

