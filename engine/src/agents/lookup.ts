/**
 * Lookups for AI coding agents, from the generated Storybook's own files (contract.json, tokens.json): no Figma call,
 * no running Storybook. Agents look a component up instead of guessing its props.
 *
 *   ds-sync components [--json]              every component: name (or tag), what it is for, accuracy
 *   ds-sync component <Name> [--json]        one component: import, props with types and Figma source, usage, accuracy
 *   ds-sync tokens [query] [--json]          design tokens whose name or value matches, with their CSS variable
 *   ds-sync agents init [--dir <app>]        adds a ds-sync section to the app's AGENTS.md (or CLAUDE.md): the rules and
 *                                            these lookups. Only its own section, between markers, is ever changed.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import type { Contract, ContractComponent } from '../generate/agents.ts';

export function readContract(dir: string): Contract {
  const file = join(dir, 'contract.json');
  if (!existsSync(file)) throw new Error(`No contract.json in ${dir}: run "ds-sync generate" first (or pass --dir <generated Storybook>).`);
  return JSON.parse(readFileSync(file, 'utf8')) as Contract;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

export function findComponent(c: Contract, name: string): ContractComponent | undefined {
  const n = norm(name.replace(/^<|>$/g, ''));
  return c.components.find((x) => norm(x.name) === n || (x.tag && norm(x.tag) === n)) ?? c.components.find((x) => norm(x.title).endsWith(n));
}

const acc = (x: ContractComponent) => (x.accuracy ? (x.accuracy.accurate ? 'accurate' : `${x.accuracy.open} open`) : 'not checked');

export function componentsText(c: Contract): string {
  const wc = c.designSystem.framework === 'web-components';
  const rows = c.components.filter((x) => !x.buildingBlock).sort((a, b) => a.name.localeCompare(b.name));
  const w = Math.max(...rows.map((x) => (wc && x.tag ? x.tag.length + 2 : x.name.length)), 9);
  return [
    `${c.designSystem.name} (${c.designSystem.package}${wc ? ', Web Components' : ''}): ${rows.length} components`,
    '',
    ...rows.map((x) => `${(wc && x.tag ? `<${x.tag}>` : x.name).padEnd(w)}  ${acc(x).padEnd(12)}  ${(x.usage?.whenToUse[0] ?? x.description ?? '').replace(/\s+/g, ' ').slice(0, 90)}`),
    '',
    'Details: ds-sync component <Name>',
  ].join('\n') + '\n';
}

export function componentText(c: Contract, x: ContractComponent): string {
  const wc = c.designSystem.framework === 'web-components';
  const attr = (p: string) => p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  const lines = [
    `${x.name}${x.tag ? ` <${x.tag}>` : ''}${x.buildingBlock ? ' (a building block: use the component it belongs to)' : ''}`,
    ...(x.description ? ['', x.description.replace(/\s+/g, ' ')] : []),
    '',
    `Import: ${x.import}`,
    `Matches Figma: ${x.accuracy ? (x.accuracy.accurate ? `accurate (checked ${x.accuracy.checked}; ${x.accuracy.fixed} fixed, ${x.accuracy.explained} explained)` : `${x.accuracy.open} open difference${x.accuracy.open === 1 ? '' : 's'} (ACCURACY.md), ${x.accuracy.fixed} fixed`) : 'not checked'}`,
    '',
    `${wc ? 'Attributes' : 'Props'}:`,
    ...x.props.map((p) => `  ${(wc ? attr(p.name) : p.name).padEnd(22)} ${(p.type ?? '').slice(0, 70)}${p.default ? ` = ${p.default}` : ''}${p.required ? ' (required)' : ''}${p.figma ? `  ← Figma "${p.figma}"` : ''}${p.description ? `\n  ${''.padEnd(22)} ${p.description}` : ''}`),
  ];
  if (x.usage) {
    lines.push('', `Usage${x.usage.status === 'accepted' ? '' : ' (draft, not reviewed yet)'}:`);
    for (const t of x.usage.whenToUse) lines.push(`  + ${t}`);
    for (const t of x.usage.whenNotToUse) lines.push(`  − ${t}`);
  }
  if (x.knownIssues?.length) lines.push('', 'Known issues:', ...x.knownIssues.map((k) => `  ! ${k}`));
  lines.push('', `Storybook: ${x.title} · Figma: ${x.figma.fileKey} ${x.figma.nodeIds.join(', ')}`);
  return `${lines.join('\n')}\n`;
}

export interface TokenRow { name: string; css?: string; type?: string; value: unknown; modes?: Record<string, unknown> }

/** Every token in tokens.json (W3C design tokens with ds-sync's extensions), flattened. */
export function readTokens(dir: string): TokenRow[] {
  const file = join(dir, 'src', 'tokens', 'tokens.json');
  if (!existsSync(file)) throw new Error(`No src/tokens/tokens.json in ${dir}.`);
  const out: TokenRow[] = [];
  const walk = (node: Record<string, unknown>, path: string[]) => {
    if ('$value' in node) {
      const ext = (node.$extensions ?? {}) as Record<string, unknown>;
      out.push({ name: path.join('/'), ...(typeof ext['com.ds-sync.css'] === 'string' ? { css: ext['com.ds-sync.css'] } : {}), ...(typeof node.$type === 'string' ? { type: node.$type } : {}), value: node.$value, ...(ext['com.ds-sync.modes'] ? { modes: ext['com.ds-sync.modes'] as Record<string, unknown> } : {}) });
      return;
    }
    for (const [k, v] of Object.entries(node)) if (v && typeof v === 'object' && !k.startsWith('$')) walk(v as Record<string, unknown>, [...path, k]);
  };
  walk(JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>, []);
  return out;
}

export function searchTokens(rows: TokenRow[], query?: string): TokenRow[] {
  if (!query) return rows;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((t) => { const hay = `${t.name} ${t.css ?? ''} ${JSON.stringify(t.value)} ${t.type ?? ''}`.toLowerCase(); return words.every((w) => hay.includes(w)); });
}

export const tokensText = (rows: TokenRow[], all: number) => `${rows.slice(0, 60).map((t) => `${(t.css ? `var(${t.css})` : t.name).padEnd(44)} ${String(typeof t.value === 'object' ? JSON.stringify(t.value) : t.value).slice(0, 40).padEnd(20)} ${t.modes ? Object.entries(t.modes).map(([m, v]) => `${m}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(', ').slice(0, 60) : ''}`).join('\n')}\n${rows.length > 60 ? `… ${rows.length - 60} more (narrow the query)\n` : ''}${rows.length} of ${all} tokens\n`;

const START = '<!-- ds-sync:start (written by "ds-sync agents init"; edit outside these markers) -->';
const END = '<!-- ds-sync:end -->';

/** The section ds-sync keeps in an app's AGENTS.md or CLAUDE.md. */
export function agentsSection(c: Contract, o: { storybookDir: string; appDir: string; mcpUrl: string }): string {
  const wc = c.designSystem.framework === 'web-components';
  const rel = relative(o.appDir, o.storybookDir) || '.';
  return [
    START,
    `## UI: the ${c.designSystem.name} design system`,
    '',
    `Build UI with the ${c.designSystem.name} components (\`${c.designSystem.package}\`${wc ? ', Web Components: import the package once, then use the tags' : ''}). They are generated from Figma and checked against it layer by layer.`,
    '',
    `- Before using a component, look it up: \`npx @shivanshu.mathur/ds-sync component <Name> --dir ${rel}\` (props or attributes, their values and Figma source, usage, and whether it matches Figma). All of them: \`npx @shivanshu.mathur/ds-sync components --dir ${rel}\`.`,
    `- Colours, spacing, radii and type come from the tokens, never raw values: \`npx @shivanshu.mathur/ds-sync tokens <query> --dir ${rel}\` gives the CSS variable.`,
    `- Never invent a ${wc ? 'attribute' : 'prop'}, variant or value. If what you need does not exist, say so.`,
    `- The full rules and the component index: \`${rel}/AGENTS.md\`; everything in one file: \`${rel}/contract.json\`.`,
    `- With the Storybook running (\`npm run storybook\` in \`${rel}\`), its MCP server is at ${o.mcpUrl}${wc ? ' (story and test tools)' : ' (docs and test tools)'}.`,
    END,
  ].join('\n');
}

/** Adds or refreshes the ds-sync section. Returns what it did; the rest of the file is never touched. */
export function agentsInit(o: { appDir: string; storybookDir: string; mcpUrl?: string }): { file: string; action: 'created' | 'added' | 'updated' | 'unchanged' } {
  const c = readContract(o.storybookDir);
  const port = c.designSystem.framework === 'web-components' ? 6007 : 6006;
  const section = agentsSection(c, { storybookDir: resolve(o.storybookDir), appDir: resolve(o.appDir), mcpUrl: o.mcpUrl ?? `http://localhost:${port}/mcp` });
  const agents = join(o.appDir, 'AGENTS.md');
  const claude = join(o.appDir, 'CLAUDE.md');
  const file = existsSync(agents) || !existsSync(claude) ? agents : claude;
  if (!existsSync(file)) { writeFileSync(file, `# Instructions for AI coding agents\n\n${section}\n`); return { file, action: 'created' }; }
  const text = readFileSync(file, 'utf8');
  const a = text.indexOf(START.slice(0, 18));
  const b = text.indexOf(END);
  if (a >= 0 && b > a) {
    const next = `${text.slice(0, a)}${section}${text.slice(b + END.length)}`;
    if (next === text) return { file, action: 'unchanged' };
    writeFileSync(file, next);
    return { file, action: 'updated' };
  }
  writeFileSync(file, `${text.replace(/\s*$/, '')}\n\n${section}\n`);
  return { file, action: 'added' };
}
