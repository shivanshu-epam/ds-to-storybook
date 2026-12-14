// Hand edits (phase 5 of docs/PRODUCTION-READY.md): a developer's change to a generated file survives the next sync.
// - Each build records what it wrote under the generated folders: a hash of each file (.ds-sync/written.json in the
//   target) and a copy of it (.ds-sync/base/), the base of the next merge.
// - The next build compares each file with what it wrote last time. A file that differs was edited by hand:
//   - the build would write the same as last time: the edit stays as it is;
//   - the build writes something new (the design changed): the two are merged, as git merges (git merge-file);
//   - both changed the same lines: the developer's file stays, and the build's version waits in .ds-sync/incoming/
//     until they merge it by hand.
// - A file a person added under the generated folders is never deleted; nor is an edited file the build no longer
//   makes (its component left the design).
// - What it kept is listed in .ds-sync/hand-edits.json (the app reads it) and in GENERATION-REPORT.md, each edit
//   read by its structure where it can be: "Button › .label: letter-spacing 0 → 0.16px".
// Without a record (a target built by an older ds-sync), the build writes as before and starts recording.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { GeneratedFile } from './templates/common.ts';

export const WRITTEN_FILE = '.ds-sync/written.json';
export const HAND_EDITS_FILE = '.ds-sync/hand-edits.json';
const BASE_DIR = '.ds-sync/base';
export const INCOMING_DIR = '.ds-sync/incoming';

export interface Written { version: 1; files: Record<string, string> }
/** kept: the edit as it was (the build had nothing new for the file); merged: the edit and the build's change, together;
 * conflict: both changed the same lines (the build's version is in .ds-sync/incoming/); added: a file a person added;
 * orphan: an edited file the build no longer makes. */
export type EditKind = 'kept' | 'merged' | 'conflict' | 'added' | 'orphan';
export interface HandEdit { path: string; kind: EditKind; component?: string; what: string[] }
export interface HandEditsFile { date: string; edits: HandEdit[] }

export const hashOf = (s: string | Buffer) => createHash('sha1').update(s).digest('hex');
const posix = (p: string) => p.replace(/\\/g, '/');

export function readWritten(outDir: string): Written | undefined {
  try { return JSON.parse(readFileSync(join(outDir, WRITTEN_FILE), 'utf8')) as Written; } catch { return undefined; }
}

const readText = (file: string) => { try { return readFileSync(file, 'utf8'); } catch { return undefined; } };
const put = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };

/** A three-way merge: the developer's file, what the last build wrote, and what this one writes. undefined when both
 * changed the same lines, or when git is not there to merge. */
export function merge3(mine: string, base: string, theirs: string): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), 'ds-sync-merge-'));
  try {
    put(join(dir, 'mine'), mine); put(join(dir, 'base'), base); put(join(dir, 'theirs'), theirs);
    const r = spawnSync('git', ['merge-file', '-p', join(dir, 'mine'), join(dir, 'base'), join(dir, 'theirs')], { encoding: 'utf8' });
    return r.status === 0 && typeof r.stdout === 'string' ? r.stdout : undefined;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The declarations of each rule of a stylesheet (flat: the rules inside @media keep their own selector). */
function cssRules(css: string): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const body = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1]!.trim().replace(/\s+/g, ' ');
    const decls = out.get(sel) ?? new Map<string, string>();
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
    }
    out.set(sel, decls);
  }
  return out;
}

/** An edit in words, by the file's structure: each changed declaration of a stylesheet, the stories added or removed,
 * else how many lines changed. */
export function describeEdit(path: string, before: string | undefined, now: string): string[] {
  if (before === undefined) return [];
  if (/\.css$/.test(path)) {
    const a = cssRules(before);
    const b = cssRules(now);
    const lines: string[] = [];
    for (const sel of new Set([...a.keys(), ...b.keys()])) {
      const x = a.get(sel) ?? new Map<string, string>();
      const y = b.get(sel) ?? new Map<string, string>();
      for (const prop of new Set([...x.keys(), ...y.keys()])) {
        if (x.get(prop) === y.get(prop)) continue;
        lines.push(`${sel}: ${prop} ${x.get(prop) ?? '(none)'} → ${y.get(prop) ?? '(removed)'}`);
      }
    }
    if (lines.length) return lines.length > 8 ? [...lines.slice(0, 8), `and ${lines.length - 8} more`] : lines;
  }
  if (/\.stories\.(tsx?|ts)$/.test(path)) {
    const names = (s: string) => new Set([...s.matchAll(/^export const (\w+)/gm)].map((m) => m[1]!));
    const was = names(before);
    const is = names(now);
    const added = [...is].filter((n) => !was.has(n));
    const removed = [...was].filter((n) => !is.has(n));
    const lines = [...added.map((n) => `Story added: ${n}`), ...removed.map((n) => `Story removed: ${n}`)];
    if (lines.length) return lines;
  }
  const old = new Set(before.split('\n'));
  const fresh = new Set(now.split('\n'));
  const changed = Math.max([...fresh].filter((l) => !old.has(l)).length, [...old].filter((l) => !fresh.has(l)).length);
  return changed ? [`${changed} ${changed === 1 ? 'line' : 'lines'} changed`] : [];
}

const componentOf = (path: string) => /^src\/components\/([^/]+)\//.exec(path)?.[1];

/** Every file under the generated folders of outDir, as paths relative to it. */
function filesUnder(outDir: string, owned: string[]): string[] {
  return owned.flatMap((dir) => {
    const abs = join(outDir, dir);
    if (!existsSync(abs)) return [];
    return (readdirSync(abs, { recursive: true }) as string[])
      .map((rel) => `${dir}/${posix(rel)}`)
      .filter((p) => statSync(join(outDir, p)).isFile());
  });
}

/** Empty folders left under the generated folders once their files are gone. */
function pruneEmpty(dir: string): void {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return;
  for (const e of readdirSync(dir)) pruneEmpty(join(dir, e));
  if (!readdirSync(dir).length) rmdirSync(dir);
}

export interface WriteOptions { incremental?: boolean; date?: string }

/** Writes a target's files into outDir, keeping the hand edits under the generated folders (owned), and records what
 * it wrote for the next build. Returns how many files changed and the hand edits it kept. */
export function writeOutput(outDir: string, files: GeneratedFile[], owned: string[], o: WriteOptions = {}): { changed: number; edits: HandEdit[] } {
  const prev = readWritten(outDir);
  const isOwned = (p: string) => owned.some((d) => p.startsWith(`${d}/`));
  const made = new Set(files.map((f) => posix(f.path)));
  const edits: HandEdit[] = [];
  const record: Written = { version: 1, files: {} };

  // What to remove: generated files no longer made. With a record, only the ones as the last build wrote them: a file
  // a person added, or edited, stays. Without one, as before: everything generated goes.
  if (prev) {
    for (const p of filesUnder(outDir, owned)) {
      if (made.has(p)) continue;
      const was = prev.files[p];
      const now = readFileSync(join(outDir, p));
      if (!was) { edits.push({ path: p, kind: 'added', ...(componentOf(p) ? { component: componentOf(p) } : {}), what: [] }); continue; }
      if (hashOf(now) !== was) {
        edits.push({ path: p, kind: 'orphan', ...(componentOf(p) ? { component: componentOf(p) } : {}), what: describeEdit(p, readText(join(outDir, BASE_DIR, p)), now.toString('utf8')) });
        record.files[p] = was;
        continue;
      }
      rmSync(join(outDir, p), { force: true });
      rmSync(join(outDir, BASE_DIR, p), { force: true });
    }
    for (const d of owned) for (const e of existsSync(join(outDir, d)) ? readdirSync(join(outDir, d)) : []) pruneEmpty(join(outDir, d, e));
  } else if (o.incremental) {
    for (const p of filesUnder(outDir, owned)) if (!made.has(p)) rmSync(join(outDir, p), { force: true });
  } else {
    for (const d of owned) rmSync(join(outDir, d), { recursive: true, force: true });
  }

  let changed = 0;
  for (const f of files) {
    const path = posix(f.path);
    const target = join(outDir, f.path);
    if (f.binary) {
      if (o.incremental && existsSync(target) && statSync(target).size === f.binary.length) continue;
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, f.binary);
      changed++;
      continue;
    }
    if (f.copyFrom) {
      if (o.incremental && existsSync(target) && statSync(target).size === statSync(f.copyFrom).size) continue;
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(f.copyFrom, target);
      changed++;
      continue;
    }
    // Figma text can carry U+2028/U+2029 (invisible line separators): they break JavaScript parsers in generated code.
    let content = f.content.replace(/[\u2028\u2029]/g, ' ');
    const disk = readText(target);
    if (isOwned(path)) {
      const was = prev?.files[path];
      const base = was ? readText(join(outDir, BASE_DIR, path)) : undefined;
      const fresh = hashOf(content);
      if (disk !== undefined && was && disk !== content && hashOf(disk) !== was) {
        // Edited by hand since the last build.
        const component = componentOf(path);
        const what = describeEdit(path, base, disk);
        if (fresh === was) {
          edits.push({ path, kind: 'kept', ...(component ? { component } : {}), what });
          if (base === undefined) put(join(outDir, BASE_DIR, path), content);
          record.files[path] = was;
          continue;
        }
        const merged = base !== undefined ? merge3(disk, base, content) : undefined;
        if (merged === undefined) {
          // Both changed the same lines: the developer's file stays; the build's waits for them, and the next build
          // merges against the same base until they do.
          edits.push({ path, kind: 'conflict', ...(component ? { component } : {}), what });
          put(join(outDir, INCOMING_DIR, path), content);
          record.files[path] = was;
          continue;
        }
        edits.push({ path, kind: 'merged', ...(component ? { component } : {}), what });
        rmSync(join(outDir, INCOMING_DIR, path), { force: true });
        if (fresh !== was || base === undefined) put(join(outDir, BASE_DIR, path), content);
        record.files[path] = fresh;
        content = merged;
      } else {
        rmSync(join(outDir, INCOMING_DIR, path), { force: true });
        if (fresh !== was || base === undefined) put(join(outDir, BASE_DIR, path), content);
        record.files[path] = fresh;
      }
    }
    if (o.incremental && disk === content) continue;
    put(target, content);
    changed++;
  }

  put(join(outDir, WRITTEN_FILE), `${JSON.stringify(record)}\n`);
  const order: EditKind[] = ['conflict', 'orphan', 'merged', 'kept', 'added'];
  edits.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.path.localeCompare(b.path));
  const file: HandEditsFile = { date: o.date ?? new Date().toISOString(), edits };
  if (edits.length || existsSync(join(outDir, HAND_EDITS_FILE))) put(join(outDir, HAND_EDITS_FILE), `${JSON.stringify(file, null, 2)}\n`);
  if (!edits.some((e) => e.kind === 'conflict')) rmSync(join(outDir, INCOMING_DIR), { recursive: true, force: true });
  return { changed, edits };
}

/** A file another ds-sync command writes under the generated folders (the quality command's Component status page):
 * recorded as the build's own, so the next build does not take it for a hand edit. */
export function markWritten(outDir: string, path: string, content: string): void {
  const prev = readWritten(outDir);
  if (!prev) return;
  prev.files[posix(path)] = hashOf(content);
  put(join(outDir, BASE_DIR, path), content);
  put(join(outDir, WRITTEN_FILE), `${JSON.stringify(prev)}\n`);
}

/** The hand edits as GENERATION-REPORT.md lists them. */
export function handEditsMarkdown(edits: HandEdit[]): string {
  if (!edits.length) return '';
  const label: Record<EditKind, string> = {
    conflict: 'Changed by hand and in the design, on the same lines: your file is kept; the new version is in `.ds-sync/incoming/` to merge by hand',
    orphan: 'Changed by hand, no longer generated (its component left the design): kept',
    merged: 'Changed by hand and in the design: merged',
    kept: 'Changed by hand: kept',
    added: 'Added by hand: kept',
  };
  const lines = ['', '## Your edits', '', 'Files changed or added by hand since the last build. ds-sync keeps them on every sync.', ''];
  for (const e of edits) {
    lines.push(`- \`${e.path}\`: ${label[e.kind]}${e.what.length ? '' : '.'}`);
    for (const w of e.what) lines.push(`  - ${w}`);
  }
  return `${lines.join('\n')}\n`;
}
