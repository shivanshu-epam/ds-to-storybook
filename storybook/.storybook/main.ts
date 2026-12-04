import type { StorybookConfig } from '@storybook/react-vite';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(ts|tsx)'],
  // addon-mcp: an MCP server at /mcp and a component manifest, so AI coding agents use the real props (AGENTS.md).
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y', '@storybook/addon-vitest', '@storybook/addon-mcp'],
  framework: '@storybook/react-vite',
};

export default config;
