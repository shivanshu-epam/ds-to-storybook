/**
 * The brain's memory, in the project folder (.ds-sync/brain/):
 *
 *   episodes.jsonl  one line per attempt: which finding kind, which arm, in which component and layer, and what the
 *                   next measurement showed (kept, no change, regression; later: reverted or accepted by a person)
 *   policy.json     the counts the policy decides from (policy.ts), updated after every attempt
 *   promote.md      kinds of finding one arm fixes reliably: candidates to build into the generator
 *   share.json      written only by "ds-sync brain share": the counts, with no names or values, for the customer to
 *                   send if they choose. Nothing is sent by ds-sync.
 *
 * The prior the engine ships (engine/brain/prior.json) is built by "ds-sync brain prior" from projects' policy.json.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Finding } from '../check/findings.ts';
import type { CheckManifest, ExpectedLayer } from '../check/manifest.ts';
import type { DecisionsFile, StyleFix } from '../decisions/decisions.ts';
import { ARMS, isArm, type ArmId } from './arms.ts';
import { emptyPolicy, Policy, promotions, REWARD, type PolicyData } from './policy.ts';
import { describeSignature, signatureOf } from './signature.ts';

const ENGINE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PRIOR_FILE = join(ENGINE, 'brain', 'prior.json');

export const brainDir = (baseDir: string) => join(baseDir, '.ds-sync', 'brain');

export type Outcome = 'kept' | 'no-change' | 'regression' | 'reverted' | 'accepted';

export interface Episode {
  date: string;
  round: number;
  component: string;
  set: string;
  layer: string;
  property: string;
  copy?: number;
  signature: string;
  arm: ArmId;
  /** The fix (fixId), when one was written. */
  fix?: string;
  /** Findings the fix was for, how many closed, and how many other differences it caused. */
  findings: number;
  closed: number;
  regressed: number;
  reward: number;
  outcome: Outcome;
  by: string;
  /** What Figma has and what the Storybook had: examples for the AI (in-context learning). */
  expected?: string;
  actual?: string;
  /** The findings the fix was for (their ids), and the engine and Figma versions it was tried with: an attempt that
   * failed is not repeated on the same findings until one of the two changes. */
  ids?: string[];
  engine?: string;
  figma?: string;
}

export function readPolicy(file: string): PolicyData | undefined {
  if (!existsSync(file)) return undefined;
  try {
    const p = JSON.parse(readFileSync(file, 'utf8')) as PolicyData;
    return p && p.version === 1 && p.arms && typeof p.arms === 'object' ? p : undefined;
  } catch {
    return undefined;
  }
}

/** The prior shipped with the engine, if there is one. */
export const loadPrior = (file = PRIOR_FILE): PolicyData | undefined => readPolicy(file);

export class Brain {
  readonly policy: Policy;
  /** Attempts recorded by this run (saved with save()). */
  readonly episodes: Episode[] = [];

  private constructor(readonly dir: string | undefined, own: PolicyData, prior: PolicyData | undefined) {
    this.policy = new Policy(own, prior);
  }

  /** The project's brain (dir: .ds-sync/brain), or one in memory only (no dir: tests, a dry run). prior: the counts
   * the engine ships by default; null for none. */
  static open(dir?: string, prior: PolicyData | null = loadPrior() ?? null): Brain {
    const own = (dir && readPolicy(join(dir, 'policy.json'))) || emptyPolicy();
    return new Brain(dir, own, prior ?? undefined);
  }

  record(e: Episode): void {
    this.policy.update(e.signature, e.arm, e.reward);
    this.episodes.push(e);
  }

  save(date: string): void {
    if (!this.dir) return;
    mkdirSync(this.dir, { recursive: true });
    this.policy.own.updated = date;
    writeFileSync(join(this.dir, 'policy.json'), `${JSON.stringify(this.policy.own, null, 2)}\n`);
    if (this.episodes.length) appendFileSync(join(this.dir, 'episodes.jsonl'), this.episodes.map((e) => JSON.stringify(e)).join('\n') + '\n');
    this.episodes.length = 0;
    writeFileSync(join(this.dir, 'promote.md'), promoteMd(this.policy.own));
  }

  /** Every attempt the project remembers. */
  history(): Episode[] {
    if (!this.dir || !existsSync(join(this.dir, 'episodes.jsonl'))) return [...this.episodes];
    const lines = readFileSync(join(this.dir, 'episodes.jsonl'), 'utf8').split('\n').filter(Boolean);
    const out: Episode[] = [];
    for (const line of lines) { try { out.push(JSON.parse(line) as Episode); } catch { /* a torn line */ } }
    return [...out, ...this.episodes];
  }

  /** Past attempts on the same kind of finding, the most recent first: examples for the AI. */
  examples(signature: string, n = 5): Episode[] {
    return this.history().filter((e) => e.signature === signature).reverse().slice(0, n);
  }

  static reset(dir: string): void {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The Figma layer a finding is about, in the variant it was found in. */
export function layerIndex(manifest: CheckManifest): (f: Pick<Finding, 'component' | 'nodeId' | 'layer' | 'copy' | 'type'>) => ExpectedLayer | undefined {
  const byVariant = new Map<string, ExpectedLayer[]>();
  for (const c of manifest.components) for (const v of c.variants) byVariant.set(`${c.name}\u0000${v.nodeId}`, v.layers);
  return (f) => {
    const layers = byVariant.get(`${f.component}\u0000${f.nodeId ?? ''}`);
    if (!layers) return undefined;
    const same = layers.filter((l) => l.layer === (f.layer ?? '') && l.copy === (f.copy ?? 0));
    return same.find((l) => !f.type || l.type === f.type) ?? same[0];
  };
}

/** The kind of finding a fix was made for: recorded on the fix, or worked out from the manifest. */
export function fixSignature(fix: StyleFix, manifest: CheckManifest, set: string): string | undefined {
  if (fix.signature) return fix.signature;
  const comp = manifest.components.find((c) => c.set === set);
  const l = comp?.variants.flatMap((v) => v.layers).find((x) => x.layer === fix.layer && x.copy === (fix.copy ?? 0) && (!fix.type || x.type === fix.type));
  if (!l) return undefined;
  const property = fix.property === 'box-shadow' ? 'stroke' : fix.property;
  const dimension = property === 'width' || property === 'height' ? 'layout' : property === 'display' ? 'structure' : 'style';
  return signatureOf({ dimension, property, type: l.type, copy: fix.copy ?? 0 }, l);
}

/**
 * What people did since the last run, as rewards: a fix they reverted counts against its arm (−3), a finding they
 * accepted marks its kind as a design choice. Each action counts once.
 */
export function learnFromPeople(brain: Brain, file: DecisionsFile, manifest: CheckManifest, findings: Finding[], date: string): { reverted: number; accepted: number } {
  const own = brain.policy.own;
  const seen = (own.seen ??= {});
  const reverted = new Set(seen.reverted ?? []);
  const accepted = new Set(seen.accepted ?? []);
  const layerOf = layerIndex(manifest);
  let r = 0;
  let a = 0;
  for (const [set, sf] of Object.entries(file.fixes ?? {})) {
    for (const fix of sf.styles ?? []) {
      if (fix.status !== 'rejected') continue;
      const id = `${set}|${fix.layer}|${fix.copy ?? 0}|${fix.property}|${JSON.stringify(fix.when)}|${fix.arm ?? 'restate'}`;
      if (reverted.has(id)) continue;
      reverted.add(id);
      const signature = fixSignature(fix, manifest, set);
      if (!signature) continue;
      const arm = isArm(fix.arm) ? fix.arm : 'restate';
      brain.record({ date, round: 0, component: manifest.components.find((c) => c.set === set)?.name ?? set, set, layer: fix.layer, property: fix.property, ...(fix.copy ? { copy: fix.copy } : {}), signature, arm, findings: fix.findings.length, closed: 0, regressed: 0, reward: REWARD.reverted, outcome: 'reverted', by: fix.by ?? 'a person' });
      r++;
    }
    for (const acc of sf.accepted ?? []) {
      if (accepted.has(acc.finding)) continue;
      const f = findings.find((x) => x.id === acc.finding);
      if (!f) continue;
      accepted.add(acc.finding);
      brain.policy.markDesign(signatureOf(f, layerOf(f)));
      a++;
    }
  }
  seen.reverted = [...reverted];
  seen.accepted = [...accepted];
  return { reverted: r, accepted: a };
}

export function promoteMd(p: PolicyData): string {
  const list = promotions(p);
  const lines = [
    '# Candidates for the generator',
    '',
    'Kinds of finding one fix strategy closes reliably (at least 10 tries, at least 90% kept). Building the strategy into',
    'the generator removes the need for the fix: send this file to the ds-sync team if you choose. It holds no names or',
    'values.',
    '',
  ];
  if (!list.length) return [...lines, 'None yet.', ''].join('\n');
  lines.push('| Kind of finding | Strategy | Kept | Tries |', '| --- | --- | --- | --- |');
  for (const x of list) lines.push(`| ${describeSignature(x.signature)} (\`${x.signature}\`) | ${ARMS.find((a) => a.id === x.arm)?.title ?? x.arm} | ${Math.round(x.rate * 100)}% | ${x.n} |`);
  return `${lines.join('\n')}\n`;
}

/** The counts only, for a customer to send if they choose: signatures and numbers, no names, layers or values. */
export function shareData(p: PolicyData, version: string, date: string): object {
  return {
    note: 'What ds-sync\'s fix strategies did in this project, as counts per kind of finding. No component names, layers, values or files. Written by "ds-sync brain share"; sent only if you choose to.',
    dsSync: version,
    date,
    arms: p.arms,
    ...(p.design ? { design: p.design } : {}),
  };
}

export function writeShare(dir: string, p: PolicyData, version: string, date: string): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'share.json');
  writeFileSync(file, `${JSON.stringify(shareData(p, version, date), null, 2)}\n`);
  return file;
}
