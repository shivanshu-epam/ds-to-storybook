// Agent-ready output: what an AI coding agent needs to build UI with this design system without guessing. One
// contract (contract.json) and the instructions file agents read first (AGENTS.md), both from the same verified data
// as the Storybook: the component's real props and values, its Figma source, usage guidance with its review status,
// and whether every Figma item is in Storybook. Storybook's own MCP server (@storybook/addon-mcp) serves the stories
// and docs; these two files tell agents the rules and give the whole system in one read.
import type { UsageDecision } from '../decisions/decisions.ts';

export const CONTRACT_VERSION = 'ds-sync.contract/1';

export interface ContractProp {
  name: string;
  /** TypeScript type, as the component declares it ('primary' | 'secondary', boolean, string, ReactNode...). */
  type?: string;
  default?: string;
  required?: boolean;
  /** The Figma property it comes from; absent for props that exist only in code. */
  figma?: string;
  description?: string;
}

export interface ContractComponent {
  name: string;
  /** The custom element's tag (Web Components). */
  tag?: string;
  /** Storybook title (sidebar path). */
  title: string;
  /** The import an app writes. */
  import: string;
  /** A part of other components, not used on its own. */
  buildingBlock: boolean;
  description?: string;
  /** Usage guidance, when written: its review status, and the sentences. */
  usage?: { status: string; whenToUse: string[]; whenNotToUse: string[] };
  props: ContractProp[];
  figma: { fileKey: string; nodeIds: string[] };
  /** Every Figma property, value and designed variant is in Storybook. */
  complete: boolean;
  /** Accessibility issues accepted in the configuration, with their reasons. */
  knownIssues?: string[];
  /** How closely it matches Figma, from the last "ds-sync check": accurate when every difference is fixed or
   * explained. Agents trust an accurate component as it is; for the others, ACCURACY.md lists what differs. */
  accuracy?: ComponentAccuracy;
}

export interface ComponentAccuracy { accurate: boolean; open: number; fixed: number; explained: number; checked: string }

export interface Contract {
  $schema: string;
  version: string;
  designSystem: { name: string; package: string; figma: { fileKey: string; fileName: string; version: string }; generatedBy: string; framework?: 'react' | 'web-components' };
  /** generate: ds-sync built the components; code: the team's own components, set up from Figma. */
  mode: 'generate' | 'code';
  tokens?: { css: string; json: string };
  components: ContractComponent[];
}

const oneLine = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const firstSentence = (s: string | undefined) => oneLine(s).match(/^.*?[.!?](\s|$)/)?.[0].trim() ?? oneLine(s);

export function usageOf(u: UsageDecision | undefined): ContractComponent['usage'] {
  if (!u || u.status === 'rejected') return undefined;
  return { status: u.status, whenToUse: (u.whenToUse ?? []).map((x) => x.text), whenNotToUse: (u.whenNotToUse ?? []).map((x) => x.text) };
}

/** JSDoc for a stories file's meta: Storybook's component manifest reads it (description and @summary) for agents. */
export function metaDoc(c: { description?: string; usage?: ContractComponent['usage']; buildingBlock?: boolean }): string {
  const lines: string[] = [];
  const d = oneLine(c.description);
  if (d) lines.push(d);
  if (c.buildingBlock) lines.push('', 'A building block of other components: use those instead of this one.');
  const u = c.usage;
  if (u?.whenToUse.length) lines.push('', `When to use${u.status === 'accepted' ? '' : ' (draft, not reviewed yet)'}:`, ...u.whenToUse.map((t) => `- ${t}`));
  if (u?.whenNotToUse.length) lines.push('', 'When not to use:', ...u.whenNotToUse.map((t) => `- ${t}`));
  const summary = firstSentence(d) || firstSentence(u?.whenToUse[0]);
  if (summary) lines.push('', `@summary ${summary}`);
  if (!lines.length) return '';
  return `/**\n${lines.map((l) => ` *${l ? ` ${l.replace(/\*\//g, '*\\/')}` : ''}`).join('\n')}\n */\n`;
}

export function contractJson(c: Contract): string {
  return JSON.stringify(c, null, 2) + '\n';
}

/** AGENTS.md: the rules and the component index an agent reads before writing UI with this design system. */
export function agentsGuide(c: Contract, o: { storybookPort?: number } = {}): string {
  const wc = c.designSystem.framework === 'web-components';
  const port = o.storybookPort ?? (wc ? 6007 : 6006);
  const checked = c.components.filter((x) => x.accuracy);
  const inexact = checked.filter((x) => !x.accuracy!.accurate);
  const pub = c.components.filter((x) => !x.buildingBlock).sort((a, b) => a.name.localeCompare(b.name));
  const blocks = c.components.filter((x) => x.buildingBlock).map((x) => x.name).sort();
  const propsOf = (x: ContractComponent) => x.props.filter((p) => p.figma || p.required).slice(0, 8).map((p) => `\`${p.name}\``).join(', ') + (x.props.length > 8 ? ', …' : '');
  const attrsOf = (x: ContractComponent) => x.props.filter((p) => p.figma || p.required).slice(0, 8).map((p) => `\`${p.name.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}\``).join(', ') + (x.props.length > 8 ? ', …' : '');
  const cell = (s: string) => s.replace(/\|/g, '\\|');
  const slug = c.designSystem.package.replace(/[^a-z0-9-]/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const serverName = /storybook$/.test(slug) ? slug : `${slug}-storybook`;
  const drafts = pub.filter((x) => x.usage && x.usage.status !== 'accepted').length;
  return [
    `# ${c.designSystem.name}: instructions for AI coding agents`,
    '',
    `Generated by ${c.designSystem.generatedBy} from the Figma file "${c.designSystem.figma.fileName}" (version ${c.designSystem.figma.version}). Do not edit: regenerate with \`ds-sync generate\`.`,
    '',
    '## Rules',
    '',
    wc
      ? `1. Build UI from these custom elements (\`<${c.components[0]?.tag ?? 'ds-…'}>\` and the rest below): import \`${c.designSystem.package}\` once, which registers every element. They work in any framework. Do not rebuild them with plain HTML and CSS.`
      : `1. Build UI from these components, imported from \`${c.designSystem.package}\`. Do not rebuild them with plain HTML and CSS.`,
    `2. Use only the ${wc ? 'attributes' : 'props'} and values this design system defines (\`contract.json\`${wc ? ', `custom-elements.json`' : ', or the Storybook MCP tools below'}). Never invent a ${wc ? 'attribute' : 'prop'}, variant, size or colour name: if what you need does not exist, say so.`,
    `3. ${c.tokens ? `Take colours, spacing, radii and type from the design tokens (\`${c.tokens.css}\`), never raw hex values or pixel sizes.` : 'Take colours, spacing, radii and type from the design system, never raw hex values or pixel sizes.'}`,
    '4. Give every control an accessible name: its visible label, or `aria-label` when it has none (icon-only buttons, bare switches).',
    `5. Follow each component's usage guidance (when to use it, and when not).${drafts ? ' Guidance marked "draft" is not reviewed yet: prefer the reviewed parts.' : ''}`,
    ...(blocks.length ? [`${checked.length ? 7 : 6}. Building blocks (listed last) are parts of other components: use the component they belong to.`] : []),
    ...(checked.length ? [`6. Prefer components marked accurate: each layer was measured against Figma and every difference is fixed or explained. ${inexact.length ? `For the ${inexact.length} with open differences, \`ACCURACY.md\` lists what differs; do not work around it with your own CSS.` : 'All of them are.'}`] : []),
    '',
    '## Look things up',
    '',
    '- **`ds-sync component <Name>`** (and `ds-sync components`, `ds-sync tokens <query>`) in the project folder: the component\'s props, values, usage and accuracy, from this Storybook\'s files, without opening it.',
    wc
      ? `- **Storybook MCP server:** run \`npm run storybook\`, then connect \`http://localhost:${port}/mcp\` (Claude Code: \`claude mcp add --transport http ${serverName} http://localhost:${port}/mcp\`). For Web Components it serves the story and test tools (\`test-run\` runs the story tests with accessibility checks); Storybook builds no component manifest for Web Components, so its docs tools are not there: read \`contract.json\` and \`custom-elements.json\` instead.`
      : `- **Storybook MCP server:** run \`npm run storybook\`, then connect \`http://localhost:${port}/mcp\` (Claude Code: \`claude mcp add --transport http ${serverName} http://localhost:${port}/mcp\`). Its \`docs-list\` and \`docs-show\` tools return each component's props, stories and docs; \`test-run\` runs the story tests with accessibility checks.`,
    `- **\`contract.json\`** (next to this file): every component with its ${wc ? 'tag, attributes' : 'import, props'} (type, default, the Figma property it comes from), usage guidance, review status and accuracy, in one read.`,
    ...(wc ? ['- **`custom-elements.json`**: the Custom Elements Manifest (attributes, properties, slots, CSS parts), which editors and tools read.'] : []),
    '',
    '## Components',
    '',
    `| Component | Use it for | Main ${wc ? 'attributes' : 'props'} | Matches Figma |`,
    '| --- | --- | --- | --- |',
    ...pub.map((x) => `| \`${wc && x.tag ? `<${x.tag}>` : x.name}\` | ${cell(firstSentence(x.usage?.whenToUse[0]) || firstSentence(x.description) || '—')}${x.usage && x.usage.status !== 'accepted' ? ' (draft)' : ''} | ${(wc ? attrsOf(x) : propsOf(x)) || '—'} | ${x.accuracy ? (x.accuracy.accurate ? 'accurate' : `${x.accuracy.open} open`) : 'not checked'} |`),
    '',
    wc ? `Import once: \`import '${c.designSystem.package}';\`, then \`<${pub[0]?.tag ?? 'ds-…'}></${pub[0]?.tag ?? 'ds-…'}>\` in any template.` : `Import: \`import { ${pub.slice(0, 3).map((x) => x.name).join(', ')} } from '${c.designSystem.package}';\``,
    ...(blocks.length ? ['', '## Building blocks (do not use directly)', '', blocks.map((b) => `\`${b}\``).join(', ')] : []),
    '',
  ].join('\n');
}

/** Per component, the last check's account (open, fixed, explained) from .ds-sync/check/findings.json. */
export function accuracyByComponent(a: { date: string; findings: { component: string; status: string }[]; notChecked: { name: string }[] } | undefined, names: string[]): Map<string, ComponentAccuracy> {
  const out = new Map<string, ComponentAccuracy>();
  if (!a) return out;
  const skip = new Set(a.notChecked.map((n) => n.name));
  for (const name of names) {
    if (skip.has(name)) continue;
    const fs = a.findings.filter((f) => f.component === name);
    const n = (...st: string[]) => fs.filter((f) => st.includes(f.status)).length;
    out.set(name, { accurate: n('open') === 0, open: n('open'), fixed: n('fixed'), explained: n('explained', 'accepted'), checked: a.date });
  }
  return out;
}

/** custom-elements.json (Custom Elements Manifest 2.1): what editors, Storybook and other tools read about the elements. */
export function customElementsManifest(o: { components: { name: string; module: string; description?: string; typings: { tag: string; className: string; props: { name: string; type: string }[] }[]; source: string; figma: Record<string, string> }[] }): string {
  const attr = (p: string) => p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  const modules = o.components.map((c) => {
    const path = `src/components/${c.name}/${c.module}.ts`;
    const slots = [...new Set([...c.source.matchAll(/<slot(?:\s+name="([\w-]+)")?/g)].map((m) => m[1] ?? ''))];
    const parts = [...new Set([...c.source.matchAll(/part="([\w-]+)"/g)].map((m) => m[1]!))];
    const declarations = c.typings.map((t) => ({
      kind: 'class', name: t.className, tagName: t.tag, customElement: true,
      ...(c.description && t === c.typings[0] ? { description: c.description } : {}),
      superclass: { name: 'LitElement', package: 'lit' },
      attributes: t.props.map((p) => ({ name: attr(p.name), fieldName: p.name, type: { text: p.type }, ...(c.figma[p.name] ? { description: `Figma: ${c.figma[p.name]}` } : {}) })),
      members: t.props.map((p) => ({ kind: 'field', name: p.name, type: { text: p.type }, attribute: attr(p.name) })),
      ...(slots.length ? { slots: slots.map((name) => ({ name, description: name ? '' : 'Default slot' })) } : {}),
      ...(parts.length ? { cssParts: parts.map((name) => ({ name })) } : {}),
    }));
    return {
      kind: 'javascript-module', path, declarations,
      exports: c.typings.flatMap((t) => [
        { kind: 'js', name: t.className, declaration: { name: t.className, module: path } },
        { kind: 'custom-element-definition', name: t.tag, declaration: { name: t.className, module: path } },
      ]),
    };
  });
  return JSON.stringify({ schemaVersion: '2.1.0', readme: 'README.md', modules }, null, 2) + '\n';
}
