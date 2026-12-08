// Drupal: the Web Components as Single-Directory Components and the showcase module: what ds-sync writes. Drupal
// itself validates every component.yml against its metadata schema when it discovers the components (the real Drupal
// 11 run, production-platform/13-hard-test.md).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Contract } from '../src/generate/agents.ts';
import { casesFor, drupalFiles, machineName, schemaOf, storyArgs, writeDrupal } from '../src/generate/drupal/index.ts';
import { verdictOf } from '../src/generate/drupal/parity.ts';

const contract: Contract = {
  designSystem: { name: 'Acme', package: '@acme/wc', figma: { fileKey: 'K', fileName: 'Acme', version: 'v1' }, generatedBy: 'ds-sync test', framework: 'web-components' },
  components: [
    {
      name: 'Button', tag: 'ds-button', title: 'Components/Button', import: "import '@acme/wc';", buildingBlock: false, description: 'Triggers an action: one per view.',
      props: [
        { name: 'styleVariant', type: '"primary" | "ghost"', figma: 'Style (variant)' },
        { name: 'size', type: '"small" | "large"', figma: 'Size (variant)' },
        { name: 'disabled', type: 'boolean', figma: 'State=Disabled' },
        { name: 'buttonText', type: 'string', figma: 'Button text (text)' },
        { name: 'accessibleLabel', type: 'string | undefined' },
      ],
      figma: { fileKey: 'K', nodeIds: ['1:2'] }, complete: true,
    },
    { name: 'ButtonPart', tag: 'ds-button-part', title: 'Components/Button part', import: '', buildingBlock: true, props: [], figma: { fileKey: 'K', nodeIds: ['1:3'] }, complete: true },
  ],
} as unknown as Contract;
const cem = { modules: [{ path: 'src/components/Button/ds-button.ts', declarations: [{ tagName: 'ds-button', slots: [{ name: '' }, { name: 'swap-icon' }] }] }] };
const stories = { Button: `const meta = {\n  tags: ['ds-c-Button'],\n  title: "Components/Button",\n  args: { styleVariant: "primary", size: "large", disabled: false, buttonText: "Button" },\n  argTypes: {},\n} satisfies Meta;\n` };

describe('Drupal SDC', () => {
  it('reads prop types and the default story args', () => {
    expect(schemaOf('"a" | "b c"')).toEqual({ type: 'string', enum: ['a', 'b c'] });
    expect(schemaOf('boolean')).toEqual({ type: 'boolean' });
    expect(schemaOf('string | undefined')).toEqual({ type: 'string' });
    expect(schemaOf('"a" | string')).toEqual({ type: 'string' });
    expect(storyArgs(stories.Button)).toEqual({ styleVariant: 'primary', size: 'large', disabled: false, buttonText: 'Button' });
    expect(storyArgs('const meta = {\n  args: { onClick: fn() },\n}')).toEqual({});
    expect(machineName('ds-Carbon WC')).toBe('ds_carbon_wc');
    expect(machineName('9lives')).toBe('ds_9lives');
  });

  it('writes a component per element (no building blocks): enum, boolean and text props, slots, attributes only', () => {
    const { files } = drupalFiles({ contract, cem, stories, theme: 'ds_acme', modes: { Theme: ['Light', 'Dark'] } });
    const file = (p: string) => files.find((f) => f.path === p)?.content ?? '';
    expect(files.map((f) => f.path)).toEqual([
      'ds_acme/ds_acme.info.yml', 'ds_acme/ds_acme.libraries.yml',
      'ds_acme/components/button/button.component.yml', 'ds_acme/components/button/button.twig',
      'ds_sync_showcase/ds_sync_showcase.info.yml', 'ds_sync_showcase/ds_sync_showcase.routing.yml', 'ds_sync_showcase/cases.json', 'ds_sync_showcase/src/Controller/ShowcaseController.php',
    ]);
    expect(file('ds_acme/ds_acme.info.yml')).toMatch(/^type: theme$/m);
    expect(file('ds_acme/ds_acme.info.yml')).toMatch(/^core_version_requirement: \^10\.3 \|\| \^11$/m);
    expect(file('ds_acme/ds_acme.libraries.yml')).toContain('dist/components.js: { attributes: { type: module }');
    const yml = file('ds_acme/components/button/button.component.yml');
    expect(yml).toContain('    styleVariant:\n      type: string\n      title: Style\n      enum: [primary, ghost]');
    expect(yml).toContain('    disabled:\n      type: boolean\n      title: State=Disabled'.replace('State=Disabled', "'State=Disabled'"));
    expect(yml).toContain('    buttonText:\n      type: string\n      title: Button text');
    expect(yml).toContain("description: 'Triggers an action: one per view.'");
    expect(yml).toContain('slots:\n  content:\n    title: Content\n  swap_icon:\n    title: swap icon');
    expect(yml).toContain('libraryOverrides:\n  dependencies:\n    - ds_acme/ds-sync');
    const twig = file('ds_acme/components/button/button.twig');
    expect(twig).toContain('<ds-button{{ attributes }}');
    expect(twig).toContain("{%- if styleVariant is not null and styleVariant is not same as('') %} style-variant=\"{{ styleVariant }}\"{% endif %}");
    expect(twig).toContain('{%- if disabled %} disabled{% endif %}');
    expect(twig).toContain('{%- if swap_icon %}<span slot="swap-icon" style="display: contents">{{ swap_icon }}</span>{% endif %}');
    expect(twig).toContain('{%- block content %}{{ content }}{% endblock %}');
    expect(twig).not.toMatch(/\{% (for|set) /); // no logic of its own
    expect(file('ds_sync_showcase/src/Controller/ShowcaseController.php')).toContain("'#type' => 'component'");
  });

  it('showcases the defaults, then each other value and each boolean flipped, with the Storybook args for the same state', () => {
    const c = contract.components[0]! as Contract['components'][number] & { tag: string };
    const cases = casesFor(c, storyArgs(stories.Button), 'components-button--default');
    expect(cases.map((x) => x.id)).toEqual(['button--default', 'button--style-variant-ghost', 'button--size-small', 'button--disabled-true']);
    expect(cases[0]!.props).toEqual({ styleVariant: 'primary', size: 'large', disabled: false, buttonText: 'Button' });
    expect(cases[3]!.args).toBe('styleVariant:primary;size:large;disabled:!true;buttonText:Button');
    expect(casesFor(c, {}, 'x', 2)).toHaveLength(2);
  });

  it('writes the theme from a generated WC Storybook, with its built library; refuses one without it', () => {
    const sb = mkdtempSync(join(tmpdir(), 'ds-wc-'));
    writeFileSync(join(sb, 'contract.json'), JSON.stringify(contract));
    writeFileSync(join(sb, 'custom-elements.json'), JSON.stringify(cem));
    mkdirSync(join(sb, 'src', 'components', 'Button'), { recursive: true });
    writeFileSync(join(sb, 'src', 'components', 'Button', 'Button.stories.ts'), stories.Button);
    const out = mkdtempSync(join(tmpdir(), 'ds-drupal-'));
    expect(() => writeDrupal({ from: sb, out, theme: 'ds_acme' })).toThrow(/npm run build:lib/);
    mkdirSync(join(sb, 'dist'));
    writeFileSync(join(sb, 'dist', 'components.js'), 'customElements.define("ds-button", class extends HTMLElement {});');
    writeFileSync(join(sb, 'dist', 'tokens.css'), ':root { --x: 1px; }\n[data-Theme="Dark"] { --x: 2px; }\n');
    writeFileSync(join(sb, 'dist', 'styles.css'), ':root { --x: 1px; }\n');
    expect(writeDrupal({ from: sb, out, theme: 'ds_acme' })).toMatchObject({ components: 1, cases: 4 });
    expect(existsSync(join(out, 'ds_acme', 'dist', 'components.js'))).toBe(true);
    expect(JSON.parse(readFileSync(join(out, 'ds_sync_showcase', 'cases.json'), 'utf8'))).toMatchObject({ theme: 'ds_acme', modes: { Theme: ['Dark'] } });
    writeFileSync(join(sb, 'contract.json'), JSON.stringify({ ...contract, designSystem: { ...contract.designSystem, framework: 'react' } }));
    expect(() => writeDrupal({ from: sb, out, theme: 'ds_acme' })).toThrow(/Drupal uses the Web Components/);
  });

  it('grades parity: a pixel of offset or anti-aliasing is close, not a difference', () => {
    expect(verdictOf(1.5, true)).toBe('same');
    expect(verdictOf(1.5, false)).toBe('close');
    expect(verdictOf(11, true, 'offset')).toBe('close'); // a small icon one device pixel lower
    expect(verdictOf(11, true, 'colour')).toBe('differs');
    expect(verdictOf(11, false, 'offset')).toBe('differs'); // another size is not a rendering difference
  });
});
