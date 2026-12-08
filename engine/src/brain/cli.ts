/**
 * "ds-sync brain": what the brain has learned in this project, and the files it writes.
 *
 *   status   per kind of finding: the arms tried, how often each worked, the best one; promotion candidates
 *   share    .ds-sync/brain/share.json: the counts only, for the customer to send if they choose
 *   prior    build the prior the engine ships from projects' policy.json (--from <a,b>; ds-sync maintainers)
 *   reset    forget everything the project learned (--yes)
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { ARMS, type ArmId } from './arms.ts';
import { Brain, brainDir, loadPrior, PRIOR_FILE, readPolicy, writeShare } from './memory.ts';
import { mergePolicies, promotions, type ArmStats } from './policy.ts';
import { describeSignature } from './signature.ts';

export interface BrainSummary {
  /** Attempts remembered, and how they ended. */
  episodes: number;
  outcomes: Record<string, number>;
  /** Per arm, over every kind of finding. */
  arms: { arm: ArmId; title: string; tried: number; kept: number; rate: number }[];
  /** Per kind of finding: the best arm and how often it worked. */
  learned: { signature: string; what: string; best: ArmId; rate: number; tries: number; arms: Partial<Record<ArmId, ArmStats>> }[];
  promote: { signature: string; what: string; arm: ArmId; rate: number; n: number }[];
  design: { signature: string; what: string; accepted: number }[];
  prior: boolean;
  updated?: string;
}

export function brainSummary(baseDir: string): BrainSummary {
  const brain = Brain.open(brainDir(baseDir));
  const own = brain.policy.own;
  const history = brain.history();
  const outcomes: Record<string, number> = {};
  const perArm = new Map<ArmId, { tried: number; kept: number }>();
  for (const e of history) {
    outcomes[e.outcome] = (outcomes[e.outcome] ?? 0) + 1;
    const a = perArm.get(e.arm) ?? { tried: 0, kept: 0 };
    a.tried++;
    if (e.outcome === 'kept') a.kept++;
    perArm.set(e.arm, a);
  }
  const learned = brain.policy.signatures().flatMap((signature) => {
    const b = brain.policy.best(signature);
    if (!b) return [];
    const row = own.arms[signature] ?? {};
    const tries = Object.values(row).reduce((t, x) => t + (x?.n ?? 0), 0);
    return [{ signature, what: describeSignature(signature), best: b.arm, rate: Math.round(b.rate * 100) / 100, tries, arms: row }];
  }).sort((a, b) => b.tries - a.tries);
  return {
    episodes: history.length,
    outcomes,
    arms: ARMS.filter((a) => perArm.has(a.id)).map((a) => { const x = perArm.get(a.id)!; return { arm: a.id, title: a.title, ...x, rate: x.tried ? Math.round((x.kept / x.tried) * 100) / 100 : 0 }; }),
    learned,
    promote: promotions(own).map((p) => ({ ...p, what: describeSignature(p.signature) })),
    design: Object.entries(own.design ?? {}).map(([signature, accepted]) => ({ signature, what: describeSignature(signature), accepted })).sort((a, b) => b.accepted - a.accepted),
    prior: Boolean(loadPrior()),
    ...(own.updated ? { updated: own.updated } : {}),
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function runBrainCommand(o: { action: string; baseDir: string; from?: string; dir?: string; yes: boolean; version: string; log: (m: string) => void; out: (s: string) => void }): void {
  const dir = brainDir(o.baseDir);
  const date = new Date().toISOString().slice(0, 10);
  switch (o.action) {
    case 'status': {
      const s = brainSummary(o.baseDir);
      if (!s.episodes) { o.out(`The brain has no attempts yet in ${o.baseDir}: run "ds-sync check --fix".${s.prior ? ' It starts from the prior the engine ships.' : ''}\n`); return; }
      const lines = [`Brain: ${s.episodes} attempts (${Object.entries(s.outcomes).map(([k, n]) => `${n} ${k}`).join(', ')})${s.prior ? ', starting from the shipped prior' : ''}`, ''];
      lines.push('Strategies:');
      for (const a of s.arms) lines.push(`  ${a.arm.padEnd(10)} ${String(a.kept).padStart(4)} kept of ${String(a.tried).padEnd(4)} (${pct(a.rate)})  ${a.title}`);
      lines.push('', 'What it learned (kind of finding → the strategy that works best):');
      for (const l of s.learned.slice(0, 25)) lines.push(`  ${l.best.padEnd(10)} ${pct(l.rate).padStart(4)} of ${String(l.tries).padEnd(4)} ${l.what}`);
      if (s.learned.length > 25) lines.push(`  … and ${s.learned.length - 25} more (.ds-sync/brain/policy.json)`);
      lines.push('', s.promote.length ? 'Candidates to build into the generator (.ds-sync/brain/promote.md):' : 'No candidates for the generator yet (10 tries at 90% kept).');
      for (const p of s.promote) lines.push(`  ${p.arm.padEnd(10)} ${pct(p.rate)} of ${p.n}  ${p.what}`);
      if (s.design.length) { lines.push('', 'Accepted by people as design choices:'); for (const d of s.design.slice(0, 10)) lines.push(`  ${d.accepted}× ${d.what}`); }
      o.out(`${lines.join('\n')}\n`);
      return;
    }
    case 'share': {
      const own = readPolicy(join(dir, 'policy.json'));
      if (!own) throw new Error(`Nothing to share: no ${join(dir, 'policy.json')} yet (run "ds-sync check --fix").`);
      const file = writeShare(dir, own, o.version, date);
      o.log(`Wrote ${file}: counts per kind of finding, no names or values. Nothing was sent; send it to the ds-sync team if you choose.`);
      return;
    }
    case 'prior': {
      const from = (o.from ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!from.length) throw new Error('ds-sync brain prior --from <project,project,…|share.json,…>: the projects (or share files) to build the prior from.');
      const policies = from.map((f) => {
        const file = f.endsWith('.json') ? resolve(f) : join(brainDir(resolve(f)), 'policy.json');
        const p = readPolicy(file);
        if (!p) throw new Error(`No brain counts in ${file}.`);
        return p;
      });
      const prior = mergePolicies(policies);
      const out = o.dir ? resolve(o.dir) : PRIOR_FILE;
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, `${JSON.stringify({ ...prior, updated: date }, null, 2)}\n`);
      o.log(`Prior from ${policies.length} project(s): ${Object.keys(prior.arms).filter((k) => k.includes('|')).length} kinds of finding → ${out}`);
      return;
    }
    case 'reset': {
      if (!existsSync(dir)) { o.log('Nothing to reset.'); return; }
      if (!o.yes) throw new Error(`This forgets everything the brain learned in this project (${dir}). Run again with --yes.`);
      Brain.reset(dir);
      o.log(`Removed ${dir}.`);
      return;
    }
    default:
      throw new Error('ds-sync brain status | share | prior --from <projects> | reset --yes');
  }
}
