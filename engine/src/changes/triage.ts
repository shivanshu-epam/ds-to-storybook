/**
 * How much a Figma update may do on its own. The scheduled workflow regenerates the Storybook when Figma changes; this
 * decides, from what changed and what the checks found, whether the pull request can merge without a person:
 *
 * - breaking: code that uses the components would break (a component, prop or value removed, or a prop renamed);
 * - review:   a person decides (anything not configured as safe, a failing check, accuracy that dropped, AI proposals);
 * - auto:     every change is of a kind the team listed as safe (sync.autoMerge.kinds), nothing is breaking, every
 *             check passes and accuracy did not drop.
 *
 * Nothing merges on its own until a team lists kinds: the default is an empty list. The pull request carries the
 * reasons either way, so it is the audit trail.
 */
import type { ChangeKind, ChangeSet } from './changes.ts';

export type Level = 'auto' | 'review' | 'breaking';

export interface ContractChange {
  kind: 'breaking' | 'additive';
  text: string;
}

interface ContractLike {
  components: { name: string; props: { name: string; type?: string; required?: boolean; figma?: string }[] }[];
}

interface QualityLike {
  gates: { id: string; status: string; value: string }[];
}

/** String literal values of a union type ("'sm' | 'md'"), or undefined when the type is not such a union. */
const literals = (type: string | undefined) => {
  if (!type) return undefined;
  const parts = type.split('|').map((x) => x.trim());
  return parts.every((x) => /^'[^']*'$/.test(x)) ? parts.map((x) => x.slice(1, -1)) : undefined;
};

/** What a consumer of the generated components would notice between two contracts. */
export function contractDiff(before: ContractLike | undefined, after: ContractLike): ContractChange[] {
  if (!before) return [];
  const out: ContractChange[] = [];
  const prev = new Map(before.components.map((c) => [c.name, c]));
  const next = new Map(after.components.map((c) => [c.name, c]));
  for (const [name] of prev) if (!next.has(name)) out.push({ kind: 'breaking', text: `Component ${name} removed.` });
  for (const [name, c] of next) {
    const p = prev.get(name);
    if (!p) { out.push({ kind: 'additive', text: `Component ${name} added.` }); continue; }
    const was = new Map(p.props.map((x) => [x.name, x]));
    const now = new Map(c.props.map((x) => [x.name, x]));
    for (const [prop, x] of was) {
      if (now.has(prop)) continue;
      // The same Figma property under a new code name is a rename.
      const renamed = x.figma ? c.props.find((y) => y.figma === x.figma && !was.has(y.name)) : undefined;
      out.push({ kind: 'breaking', text: renamed ? `${name}: prop \`${prop}\` renamed to \`${renamed.name}\`.` : `${name}: prop \`${prop}\` removed.` });
    }
    for (const [prop, y] of now) {
      const x = was.get(prop);
      if (!x) {
        if (p.props.some((z) => z.figma && z.figma === y.figma && !now.has(z.name))) continue; // reported as a rename
        out.push(y.required ? { kind: 'breaking', text: `${name}: new required prop \`${prop}\`.` } : { kind: 'additive', text: `${name}: new prop \`${prop}\`.` });
        continue;
      }
      if (y.required && !x.required) out.push({ kind: 'breaking', text: `${name}: prop \`${prop}\` is now required.` });
      if ((x.type ?? '') === (y.type ?? '')) continue;
      const a = literals(x.type);
      const b = literals(y.type);
      if (a && b) {
        const gone = a.filter((v) => !b.includes(v));
        const added = b.filter((v) => !a.includes(v));
        if (gone.length) out.push({ kind: 'breaking', text: `${name}: \`${prop}\` no longer takes ${gone.map((v) => `'${v}'`).join(', ')}.` });
        if (added.length) out.push({ kind: 'additive', text: `${name}: \`${prop}\` also takes ${added.map((v) => `'${v}'`).join(', ')}.` });
      } else out.push({ kind: 'breaking', text: `${name}: \`${prop}\` changed type from \`${x.type ?? 'unknown'}\` to \`${y.type ?? 'unknown'}\`.` });
    }
  }
  return out;
}

/** "791/828 variants ..." -> [791, 828]. */
const ratio = (q: QualityLike | undefined, id: string): [number, number] | undefined => {
  const m = /^(\d+)\/(\d+)/.exec(q?.gates.find((g) => g.id === id)?.value ?? '');
  return m ? [Number(m[1]), Number(m[2])] : undefined;
};

export interface TriageInput {
  changes?: ChangeSet;
  contract: { before?: ContractLike; after: ContractLike };
  quality: { before?: QualityLike; after?: QualityLike };
  /** The workflow's checks (typecheck, story tests, visual check). */
  checks?: 'success' | 'failure';
  /** Change kinds the team lets merge on their own (sync.autoMerge.kinds). */
  autoKinds: ChangeKind[];
  /** Components with AI proposals waiting for a person. */
  proposals: string[];
}

export interface Triage {
  level: Level;
  /** Why, in words for the pull request. */
  reasons: string[];
  contract: ContractChange[];
  labels: string[];
}

export function triage(x: TriageInput): Triage {
  const contract = contractDiff(x.contract.before, x.contract.after);
  const breaking = contract.filter((c) => c.kind === 'breaking');
  const kinds = [...new Set((x.changes?.components ?? []).flatMap((c) => c.kinds))];
  const blockers: string[] = [];
  if (breaking.length) blockers.push(`It breaks code that uses the components: ${breaking.length} breaking change${breaking.length > 1 ? 's' : ''} (listed below).`);
  if (!x.autoKinds.length) blockers.push('Nothing merges on its own in this repository (sync.autoMerge.kinds in ds-sync.config.json is empty).');
  else {
    const other = kinds.filter((k) => !x.autoKinds.includes(k));
    if (other.length) blockers.push(`It has changes of a kind that needs a person: ${other.join(', ')} (allowed on their own: ${x.autoKinds.join(', ')}).`);
    if (!kinds.length) blockers.push('ds-sync could not say what changed in Figma (no change summary).');
  }
  if (x.checks !== 'success') blockers.push(x.checks === 'failure' ? 'A check failed (typecheck, story tests or the visual check).' : 'The checks did not run.');
  const works = x.quality.after?.gates.find((g) => g.id === 'works');
  if (works && works.status !== 'pass') blockers.push(`Works: ${works.value}.`);
  const [la, lb] = [ratio(x.quality.before, 'looks'), ratio(x.quality.after, 'looks')];
  if (!lb) blockers.push('There is no visual check result to compare.');
  else if (la && lb[0] / lb[1] < la[0] / la[1]) blockers.push(`Looks right dropped: ${la[0]}/${la[1]} → ${lb[0]}/${lb[1]}.`);
  if (x.proposals.length) blockers.push(`AI proposed names or descriptions for ${x.proposals.join(', ')}: a person accepts them (ds-sync decisions accept).`);
  const level: Level = breaking.length ? 'breaking' : blockers.length ? 'review' : 'auto';
  const reasons = level === 'auto'
    ? [`Every change is of a kind this repository lets merge on its own (${kinds.join(', ')}), nothing breaks code that uses the components, every check passed and Looks right did not drop${la && lb ? ` (${la[0]}/${la[1]} → ${lb[0]}/${lb[1]})` : ''}.`]
    : blockers;
  const labels = [level === 'auto' ? 'ds-sync:auto' : 'ds-sync:needs-review', ...(level === 'breaking' ? ['breaking-change'] : [])];
  return { level, reasons, contract, labels };
}

export function triageMarkdown(t: Triage): string {
  const title = { auto: '## Merged on its own', review: '## Needs a person', breaking: '## Needs a person: breaking change' }[t.level];
  return [
    title,
    '',
    ...t.reasons.map((r) => `- ${r}`),
    ...(t.contract.length ? ['', '<details><summary>Changes to the components\' API (contract.json)</summary>', '', ...t.contract.map((c) => `- ${c.kind === 'breaking' ? '**Breaking:** ' : ''}${c.text}`), '', '</details>'] : []),
    '',
  ].join('\n');
}
