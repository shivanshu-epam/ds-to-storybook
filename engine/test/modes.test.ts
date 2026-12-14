// Story tests per Figma mode: a mode other than the defaults runs only the components whose tokens it changes.
import { describe, expect, it } from 'vitest';

import { componentTag, modeAffected, tagStories, vitestConfig } from '../src/generate/project.ts';

const toolbars = [{ key: 'Theme', modes: ['White', 'Gray 100'] }, { key: 'Density', modes: ['Normal', 'Compact'] }, { key: 'Brand', modes: ['A', 'B'] }];
const files = [
  { path: 'src/tokens/tokens.css', content: `:root {
  --base-ink: #000;
  --text-primary: var(--base-ink);
  --space-md: 16px;
  --brand-mark: #f00;
}

[data-Theme="Gray 100"] {
  --base-ink: #fff;
}

[data-Density="Compact"] {
  --space-md: 8px;
}

[data-Brand="B"] {
  --unused-token: #0f0;
}
` },
  { path: 'src/components/Label/Label.module.css', content: '.root { color: var(--text-primary); }' },
  { path: 'src/components/Label/Label.tsx', content: "import styles from './Label.module.css';" },
  { path: 'src/components/Field/Field.module.css', content: '.root { padding: 4px; }' },
  { path: 'src/components/Field/Field.tsx', content: "import { Label } from '../Label/Label';" },
  { path: 'src/components/Stack/Stack.module.css', content: '.root { gap: var(--space-md); }' },
  { path: 'src/components/Logo/Logo.tsx', content: "export const Logo = () => <svg style={{ color: 'var(--brand-mark)' }} />;" },
];

describe('story tests per Figma mode', () => {
  it('finds the components a mode can change: through token references and the components they place', () => {
    const a = modeAffected(files, toolbars);
    expect(Object.fromEntries(a)).toEqual({
      'storybook (Theme: Gray 100)': ['Field', 'Label'], // Label's text token refers to base-ink; Field places Label
      'storybook (Density: Compact)': ['Stack'],
      'storybook (Brand: B)': [], // changes a token no component uses
    });
  });

  it('writes one project per mode that changes something, including only those components by tag', () => {
    const config = vitestConfig(toolbars, modeAffected(files, toolbars));
    expect(config).toContain('run("storybook", {}),');
    expect(config).toContain(`run("storybook (Theme: Gray 100)", {"Theme":"Gray 100"}, ["${componentTag('Field')}","${componentTag('Label')}"]),`);
    expect(config).toContain('run("storybook (Density: Compact)", {"Density":"Compact"}, ["ds-c-Stack"]),');
    expect(config).not.toContain('Brand: B');
    expect(config).toContain('1 mode(s) change no component');
    expect(config).toContain('tags: { include: only }');
    expect(vitestConfig(toolbars)).toContain('run("storybook (Brand: B)", {"Brand":"B"}),'); // without the analysis: every mode
  });

  it('tags a component\'s stories in the meta, merging with the tags it has', () => {
    const plain = "import x from 'y';\n\nconst meta = {\n  title: 'Components/Button',\n  component: Button,\n} satisfies Meta<typeof Button>;\n\nexport const A: Story = {\n  tags: ['!test'],\n};\n";
    const tagged = tagStories(plain, 'Button');
    expect(tagged).toContain("const meta = {\n  tags: ['ds-c-Button'],\n  title: 'Components/Button',");
    expect(tagged).toContain("export const A: Story = {\n  tags: ['!ds-c-Button', '!test'],"); // out of the tests: out of the mode runs too
    expect(tagStories(tagged, 'Button')).toBe(tagged);
    // A story out of the tests stays out of the mode runs (they include by the tag).
    const variants = `${plain}\nexport const FigmaVariants: Story = {\n  name: "Figma variants",\n  tags: ['!dev', '!test', '!autodocs'],\n};\n`;
    const out = tagStories(variants, 'Button');
    expect(out).toContain("  tags: ['!ds-c-Button', '!dev', '!test', '!autodocs'],");
    expect(out.match(/'ds-c-Button'/g)).toHaveLength(1);
    const withTags = "const meta = {\n  title: 'Components/Icon',\n  tags: ['!dev', '!manifest'],\n} satisfies Meta;\n";
    expect(tagStories(withTags, 'Icon')).toContain("  tags: ['ds-c-Icon', '!dev', '!manifest'],");
  });
});
