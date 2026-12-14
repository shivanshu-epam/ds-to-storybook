import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { describeEdit, HAND_EDITS_FILE, INCOMING_DIR, markWritten, merge3, readWritten, writeOutput } from '../src/generate/handedits.ts';
import type { GeneratedFile } from '../src/generate/templates/common.ts';

const OWNED = ['src', '.storybook'];
const CSS = (gap: string, color = 'var(--color-primary)') => `.root {\n  display: flex;\n  gap: ${gap};\n}\n\n.label {\n  color: ${color};\n  letter-spacing: 0;\n}\n`;
const STORIES = `import { Button } from './Button';\n\nexport default { component: Button };\n\nexport const Primary = {};\n`;

function build(css: string, extra: GeneratedFile[] = []): GeneratedFile[] {
  return [
    { path: 'src/components/Button/Button.module.css', content: css },
    { path: 'src/components/Button/Button.stories.tsx', content: STORIES },
    { path: 'package.json', content: '{ "name": "acme" }\n' },
    ...extra,
  ];
}

const read = (dir: string, p: string) => readFileSync(join(dir, p), 'utf8');
const edit = (dir: string, p: string, f: (s: string) => string) => writeFileSync(join(dir, p), f(read(dir, p)));
const CSS_FILE = 'src/components/Button/Button.module.css';

describe('hand edits survive the next sync', () => {
  it('records what each build wrote, and writes everything on the first build', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    const r = writeOutput(dir, build(CSS('8px')), OWNED);
    expect(r.edits).toEqual([]);
    expect(read(dir, CSS_FILE)).toBe(CSS('8px'));
    expect(Object.keys(readWritten(dir)!.files).sort()).toEqual([CSS_FILE, 'src/components/Button/Button.stories.tsx']);
    expect(existsSync(join(dir, HAND_EDITS_FILE))).toBe(false);
  });

  it('keeps a hand edit when the design did not change the file, and says what changed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    writeOutput(dir, build(CSS('8px')), OWNED);
    edit(dir, CSS_FILE, (s) => s.replace('letter-spacing: 0', 'letter-spacing: 0.16px'));
    const r = writeOutput(dir, build(CSS('8px')), OWNED);
    expect(read(dir, CSS_FILE)).toContain('letter-spacing: 0.16px');
    expect(r.edits).toEqual([{ path: CSS_FILE, kind: 'kept', component: 'Button', what: ['.label: letter-spacing 0 → 0.16px'] }]);
    // And again on the build after: the edit is still the developer's.
    expect(writeOutput(dir, build(CSS('8px')), OWNED, { incremental: true }).edits[0]!.kind).toBe('kept');
    expect(read(dir, CSS_FILE)).toContain('letter-spacing: 0.16px');
    expect(JSON.parse(read(dir, HAND_EDITS_FILE)).edits).toHaveLength(1);
  });

  it('merges a hand edit with the design\'s change to other lines of the same file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    writeOutput(dir, build(CSS('8px')), OWNED);
    edit(dir, CSS_FILE, (s) => s.replace('letter-spacing: 0', 'letter-spacing: 0.16px'));
    const r = writeOutput(dir, build(CSS('12px')), OWNED);
    expect(r.edits.map((e) => e.kind)).toEqual(['merged']);
    expect(read(dir, CSS_FILE)).toBe(CSS('12px').replace('letter-spacing: 0', 'letter-spacing: 0.16px'));
    // The next build with no new change keeps the merged file.
    writeOutput(dir, build(CSS('12px')), OWNED);
    expect(read(dir, CSS_FILE)).toBe(CSS('12px').replace('letter-spacing: 0', 'letter-spacing: 0.16px'));
  });

  it('keeps the developer\'s file when both changed the same lines, with the new version set aside to merge', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    writeOutput(dir, build(CSS('8px')), OWNED);
    edit(dir, CSS_FILE, (s) => s.replace('gap: 8px', 'gap: 10px'));
    const r = writeOutput(dir, build(CSS('12px')), OWNED);
    expect(r.edits.map((e) => e.kind)).toEqual(['conflict']);
    expect(read(dir, CSS_FILE)).toContain('gap: 10px');
    expect(read(dir, join(INCOMING_DIR, CSS_FILE))).toBe(CSS('12px'));
    // Once the developer takes the design's value, the next build is clean and clears what it set aside.
    edit(dir, CSS_FILE, (s) => s.replace('gap: 10px', 'gap: 12px'));
    const again = writeOutput(dir, build(CSS('12px')), OWNED);
    expect(again.edits).toEqual([]);
    expect(existsSync(join(dir, INCOMING_DIR))).toBe(false);
  });

  it('never deletes a file a person added, nor an edited file the design no longer has; removes the rest', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    const tag = { path: 'src/components/Tag/Tag.module.css', content: '.root { gap: 4px; }\n' };
    const chip = { path: 'src/components/Chip/Chip.module.css', content: '.root { gap: 2px; }\n' };
    writeOutput(dir, build(CSS('8px'), [tag, chip]), OWNED);
    const mine = 'src/components/Button/Button.extra.stories.tsx';
    mkdirSync(dirname(join(dir, mine)), { recursive: true });
    writeFileSync(join(dir, mine), 'export const InAForm = {};\n');
    edit(dir, tag.path, (s) => s.replace('4px', '6px'));
    // Tag and Chip leave the design.
    const r = writeOutput(dir, build(CSS('8px')), OWNED);
    expect(existsSync(join(dir, mine))).toBe(true);
    expect(read(dir, tag.path)).toContain('6px');
    expect(existsSync(join(dir, chip.path))).toBe(false);
    expect(existsSync(join(dir, 'src/components/Chip'))).toBe(false);
    expect(r.edits.map((e) => [e.kind, e.path])).toEqual([['orphan', tag.path], ['added', mine]]);
  });

  it('writes over a file ds-sync itself wrote after the build (the Component status page): not a hand edit', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    const status = { path: 'src/guides/ComponentStatus.mdx', content: 'Status: not measured yet\n' };
    writeOutput(dir, build(CSS('8px'), [status]), OWNED);
    writeFileSync(join(dir, status.path), 'Status: 97%\n');
    markWritten(dir, status.path, 'Status: 97%\n');
    const r = writeOutput(dir, build(CSS('8px'), [{ ...status, content: 'Status: 98%\n' }]), OWNED);
    expect(r.edits).toEqual([]);
    expect(read(dir, status.path)).toBe('Status: 98%\n');
  });

  it('builds as before for a target an older ds-sync wrote (no record yet), then starts recording', () => {
    const dir = mkdtempSync(join(tmpdir(), 'handedits-'));
    mkdirSync(join(dir, 'src/components/Old'), { recursive: true });
    writeFileSync(join(dir, 'src/components/Old/Old.tsx'), 'old');
    const r = writeOutput(dir, build(CSS('8px')), OWNED);
    expect(r.edits).toEqual([]);
    expect(existsSync(join(dir, 'src/components/Old'))).toBe(false);
    expect(readWritten(dir)).toBeDefined();
  });
});

describe('an edit in words', () => {
  it('reads stylesheets by rule and stories by name; anything else by lines', () => {
    expect(describeEdit('a.module.css', '.a { color: red; }', '.a { color: blue; gap: 2px; }')).toEqual(['.a: color red → blue', '.a: gap (none) → 2px']);
    expect(describeEdit('Button.stories.tsx', STORIES, `${STORIES}\nexport const InAForm = {};\n`)).toEqual(['Story added: InAForm']);
    expect(describeEdit('Button.tsx', 'a\nb\n', 'a\nc\n')).toEqual(['1 line changed']);
  });

  it('merges like git: separate lines together, the same line not at all', () => {
    expect(merge3('a\nB\nc\nd\n', 'a\nb\nc\nd\n', 'a\nb\nc\nD\n')).toBe('a\nB\nc\nD\n');
    expect(merge3('a\nX\nc\n', 'a\nb\nc\n', 'a\nY\nc\n')).toBeUndefined();
  });
});
