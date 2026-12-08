/**
 * The brain's policy: which arm to try for a kind of finding. A contextual bandit (one-step reinforcement learning):
 * the context is the finding's signature, the arms are the fix strategies, the reward is what the next measurement
 * shows. No model is trained: the policy is counts, which a person can read in .ds-sync/brain/policy.json.
 *
 *   counts   per (signature, arm): successes and failures. A fix kept with all its findings closed is 1 success; with
 *            half of them closed, half a success and half a failure. A fix that changed nothing is 1 failure, one that
 *            broke something else 2, one a person reverted 3.
 *   choice   UCB1 over the counts' Beta means: the arm most likely to work, plus a bonus for arms tried less (so a
 *            better arm is still found). Deterministic: ties go to the arm order in arms.ts.
 *   skipping an arm that failed at least 5 times (weighted) and worked under 15% of the time is not tried again for that
 *            kind of finding: its findings go to a person, with no wasted fix. The prior alone also rules an arm out
 *            when other projects tried it at least 20 times for that kind and it worked under 5% of the time, unless
 *            this project has seen it work.
 *   prior    the counts shipped with the engine (engine/brain/prior.json), at 0.3 of their weight, so a project's own
 *            results soon outweigh them. A signature never seen falls back on its coarse kind (coarseOf), at 0.2.
 */
import type { ArmId } from './arms.ts';
import { coarseOf } from './signature.ts';

export interface ArmStats {
  /** Successes (fractional). */
  s: number;
  /** Failures (weighted by how bad). */
  f: number;
  /** Tries. */
  n: number;
}

export interface PolicyData {
  version: 1;
  /** Per signature (and per coarse kind), per arm. */
  arms: Record<string, Partial<Record<ArmId, ArmStats>>>;
  /** Signatures a person accepted findings of, as a design choice: how many. */
  design?: Record<string, number>;
  /** Person actions already counted (fix ids reverted, finding ids accepted): each counts once. */
  seen?: { reverted?: string[]; accepted?: string[] };
  updated?: string;
}

export const emptyPolicy = (): PolicyData => ({ version: 1, arms: {} });

export const PRIOR_WEIGHT = 0.3;
export const COARSE_WEIGHT = 0.2;
const C = 0.5;
const SKIP_AFTER = 5;
const SKIP_BELOW = 0.15;
const PRIOR_SKIP_AFTER = 20;
const PRIOR_SKIP_BELOW = 0.05;

/** A reward: +1 (all closed) down to 0 (none), −1 changed nothing, −2 broke something, −3 a person reverted it. */
export const REWARD = { closed: 1, noChange: -1, regression: -2, reverted: -3 } as const;

export interface Choice {
  arm: ArmId | 'ask';
  /** UCB score per candidate arm. */
  scores: Partial<Record<ArmId, number>>;
  /** Arms left out because they keep failing for this kind of finding. */
  skipped: ArmId[];
}

const add = (a: ArmStats | undefined, b: ArmStats | undefined, w = 1): ArmStats => ({ s: (a?.s ?? 0) + w * (b?.s ?? 0), f: (a?.f ?? 0) + w * (b?.f ?? 0), n: (a?.n ?? 0) + w * (b?.n ?? 0) });

export class Policy {
  constructor(readonly own: PolicyData = emptyPolicy(), readonly prior?: PolicyData) {}

  /** The counts an arm is judged by for a signature: the project's own, the prior's, and the coarse kind's. */
  effective(signature: string, arm: ArmId): ArmStats {
    const coarse = coarseOf(signature);
    let x = add(undefined, this.own.arms[signature]?.[arm]);
    x = add(x, this.prior?.arms[signature]?.[arm], PRIOR_WEIGHT);
    if (coarse !== signature) {
      x = add(x, this.own.arms[coarse]?.[arm], COARSE_WEIGHT);
      x = add(x, this.prior?.arms[coarse]?.[arm], PRIOR_WEIGHT * COARSE_WEIGHT);
    }
    return x;
  }

  /** The Beta mean: how likely the arm is to work, from its counts (1 / 2 with none). */
  rate(signature: string, arm: ArmId): number {
    const x = this.effective(signature, arm);
    return (x.s + 1) / (x.s + x.f + 2);
  }

  /** The prior's own counts for a signature (or, never seen there, its coarse kind), at full weight. */
  private priorRaw(signature: string, arm: ArmId): ArmStats | undefined {
    return this.prior?.arms[signature]?.[arm] ?? this.prior?.arms[coarseOf(signature)]?.[arm];
  }

  /** Other projects tried this arm often for this kind and it almost never worked, and this project never saw it work. */
  ruledOutByPrior(signature: string, arm: ArmId): boolean {
    const p = this.priorRaw(signature, arm);
    if (!p || p.s + p.f < PRIOR_SKIP_AFTER || p.s / (p.s + p.f) >= PRIOR_SKIP_BELOW) return false;
    return !((this.own.arms[signature]?.[arm]?.s ?? 0) > 0);
  }

  choose(signature: string, candidates: ArmId[]): Choice {
    const scores: Partial<Record<ArmId, number>> = {};
    const skipped: ArmId[] = [];
    const stats = candidates.map((arm) => ({ arm, x: this.effective(signature, arm) }));
    const N = stats.reduce((t, { x }) => t + x.n, 0);
    let best: { arm: ArmId; score: number } | undefined;
    for (const { arm, x } of stats) {
      const mean = (x.s + 1) / (x.s + x.f + 2);
      if ((x.s + x.f >= SKIP_AFTER && x.s / (x.s + x.f) < SKIP_BELOW) || this.ruledOutByPrior(signature, arm)) { skipped.push(arm); continue; }
      const score = mean + C * Math.sqrt(Math.log(N + 1) / (x.n + 1));
      scores[arm] = Math.round(score * 1000) / 1000;
      if (!best || score > best.score + 1e-9) best = { arm, score };
    }
    return { arm: best?.arm ?? 'ask', scores, skipped };
  }

  /** Counts a reward for an arm on a signature (and on its coarse kind). */
  update(signature: string, arm: ArmId, reward: number): void {
    const r = Math.max(-3, Math.min(1, reward));
    for (const key of new Set([signature, coarseOf(signature)])) {
      const row = (this.own.arms[key] ??= {});
      const x = (row[arm] ??= { s: 0, f: 0, n: 0 });
      if (r >= 0) { x.s += r; x.f += 1 - r; } else x.f += -r;
      x.n += 1;
      x.s = Math.round(x.s * 1000) / 1000;
      x.f = Math.round(x.f * 1000) / 1000;
    }
  }

  markDesign(signature: string): void {
    const d = (this.own.design ??= {});
    d[signature] = (d[signature] ?? 0) + 1;
  }

  /** The arm that works best for a signature, from the project's own counts. */
  best(signature: string): { arm: ArmId; rate: number; n: number } | undefined {
    const row = this.own.arms[signature];
    if (!row) return undefined;
    let out: { arm: ArmId; rate: number; n: number } | undefined;
    for (const [arm, x] of Object.entries(row) as [ArmId, ArmStats][]) {
      const rate = x.s + x.f > 0 ? x.s / (x.s + x.f) : 0;
      if (!out || rate > out.rate || (rate === out.rate && x.n > out.n)) out = { arm, rate, n: x.n };
    }
    return out;
  }

  /** Full signatures the project has counts for. */
  signatures(): string[] {
    return Object.keys(this.own.arms).filter((k) => k.includes('|')).sort();
  }
}

/** Signatures whose best arm worked at least 90% of the time over at least 10 tries: candidates to build into the
 * generator, so the next release does it right without a fix. */
export function promotions(p: PolicyData, minTries = 10, minRate = 0.9): { signature: string; arm: ArmId; rate: number; n: number }[] {
  const policy = new Policy(p);
  return policy.signatures().flatMap((signature) => {
    const b = policy.best(signature);
    return b && b.n >= minTries && b.rate >= minRate ? [{ signature, ...b }] : [];
  }).sort((a, b) => b.n - a.n);
}

/** Several projects' counts summed (their own only, not their priors): the prior the engine ships. */
export function mergePolicies(policies: PolicyData[]): PolicyData {
  const out = emptyPolicy();
  for (const p of policies) {
    for (const [sig, row] of Object.entries(p.arms)) {
      for (const [arm, x] of Object.entries(row) as [ArmId, ArmStats][]) {
        const into = ((out.arms[sig] ??= {})[arm] ??= { s: 0, f: 0, n: 0 });
        into.s = Math.round((into.s + x.s) * 1000) / 1000;
        into.f = Math.round((into.f + x.f) * 1000) / 1000;
        into.n += x.n;
      }
    }
    for (const [sig, n] of Object.entries(p.design ?? {})) (out.design ??= {})[sig] = (out.design?.[sig] ?? 0) + n;
  }
  return out;
}
