/**
 * Drupal: the generated Web Components as a Drupal theme of Single-Directory Components (SDC, Drupal 10.3+ and 11),
 * plus a showcase module that renders every component for the parity test. ADR-013.
 *
 *   <theme>/<theme>.info.yml             the theme
 *   <theme>/<theme>.libraries.yml        the WC bundle (dist/components.js, an ES module) and the page styles the
 *                                        Storybook preview loads (dist/styles.css: fonts, tokens with every Figma mode)
 *   <theme>/dist/                        copied from the WC Storybook's "npm run build:lib"
 *   <theme>/components/<name>/           per component: <name>.component.yml (props: Figma's variant axes as enum,
 *                                        booleans, text; slots from the custom element's slots) and <name>.twig, which
 *                                        writes the element with its attributes and nothing else: no logic of its own
 *   ds_sync_showcase/                    a module: /ds-sync/showcase lists the components; /ds-sync/showcase/<name>
 *                                        renders one in its default state and with each attribute value, one at a time
 *                                        (cases.json). ?Theme=Gray%2010%20Theme (any Figma mode) sets the mode.
 *
 * Read from the WC Storybook: contract.json (props and their Figma source), custom-elements.json (slots) and each
 * component's default story args (the Figma defaults), so Drupal and Storybook render the same states.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import type { Contract, ContractComponent } from '../agents.ts';

export interface DrupalFile { path: string; content: string }

/** One state the showcase renders: the component, an id, the props (attributes) and the Storybook URL args that give
 * the same state. */
export interface ShowcaseCase { component: string; machine: string; tag: string; id: string; props: Record<string, string | number | boolean>; story: string; args: string }

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
/** A Drupal machine name: lower case, digits, underscores, starting with a letter. */
export const machineName = (s: string) => { const m = s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''); return /^[a-z]/.test(m) ? m : `ds_${m}`; };
const attr = (p: string) => p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
const twigVar = (s: string) => s.replace(/[^A-Za-z0-9_]/g, '_').replace(/^([0-9])/, '_$1');

/** YAML: one scalar, quoted when it could read as something else. */
function y(v: string | number | boolean): string {
  if (typeof v !== 'string') return String(v);
  return /^[A-Za-z][A-Za-z0-9 _./-]*$/.test(v) && !/^(true|false|yes|no|on|off|null|~)$/i.test(v) && !/[:#]/.test(v) ? v : `'${v.replace(/'/g, "''")}'`;
}

/** The prop's JSON-schema type from its TypeScript type ("a" | "b", boolean, string, number). */
export function schemaOf(type: string | undefined): { type: 'string' | 'boolean' | 'number'; enum?: string[] } {
  const t = (type ?? 'string').replace(/\s*\|\s*undefined/g, '').trim();
  if (t === 'boolean') return { type: 'boolean' };
  if (t === 'number') return { type: 'number' };
  const values = [...t.matchAll(/"([^"]*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]!);
  if (values.length && t.split('|').every((x) => /^\s*(["']).*\1\s*$/.test(x))) return { type: 'string', enum: values };
  return { type: 'string' };
}

/** The default story's args (meta args): the Figma defaults the Storybook renders. */
export function storyArgs(stories: string): Record<string, string | number | boolean> {
  const m = /^ {2}args: (\{.*\}),?\s*$/m.exec(stories);
  if (!m) return {};
  try {
    const json = m[1]!.replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
    const v = JSON.parse(json) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(v).filter(([, x]) => ['string', 'number', 'boolean'].includes(typeof x))) as Record<string, string | number | boolean>;
  } catch { return {}; }
}

/** Storybook's URL args (?args=a:b;c:!true): only values it accepts in a URL. */
function urlArgs(props: Record<string, string | number | boolean>): string {
  return Object.entries(props)
    .filter(([, v]) => typeof v !== 'string' || /^[A-Za-z0-9 _-]*$/.test(v))
    .map(([k, v]) => `${k}:${typeof v === 'boolean' ? `!${v}` : v}`).join(';');
}

/** The states the showcase renders for a component: the defaults, then each other enum value and each boolean flipped,
 * one at a time (at most `max`). */
export function casesFor(c: ContractComponent & { tag: string }, defaults: Record<string, string | number | boolean>, storyId: string, max = 40): ShowcaseCase[] {
  const machine = kebab(c.name);
  const known = new Set(c.props.map((p) => p.name));
  const base = Object.fromEntries(Object.entries(defaults).filter(([k]) => known.has(k)));
  const out: ShowcaseCase[] = [{ component: c.name, machine, tag: c.tag, id: `${machine}--default`, props: base, story: storyId, args: urlArgs(base) }];
  for (const p of c.props) {
    const s = schemaOf(p.type);
    const values: (string | boolean)[] = s.enum ? s.enum.filter((v) => v !== base[p.name]) : s.type === 'boolean' ? [!(base[p.name] ?? false)] : [];
    for (const v of values) {
      if (out.length >= max) return out;
      const props = { ...base, [p.name]: v };
      out.push({ component: c.name, machine, tag: c.tag, id: `${machine}--${kebab(p.name)}-${typeof v === 'boolean' ? String(v) : kebab(v) || 'empty'}`, props, story: storyId, args: urlArgs(props) });
    }
  }
  return out;
}

const storyIdOf = (title: string) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}--default`;

interface Cem { modules: { path: string; declarations: { tagName?: string; slots?: { name: string }[] }[] }[] }

export interface DrupalOptions {
  contract: Contract;
  cem: Cem;
  /** Component name → its stories file (for the default args). */
  stories: Record<string, string>;
  /** The theme's machine name, e.g. ds_carbon. */
  theme: string;
  /** Figma mode attributes (data-*) and their modes, for the showcase's ?<mode>= parameters. */
  modes?: Record<string, string[]>;
}

export function drupalFiles(o: DrupalOptions): { files: DrupalFile[]; cases: ShowcaseCase[] } {
  const { contract, theme } = o;
  const label = contract.designSystem.name;
  const slotsOf = (tag: string) => o.cem.modules.flatMap((m) => m.declarations).find((d) => d.tagName === tag)?.slots ?? [];
  const files: DrupalFile[] = [];
  const cases: ShowcaseCase[] = [];
  const components = contract.components.filter((c): c is ContractComponent & { tag: string } => !!c.tag && !c.buildingBlock);

  files.push({ path: `${theme}/${theme}.info.yml`, content: [
    `# Generated by ds-sync from the Figma file "${label}" (${contract.designSystem.figma.version}). Do not edit by hand.`,
    `name: ${y(`${label} (ds-sync)`)}`,
    'type: theme',
    `description: ${y(`The ${label} Web Components as Single-Directory Components, generated from Figma by ds-sync.`)}`,
    'core_version_requirement: ^10.3 || ^11',
    'base theme: false',
    'libraries:',
    `  - ${theme}/ds-sync`,
    '',
  ].join('\n') });
  files.push({ path: `${theme}/${theme}.libraries.yml`, content: [
    '# The design system: every custom element (one ES module), and the page styles the Storybook preview loads: fonts',
    '# and the design tokens, each Figma mode a [data-<collection>="<mode>"] block. Built by "npm run build:lib".',
    'ds-sync:',
    '  js:',
    '    dist/components.js: { attributes: { type: module }, preprocess: false, minified: true }',
    '  css:',
    '    theme:',
    '      dist/styles.css: { preprocess: false }',
    '',
  ].join('\n') });

  for (const c of components) {
    const machine = kebab(c.name);
    const slots = slotsOf(c.tag);
    const props = c.props.map((p) => ({ p, s: schemaOf(p.type) }));
    const yml = [
      `# Generated by ds-sync from Figma (${c.figma.nodeIds.join(', ')}). Do not edit by hand.`,
      '$schema: https://git.drupalcode.org/project/drupal/-/raw/HEAD/core/assets/schemas/v1/metadata.schema.json',
      `name: ${y(c.name)}`,
      'status: stable',
      `group: ${y(label)}`,
      ...(c.description ? [`description: ${y(c.description.replace(/\s+/g, ' ').trim().slice(0, 300))}`] : []),
      'libraryOverrides:',
      '  dependencies:',
      `    - ${theme}/ds-sync`,
      'props:',
      '  type: object',
      ...(props.length ? ['  properties:'] : ['  properties: {}']),
      ...props.flatMap(({ p, s }) => [
        `    ${p.name}:`,
        `      type: ${s.type}`,
        `      title: ${y(p.figma ? p.figma.replace(/\s*\((variant|boolean|text|instance)\)$/i, '') : p.name)}`,
        ...(s.enum ? [`      enum: [${s.enum.map((v) => y(v)).join(', ')}]`] : []),
        ...(p.description ? [`      description: ${y(p.description)}`] : []),
      ]),
      ...(slots.length ? ['slots:', ...slots.flatMap((sl) => [`  ${twigVar(sl.name || 'content')}:`, `    title: ${y(sl.name ? sl.name.replace(/-/g, ' ') : 'Content')}`])] : []),
      '',
    ].join('\n');
    const twig = [
      '{#',
      '/**',
      ' * @file',
      ` * ${c.name}: <${c.tag}>, generated by ds-sync from Figma. The element does the rendering; this template only sets`,
      ' * its attributes and fills its slots.',
      ' */',
      '#}',
      `<${c.tag}{{ attributes }}`,
      ...props.map(({ p, s }) => (s.type === 'boolean'
        ? `{%- if ${p.name} %} ${attr(p.name)}{% endif %}`
        : `{%- if ${p.name} is not null and ${p.name} is not same as('') %} ${attr(p.name)}="{{ ${p.name} }}"{% endif %}`)),
      `>`,
      ...slots.map((sl) => (sl.name
        ? `{%- if ${twigVar(sl.name)} %}<span slot="${sl.name}" style="display: contents">{{ ${twigVar(sl.name)} }}</span>{% endif %}`
        : '{%- block content %}{{ content }}{% endblock %}')),
      `</${c.tag}>`,
      '',
    ].join('\n');
    files.push({ path: `${theme}/components/${machine}/${machine}.component.yml`, content: yml });
    files.push({ path: `${theme}/components/${machine}/${machine}.twig`, content: twig });
    cases.push(...casesFor(c, storyArgs(o.stories[c.name] ?? ''), storyIdOf(c.title)));
  }

  const mod = 'ds_sync_showcase';
  const modes = o.modes ?? {};
  files.push({ path: `${mod}/${mod}.info.yml`, content: [
    'name: ds-sync showcase',
    'type: module',
    `description: ${y(`Renders every ${label} component in each of its states: the surface ds-sync's Drupal parity test measures.`)}`,
    'core_version_requirement: ^10.3 || ^11',
    'package: ds-sync',
    '',
  ].join('\n') });
  files.push({ path: `${mod}/${mod}.routing.yml`, content: [
    `${mod}.index:`,
    '  path: /ds-sync/showcase',
    '  defaults:',
    `    _controller: '\\Drupal\\${mod}\\Controller\\ShowcaseController::index'`,
    "    _title: 'ds-sync showcase'",
    '  requirements:',
    "    _permission: 'access content'",
    `${mod}.component:`,
    '  path: /ds-sync/showcase/{component}',
    '  defaults:',
    `    _controller: '\\Drupal\\${mod}\\Controller\\ShowcaseController::component'`,
    "    _title: 'ds-sync showcase'",
    '  requirements:',
    "    _permission: 'access content'",
    "    component: '[a-z0-9-]+'",
    '',
  ].join('\n') });
  files.push({ path: `${mod}/cases.json`, content: `${JSON.stringify({ theme, modes, cases }, null, 1)}\n` });
  files.push({ path: `${mod}/src/Controller/ShowcaseController.php`, content: `<?php

// Generated by ds-sync. Renders the components of the ${theme} theme from cases.json.

namespace Drupal\\${mod}\\Controller;

use Drupal\\Core\\Controller\\ControllerBase;
use Drupal\\Core\\Url;
use Symfony\\Component\\HttpFoundation\\Request;
use Symfony\\Component\\HttpKernel\\Exception\\NotFoundHttpException;

/**
 * Every component in each state: a link list, and one page per component.
 */
class ShowcaseController extends ControllerBase {

  /**
   * The cases ds-sync wrote: theme, Figma modes and states.
   */
  protected function data(): array {
    $file = \\Drupal::service('extension.list.module')->getPath('${mod}') . '/cases.json';
    return json_decode(file_get_contents($file), TRUE);
  }

  /**
   * Figma modes from the query (?Theme=Gray%2010%20Theme), as data attributes on the wrapper; known modes only.
   */
  protected function modeAttributes(Request $request, array $modes): array {
    $attributes = [];
    foreach ($modes as $key => $values) {
      $value = $request->query->get($key);
      if (is_string($value) && in_array($value, $values, TRUE)) {
        $attributes['data-' . $key] = $value;
      }
    }
    return $attributes;
  }

  public function index(): array {
    $data = $this->data();
    $items = [];
    foreach (array_unique(array_column($data['cases'], 'machine')) as $machine) {
      $items[] = ['#type' => 'link', '#title' => $machine, '#url' => Url::fromRoute('${mod}.component', ['component' => $machine])];
    }
    return ['#theme' => 'item_list', '#items' => $items, '#cache' => ['max-age' => 0]];
  }

  public function component(string $component, Request $request): array {
    $data = $this->data();
    $cases = array_values(array_filter($data['cases'], fn ($c) => $c['machine'] === $component));
    if (!$cases) {
      throw new NotFoundHttpException();
    }
    $build = [
      '#type' => 'container',
      '#attributes' => ['class' => ['ds-showcase']] + $this->modeAttributes($request, $data['modes'] ?? []),
      '#cache' => ['max-age' => 0],
    ];
    foreach ($cases as $i => $case) {
      $build['case_' . $i] = [
        '#type' => 'container',
        '#attributes' => ['class' => ['ds-case'], 'data-case' => $case['id'], 'data-story' => $case['story'], 'data-args' => $case['args'], 'style' => 'display: inline-block; padding: 16px'],
        'component' => [
          '#type' => 'component',
          '#component' => $data['theme'] . ':' . $case['machine'],
          '#props' => $case['props'],
        ],
      ];
    }
    return $build;
  }

}
` });
  return { files, cases };
}

/** Writes the theme and the showcase module from a generated WC Storybook (after "npm run build:lib" there). */
export function writeDrupal(o: { from: string; out: string; theme: string }): { components: number; cases: number; files: number } {
  const read = (f: string) => JSON.parse(readFileSync(join(o.from, f), 'utf8')) as unknown;
  if (!existsSync(join(o.from, 'contract.json')) || !existsSync(join(o.from, 'custom-elements.json'))) throw new Error(`${o.from} is not a generated Web Components Storybook (no contract.json or custom-elements.json): generate the web-components target first.`);
  const contract = read('contract.json') as Contract;
  if (contract.designSystem.framework !== 'web-components') throw new Error(`${o.from} is a ${contract.designSystem.framework ?? 'React'} Storybook: Drupal uses the Web Components (the web-components target).`);
  const dist = join(o.from, 'dist');
  if (!existsSync(join(dist, 'components.js')) || !existsSync(join(dist, 'styles.css')) || !existsSync(join(dist, 'tokens.css'))) throw new Error(`No dist/components.js in ${o.from}: run "npm run build:lib" there first (after npm install).`);
  const stories: Record<string, string> = {};
  for (const c of contract.components) {
    const f = join(o.from, 'src', 'components', c.name, `${c.name}.stories.ts`);
    if (existsSync(f)) stories[c.name] = readFileSync(f, 'utf8');
  }
  const tokens = readFileSync(join(dist, 'tokens.css'), 'utf8');
  const modes: Record<string, string[]> = {};
  for (const m of tokens.matchAll(/\[data-([\w-]+)="([^"]+)"\]/g)) (modes[m[1]!] ??= []).includes(m[2]!) || modes[m[1]!]!.push(m[2]!);
  const { files, cases } = drupalFiles({ contract, cem: read('custom-elements.json') as Cem, stories, theme: o.theme, modes });
  for (const dir of [o.theme, 'ds_sync_showcase']) rmSync(join(o.out, dir), { recursive: true, force: true });
  for (const f of files) { mkdirSync(dirname(join(o.out, f.path)), { recursive: true }); writeFileSync(join(o.out, f.path), f.content); }
  cpSync(dist, join(o.out, o.theme, 'dist'), { recursive: true });
  return { components: new Set(cases.map((c) => c.machine)).size, cases: cases.length, files: files.length + readdirSync(dist, { recursive: true }).length };
}
