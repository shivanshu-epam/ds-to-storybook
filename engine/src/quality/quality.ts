// The quality report: the accuracy gates of a generated Storybook, from the results already on disk, as one page
// at the top of the Storybook (Introduction/Quality report) and as QUALITY.md / quality.json next to it.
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
}

export interface QualityInput {
  name: string;
  figma: { fileKey: string; fileName?: string; version: string };
  specs: DocSpec[];
  docsCheck?: CheckResult;
  /** Vitest JSON report. */
  tests?: { testResults?: { name: string; assertionResults?: { status: string; title?: string; fullName?: string; failureMessages?: string[] }[] }[] };
  visual?: { version?: string; results?: { component: string; name: string; verdict: string; diff: number; cause?: string; detail?: string; error?: string; explained?: boolean }[] };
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

  // Complete.
  const complete = x.specs.filter((s) => s.coverage.complete).length;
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
    gates.push({
      id: 'works', title: 'Works', status: failed.length ? 'fail' : 'pass', value: `${passed}/${passed + failed.length} story tests`,
      details: ['Every story renders and runs its interactions, and axe checks accessibility, once per Figma mode.'],
      open: [...new Map(failed.map((f) => [`${comp(f.file)} › ${f.title ?? f.fullName}: ${why(f.failureMessages?.[0])}`, 1])).keys()].slice(0, 20),
    });
  } else gates.push({ id: 'works', title: 'Works', status: 'not run', value: 'not run', details: ['Run the story tests in the Storybook folder: npm run test:report (writes test-results.json)'], open: [] });

  // Looks right.
  const vis = x.visual?.version === x.figma.version ? x.visual.results ?? [] : [];
  if (vis.length) {
    const matched = vis.filter((r) => r.verdict === 'match').length;
    // Decided here from each variant's cause (not a stored flag): matched, or different only because the two renderers differ.
    const ok = (r: (typeof vis)[number]) => !r.error && (r.verdict === 'match' || (r.cause !== undefined && RENDERER_CAUSES.has(r.cause as Cause)));
    const explained = vis.filter(ok).length;
    const causes = new Map<string, number>();
    for (const r of vis) if (r.cause) causes.set(r.cause, (causes.get(r.cause) ?? 0) + 1);
    const open = vis.filter((r) => !ok(r));
    gates.push({
      id: 'looks', title: 'Looks right', status: open.length ? 'fail' : 'pass', value: `${explained}/${vis.length} variants matched or explained (${pct(explained, vis.length)})`,
      details: [
        `Match Figma's render within 2% of pixels and 1px of size: ${matched}/${vis.length} (${pct(matched, vis.length)})`,
        ...(causes.size ? [`Differences by cause: ${[...causes.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ')}`] : []),
        'The full comparison, with Figma and Storybook images side by side: .ds-sync/visual/report.html',
      ],
      open: open.sort((a, b) => b.diff - a.diff).slice(0, 25).map((r) => `${r.component} › ${r.name}: ${r.error ?? `${r.diff}% different, ${r.cause ?? 'cause not found'}${r.detail ? ` (${r.detail})` : ''}`}`),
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
    const open = acc.findings.filter((f) => f.status === 'open');
    const closed = acc.findings.length - open.length;
    const fixed = acc.findings.filter((f) => f.status === 'fixed').length;
    gates.push({
      id: 'accurate', title: 'Matches Figma', status: open.length ? 'fail' : 'pass',
      value: acc.findings.length ? `${closed}/${acc.findings.length} findings fixed or explained` : 'no differences found',
      details: [
        ...DIMENSIONS.filter(({ id }) => acc.dimensions[id].run).map(({ id, title, unit }) => { const d = acc.dimensions[id]; return `${title}: ${d.matching}/${d.checked} ${unit} match; ${d.fixed} fixed, ${d.explained + d.accepted} explained, ${d.open} open`; }),
        `Style fixes in force: ${acc.fixes.length} (${fixed} finding${fixed === 1 ? '' : 's'} fixed), in ds-sync.decisions.json. The full account: ACCURACY.md`,
      ],
      open: open.slice(0, 25).map((f) => `${f.component}${f.layer ? ` › ${f.layer}` : ''}${f.variant ? ` (${f.variant})` : ''}: ${f.property}, Figma ${f.expected ?? '—'}, Storybook ${f.actual ?? '—'}`),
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

/** The Storybook page: plain MDX (strings in braces, so no Figma or test text is parsed as markup). */
export function qualityMdx(x: QualityInput, gates: Gate[]): string {
  const s = (t: string) => `{${JSON.stringify(t)}}`;
  const color: Record<GateStatus, string> = { pass: '#1a7f37', fail: '#cf222e', 'not run': '#6e7781' };
  const card = (g: Gate) => `  <div style={{ border: '1px solid #d0d7de', borderRadius: 8, padding: '12px 16px', minWidth: 200, flex: '1 1 200px' }}>
    <div style={{ fontSize: 13, color: '#57606a' }}>${s(g.title)}</div>
    <div style={{ fontSize: 22, fontWeight: 600, color: '${color[g.status]}' }}>${s(`${ICON[g.status]} ${g.status}`)}</div>
    <div style={{ fontSize: 14 }}>${s(g.value)}</div>
  </div>`;
  return `{/* Generated by ds-sync quality from the results on disk. Do not edit by hand: run ds-sync quality again. */}
import { Meta } from '@storybook/addon-docs/blocks';

<Meta title="Introduction/Quality report" tags={['!manifest']} />

# Quality report

<p>${s(`${x.name}: Figma file "${x.figma.fileName ?? x.figma.fileKey}", version ${x.figma.version}. These gates decide whether this Storybook is an accurate copy of the Figma design system.`)}</p>

<div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '16px 0' }}>
${gates.map(card).join('\n')}
</div>

${gates.map((g) => `## ${g.title}

<ul>${g.details.map((d) => `<li>${s(d)}</li>`).join('')}</ul>
${g.open.length ? `\n<p><strong>Open</strong></p>\n\n<ul>${g.open.map((o) => `<li>${s(o)}</li>`).join('')}</ul>\n` : ''}`).join('\n')}
${agentLines(x.agents).length ? `\n## Agents (for information, not a gate)\n\n<ul>${agentLines(x.agents).map((l) => `<li>${s(l)}</li>`).join('')}</ul>\n` : ''}`;
}
