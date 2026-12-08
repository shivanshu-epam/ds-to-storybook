/**
 * The accuracy account on disk: from the check manifest, the last style check, the decisions file (fixes and accepted
 * findings), the story tests and the visual check, written as
 *   .ds-sync/check/findings.json       every finding, for the app
 *   .ds-sync/check/engine-report.json  what to send the ds-sync team, if the customer chooses to
 *   <storybook>/ACCURACY.md            the account, next to QUALITY.md
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { brainDir, readPolicy } from '../brain/memory.ts';
import { promotions } from '../brain/policy.ts';
import type { DecisionsFile } from '../decisions/decisions.ts';
import { writeJson, writeText } from '../util/core.ts';
import { accuracy, accuracyMarkdown, engineReport, type Accuracy, type Finding, type StyleRun, type TestReport, type VisualSummary } from './findings.ts';
import type { CheckManifest } from './manifest.ts';

const read = <T,>(file: string): T | undefined => {
  try { return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined; } catch { return undefined; }
};

export const checkDir = (baseDir: string) => join(baseDir, '.ds-sync', 'check');

/** Findings seen in earlier runs, by id: a fixed finding is described from what it was. */
export function updateLedger(baseDir: string, run: StyleRun): void {
  const file = join(checkDir(baseDir), 'ledger.json');
  const ledger = read<Record<string, Finding>>(file) ?? {};
  for (const f of run.findings) ledger[f.id] = f;
  writeJson(file, ledger);
}

export function writeAccuracy(o: { baseDir: string; storybookDir: string; dsSyncVersion: string; date: string; decisions?: DecisionsFile; shareLearning?: boolean }): Accuracy | undefined {
  const dir = checkDir(o.baseDir);
  const manifest = read<CheckManifest>(join(dir, 'manifest.json'));
  if (!manifest) return undefined;
  const style = read<StyleRun>(join(dir, 'style.json'));
  const fresh = style && style.version === manifest.version ? style : undefined;
  const a = accuracy({
    manifest, date: o.date,
    ...(fresh ? { style: fresh } : {}),
    ...(o.decisions ? { decisions: o.decisions } : {}),
    ledger: read<Record<string, Finding>>(join(dir, 'ledger.json')) ?? {},
    ...(() => { const t = read<TestReport>(join(o.storybookDir, 'test-results.json')); return t ? { tests: t } : {}; })(),
    ...(() => { const v = read<VisualSummary>(join(o.baseDir, '.ds-sync', 'visual', 'summary.json')); return v ? { visual: v } : {}; })(),
  });
  writeJson(join(dir, 'findings.json'), a);
  // What the brain learned goes in too: the generator candidates always (kinds of finding, no names), the counts only
  // with the profile's "Share learning" on.
  const policy = readPolicy(join(brainDir(o.baseDir), 'policy.json'));
  const brain = policy ? { promote: promotions(policy), ...(o.shareLearning ? { arms: policy.arms, ...(policy.design ? { design: policy.design } : {}) } : {}) } : undefined;
  writeJson(join(dir, 'engine-report.json'), engineReport(a, o.dsSyncVersion, brain));
  writeText(join(o.storybookDir, 'ACCURACY.md'), accuracyMarkdown(a));
  return a;
}

/** The last account, when it is for this Figma version. */
export function readAccuracy(baseDir: string, version?: string): Accuracy | undefined {
  const a = read<Accuracy>(join(checkDir(baseDir), 'findings.json'));
  return a && (!version || a.figma.version === version) ? a : undefined;
}
