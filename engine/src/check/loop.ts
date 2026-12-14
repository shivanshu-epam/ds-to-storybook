/**
 * The validation and fix loop, run by the brain (src/brain/): sense, act, sense again, learn.
 *
 *   1. Sense: measure every layer of every variant (the style check).
 *   2. Choose: for each open finding the brain's policy picks a fix strategy (an arm) from what worked before for that
 *      kind of finding, here and in the prior the engine ships. Arms already tried on a finding are not tried again.
 *   3. Act: write the fixes to the decisions file and regenerate.
 *   4. Sense again, and reward each fix:
 *        kept         some of its findings closed, and it broke less than it fixed
 *        no change    none closed: removed again
 *        regression   it broke at least as much as it fixed (a value that matched before now differs, in its layer,
 *                     next to it or inside it): removed again
 *   5. Learn: the rewards go into the project's memory (.ds-sync/brain), so the next run, and the next project through
 *      the shipped prior, chooses better.
 *
 * Stops when nothing is left to fix, when no arm is left to try, after two rounds without progress, or after the round
 * limit. A fix a person reverted (status "rejected") is never made again, and counts against its arm. The brain also
 * remembers each finding exactly, while the engine and the Figma version are the ones it was tried with: an attempt that
 * changed nothing or broke something is not repeated on the same findings, and the arm that closed a finding before is
 * tried first. The policy generalises across kinds; this memory is exact.
 */
import { aiPass, type AiCall, type AiOptions } from '../brain/ai.ts';
import { armsFor, type ArmId } from '../brain/arms.ts';
import { Brain, layerIndex, learnFromPeople, type Episode } from '../brain/memory.ts';
import { REWARD } from '../brain/policy.ts';
import { signatureOf } from '../brain/signature.ts';
import type { DecisionsFile, StyleFix } from '../decisions/decisions.ts';
import { VERSION } from '../version.ts';
import { comparedKey } from './compare.ts';
import { deriveFixes, fixId, type ChooseArm } from './fixes.ts';
import { mergeRuns, styleFixReaches, type Finding, type StyleRun } from './findings.ts';
import type { CheckManifest } from './manifest.ts';

export interface LoopDeps {
  /** Regenerates the Storybook from the decisions file as it is now, and returns the check manifest. */
  generate(round: number): Promise<CheckManifest>;
  /** Measures these components (all when undefined). */
  measure(manifest: CheckManifest, only?: string[]): Promise<StyleRun>;
  readDecisions(): DecisionsFile;
  writeDecisions(file: DecisionsFile): void;
  log(m: string): void;
  /** YYYY-MM-DD, written on new fixes. */
  date: string;
  /** The project's brain (Brain.open(brainDir(project))). When absent, one in memory with no prior: it learns within the
   * run only. */
  brain?: Brain;
}

export interface RoundLog {
  round: number;
  open: number;
  fixable: number;
  added: number;
  removed: number;
  /** Fixes removed because they broke something, and differences that appeared with no fix to blame. */
  regressions?: number;
  /** Per arm: fixes tried and kept this round. */
  arms?: Partial<Record<ArmId, { tried: number; kept: number }>>;
}

export interface LoopResult {
  manifest: CheckManifest;
  run: StyleRun;
  rounds: RoundLog[];
  /** Fixes written by this run and kept. */
  added: StyleFix[];
  /** Fixes written by this run and removed again: none of their findings closed, or they broke more than they fixed. */
  failed: StyleFix[];
  /** The attempts this run, with their rewards (also in .ds-sync/brain/episodes.jsonl). */
  episodes: Episode[];
  /** Open findings the brain left to a person: no arm can act on them, or every arm keeps failing for their kind. */
  asked: number;
  stopped: string;
  /** The AI arm, when it ran: its calls, spend, and fixes tried and kept. */
  ai?: { calls: AiCall[]; spent: number; tried: number; kept: number; design: { finding: string; reason: string }[] };
}

const sameFix = (a: StyleFix, b: StyleFix) => a.layer === b.layer && a.property === b.property && (a.copy ?? 0) === (b.copy ?? 0) && (a.arm ?? 'restate') === (b.arm ?? 'restate') && JSON.stringify(a.when) === JSON.stringify(b.when) && a.findings.join() === b.findings.join();

/**
 * How likely a fix to one layer is to have changed a value of another, as a rank (0 most likely); undefined when it
 * cannot have. A position is moved by the siblings before it and by the layers around it (their padding); a size or a
 * style by the layer itself first. A regression is blamed on the likeliest fixes only.
 */
const parentPath = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
export function nearness(fixLayer: string, layer: string, property: string): number | undefined {
  const same = fixLayer === layer;
  const sibling = !same && fixLayer !== '' && parentPath(fixLayer) === parentPath(layer);
  const around = !same && (fixLayer === '' || layer.startsWith(`${fixLayer}/`));
  const inside = !same && fixLayer.startsWith(`${layer}/`);
  if (property === 'x' || property === 'y') return sibling ? 0 : around ? 1 : same ? 2 : inside ? 3 : undefined;
  return same ? 0 : sibling ? 1 : inside ? 2 : around ? (fixLayer === '' ? 4 : 3) : undefined;
}

export async function checkLoop(o: { fix: boolean; rounds: number; only?: string[]; ai?: AiOptions }, d: LoopDeps): Promise<LoopResult> {
  const brain = d.brain ?? Brain.open(undefined, null);
  const compared = new Map<string, Set<string>>();
  /** Takes the compared values out of a run (they are not written anywhere) and keeps them per component. */
  const sense = async (m: CheckManifest): Promise<StyleRun> => {
    const { compared: c, ...r } = await d.measure(m, o.only);
    for (const [comp, keys] of Object.entries(c ?? {})) compared.set(comp, new Set(keys));
    return r;
  };
  let manifest = await d.generate(0);
  let run = await sense(manifest);
  let layerOf = layerIndex(manifest);
  const tried = new Map<string, Set<ArmId>>();
  const added: StyleFix[] = [];
  const failed: StyleFix[] = [];
  const episodes: Episode[] = [];
  const startEpisodes = brain.episodes.length;

  // What failed before on these very findings, with this engine and this Figma version, is not tried again; what
  // closed them before is tried first.
  let remembered = 0;
  const won = new Map<string, ArmId>();
  const openIds = new Set(run.findings.filter((f) => f.status === 'open').map((f) => f.id));
  for (const e of brain.history()) {
    if (e.engine !== VERSION || e.figma !== manifest.version) continue;
    if (e.outcome === 'kept') { for (const id of e.ids ?? []) if (openIds.has(id)) won.set(id, e.arm); continue; }
    if (e.outcome !== 'no-change' && e.outcome !== 'regression') continue;
    for (const id of e.ids ?? []) {
      if (!openIds.has(id) || tried.get(id)?.has(e.arm)) continue;
      tried.set(id, new Set([...(tried.get(id) ?? []), e.arm]));
      remembered++;
    }
  }
  if (remembered) d.log(`Brain: ${remembered} attempt${remembered === 1 ? '' : 's'} that failed on the same finding${remembered === 1 ? '' : 's'} in an earlier run ${remembered === 1 ? 'is' : 'are'} not repeated (engine ${VERSION}, Figma ${manifest.version})`);

  const people = learnFromPeople(brain, d.readDecisions(), manifest, run.findings, d.date);
  if (people.reverted || people.accepted) d.log(`Brain: learned from people: ${people.reverted} fix${people.reverted === 1 ? '' : 'es'} reverted, ${people.accepted} finding${people.accepted === 1 ? '' : 's'} accepted`);

  const rejectedOf = (file: DecisionsFile) => new Set(Object.values(file.fixes ?? {}).flatMap((sf) => (sf.styles ?? []).filter((x) => x.status === 'rejected').flatMap((x) => x.findings)));
  const openOf = (r: StyleRun) => r.findings.filter((f) => f.status === 'open');
  /** The arms still to try on a finding. */
  const armsLeft = (f: Finding) => armsFor(f, layerOf(f)).filter((a) => !tried.get(f.id)?.has(a));
  /** What the policy would do for a finding now: an arm, or "ask" (a person). */
  const decide = (fs: Finding[]) => {
    const l = layerOf(fs[0]!);
    const signature = signatureOf(fs[0]!, l);
    const left = armsFor(fs[0]!, l).filter((a) => !fs.some((f) => tried.get(f.id)?.has(a)));
    // The arm that closed these very findings in an earlier run goes first.
    const before = won.get(fs[0]!.id);
    if (before && left.includes(before) && fs.every((f) => won.get(f.id) === before)) return { signature, left, choice: { arm: before, scores: {}, skipped: [] } as ReturnType<typeof brain.policy.choose> };
    return { signature, left, choice: brain.policy.choose(signature, left) };
  };
  let rejected = rejectedOf(d.readDecisions());
  const fixable = (r: StyleRun) => openOf(r).filter((f) => !rejected.has(f.id) && armsLeft(f).length && decide([f]).choice.arm !== 'ask');

  const rounds: RoundLog[] = [{ round: 0, open: openOf(run).length, fixable: fixable(run).length, added: 0, removed: 0 }];
  d.log(`Check: ${openOf(run).length} open, ${fixable(run).length} the brain can try to fix`);
  let stopped = o.fix ? `round limit (${o.rounds})` : 'measured only (no --fix)';
  let idle = 0;
  type Fresh = { set: string; component: string; fix: StyleFix };

  /** Writes the fixes, regenerates, measures, rewards each fix by what the measurement shows, and removes the losers. */
  const attempt = async (fresh: Fresh[], r: number, label: string) => {
    const file = d.readDecisions();
    const openBefore = new Set(openOf(run).map((f) => f.id));
    const before = openBefore.size;
    const comparedBefore = new Map([...compared].map(([k, v]) => [k, new Set(v)]));
    for (const x of fresh) ((file.fixes ??= {})[x.set] ??= {}).styles = [...(file.fixes[x.set]!.styles ?? []), x.fix];
    d.writeDecisions(file);
    const byArm = fresh.reduce<Partial<Record<ArmId, number>>>((t, x) => ({ ...t, [x.fix.arm ?? 'restate']: (t[x.fix.arm ?? 'restate'] ?? 0) + 1 }), {});
    d.log(`${label}: ${fresh.length} style fix${fresh.length === 1 ? '' : 'es'} in ${new Set(fresh.map((x) => x.component)).size} component(s) (${Object.entries(byArm).map(([a, n]) => `${n} ${a}`).join(', ')}); regenerating`);
    manifest = await d.generate(r);
    layerOf = layerIndex(manifest);
    // Everything is measured again: a fix to one component shows wherever it is nested too.
    run = mergeRuns(run, await sense(manifest));

    const openNow = new Set(openOf(run).map((f) => f.id));
    const appeared = openOf(run).filter((f) => !openBefore.has(f.id));
    // A difference on a value that matched before is a regression; one on a value not compared before was hidden
    // behind another difference (a child's position behind its parent's size) and is only now measured.
    const regressions = appeared.filter((f) => comparedBefore.get(f.component)?.has(comparedKey(f)));
    const blame = new Map<string, Set<Fresh>>();
    for (const f of regressions) {
      const near = fresh.map((x) => ({ x, d: x.component === f.component ? nearness(x.fix.layer, f.layer ?? '', f.property) : undefined })).filter((c): c is { x: Fresh; d: number } => c.d !== undefined);
      const min = Math.min(...near.map((c) => c.d));
      blame.set(f.id, new Set(near.filter((c) => c.d === min).map((c) => c.x)));
    }
    const judged = fresh.map((x) => {
      const closed = x.fix.findings.filter((id) => !openNow.has(id)).length;
      const broke = regressions.filter((f) => blame.get(f.id)?.has(x));
      const outcome: Episode['outcome'] = closed === 0 ? 'no-change' : broke.length >= closed ? 'regression' : 'kept';
      return { ...x, closed, broke, outcome };
    });
    const losers = judged.filter((x) => x.outcome !== 'kept');
    if (losers.length) {
      const f2 = d.readDecisions();
      for (const x of losers) {
        const list = f2.fixes?.[x.set]?.styles ?? [];
        const i = list.findIndex((y) => sameFix(y, x.fix));
        if (i >= 0) list.splice(i, 1);
        if (!list.length && f2.fixes?.[x.set]) { delete f2.fixes[x.set]!.styles; if (!Object.keys(f2.fixes[x.set]!).length) delete f2.fixes[x.set]; }
        failed.push(x.fix);
      }
      if (f2.fixes && !Object.keys(f2.fixes).length) delete f2.fixes;
      d.writeDecisions(f2);
      const dead = losers.filter((x) => x.outcome === 'no-change').length;
      const broke = losers.length - dead;
      d.log(`${label}: removed ${dead ? `${dead} fix${dead === 1 ? '' : 'es'} that changed nothing` : ''}${dead && broke ? ' and ' : ''}${broke ? `${broke} that broke more than ${broke === 1 ? 'it' : 'they'} fixed` : ''}; regenerating`);
      manifest = await d.generate(r);
      layerOf = layerIndex(manifest);
      run = mergeRuns(run, await sense(manifest));
    }
    for (const x of judged) {
      const reward = x.outcome === 'kept' ? x.closed / x.fix.findings.length : x.outcome === 'no-change' ? REWARD.noChange : REWARD.regression;
      const f0 = run.findings.find((f) => f.id === x.fix.findings[0]);
      const e: Episode = {
        date: d.date, round: r, component: x.component, set: x.set, layer: x.fix.layer, property: x.fix.property, ...(x.fix.copy ? { copy: x.fix.copy } : {}),
        signature: x.fix.signature ?? '', arm: x.fix.arm ?? 'restate', fix: fixId(x.set, x.fix), findings: x.fix.findings.length, closed: x.closed, regressed: x.broke.length,
        reward: Math.round(reward * 1000) / 1000, outcome: x.outcome, by: x.fix.by ?? 'brain', ...(f0?.expected ? { expected: f0.expected } : {}), ...(x.fix.was ? { actual: x.fix.was } : {}),
        ids: x.fix.findings, engine: VERSION, figma: manifest.version,
      };
      if (e.signature) brain.record(e);
      episodes.push(e);
    }
    const blamed = new Set(judged.flatMap((x) => x.broke.map((f) => f.id)));
    const unblamed = regressions.filter((f) => !blamed.has(f.id) && openOf(run).some((g) => g.id === f.id));
    if (unblamed.length) d.log(`${label}: ${unblamed.length} value${unblamed.length === 1 ? '' : 's'} that matched before now differ${unblamed.length === 1 ? 's' : ''} (${[...new Set(unblamed.map((f) => f.component))].slice(0, 5).join(', ')}): reported with the rest`);
    const kept = judged.filter((x) => x.outcome === 'kept');
    added.push(...kept.map((x) => x.fix));
    const arms: RoundLog['arms'] = {};
    for (const x of judged) { const a = (arms[x.fix.arm ?? 'restate'] ??= { tried: 0, kept: 0 }); a.tried++; if (x.outcome === 'kept') a.kept++; }
    const open = openOf(run).length;
    rounds.push({ round: r, open, fixable: fixable(run).length, added: kept.length, removed: losers.length, regressions: losers.filter((x) => x.outcome === 'regression').length + unblamed.length, arms });
    d.log(`${label}: ${open} open (was ${before}); kept ${kept.length} of ${judged.length} fixes; ${fixable(run).length} the brain can still try`);
    return { kept: kept.length, before, open };
  };

  let r = 1;
  for (; o.fix && r <= o.rounds; r++) {
    // Findings whose fix a person reverted are theirs to decide.
    rejected = rejectedOf(d.readDecisions());
    const choose: ChooseArm = (group) => {
      const { signature, choice } = decide(group);
      return choice.arm === 'ask' ? undefined : { arm: choice.arm, signature };
    };
    const fresh: Fresh[] = [];
    for (const comp of manifest.components) {
      if (o.only?.length && !o.only.includes(comp.name)) continue;
      const res = deriveFixes(comp, run.findings, rejected, d.date, choose, 'brain');
      // An arm chosen for a finding counts as tried on it, whether a fix could be written or not.
      for (const [id, arm] of res.chosen) tried.set(id, new Set([...(tried.get(id) ?? []), arm]));
      for (const fix of res.fixes) fresh.push({ set: comp.set, component: comp.name, fix });
    }
    if (!fresh.length) {
      const left = openOf(run).filter((f) => armsLeft(f).length);
      stopped = left.length ? 'no fix can restate what is left' : 'nothing left to fix';
      break;
    }
    const x = await attempt(fresh, r, `Round ${r}`);
    if (!fixable(run).length) { stopped = 'nothing left to fix'; r++; break; }
    idle = !x.kept && x.open >= x.before ? idle + 1 : 0;
    if (idle >= 2) { stopped = 'no progress in two rounds'; r++; break; }
  }

  // The AI arm, last: for what the deterministic arms left, within the budget. Its fixes are judged like the others.
  let ai: LoopResult['ai'];
  if (o.fix && o.ai) {
    const todo = manifest.components.filter((c) => !o.only?.length || o.only.includes(c.name)).map((comp) => ({
      comp, findings: openOf(run).filter((f) => f.component === comp.name && f.class === 'generator' && styleFixReaches(f) && !rejected.has(f.id) && !tried.get(f.id)?.has('ai') && (!armsLeft(f).length || decide([f]).choice.arm === 'ask') && layerOf(f)),
    })).filter((x) => x.findings.length);
    d.log(`AI: ${todo.reduce((t, x) => t + x.findings.length, 0)} finding(s) in ${todo.length} component(s) the other strategies could not close; up to $${o.ai.total.toFixed(2)}, $${o.ai.budget.toFixed(2)} a call`);
    const pass = await aiPass(todo, { ...o.ai, spent: 0, tried, layerOf, brain, date: d.date, log: d.log });
    ai = { calls: pass.calls, spent: Math.round(pass.spent * 10000) / 10000, kept: 0, tried: pass.fixes.length, design: pass.design.map((x) => ({ finding: x.finding.id, reason: x.reason })) };
    if (pass.fixes.length) {
      const before = added.length;
      await attempt(pass.fixes, r, 'AI');
      ai.kept = added.length - before;
    }
    // What the AI judged the design's goes to a person, with its reason.
    const why = new Map(pass.design.map((x) => [x.finding.id, x.reason]));
    run = { ...run, findings: run.findings.map((f) => (f.status === 'open' && why.has(f.id) ? { ...f, class: 'needs-decision' as const, reason: `The AI judged this the design's: ${why.get(f.id)}` } : f)) };
  }

  // What fixes were tried for and still differs: another rule or the markup decides it.
  const names = (id: string) => [...(tried.get(id) ?? [])].join(', ');
  run = { ...run, findings: run.findings.map((f) => (f.status === 'open' && f.class === 'generator' && tried.has(f.id) && !rejected.has(f.id) ? { ...f, fix: 'none' as const, reason: `Fixes restating Figma's values (${names(f.id)}) did not change it: another rule or the markup decides it. Reported to ds-sync.` } : f)) };
  const asked = openOf(run).filter((f) => !armsLeft(f).length || decide([f]).choice.arm === 'ask').length;
  if (brain.episodes.length > startEpisodes || people.reverted || people.accepted) brain.save(d.date);
  return { manifest, run, rounds, added, failed, episodes, asked, stopped, ...(ai ? { ai } : {}) };
}
