import { useEffect } from 'react';
import type { Decorator, Preview } from '@storybook/react-vite';
import { configure, prettyDOM } from 'storybook/test';

import '../src/styles/base.css';

// A failing query names what it looked for and shows at most 1,500 characters of the page (Testing Library prints the
// whole page by default): a large library's results stay small enough for the JSON report.
configure({ getElementError: (message, container) => { const e = new Error([message, container ? prettyDOM(container, 1500) : ''].filter(Boolean).join('\n\n')); e.name = 'TestingLibraryElementError'; return e; } });

// Set by vitest.config.ts: the story tests run once per Figma mode.
const TEST_MODES: Record<string, string> = JSON.parse(import.meta.env.VITE_DS_MODES ?? '{}');

// Figma variable modes are applied as attributes on <html>, so every token resolves in the chosen mode.
const withModes: Decorator = (Story, { globals }) => {
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-project', String(globals.project ?? "project-a"));
    html.setAttribute('data-theme', String(globals.theme ?? "light"));
  }, [globals.project, globals.theme]);
  return <Story />;
};

const preview: Preview = {
  decorators: [withModes],
  globalTypes: {
    project: {
      description: "Figma mode: primitives.color",
      toolbar: { title: "project", icon: 'paintbrush', items: ["project-a", "project-b"], dynamicTitle: true },
    },
    theme: {
      description: "Figma mode: semantic.color",
      toolbar: { title: "theme", icon: 'paintbrush', items: ["light", "dark"], dynamicTitle: true },
    },
  },
  initialGlobals: { project: TEST_MODES["project"] ?? "project-a", theme: TEST_MODES["theme"] ?? "light" },
  parameters: {
    controls: { expanded: true },
    // Accessibility violations fail the story tests.
    a11y: { test: 'error' },
    // Guides first, then a website's About, Foundations, Components and the building blocks (STORY_ORDER).
    options: { storySort: { order: ['Guides', ['Introduction', 'Installation', 'How to use', 'Theming', 'For AI agents', 'Changelog', 'Component status'], 'Introduction', ['About', 'Quality report'], 'Foundations', 'Components', 'Building blocks', '*'] } },
  },
};

export default preview;
