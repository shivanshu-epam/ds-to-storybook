import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { ExportReader } from '../src/figma/export.ts';
import { groupComponents, isWebsiteKey, siteExport, siteTypes, type SiteElement, type SiteRead, type SiteStyle, type SiteType } from '../src/website/build.ts';
import { inScope, scopeOf } from '../src/website/crawl.ts';
import { siteIntroFiles } from '../src/website/intro.ts';
import { understandSite, websiteArgs } from '../src/website/understand.ts';
import { websiteWording } from '../src/website/wording.ts';
import { drupalReachable } from '../src/studio/project.ts';

const style = (o: Partial<SiteStyle> = {}): SiteStyle => ({
  bg: 'rgba(0, 0, 0, 0)', color: 'rgb(17, 24, 39)', borderColor: 'rgb(0, 0, 0)', border: [0, 0, 0, 0], radius: 8, padding: [10, 20, 10, 20],
  fontFamily: 'Inter, sans-serif', fontSize: 14, fontWeight: 600, lineHeight: 20, letterSpacing: 0, textTransform: 'none', textDecoration: 'none',
  gap: 8, direction: 'row', align: 'center', justify: 'center', shadow: 'none', ...o,
});
const el = (kind: SiteElement['kind'], text: string, s: Partial<SiteStyle>, h = 40, page = 'https://acme.test/'): SiteElement => ({
  kind, page, text, w: 120, h, style: style(s), parts: [{ type: 'text', text, w: 80, h: 20 }], shot: Buffer.from('png'),
});
const BLUE = { bg: 'rgb(37, 99, 235)', color: 'rgb(255, 255, 255)' };
const GREY = { bg: 'rgb(229, 231, 235)' };
const OUTLINE = { borderColor: 'rgb(37, 99, 235)', border: [1, 1, 1, 1] as [number, number, number, number], color: 'rgb(37, 99, 235)' };
const RED = { bg: 'rgb(220, 38, 38)', color: 'rgb(255, 255, 255)' };

const site = (elements: SiteElement[]) => ({ url: 'https://acme.test/', title: 'Acme', pages: ['https://acme.test/', 'https://acme.test/about'], elements, body: { bg: 'rgb(255, 255, 255)', color: 'rgb(17, 24, 39)', fontFamily: 'Inter' } });

describe('website → components', () => {
  it('names the looks (most used fill first) and the sizes, one variant per look and size', () => {
    const [button] = groupComponents([
      el('button', 'Go', BLUE), el('button', 'Go', BLUE), el('button', 'Save', BLUE, 32),
      el('button', 'More', GREY), el('button', 'Contact', OUTLINE), el('button', 'Delete', RED),
    ]);
    expect(button!.name).toBe('Button');
    expect(button!.variants.map((v) => v.props)).toEqual(expect.arrayContaining([
      { Variant: 'Primary', Size: 'Large' }, { Variant: 'Primary', Size: 'Small' }, { Variant: 'Secondary', Size: 'Large' }, { Variant: 'Outline', Size: 'Large' }, { Variant: 'Danger', Size: 'Large' },
    ]));
    expect(button!.variants[0]!.count).toBe(2);
  });

  it('cards need to repeat; a single look has no Variant axis', () => {
    expect(groupComponents([el('card', 'One', { bg: 'rgb(255,255,255)' }, 200)])).toEqual([]);
    const [badge] = groupComponents([el('badge', 'New', GREY, 20), el('badge', 'Beta', GREY, 20)]);
    expect(badge!.variants).toHaveLength(1);
    expect(badge!.variants[0]!.props).toEqual({});
  });

  it('writes an export ds-sync reads like the plugin\'s: component sets, variables bound to the paints, screenshots as renders', async () => {
    const r = siteExport(site([el('button', 'Go', BLUE), el('button', 'More', GREY), el('input', '', { bg: 'rgb(255,255,255)', ...OUTLINE }, 38), el('link', 'About', { color: 'rgb(37, 99, 235)' }, 20)]), { exportedAt: '2026-12-10T00:00:00Z' });
    const file = join(mkdtempSync(join(tmpdir(), 'ds-site-')), 'figma-export.zip');
    writeFileSync(file, r.zip);
    const reader = new ExportReader(file);
    expect(isWebsiteKey(reader.manifest.fileKey)).toBe(true);
    expect(reader.manifest.fileKey).toBe('website-acme.test');
    expect(reader.manifest.website).toMatchObject({ url: 'https://acme.test/', pages: ['https://acme.test/', 'https://acme.test/about'], title: 'Acme', named: { by: 'rules' }, found: { components: 3, variants: 4 } });
    expect(Object.values(reader.manifest.componentSets).map((s) => s.name)).toEqual(['Button', 'Link', 'Text field']);
    expect(reader.manifest.renders.png.ids).toHaveLength(4);
    const doc = await reader.file(reader.manifest.fileKey, 10);
    const button = doc.document.children![0]!.children![0]!;
    expect(button.type).toBe('COMPONENT_SET');
    expect(button.componentPropertyDefinitions?.Variant).toMatchObject({ type: 'VARIANT', variantOptions: ['Primary', 'Secondary'] });
    const primary = button.children![0]!;
    expect(primary.name).toBe('Variant=Primary');
    expect(primary.fills![0]!.boundVariables?.color?.id).toBe('VariableID:color/primary');
    expect(primary.children![0]).toMatchObject({ type: 'TEXT', characters: 'Go' });
    expect(primary.children![0]!.componentPropertyReferences?.characters).toMatch(/^Label#/);
    const vars = await reader.localVariables();
    expect(Object.values(vars.meta.variables).map((v) => v.name)).toEqual(expect.arrayContaining(['color/primary', 'color/text', 'color/surface', 'radius/default']));
    expect(r.summary).toMatch(/^3 components \(4 variants\)/);
  });
});

describe('Drupal: is the site there?', () => {
  it('says plainly when nothing answers', async () => {
    await expect(drupalReachable('http://127.0.0.1:9')).rejects.toThrow(/Nothing answers at http:\/\/127\.0\.0\.1:9\. Start the Drupal site first/);
  });
});

const type = (o: Partial<SiteType>): SiteType => ({ fontFamily: '"Google Sans", Arial', fontSize: 16, fontWeight: 400, lineHeight: 24, letterSpacing: 0, textTransform: 'none', color: 'rgb(26, 26, 26)', chars: 400, uses: 8, roles: { paragraph: 8 }, sample: 'Discovering the next great AI features', ...o });

describe('website reading: the part of the site, the looks', () => {
  it('stays in the start page\'s part of the site unless asked for all of it', () => {
    const start = new URL('https://labs.google/disco');
    expect(scopeOf(start)).toBe('/disco');
    expect(scopeOf(new URL('https://labs.google/disco/'))).toBe('/disco');
    expect(scopeOf(new URL('https://acme.test/docs/index.html'))).toBe('/docs');
    expect(scopeOf(new URL('https://acme.test/'))).toBe('/');
    expect(scopeOf(start, 'site')).toBe('/');
    expect(inScope(new URL('https://labs.google/disco/gentabs'), start, '/disco')).toBe(true);
    expect(inScope(new URL('https://labs.google/disco'), start, '/disco')).toBe(true);
    expect(inScope(new URL('https://labs.google/discover'), start, '/disco')).toBe(false);
    expect(inScope(new URL('https://labs.google/fx'), start, '/disco')).toBe(false);
    expect(inScope(new URL('https://other.test/disco'), start, '/disco')).toBe(false);
    expect(inScope(new URL('https://labs.google/fx'), start, '/')).toBe(true);
  });

  it('near-identical looks are one variant, named by role, with no numbered copies', () => {
    const [button] = groupComponents([
      el('button', 'Join', { bg: 'rgb(0, 0, 0)' }), el('button', 'Sign up', { bg: 'rgb(2, 1, 0)' }),
      el('button', 'More', { bg: 'rgb(223, 224, 255)', color: 'rgb(44, 56, 170)' }), el('button', 'Learn', { bg: 'rgb(225, 224, 255)', color: 'rgb(44, 56, 170)' }),
    ]);
    expect(button!.variants.map((v) => v.props.Variant)).toEqual(['Primary', 'Secondary']);
    expect(button!.texts).toEqual(['Join', 'Sign up', 'More', 'Learn']);
  });

  it('the type scale: roles from size and use, largest first in each role', () => {
    const read = { ...site([]), types: [
      type({ fontSize: 64, fontWeight: 500, lineHeight: 70.4, roles: { h1: 2 }, chars: 28, sample: 'Take the web for a fresh spin' }),
      type({ fontSize: 36, fontWeight: 500, lineHeight: 54, roles: { h2: 4 } }),
      type({}), type({ fontSize: 14, roles: { paragraph: 3 }, chars: 90 }),
      type({ fontSize: 12, fontFamily: '"Google Sans Mono"', textTransform: 'uppercase', roles: { link: 5 }, chars: 43 }),
      type({ fontSize: 11, roles: { text: 1 }, chars: 4, uses: 1 }),
    ] };
    expect(siteTypes(read).map((t) => `${t.name} ${t.fontSize}`)).toEqual(['Display/Medium 64', 'Headline/Medium 36', 'Body/Large 16', 'Body/Small 14', 'Label/Medium 12']);
    expect(siteTypes(read, { [siteTypes(read)[0]!.key]: 'Display/Large' })[0]!.name).toBe('Display/Large');
  });
});

describe('website export: foundations, icons, what Claude said', () => {
  const arrow = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="M4 12h16" fill="currentColor"/></svg>';
  const read = (): SiteRead => ({
    ...site([
      el('button', 'Join', { bg: 'rgb(0, 0, 0)' }), el('button', 'Learn', { bg: 'rgb(223, 224, 255)', color: 'rgb(44, 56, 170)' }),
      { ...el('icon-button', '', { bg: 'rgb(255, 255, 255)', shadow: '0px 1px 3px 0px rgba(0, 0, 0, 0.3)' }, 40), parts: [{ type: 'icon', w: 24, h: 24, svg: arrow, name: 'Next' }], label: 'Next' },
      el('badge', 'New', { bg: 'rgb(221, 246, 216)', color: 'rgb(19, 108, 46)' }, 24),
    ]),
    scope: '/disco', description: 'AI features for the web',
    types: [type({ fontSize: 64, roles: { h1: 2 }, chars: 40 }), type({})],
    shadows: [{ css: '0px 1px 3px 0px rgba(0, 0, 0, 0.3)', count: 3 }, { css: '0px 8px 24px 0px rgba(0, 0, 0, 0.2)', count: 1 }],
    shot: Buffer.from('jpg'),
    sections: [{ tag: 'header', hint: 'landing-header', heading: '', h: 80, shot: Buffer.from('s1') }, { tag: 'section', hint: 'hero', heading: 'Take the web for a fresh spin', h: 600, shot: Buffer.from('s2') }],
  });
  const open = (zip: Buffer) => { const f = join(mkdtempSync(join(tmpdir(), 'ds-site-')), 'figma-export.zip'); writeFileSync(f, zip); return new ExportReader(f); };

  it('text styles (Typography), effect styles (Elevation), real icons, sections and the picture', async () => {
    const r = siteExport(read());
    const reader = open(r.zip);
    const styles = Object.values(reader.manifest.styles);
    expect(styles.filter((x) => x.styleType === 'TEXT').map((x) => x.name)).toEqual(['Display/Medium', 'Body/Medium']);
    expect(styles.filter((x) => x.styleType === 'EFFECT').map((x) => x.name)).toEqual(['Elevation/1', 'Elevation/2']);
    const typeNode = Object.values(reader.manifest.styleNodes ?? {}).find((n) => n.name === 'Display/Medium')!;
    expect(typeNode.style).toMatchObject({ fontFamily: 'Google Sans', fontSize: 64 });
    expect(reader.manifest.pages.map((p) => p.name)).toEqual(['Components from acme.test/disco', 'Icons']);
    expect(reader.manifest.renders.svg).toHaveLength(1);
    const doc = await reader.file(reader.manifest.fileKey, 10);
    const iconButton = doc.document.children![0]!.children!.find((c) => c.name === 'Icon button')!;
    const instance = iconButton.children![0]!.children![0]!;
    expect(instance).toMatchObject({ type: 'INSTANCE', name: 'next' });
    expect(reader.manifest.components[instance.componentId!]!.name).toBe('Icons/next');
    expect(iconButton.children![0]!.effects?.[0]).toMatchObject({ type: 'DROP_SHADOW', radius: 3 });
    expect(reader.manifest.website).toMatchObject({ scope: '/disco', shot: 'site/page.jpg', sections: [{ name: 'Header', file: 'site/section-1.jpg' }, { name: 'Hero', heading: 'Take the web for a fresh spin' }], found: { icons: 1, shadows: 2, textStyles: 2 } });
    expect((await reader.fetchBinary('export:site/section-2.jpg')).toString()).toBe('s2');
    // The docs page opens with what the component is for, then what the site uses it for.
    expect(reader.manifest.componentSets[iconButton.id]!.description).toMatch(/^An action shown only as an icon.*On acme\.test\/disco: 1 use on 1 page, such as “Next”\.$/);
  });

  it('applies what Claude understood: names, descriptions, variant names, colours, sections; drops what is not a component', () => {
    const r = siteExport(read(), { named: { by: 'claude', cost: 0.12 }, understanding: {
      summary: 'Google Labs\' experiment for AI features in the browser.',
      components: [
        { kind: 'button', keep: true, name: 'Button', description: 'Joins the waitlist.', variants: { dark: 'Filled', tonal: 'Tonal' } },
        { kind: 'badge', keep: false },
      ],
      colors: { '#000000': 'color/primary', '#dfe0ff': 'color/primary-container' },
      sections: { 1: { name: 'Hero', description: 'Says what Disco is.' } },
    } });
    expect(r.components.map((c) => c.name)).toEqual(['Button', 'Icon button']);
    expect(r.components[0]!.variants.map((v) => v.props.Variant)).toEqual(['Filled', 'Tonal']);
    const reader = open(r.zip);
    const set = Object.values(reader.manifest.componentSets).find((x) => x.name === 'Button')!;
    expect(set.description).toMatch(/^Joins the waitlist\. On acme\.test\/disco: 2 uses/);
    expect(Object.values(reader.manifest.variables!.meta.variables).map((v) => v.name)).toEqual(expect.arrayContaining(['color/primary', 'color/primary-container']));
    expect(reader.manifest.website).toMatchObject({ named: { by: 'claude', cost: 0.12, summary: 'Google Labs\' experiment for AI features in the browser.' }, sections: [{ name: 'Header' }, { name: 'Hero', description: 'Says what Disco is.' }] });
  });

  it('Introduction and Patterns pages: the site\'s words as strings, the pictures as files', () => {
    const reader = open(siteExport(read(), { exportedAt: '2026-12-12T10:00:00Z' }).zip);
    const files = siteIntroFiles(reader.manifest.website!, { components: ['Button', 'Icon button'], exportedAt: reader.manifest.exportedAt, picture: Buffer.from('jpg'), sectionPictures: [Buffer.from('s1'), undefined] });
    expect(files.map((f) => f.path)).toEqual(['src/Introduction.mdx', 'src/assets/website.jpg', 'src/Patterns.mdx', 'src/assets/section-1.jpg']);
    const intro = files[0]!.content;
    expect(intro).toContain('<Meta title="Introduction/About"');
    expect(intro).toContain('{"AI features for the web"}');
    expect(intro).toContain('href="./?path=/story/foundations-elevation--elevation" target="_top"');
    expect(intro).toContain('on 2026-12-12');
    expect(files[2]!.content).toContain('<Meta title="Patterns/Page sections"');
    expect(files[2]!.content).toContain("import section1 from './assets/section-1.jpg';");
    expect(files[2]!.content).not.toContain('section2 from');
  });

  it('the docs speak of the website, not Figma; code and story ids stay', () => {
    const [mdx, story, code] = websiteWording([
      { path: 'src/components/Button/Button.mdx', content: 'Every story is checked with axe in each Figma mode. <th scope="col">Figma</th>' },
      { path: 'src/components/Button/Button.stories.tsx', content: 'export const FigmaVariants = { name: "Figma variants" }; label: { description: \'Figma: Label\' }' },
      { path: 'src/components/Button/Button.tsx', content: '// Visuals come from Figma.' },
    ]);
    expect(mdx!.content).toBe('Every story is checked with axe in each mode. <th scope="col">Design</th>');
    expect(story!.content).toBe('export const FigmaVariants = { name: "Variants on the site" }; label: { description: \'Design: Label\' }');
    expect(code!.content).toBe('// Visuals come from Figma.');
  });
});

describe('website understanding (Claude): one capped call, kept for the same reading', () => {
  const answer = { summary: 'An experiment.', components: [{ kind: 'button', keep: true, name: 'Button', description: 'Starts things.', variants: [{ look: 'dark', name: 'Filled' }] }], colors: [{ hex: '#000000', name: 'Primary' }], textStyles: [], sections: [] };
  const read = (): SiteRead => ({ ...site([el('button', 'Join', { bg: 'rgb(0, 0, 0)' })]), shot: Buffer.from('jpg') });

  it('asks the read-website skill with the evidence and the picture, then reuses the answer at no cost', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-site-ai-'));
    const calls: string[][] = [];
    const runner = async (args: string[]) => { calls.push(args); return { code: 0, stdout: JSON.stringify({ structured_output: answer, total_cost_usd: 0.07 }), stderr: '' }; };
    const logs: string[] = [];
    const first = await understandSite({ read: read(), dir, runner, cwd: dir, budget: 0.5, log: (m) => logs.push(m) });
    expect(first).toMatchObject({ cost: 0.07, understanding: { summary: 'An experiment.', components: [{ kind: 'button', name: 'Button', variants: { dark: 'Filled' } }], colors: { '#000000': 'color/primary' } } });
    expect(calls[0]!.slice(0, 2)).toEqual(['-p', `/ds-sync:read-website ${join(dir, 'evidence.json')}`]);
    expect(calls[0]).toEqual(expect.arrayContaining(['--allowedTools', 'Read', '--max-budget-usd', '0.5']));
    const evidence = JSON.parse(readFileSync(join(dir, 'evidence.json'), 'utf8'));
    expect(evidence).toMatchObject({ site: { url: 'https://acme.test/', title: 'Acme' }, picture: join(dir, 'page.jpg'), components: [{ kind: 'button', variants: [{ look: 'dark', texts: ['Join'], fill: '#000000' }] }] });
    expect(existsSync(join(dir, 'page.jpg'))).toBe(true);
    const again = await understandSite({ read: read(), dir, runner, cwd: dir, budget: 0.5, log: (m) => logs.push(m) });
    expect(again).toMatchObject({ cost: 0, cached: true, understanding: { summary: 'An experiment.' } });
    expect(calls).toHaveLength(1);
    // Another reading of the site asks again.
    await understandSite({ read: { ...read(), elements: [el('button', 'Other', { bg: 'rgb(0, 0, 0)' })] }, dir, runner, cwd: dir, budget: 0.5, log: () => {} });
    expect(calls).toHaveLength(2);
  });

  it('without an answer, ds-sync\'s own names are used and the reason is said', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-site-ai-'));
    const r = await understandSite({ read: read(), dir, runner: async () => ({ code: 1, stdout: JSON.stringify({ result: 'Exceeded USD budget (0.05)', total_cost_usd: 0.05 }), stderr: '' }), cwd: dir, budget: 0.05, log: () => {} });
    expect(r).toEqual({ cost: 0.05, error: 'Exceeded USD budget (0.05)' });
    expect(existsSync(join(dir, 'understanding.json'))).toBe(false);
  });

  it('the schema the call sends has no $schema or $id (claude --json-schema takes the bare schema)', () => {
    const args = websiteArgs('/x/evidence.json', { budget: 0.5, model: 'sonnet', extraArgs: ['--bare'] });
    const schema = JSON.parse(args[args.indexOf('--json-schema') + 1]!);
    expect(schema.$schema).toBeUndefined();
    expect(schema.required).toEqual(['summary', 'components']);
    expect(args.slice(-4)).toEqual(['--model', 'sonnet', '--strict-mcp-config', '--bare']); // none of the user's MCP servers
  });
});
