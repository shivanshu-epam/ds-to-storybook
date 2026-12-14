import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const dirname = path.dirname(fileURLToPath(import.meta.url));

// Every story is a test: it must render, its play function must pass, and axe must find no violations.
// Stories run once per Figma mode (defaults, project=project-b, theme=dark), so contrast is checked in every theme.
// In a mode other than the defaults, only the components whose tokens that mode changes run (their stories carry the
// tag ds-c-<Component>); the others look exactly as in the defaults.
// Run one mode: npx vitest run --project "storybook (theme: dark)"
const run = (name: string, modes: Record<string, string>, only?: string[]) => ({
  extends: true,
  plugins: [storybookTest({ configDir: path.join(dirname, '.storybook'), ...(only ? { tags: { include: only } } : {}) })],
  define: { 'import.meta.env.VITE_DS_MODES': JSON.stringify(JSON.stringify(modes)) },
  test: {
    name,
    // Large libraries: the first story of a file includes browser start-up, which can pass 15 s under full-suite load.
    testTimeout: 30000,
    browser: { enabled: true, headless: true, provider: playwright({}), instances: [{ browser: 'chromium' as const }] },
  },
});

export default defineConfig({
  test: {
    projects: [
      run("storybook", {}),
      run("storybook (project: project-b)", {"project":"project-b"}, ["ds-c-Accordion","ds-c-Alert","ds-c-AutoplayToggle","ds-c-AvatarGlyph","ds-c-AvatarIdentity","ds-c-Badge","ds-c-BreadcrumbItem","ds-c-Button","ds-c-Checkbox","ds-c-DatePicker","ds-c-Dialog","ds-c-Divider","ds-c-Dropdown","ds-c-DropdownMenu","ds-c-DropdownTrigger","ds-c-Form","ds-c-Input","ds-c-InputControl","ds-c-InputField","ds-c-ListItem","ds-c-NavControl","ds-c-PaginationDot","ds-c-RadioControl","ds-c-RadioField","ds-c-RadioGroup","ds-c-Separator","ds-c-Switch","ds-c-ViewportsAccordion","ds-c-ViewportsAlert","ds-c-ViewportsAvatar","ds-c-ViewportsBadge","ds-c-ViewportsBreadcrumb","ds-c-ViewportsButton","ds-c-ViewportsCarousel","ds-c-ViewportsCheckbox","ds-c-ViewportsDatePicker","ds-c-ViewportsDialog","ds-c-ViewportsDivider","ds-c-ViewportsDropdown","ds-c-ViewportsForm","ds-c-ViewportsInput","ds-c-ViewportsListItem","ds-c-ViewportsRadio","ds-c-ViewportsSwitch"]),
      run("storybook (theme: dark)", {"theme":"dark"}, ["ds-c-Accordion","ds-c-Alert","ds-c-AutoplayToggle","ds-c-AvatarGlyph","ds-c-AvatarIdentity","ds-c-Badge","ds-c-BreadcrumbItem","ds-c-Button","ds-c-Checkbox","ds-c-DatePicker","ds-c-Dialog","ds-c-Divider","ds-c-Dropdown","ds-c-DropdownMenu","ds-c-DropdownTrigger","ds-c-Form","ds-c-Input","ds-c-InputControl","ds-c-InputField","ds-c-ListItem","ds-c-NavControl","ds-c-PaginationDot","ds-c-RadioControl","ds-c-RadioField","ds-c-RadioGroup","ds-c-Separator","ds-c-Switch","ds-c-ViewportsAccordion","ds-c-ViewportsAlert","ds-c-ViewportsAvatar","ds-c-ViewportsBadge","ds-c-ViewportsBreadcrumb","ds-c-ViewportsButton","ds-c-ViewportsCarousel","ds-c-ViewportsCheckbox","ds-c-ViewportsDatePicker","ds-c-ViewportsDialog","ds-c-ViewportsDivider","ds-c-ViewportsDropdown","ds-c-ViewportsForm","ds-c-ViewportsInput","ds-c-ViewportsListItem","ds-c-ViewportsRadio","ds-c-ViewportsSwitch"]),
    ],
  },
});
