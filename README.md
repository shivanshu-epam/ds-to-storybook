# ds-sync: Figma to Storybook

**A tool that turns any Figma design system into a working, tested Storybook, and keeps it in sync, for any tech stack.** Point it at a Figma file and it:

- finds every component;
- generates components (React, or Web Components for any framework), design tokens, stories (with interaction and accessibility tests) and docs pages built from your Figma documentation;
- tells you what Figma doesn't specify;
- proves the result with four gates on the Storybook's first page:
  - **complete:** every Figma item is in Storybook;
  - **works:** the story tests pass, with axe;
  - **looks right:** every variant matches Figma or has its cause;
  - **sourced:** descriptions and usage are reviewed;
- makes the Storybook ready for AI coding agents: Storybook's MCP server, `AGENTS.md` and `contract.json`. Agents then use your real components and props instead of guessing.

**See it end to end:** `scripts/demo.sh` (this repository's design system) or `scripts/demo.sh examples/carbon` (Carbon's real components). Each runs generate, the story tests, Storybook, the visual check and the quality report.

## Quick start

**Without a terminal:** in an empty folder (Node 22.13 or newer), run

```bash
npx @shivanshu.mathur/ds-sync studio
```

Your browser opens the ds-sync app (light and dark). Start a project from a Figma design system (the ds-sync Figma plugin's export works on every Figma plan, with no token), one Figma screen or a website, press **Create and build**, and watch each step run (later builds: **⋯ → Rebuild & check** on the project's Home). Then check Quality, review what changed, and open the Storybook: its Guides say how to install and use the components.

When the design changes, designers review it **in Figma**: paired with the app, the plugin shows what changed since the last sync, per component, and sends their approvals. In the app, each change is approved or rejected per component, and **only approved changes reach code**. One app keeps several design systems (projects), with their history. Everything stays on your computer.

**From the terminal**, in your own project folder:

```bash
npx @shivanshu.mathur/ds-sync init --figma "https://www.figma.com/design/<file-key>/..."   # asks for a Figma token, detects your stack
npx @shivanshu.mathur/ds-sync discover                                                     # review what was found: .ds-sync/discovery.md
npx @shivanshu.mathur/ds-sync generate                                                     # writes ./storybook
cd storybook && npm install && npm run storybook                         # http://localhost:6006
```

To work on ds-sync itself, build it from this repository instead: `cd engine && npm ci && npm run build && npm link` gives you the `ds-sync` command. Releases: [docs/RELEASING.md](docs/RELEASING.md) and [engine/CHANGELOG.md](engine/CHANGELOG.md).

Step-by-step guide: [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md). Prefer a guided run? Use the **Claude Code plugin** in [`engine/claude-plugin`](engine/claude-plugin/README.md). It runs these steps, asks the questions only a person can answer (for example, what a component should do), and explains the results. It also proposes code names and descriptions for Figma properties as reviewed decisions (`ds-sync review`, `interpret`, `decisions`, `eval`). AI is optional: the engine never needs it. Design and benchmark: [docs/HYBRID.md](docs/HYBRID.md).

## What's in this repo

| Folder | What it is |
| --- | --- |
| [`engine/`](engine/) | **The tool**: the `ds-sync` CLI (TypeScript, Node 22.13+). |
| [`engine/claude-plugin/`](engine/claude-plugin/README.md) | **Claude Code plugin**: skills that drive the CLI, interpret Figma into reviewed decisions, and diagnose fidelity failures. See [docs/HYBRID.md](docs/HYBRID.md). |
| [`engine/app/`](engine/app/) | **The ds-sync app** (`ds-sync studio`): the tool as a local web app (React, on the Wix Design System). All projects and New project (from a Figma file, one screen, a website or a folder); in each project Home, Changes (approved per change), Components, Quality, Activity, Integrations and Settings. The server is in [`engine/src/studio/`](engine/src/studio/). |
| [`plugin/`](plugin/README.md) | **Figma plugin**: reviews what changed since the last sync, per component, and sends the review to the app (or saves it as a .zip); also exports the design system file (variables included), for every Figma plan. It ships in the npm package too. |
| [`engine/templates/github-workflow.yml`](engine/templates/github-workflow.yml) | **GitHub Action** (`ds-sync init --ci`): every weekday it checks whether Figma changed (one API call); if so it regenerates, tests, compares with Figma, and opens a pull request that lists what changed in Figma, labelled by kind, with before/after renders. A triage says whether it may merge on its own (only the kinds of change you list, nothing breaking, every check passing) or needs a person, and flags breaking API changes. Optionally, Claude proposes names for new components, for a person to accept. |
| [`storybook/`](storybook/) | **Example output, React**: generated from the "Design system AI" Figma file. 27 components. Every story is also tested in each Figma mode (light and dark theme, two brands): all 306 pass. Contrast issues in the design (dark theme, second brand, and the Input placeholder) are accepted per mode as known issues, listed in `ds-sync.config.json` and [PLAN.md](PLAN.md). |
| [`storybook-web-components/`](storybook-web-components/) | **Example output, Web Components** from the same file: the same 27 components as `<ds-…>` custom elements that work in React, Vue, Angular, Svelte or plain HTML. Same CSS, same test results. |
| [`PLAN.md`](PLAN.md) | Roadmap, status and open decisions. |
| [`docs/README.md`](docs/README.md) | **All documentation, by question**: why it exists, user flows, HLD, LLD, one page per feature, every feature tested end to end, and what is done and next ([`docs/STATUS.md`](docs/STATUS.md)). |
| [`docs/GETTING-STARTED.md`](docs/GETTING-STARTED.md) | **Installation and usage guide**: prerequisites, setup, generate, check, keep in sync, use the components in an app, troubleshooting. |
| [`docs/PROJECT-JOURNEY.md`](docs/PROJECT-JOURNEY.md) | **The whole project in one document**: how it started, where the plan changed and why, HLD/LLD diagrams, every flow, every Storybook with its Figma file and accuracy, folder structure, what's left. |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | How everything works today, with flow diagrams: pipeline, IR, style compiler, tokens, templates, targets, tests, visual check, change summary, CI loop. |
| [`docs/STRATEGY.md`](docs/STRATEGY.md) | The original technical strategy (written before the build). |

## Any tech stack

The tool follows the pattern multi-framework design systems use (Adobe Spectrum, IBM Carbon, Ionic, Shoelace): three layers, each usable on its own.

| Layer | Output | Works with |
| --- | --- | --- |
| Tokens | `tokens.css` (custom properties, modes as attributes), `tokens.json` (W3C DTCG), `tokens.ts` | Any web stack; DTCG feeds Style Dictionary, Tokens Studio and native platforms |
| Components: `web-components` target | Lit custom elements in Shadow DOM, form-associated, with React JSX typings | React, Vue, Angular, Svelte, plain HTML, any future framework |
| Components: `react` target | Native React + TypeScript + CSS Modules | React teams who want idiomatic React components |

`ds-sync init` detects the project's framework and suggests the output: React apps get `react`, every other stack gets `web-components`, and React monorepos get both. One run can produce several targets (`generate.targets`); they share the same CSS, generated once from Figma, so they look identical.

## How it works

1. **Discover.** It finds every component set on every page, including nested ones. It classifies frames as documentation, examples or other, and lists anything unclear for a person to confirm.
2. **Extract.** It reads the Figma REST API into a normalized model: variants, properties, layout, tokens, icons and doc text.
3. **Tokens.** Figma variables become CSS custom properties. Modes (light/dark, brands) become attributes.
4. **Components.** Archetype templates (button, checkbox, accordion, switch, radio, input, dialog, select-only combobox) add tested WAI-ARIA behaviour. The generic template renders every other component from its Figma layers, and also recognises behaviour from structure: disclosures, tabs, radio and checkbox groups, listboxes, menus and menu buttons. Where nothing matches, the docs say the behaviour isn't specified yet.
5. **Stories and docs.** It writes variant × state matrices, axis stories, play tests and MDX pages with the Figma documentation text. Foundations pages (colours, typography, spacing, radius, sizing, borders, elevation, motion, opacity) come from the Figma variables, or from the file's colour, text and effect styles when there are none.
6. **Check.** `ds-sync docs lint` checks every docs page against the documentation standard; `ds-sync audit` scores each component per fidelity measure.
7. **Report.** `GENERATION-REPORT.md` records every assumption and gap; `token-map.json` records every token decision.
8. **Visual check.** `ds-sync visual` compares every Figma variant, as Figma renders it, with the generated Storybook, pixel by pixel, and writes an HTML report (Figma, code and difference side by side).
9. **Agent build test (optional, on demand).** `ds-sync agent-test` asks an AI coding agent (Claude, headless) to rebuild the design system's own Figma example screens using the generated Storybook, its `AGENTS.md`, `contract.json` and MCP server. Each screen is scored on its own: it builds, it uses only the design system, it looks like Figma's render, and it passes axe. `--baseline` runs the same screens with the source code only, to show what the agent-ready output adds. It costs money (one capped Claude call per screen), so it never runs inside `generate` or CI; `--dry-run` lists the screens and the spending cap first.

## Licence

MIT. See [LICENSE](LICENSE).
