# 04. Generate the React Storybook

**What:** `ds-sync generate` turns the IR and the decisions into a complete, runnable Storybook project:
- React components with CSS Modules, design tokens as CSS custom properties (one set per Figma mode), fonts and icons;
- stories, a docs page per component, foundations pages and a quality page;
- files for the checks and for agents.

## Flow

```mermaid
flowchart TB
  IR[(IR)] --> TOK[tokens<br/>variables → CSS vars, per mode]
  IR --> FNT[fonts<br/>npm package or substitute]
  IR --> ICO[icons → SVG]
  IR --> T[template per component]
  DEC[(decisions)] --> T
  T --> M[component model<br/>props, layers, variant CSS]
  M --> TSX[Name.tsx + Name.module.css]
  M --> ST[stories: Default, one per axis,<br/>Figma Variants, interactions]
  M --> DOCS[docs page<br/>from Figma docs frames + decisions]
  M --> CM[check manifest<br/>expected value per layer]
  M --> VM[visual manifest<br/>variant → story]
  TOK & FNT & ICO & TSX & ST & DOCS --> P[Storybook project<br/>package.json, .storybook/, vitest config]
  P --> AG[contract.json, AGENTS.md]
  P --> FD[foundations pages]
  P --> REP[GENERATION-REPORT.md,<br/>DOCS-COVERAGE.md, scorecard.json]
```

## Sequence

```mermaid
sequenceDiagram
  participant CLI as ds-sync generate
  participant Gen as generateStorybook
  participant Tpl as templates
  participant FS as storybook/
  CLI->>Gen: config, IR, plan, decisions
  Gen->>Gen: tokens, fonts, icons
  loop each planned component
    Gen->>Tpl: template(ctx, set)
    Tpl-->>Gen: files + model + report
  end
  Gen->>Gen: docs specs, coverage, foundations
  Gen->>Gen: mode analysis (which components each mode changes)
  Gen->>FS: write changed files only (incremental)
  Gen-->>CLI: check manifest (.ds-sync/check/manifest.json)
```

## Rules the output follows

- Every rendered layer has `data-layer="<role>"`, so the check can find it.
- Values bound to Figma variables use `var(--token)`; other values are Figma's raw values.
- **Figma Variants** story: every designed variant, rendered side by side. The visual and layer checks open this story.
- **Interactions** come from the behaviour pack (WAI-ARIA patterns): keyboard, focus, `aria-*`.
- **Hand edits survive** (`handedits.ts`): a file a developer changed under `src/`, `.storybook/`, `types/` or `docspec/` is kept; when the build changes it too, the two are merged like git does; when both changed the same lines, the developer's file stays and the build's version goes to `.ds-sync/incoming/`. Files a person added are never deleted. Each build records what it wrote in `.ds-sync/written.json` and `.ds-sync/base/` (commit them, so teammates and CI see the same).
- **`package.json`** is regenerated, but keeps the team's `"private"` and publishing fields.

## Run it

```bash
ds-sync generate
cd storybook && npm install && npm run storybook
```

## Code

`engine/src/generate/index.ts`, `templates/*`, `styles.ts`, `tokens.ts`, `fonts.ts`, `icons.ts`, `docs.ts`, `foundations.ts`, `project.ts`, `handedits.ts`.

## Limits

- Fonts that are not on npm and not configured are substituted. Findings they cause are explained, not fixed.
