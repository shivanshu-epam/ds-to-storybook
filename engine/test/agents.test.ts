import { describe, expect, it } from 'vitest';

import { agentsGuide, CONTRACT_VERSION, metaDoc, usageOf, type Contract } from '../src/generate/agents.ts';

const contract: Contract = {
  $schema: 'x', version: CONTRACT_VERSION, mode: 'generate',
  designSystem: { name: 'Acme DS', package: '@acme/ui', figma: { fileKey: 'F', fileName: 'Acme DS', version: '42' }, generatedBy: 'ds-sync 0.4.0' },
  tokens: { css: '@acme/ui/tokens.css', json: '@acme/ui/tokens.json' },
  components: [
    { name: 'Button', title: 'Components/Button', import: "import { Button } from '@acme/ui';", buildingBlock: false, description: 'A button starts an action. It is the main control.', usage: { status: 'accepted', whenToUse: ['Use a button to start an action.'], whenNotToUse: ['Do not use it to navigate: use a link.'] }, props: [{ name: 'variant', type: "'primary' | 'ghost'", figma: 'Variant' }, { name: 'children', figma: 'Label' }], figma: { fileKey: 'F', nodeIds: ['1:1'] }, complete: true },
    { name: 'Tag', title: 'Components/Tag', import: "import { Tag } from '@acme/ui';", buildingBlock: false, usage: { status: 'proposed', whenToUse: ['Use a tag to label an item.'], whenNotToUse: [] }, props: [], figma: { fileKey: 'F', nodeIds: ['2:1'] }, complete: false },
    { name: 'ButtonBase', title: 'Components/Button/ButtonBase', import: "import { ButtonBase } from '@acme/ui';", buildingBlock: true, props: [], figma: { fileKey: 'F', nodeIds: ['3:1'] }, complete: true },
  ],
};

describe('agent-ready output', () => {
  it('writes AGENTS.md: rules, how to look things up, the component index, drafts marked, building blocks last', () => {
    const md = agentsGuide(contract);
    expect(md).toContain('# Acme DS: instructions for AI coding agents');
    expect(md).toContain('imported from `@acme/ui`');
    expect(md).toContain('Never invent a prop, variant, size or colour name');
    expect(md).toContain('(`@acme/ui/tokens.css`)');
    expect(md).toContain('claude mcp add --transport http acme-ui-storybook http://localhost:6006/mcp');
    expect(md).toContain('| `Button` | Use a button to start an action. | `variant`, `children` |');
    expect(md).toContain('| `Tag` | Use a tag to label an item. (draft) | — |');
    expect(md).toMatch(/## Building blocks \(do not use directly\)\n\n`ButtonBase`/);
    expect(md).not.toMatch(/\| `ButtonBase` \|/);
  });

  it('writes the meta JSDoc Storybook gives agents: description, usage with its status, and a summary', () => {
    const doc = metaDoc({ description: contract.components[0]!.description, usage: contract.components[0]!.usage });
    expect(doc).toBe('/**\n * A button starts an action. It is the main control.\n *\n * When to use:\n * - Use a button to start an action.\n *\n * When not to use:\n * - Do not use it to navigate: use a link.\n *\n * @summary A button starts an action.\n */\n');
    expect(metaDoc({ usage: contract.components[1]!.usage })).toContain('When to use (draft, not reviewed yet):');
    expect(metaDoc({ description: 'A part. */ evil', buildingBlock: true })).toContain('A part. *\\/ evil');
    expect(metaDoc({})).toBe('');
    expect(usageOf({ status: 'rejected', sources: {} })).toBeUndefined();
  });
});
