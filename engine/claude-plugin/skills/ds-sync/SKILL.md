---
name: ds-sync
description: Generate a tested Storybook from a Figma design system, as React components or framework-agnostic Web Components (for Vue, Angular, Svelte or any stack), or refresh it after Figma changes, using the ds-sync CLI; then improve its API and docs with reviewed interpretation decisions. Use when the user wants to build, create, generate, refresh or sync Storybook, stories or component docs from a Figma file or link, set up ds-sync, answer ds-sync discovery questions, interpret or name components, measure accuracy against an existing library, or understand a ds-sync generation report.
---

# Figma to Storybook (ds-sync)

ds-sync does the work; this skill runs it and handles what needs a person's judgement. Never write components, stories or CSS by hand: everything under the generated folder is rebuilt on every run. To change the output, change Figma, the config overrides, or the generator.

## 1. Prerequisites

- Node 22 or newer: `node --version`.
- The CLI: `npx @shivanshu.mathur/ds-sync` (the npm package; `npx @shivanshu.mathur/ds-sync --version` checks it). If the project pins a version (a `@shivanshu.mathur/ds-sync` dev dependency, or `DS_SYNC_VERSION` in `.github/workflows/ds-sync.yml`), use that version: `npx @shivanshu.mathur/ds-sync@<version>`. If npm cannot reach the registry, build it from the repository instead (`git clone https://github.com/shivanshu-epam/ds-to-storybook.git ~/.ds-sync-tool`, then `cd ~/.ds-sync-tool/engine && npm ci && npm run build`) and use `node ~/.ds-sync-tool/engine/dist/cli.js` wherever this skill says `ds-sync`.
- If the user would rather click than type, `ds-sync studio` opens the same steps in their browser (upload the Figma plugin export, Build & verify, results, AI proposals). Suggest it, and let them run it: it keeps running until Ctrl-C.
- A Figma personal access token with `file_content:read`. Ask the user to put it in `.env` as `FIGMA_TOKEN=...` themselves. Do not ask them to paste it into the chat. If they already did, use it, write it only to `.env`, and recommend rotating it.

## 2. Set up (once per project)

Run in the folder that should hold the config:

```bash
ds-sync init --figma "<figma link>" --yes [--dir storybook] [--variables <export.json>] [--ci]
```

- `init` checks that the token can open the file, detects the stack, and writes `ds-sync.config.json`. It also adds `.env` and `.ds-sync/` to `.gitignore`.
- **Variables:** on non-Enterprise plans the Variables API returns 403, and init says so. Then ask the user to export variables with the ds-sync Figma plugin (`plugin/` in the repo), and pass the file with `--variables`. Without it, generation still works, but colours and spacing are raw values instead of tokens.
- **Stack and target:** init detects the framework and suggests the output. React apps get `react`. Vue, Angular, Svelte, Lit or no framework get `web-components` (custom elements that run in any framework). React monorepos get both. Explain the choice in one line and confirm it with the user; override with `--target react|web-components|both`.

## 3. Discover, then ask the questions

```bash
ds-sync discover
```

Read `.ds-sync/discovery.md` and summarise it for the user in plain words:

- how many component sets were found, on which pages;
- which components get an archetype template (behaviour from WAI-ARIA patterns);
- which get the generic template (visuals only, behaviour not specified).

Then work through **Needs a person**, one topic at a time:

| Review item | What to ask | Where the answer goes (`generate.overrides` in `ds-sync.config.json`) |
| --- | --- | --- |
| Unclear frame | Is it documentation, an example, or neither? | `frames: { "<frame id>": "documentation" \| "example" \| "other" }` |
| Interactive component on the generic template | What should it do: keyboard, focus, ARIA role? Is it fine as visuals-only for now? | Note the answer for the report. A matching template, if one exists: `sets: { "<name>": { "template": "action" } }` |
| Unwanted set (an internal part, an old version) | Should it be left out? | `sets: { "<set name>": { "exclude": true } }` |
| Wrong component name | What should it be called? | `sets: { "<set name>": { "name": "NewName" } }` |
| Working or QA page found | Skip it? | `skipPages: ["<page name>"]` |

Templates available: `action` (button), `checkbox` (control + field + group sets), `accordion` (item set with `_header` and `_panel` layers), `switch` (a set with an on/off variant axis, such as Value=Off/On), `radio`, `radio-field` and `radio-group` (a Radio Control/Field/Group family whose control has a selected axis), `input` (a set with a Placeholder text property), `dialog` (a set named dialog or modal), `checkbox-single` (a set with a checked True/False axis, recognised from the property; a mixed axis sets aria-checked="mixed"), `disclosure` (an expanded True/False axis, with a header and a panel found from which layers Figma shows when expanded), `button` and `link` (named as one, not a building block: a native `<button>` or `<a>` around the Figma layers), `radio-single` (a checked axis on a set named as a radio). The generic template also recognises groups of repeated items: tab lists (items with a selected axis, in a set named Tabs), radio groups, checkbox groups and selectable chip groups. A boolean expanded property that shows a panel, with a nested button as trigger, is a disclosure. Repeated items with a selected axis in a set (or item) named as a list, options, dropdown, select or menu become a listbox (one tab stop, `aria-activedescendant`, single or multiple selection from a Selection Type axis; separators and section headings are not options); items without a selected axis in a set named Menu become a menu. `combobox` (a set named as a select, combobox, dropdown, picker or autocomplete, with an Open/Opened/Expanded variant value and a nested list or menu as popup): the field becomes a select-only combobox when the popup holds selectable options, or a menu button when it holds actions; typing to filter and writing the chosen value into the field are not generated: say so. And `generic` (any set). When names and structure cannot tell, an `archetype` decision (`button`, `link`, `checkbox`, `switch`, `disclosure`, `combobox`, `generic`) chooses the behaviour. Screen-size axes follow the viewport only when `generate.breakpoints` says at which width. On every template, an instance swap bound to a layer becomes a content slot, and a placeholder "Slot" instance becomes `children`. Never claim behaviour that no template provides.

## 4. Generate and test

```bash
ds-sync generate
cd <outDir> && npm install && npm run typecheck && npm test
```

Report to the user:

- the components generated and the template behind each;
- the token counts printed by `generate`;
- the test result.

Story tests run once per Figma mode: the default modes as project `storybook`, then each other mode as `storybook (<attribute>: <mode>)`, for example `storybook (theme: dark)`. Group failures by mode when you report them; a contrast failure in only one mode is a token problem in that mode.

For each failing test, read the error and say which kind it is:

- **Design issue:** usually axe colour contrast, or a missing accessible name in Figma. Fixing it belongs in Figma. Accepting it for now needs the user's explicit OK. Then record it in `knownIssues`: `{ "<Component>": "<what and why>" }` for every mode, or per mode, `{ "<Component>": { "theme=dark": "<what and why>" } }` (use `default` for the default modes). Axe then reports instead of failing, only in those modes.
- **Generator issue:** for example a TypeScript error or a broken render. Report it with the output. Do not patch the generated files.

Summarise `GENERATION-REPORT.md`: what came from Figma, what came from archetype defaults, and the gaps. Offer to start Storybook (`npm run storybook`, port 6006).

With the React Storybook running, `ds-sync visual` compares every Figma variant with the code, pixel by pixel, and writes `.ds-sync/visual/report.html`. Every variant that does not match gets a cause:
- **size:** the rendered box differs;
- **anti-aliasing:** differences only on edges and text, from font rendering;
- **offset:** a 1–2 px shift;
- **colour:** a fill differs;
- **other:** needs a person.

Report "matched or explained" and the causes. Look at the "other" and "size" variants first: a different size, or a missing or misplaced layer, is a generator issue.

Then `ds-sync quality` writes the accuracy gates as `QUALITY.md`, and a Guides › Component status page in the Storybook (one row per component):
- **complete:** every Figma item is in Storybook;
- **works:** the story tests pass, with axe;
- **looks right:** every variant is matched or explained;
- **sourced:** descriptions and usage are reviewed.

It reads the story-test results from `test-results.json` in the Storybook folder: `npm run test:report` there (the generated project's reporter; Vitest's own JSON reporter can fail on very large systems). `scripts/demo.sh` in the ds-sync repository runs it all in one command.

Each React Storybook is ready for AI coding agents:
- `AGENTS.md`, with the rules and the component index;
- `contract.json`;
- Storybook's MCP server at `http://localhost:6006/mcp` while it runs.

`ds-sync agent-test` measures that: Claude rebuilds the design system's Figma example screens with it, scored on builds, on-system, looks right and accessible. It costs money, so run it only when the user asks. Run `--dry-run` first, tell them the screens and the total cap it prints, and wait for their yes.

Point the team's app at them (section 8 of docs/GETTING-STARTED.md).

**Scorecards.** Every generated component has one (`scorecard.json`, its docs page, `GENERATION-REPORT.md`). After tests, run `ds-sync audit --tests <vitest json>` and report per measure, never as one number. A ✗ in Interaction or Accessibility is a test failure (use diagnose-fidelity); a ✗ in Documentation usually means no description in Figma (interpret + review-decisions can fill it).

## 5. Interpretation decisions (optional)

Figma names properties for designers (`Show Leading Icon`, `isIntermediate`, `Screen Size`); code needs names and descriptions an engineer would ship. ds-sync never guesses them. They come from `ds-sync.decisions.json`: proposals with evidence, accepted by a person, applied on the next `generate`. Without the file, everything works as before.

1. `ds-sync review` writes one evidence file per component to `.ds-sync/review/` (no Figma calls). Tell the user how many are open.
2. Get proposals, one of two ways:
   - **Headless, many components:** `ds-sync interpret` (runs Claude Code with this plugin, 4 at a time; `--only A,B`, `--model`, `--budget <usd per call>`). It needs the `claude` command and the user's own Claude login or API key. Say what it costs per run before starting a large batch.
   - **In this session, a few components:** run the `interpret-component` skill on each review file, or hand a batch to the `component-interpreter` agent, and record the answers in the decisions file as proposed.
3. Hand over to the `review-decisions` skill: the user accepts, edits or rejects. Never accept on their behalf.
4. `ds-sync generate` applies accepted decisions. `--decisions proposed` previews proposals; the report marks it.
5. **Usage guidance** (the docs Usage section, missing until written): `ds-sync generate` writes one evidence file per component to `.ds-sync/usage/`. Run `ds-sync usage` (headless, same cost note as interpret) or, for a few components, the `write-usage` skill in this session, then record each answer with `ds-sync usage --from <answer.json> --only <Component>`. Every sentence must cite the evidence; the engine drops sentences that do not. The team accepts with `ds-sync decisions accept --only <set>`.
6. **Code map** (code mode, `generate.code`): `ds-sync generate` maps Figma properties to the real component's props by name and writes `.ds-sync/code-map/<Component>.json` for components with properties it could not map. Run `ds-sync map` (headless, same cost note) or the `map-code` skill in this session, and record each answer with `ds-sync map --from <answer.json> --only <Component>`. The engine keeps only mappings the code can express. Accepted decisions are checked against the code on every run; CODE-MAP.md shows any that no longer apply.
7. When the team has existing component code, `ds-sync eval --reference <components folder> --decisions proposed` measures how many of its props the generated API matches. The reference is only for measuring: never give it to the interpret step.

## 6. Keep it in sync

- After a Figma change, run `ds-sync generate` again. It writes `.ds-sync/changes.md` (what changed in Figma, per component) and `.ds-sync/changes/changes.html` (Figma's before/after renders): summarise those for the user before they review the code diff.
- To automate it, run `ds-sync init --ci` (or answer yes during init). That adds `.github/workflows/ds-sync.yml`. Every weekday it checks Figma's version (one API call) and stops if nothing moved; otherwise it regenerates, tests, compares with Figma, and opens a pull request only when the design changed, with the change summary as its description and labels by kind. The repository needs a `FIGMA_TOKEN` secret.

## Rules

- Do not edit generated files. Change Figma, the overrides, or the generator.
- Do not invent behaviour, props or copy that Figma does not have. Name the gap instead.
- Do not set `knownIssues` without the user's explicit agreement.
- Do not accept decisions without the user's explicit agreement; a renamed prop breaks existing code.
- When a test or visual check fails, use the `diagnose-fidelity` skill to sort it before proposing a fix.
- Never commit `.env`, and never print the token.

More detail: [reference/config.md](reference/config.md) (every config field) and [reference/troubleshooting.md](reference/troubleshooting.md).
