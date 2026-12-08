# 06. Story tests per Figma mode

**What:** every story becomes a test. Storybook's Vitest addon checks three things in a real browser:
- the story renders;
- its interactions pass;
- axe finds no accessibility violations.

They run once with the default modes, then again for each Figma mode (theme, density, brand…), but only on the components that mode changes.

## Flow

```mermaid
flowchart LR
  TOK[tokens.css<br/>per mode] --> MA[mode analysis<br/>at generate time]
  CSS[component CSS<br/>var references] --> MA
  MA -->|mode → components it changes| VC[vitest.config.ts<br/>one project per mode]
  VC --> RUN[npm run test:report]
  RUN --> REP[.storybook/test-report.ts<br/>module by module]
  REP --> J[(test-results.json)]
  J --> Q[quality, audit, app]
```

## Sequence

```mermaid
sequenceDiagram
  participant Dev as Engineer / CI
  participant V as Vitest (browser, Playwright)
  participant SB as Storybook stories
  participant R as test-report.ts
  Dev->>V: npm run test:report
  loop each project (default + each mode that changes something)
    V->>SB: render story with the mode's data-* attribute
    SB-->>V: play() interactions, axe
    V->>R: onTestRunEnd(module)
    R->>R: write module JSON, cap each message at 8,000 chars
  end
  R-->>Dev: test-results.json (Vitest's JSON shape)
```

## Why the custom reporter

Vitest's JSON reporter builds the whole report as one string. On Carbon that string grew longer than Node allows ("Invalid string length"). The generated reporter writes the same JSON shape module by module.

## Measured on Carbon

| | Before | Now |
| --- | --- | --- |
| Story runs | 5,014 (every mode × every component) | 918 |
| Result | Out of memory after 37 min | 17.7 min, 3.0 GB at most; 5,998 tests (5,299 pass, 699 fail); report written |

**What the 699 failures are** (all in the default mode):

| Failures | Count |
| --- | --- |
| axe (accessibility) | 641 stories. A story can break several rules: colour contrast in 501, aria-command-name 72, label-content-name-mismatch 54, label-title-only 20, aria-toggle-field-name 17, aria-tab-name 7, nested-interactive 7, aria-required-children 4 |
| Interaction tests | 58: the filterable multiselects' `onOpenChange` 38, Dropdown's `aria-expanded` 12, TextInput's value 4, "role textbox" 4 |

The interaction failures are generator gaps. The contrast failures use Figma's own colours: for example, Carbon's placeholder grey `#a8a8a8` on the field's `#f4f4f4`. Most are in the filterable multiselects, Slider and the fluid fields. Both kinds are listed in [STATUS.md](../../STATUS.md).

## Code

`engine/src/generate/project.ts` (`modeAffected`, `vitestConfig`, `testReporterSource`).
