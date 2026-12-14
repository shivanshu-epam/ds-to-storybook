/**
 * The package's version and changelog, one entry per sync that changed something (docs/PRODUCTION-READY.md phase 6).
 *
 * Each build compares what it is about to write with what the last build wrote (contract.json, the tokens) and, when the
 * API, the tokens or the Figma version changed, adds a release: the version bumped by semver, what changed, and whether
 * an app has to change its code. The history is kept in changelog.json next to package.json (the generator owns src/,
 * not the project's root), and written out as CHANGELOG.md (in the package) and the Changelog guide.
 */
import type { Contract, ContractComponent } from './agents.ts';

export interface Change {
  kind: 'added' | 'removed' | 'changed' | 'design' | 'tokens';
  text: string;
  /** An app that uses what changed has to change its code. */
  breaking?: boolean;
}

export interface Release {
  version: string;
  date: string;
  figmaVersion: string;
  changes: Change[];
}

export interface History {
  /** Newest first. */
  releases: Release[];
}

export const HISTORY_FILE = 'changelog.json';
export const FIRST_VERSION = '0.1.0';

const valuesOf = (type?: string) => new Set([...(type ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]!));
const list = (xs: string[]) => (xs.length <= 6 ? xs.join(', ') : `${xs.slice(0, 6).join(', ')} and ${xs.length - 6} more`);

/** What changed for an app between two builds: components, their props and values, and the tokens. */
export function changesBetween(prev: Contract, next: Contract, tokens: { before: string[]; after: string[] }): Change[] {
  const out: Change[] = [];
  const pub = (c: Contract) => new Map(c.components.filter((x) => !x.buildingBlock).map((x) => [x.name, x] as const));
  const a = pub(prev);
  const b = pub(next);
  const added = [...b.keys()].filter((n) => !a.has(n)).sort();
  const removed = [...a.keys()].filter((n) => !b.has(n)).sort();
  if (added.length) out.push({ kind: 'added', text: `New ${added.length === 1 ? 'component' : 'components'}: ${list(added)}.` });
  if (removed.length) out.push({ kind: 'removed', text: `Removed: ${list(removed)}. Apps that import ${removed.length === 1 ? 'it' : 'them'} have to change.`, breaking: true });
  for (const [name, now] of b) {
    const was = a.get(name);
    if (was) out.push(...propChanges(name, was, now));
  }
  const before = new Set(tokens.before);
  const after = new Set(tokens.after);
  const newTokens = tokens.after.filter((t) => !before.has(t));
  const goneTokens = tokens.before.filter((t) => !after.has(t));
  if (newTokens.length) out.push({ kind: 'tokens', text: `${newTokens.length} new ${newTokens.length === 1 ? 'token' : 'tokens'}: ${list(newTokens)}.` });
  if (goneTokens.length) out.push({ kind: 'tokens', text: `${goneTokens.length} ${goneTokens.length === 1 ? 'token' : 'tokens'} removed: ${list(goneTokens)}. CSS that uses ${goneTokens.length === 1 ? 'it' : 'them'} falls back to nothing.`, breaking: true });
  if (prev.designSystem.figma.version !== next.designSystem.figma.version && !out.length) {
    out.push({ kind: 'design', text: `Design updated (Figma version ${next.designSystem.figma.version}): styles changed, no component or property did.` });
  }
  return out;
}

function propChanges(name: string, was: ContractComponent, now: ContractComponent): Change[] {
  const out: Change[] = [];
  const before = new Map(was.props.map((p) => [p.name, p] as const));
  const after = new Map(now.props.map((p) => [p.name, p] as const));
  const added = [...after.keys()].filter((p) => !before.has(p));
  const removed = [...before.keys()].filter((p) => !after.has(p));
  if (added.length) out.push({ kind: 'changed', text: `${name}: new ${added.length === 1 ? 'property' : 'properties'} ${list(added)}.` });
  if (removed.length) out.push({ kind: 'changed', text: `${name}: ${list(removed)} removed.`, breaking: true });
  for (const [p, x] of after) {
    const y = before.get(p);
    // A type recorded now where none was before is not a change to the API.
    if (!y || !y.type || !x.type) continue;
    const gone = [...valuesOf(y.type)].filter((v) => !valuesOf(x.type).has(v));
    const fresh = [...valuesOf(x.type)].filter((v) => !valuesOf(y.type).has(v));
    if (gone.length) out.push({ kind: 'changed', text: `${name}: ${p} no longer takes ${list(gone.map((v) => `"${v}"`))}.`, breaking: true });
    if (fresh.length) out.push({ kind: 'changed', text: `${name}: ${p} also takes ${list(fresh.map((v) => `"${v}"`))}.` });
    if (y.default && x.default && y.default !== x.default) out.push({ kind: 'changed', text: `${name}: ${p} defaults to ${x.default} (was ${y.default}).` });
  }
  return out;
}

/** Semver: before 1.0 a breaking change bumps the minor and anything else the patch; from 1.0, major / minor / patch. */
export function nextVersion(version: string, changes: Change[]): string {
  const [maj = 0, min = 0, pat = 0] = version.split(/[.-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
  const breaking = changes.some((c) => c.breaking);
  const feature = changes.some((c) => c.kind === 'added' || (c.kind === 'changed' && /new propert|also takes/.test(c.text)) || (c.kind === 'tokens' && /new token/.test(c.text)));
  if (maj === 0) return breaking ? `0.${min + 1}.0` : `0.${min}.${pat + 1}`;
  if (breaking) return `${maj + 1}.0.0`;
  if (feature) return `${maj}.${min + 1}.0`;
  return `${maj}.${min}.${pat + 1}`;
}

/** This build's version and history: unchanged when nothing changed, else a new release on top. */
export function release(o: { contract: Contract; tokens: string[]; date: string; previous?: { contract?: Contract; tokens?: string[]; version?: string; history?: History } }): { version: string; history: History; released?: Release } {
  const history = o.previous?.history ?? { releases: [] };
  const current = history.releases[0]?.version ?? o.previous?.version ?? FIRST_VERSION;
  const figmaVersion = o.contract.designSystem.figma.version;
  const pub = o.contract.components.filter((c) => !c.buildingBlock).length;
  if (!o.previous?.contract || !history.releases.length) {
    // The first build this history knows: everything is new.
    const first: Release = { version: current, date: o.date, figmaVersion, changes: [{ kind: 'added', text: `First version: ${pub} ${pub === 1 ? 'component' : 'components'} and ${o.tokens.length} tokens, from Figma version ${figmaVersion}.` }] };
    return { version: current, history: { releases: [first, ...history.releases] }, released: first };
  }
  const changes = changesBetween(o.previous.contract, o.contract, { before: o.previous.tokens ?? [], after: o.tokens });
  if (!changes.length) return { version: current, history };
  const next: Release = { version: nextVersion(current, changes), date: o.date, figmaVersion, changes };
  return { version: next.version, history: { releases: [next, ...history.releases] }, released: next };
}

/** CSS variable names declared in a tokens.css. */
export const tokenNames = (css: string) => [...new Set([...css.matchAll(/^\s*(--[\w-]+)\s*:/gm)].map((m) => m[1]!))].sort();

/** CHANGELOG.md, for the package. */
export function changelogMarkdown(name: string, h: History): string {
  return [
    `# Changelog: ${name}`,
    '',
    'Written by ds-sync on each sync from Figma. Versions follow semver: before 1.0, a breaking change bumps the minor version.',
    '',
    ...h.releases.flatMap((r) => [
      `## ${r.version} (${r.date})`,
      '',
      `Figma version ${r.figmaVersion}.${r.changes.some((c) => c.breaking) ? ' **Breaking:** apps that use what is marked below have to change.' : ''}`,
      '',
      ...r.changes.map((c) => `- ${c.breaking ? '**Breaking:** ' : ''}${c.text}`),
      '',
    ]),
  ].join('\n');
}
