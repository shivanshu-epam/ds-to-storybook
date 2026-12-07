# Getting started with ds-sync

This guide takes a team from a Figma design system file to a running, tested Storybook, and then keeps that Storybook in sync with Figma. No AI is needed for any of it: ds-sync is a command-line tool. The Claude Skill (section 9) is an optional guide on top.

**Time:** about 15 minutes for setup. Generation takes a few minutes for a typical file; very large files (hundreds of nested frames) can take 20–30 minutes the first time because of Figma's API rate limits, then seconds when cached.

## 1. What you get

From one Figma file, ds-sync writes a complete Storybook project (or two):

- **Components** from every component set: React (TypeScript, CSS Modules) and/or Web Components (Lit) that work in Vue, Angular, Svelte, plain HTML or React.
- **Design tokens** from your Figma variables: `tokens.css` (custom properties, with light/dark and brand modes), `tokens.json` (W3C DTCG) and `tokens.ts`.
- **Stories** for every variant, with interaction tests and accessibility checks, run in every Figma mode.
- **Docs pages** built from your Figma documentation frames.
- **A report** (`GENERATION-REPORT.md`) of every assumption and everything Figma does not specify.
- Optionally, **a GitHub workflow** that checks Figma every weekday and opens a pull request when the design changes.

## 2. Before you start

| You need | Notes |
| --- | --- |
| Node.js 22.13 or newer | `node --version` |
| A Figma personal access token | Figma → Settings → Security → Personal access tokens. Scope: **File content: read**. |
| Access to the design system file | The token's owner must be able to open the file. For a community file, duplicate it into your account first. |
| The file link | For example `https://www.figma.com/design/AbC123…/My-Design-System` |
| (Optional) GitHub repository | For the sync workflow. |
| (Optional) Figma desktop app | To run the ds-sync plugin: no API limits, and variables on any plan (section 4.3). |

## 3. Install

Nothing needs installing: every command below runs with `npx @shivanshu.mathur/ds-sync …`, which downloads the published package. Check with `npx @shivanshu.mathur/ds-sync --version`.

To pin a version in a project, add it as a development dependency (`npm install --save-dev @shivanshu.mathur/ds-sync`) and run `npx @shivanshu.mathur/ds-sync …` there. The GitHub workflow that `init --ci` writes pins the version that wrote it.

When you install the generated Storybook's dependencies (`npm install` in `storybook/`), recent npm versions may say that some packages have install scripts and ask you to review them (`npm install-scripts ls`). The Storybook works without approving them; approve only what you recognise.

To work on ds-sync itself, build it from the repository instead:

```bash
git clone https://github.com/shivanshu-epam/ds-to-storybook.git ~/ds-sync-tool
```

```bash
cd ~/ds-sync-tool/engine && npm ci && npm run build && npm link
```

`npm link` puts your build's `ds-sync` command on your PATH; use `ds-sync …` instead of `npx @shivanshu.mathur/ds-sync …`.

### Without a terminal: the ds-sync app

`npx @shivanshu.mathur/ds-sync studio` opens the ds-sync app in your browser (Google Material 3; light, dark or your system's, with a colour you choose in Settings). It works in an empty folder, and it runs the same commands as the steps below, so you can skip to it and come back here for the details.

1. **Projects.** The folder you start it in is your first project. **Add project** adds another folder (an existing design system, or an empty one). The dashboard shows each one's status, what is waiting for you, and recent activity.
2. **Connect Figma** (project setup). Drop in the export of the ds-sync Figma plugin. The page shows where the plugin's `manifest.json` is; import it in the Figma desktop app with Plugins → Development → Import plugin from manifest. Or paste a Figma link and add a token.
3. **Keys (optional).** A Figma token if you don't use the export, and an Anthropic API key if you want AI proposals or the agent test. Both are saved to `.env` in the folder and never shown again. Without an API key, AI steps use your Claude Code login.
4. **Build & verify** (Overview). Generate, story tests, Storybook, the visual check and the quality report, with each step's progress and the live log (Jobs).
5. **Changes from Figma.** A newer export, uploaded in the app or sent from the plugin, becomes a *change set*: what changed since the last sync, one item per component (and per variable collection), with the engine's own description of each change. Approve or reject each one (a rejection can carry a note), then **Apply**: the approved changes are generated, and everything else stays as it was in the last sync. The last sync (`ds-sync.baseline.json`, in the project folder, for git) then moves forward. A rejected change stays visible as drift on the Components and Sync pages.
6. **Components, Sync, Quality.** Every generated component with its Figma source, props, open quality items and history; the versions (latest from Figma, last sync, generated code) with their history; the four quality gates.
7. **AI proposals and the agent test.** Each has a spending cap you set. The agent test only runs after you plan it (free) and accept its total cap.

**Review in Figma.** On a project's setup page, **Create pairing code** (valid 10 minutes, once). In the plugin's **Connection** tab, type it. The plugin then shows, in **Changes**, what changed since the last sync, per component; the designer approves or rejects each one there and presses **Send review**. The change set arrives in the app with their decisions ("approved in Figma"). An approval holds only for the content the designer saw: if the component changed after they approved it, it waits for a new decision. Without the app, **Save as .zip** keeps the review in a file you upload in the app. Details: [plugin/README.md](../plugin/README.md).

The app listens only on this computer (127.0.0.1). Open it from the link it prints: the link carries a key for this session. The plugin uses its own key from pairing, for its own routes only. Projects, change sets, decisions and job history are kept in `~/.ds-sync/studio.db` (`DS_SYNC_HOME` moves it). Stop the app with Ctrl-C, which also stops the Storybook it started. Options: `--port <n>` (default 4600; the plugin expects 4600) and `--no-open`.

## 4. Set up a project

Create (or open) the folder that should hold your Storybook. This can be a new folder or your app's repository.

**4.1 Add the token.** Put it in a `.env` file in that folder (ds-sync adds `.env` to `.gitignore`):

```bash
echo "FIGMA_TOKEN=figd_your_token_here" > .env
```

Never commit the token or paste it into chats or tickets.

**4.2 Run init:**

```bash
npx @shivanshu.mathur/ds-sync init --figma "https://www.figma.com/design/<file-key>/<name>"
```

It checks that the token can open the file, looks at your project (React? Vue? Angular? none?), and asks:

- **Output.** React apps get `react`; Vue, Angular, Svelte, Lit or no framework get `web-components`; a React monorepo gets both. You can choose with `--target react|web-components|both`.
- **Folder** for the generated Storybook (default `storybook`).

It writes `ds-sync.config.json`. Add `--yes` to accept every suggestion, and `--ci` to also install the GitHub workflow (section 7).

**4.3 How ds-sync reads Figma: the API or the plugin export.**

ds-sync reads Figma in one of two ways, and gives the same result either way:

- **The REST API** (a personal access token, section 4.1). Figma limits REST reads by plan and seat. Figma's documentation gives a file you can **edit** (Full or Dev seat) 10 or more reads a minute, and a file you can only **view** about 20 reads a month. In practice, large files on the Starter plan can still be blocked for days even for their owner. The API suits small files and paid plans; for anything else, use the plugin. Variables come through the API only on Enterprise.
- **The ds-sync Figma plugin's export.** The plugin reads the file inside Figma and saves `figma-export.zip`, so there are no API limits, on any plan, and variables are included. Use it when the API is limited, or when you want tokens on a non-Enterprise plan:
  1. In the Figma desktop app, **Plugins → Development → Import plugin from manifest…**, then pick `plugin/manifest.json` from the ds-sync repository (once).
  2. Open the design system file (duplicate a Community file into your drafts first) and run **ds-sync**, tab **Export**.
  3. Save `figma-export.zip` next to `ds-sync.config.json` and add `"export": "figma-export.zip"` under `figma` in the config.

  ds-sync then reads the export whenever it is there (`--source api` or `--source export` forces one). Re-export when the design changes; with the GitHub workflow, committing a new export starts a sync, and no Figma token is needed. Details: [plugin/README.md](../plugin/README.md).

If you stay on the API without Enterprise, the plugin can export variables alone (**Export variables only**, then `"variablesExport": "figma-variables.json"` under `generate`). Without variables, generation still works, but colours and spacing are raw values instead of tokens.

When Figma's API asks for a long wait (its limit for this token and file is used up), ds-sync stops at once and says how long. It never waits for hours.

## 5. Generate

**5.1 Discover** what is in the file:

```bash
npx @shivanshu.mathur/ds-sync discover
```

Open `.ds-sync/discovery.md`. It lists every component set found, the template chosen for each, and **Needs a person** items. Check:

- Components you do not want (internal parts, old versions): add `"sets": { "<name>": { "exclude": true } }` under `generate.overrides`.
- Wrong names: `"sets": { "<name>": { "name": "BetterName" } }`.
- Working or QA pages to skip: `"skipPages": ["<page name>"]`.
- Frames classified wrongly (documentation, example, other): `"frames": { "<frame id>": "documentation" }`.

The [config reference](../engine/claude-plugin/skills/ds-sync/reference/config.md) lists every option.

**5.2 Generate:**

```bash
npx @shivanshu.mathur/ds-sync generate
```

This writes the Storybook folder(s). Everything inside the generated `src/`, `.storybook/` and `types/` folders is rebuilt on every run: **do not edit those files by hand**. Change Figma, the config overrides, or report a generator issue instead.

**5.3 Run it:**

```bash
cd storybook && npm install && npm run storybook
```

Storybook opens at <http://localhost:6006> (the Web Components project uses port 6007). Each component has a docs page, its stories, and a **Figma Variants** story showing every Figma variant.

## 6. Check it

**All at once:** from this repository, `scripts/demo.sh <your project folder>` generates, runs the story tests, starts Storybook, runs the visual check and writes the quality report. Each step below can also run on its own.

**The quality report:** `npx @shivanshu.mathur/ds-sync quality` (after the steps below, with the story tests saved by `npx vitest run --reporter=json --outputFile=test-results.json` in the Storybook folder). It writes the four accuracy gates as the Storybook's first page, *Introduction/Quality report*:
- **Complete:** every Figma item is in Storybook.
- **Works:** the story tests pass, with axe.
- **Looks right:** every variant matches Figma or its difference has a known cause.
- **Sourced:** descriptions and usage guidance are reviewed.


**6.1 Story tests** (render, interactions, accessibility, every Figma mode):

```bash
npm run typecheck && npm test
```

Failures are usually **design issues**, most often colour contrast in one theme. Fix them in Figma, or accept one for now with a recorded reason, per component and optionally per mode:

```json
"knownIssues": {
  "Badge": { "theme=dark": "Text #111827 on badge colours is 1.7–3.5:1; tokens to be fixed in Figma" }
}
```

In those modes the accessibility check reports instead of failing; every other mode stays strict. Accept only what your design-system team agrees to.

**6.2 Visual check against Figma.** With the React Storybook running:

```bash
npx @shivanshu.mathur/ds-sync visual
```

It compares every Figma variant (Figma's own render) with the Storybook, pixel by pixel, and writes `.ds-sync/visual/report.html`: Figma, code and difference side by side, worst first. A different size or a missing or misplaced layer is a generator issue worth reporting; small differences on text edges are font rendering.

**6.3 Read the report.** `GENERATION-REPORT.md` in the generated folder lists, per component, what came from Figma, what was assumed, and what Figma does not specify (for example the behaviour of components that have no behaviour template).

**6.4 Fonts, sidebar and documentation** (optional settings under `generate` in `ds-sync.config.json`):

```json
"generate": {
  "fonts": {
    "Acme Sans": { "package": "@acme/fonts", "imports": ["@acme/fonts/sans.css"] },
    "Acme Display": { "files": ["./fonts/acme-display"] }
  },
  "categories": { "Actions": ["Button", "Link"], "Forms": ["Checkbox", "Input"] },
  "publicComponents": ["CheckboxBase"],
  "internalComponents": ["ListItemRow"]
}
```

- **Fonts.** Every font family the Figma file uses is loaded from its open-source npm package (Fontsource) when one exists, with the weights Figma uses. System fonts (SF Pro, Menlo) stay system fonts. A licensed or brand font needs your own source under `fonts`: an npm package (`package`, `imports`), or the font files themselves (`files`: files or folders of `.woff2`, `.woff`, `.ttf` or `.otf`, relative to the configuration). Files are copied into each generated project under `src/fonts/` and declared with `@font-face`; weight and italic are read from each file name (`Brand-SemiBold.woff2` is 600, `Brand-BoldItalic.ttf` is 700 italic, a file with `Variable` in its name covers every weight). Make sure the licence lets you include the files in your Storybook. The "Fonts" table in `GENERATION-REPORT.md` lists how each family was loaded, and any it could not load; a family published under a slightly different name (for example "TASA Orbiter Display" loaded as "TASA Orbiter") is reported as a substitute to confirm.
- **Sidebar.** Components go under `Components/<category>` when `categories` assigns one. Components Figma marks as building blocks (names starting with `_` or `.`, or ending in `Base`) are built and tested but not listed; their parent's docs page links to them under Composition. `publicComponents` and `internalComponents` override that.
- **Docs pages** follow [the documentation standard](fidelity/STANDARD.md): Overview, Preview, Variants, Properties (grouped, with the Figma property each one comes from), States, Behaviour, Composition, Accessibility, Code and Design reference (Figma links, nested consistency, visual check). Test-only stories are kept out of the sidebar.

**6.5 Scorecards and the audit.** Every component gets a scorecard: one status per fidelity measure (visual, variants, properties, nested consistency, interaction, tokens, accessibility, documentation, open decisions). It appears on its docs page, in `GENERATION-REPORT.md`, and in `scorecard.json`. There is no overall score: each measure is checked on its own. To include real test results:

```bash
cd storybook && npx vitest run --reporter=json --outputFile=../.ds-sync/tests.json; cd ..
```

```bash
ds-sync audit --tests .ds-sync/tests.json
```

The audit writes `.ds-sync/audit.md` (and a short `audit-summary.md`). If a visual check of the same Figma version exists, it uses that too. With `--strict` it exits with an error when any public component fails a measure, for use as a CI gate. The GitHub workflow adds the summary to each pull request.

## 7. Keep it in sync (GitHub)

1. Run `npx @shivanshu.mathur/ds-sync init --ci` (or answer yes during init). It adds `.github/workflows/ds-sync.yml`.
2. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, name `FIGMA_TOKEN`, value: the token.
3. In GitHub: **Settings → Actions → General → Workflow permissions**: tick **Allow GitHub Actions to create and approve pull requests**.
4. Commit the config and the generated folders, push.

Every weekday the workflow asks Figma for the file version (one API call) and stops if nothing changed. When the design changed, it regenerates, runs the tests, compares with Figma, and opens a pull request:

- the description lists **what changed in Figma** per component (properties, variants, colours, sizes, text, docs);
- labels say what kind of change it is (`component-api`, `styles`, `content`, `docs`, `components`);
- the run's `ds-sync-review` artifact holds Figma's before/after renders of the changed variants and the visual report.

Review and merge it like any other pull request. You can also start it by hand: **Actions → ds-sync → Run workflow**.

### How much it does on its own

Each pull request starts with a triage (`ds-sync triage`): **Merged on its own**, **Needs a person**, or **Needs a person: breaking change**, with the reasons. The triage also compares the components' API (`contract.json`) before and after the update, and lists what would break code that uses them: a component, prop or value removed, a prop renamed, a new required prop. The labels follow it: `ds-sync:auto`, `ds-sync:needs-review`, `breaking-change`.

By default **nothing merges on its own**. To let safe updates through, list the kinds of change you trust in `ds-sync.config.json`:

```json
"sync": { "autoMerge": { "kinds": ["styles", "content", "docs"] } }
```

An update then merges by itself only when:
- every change in it is one of those kinds;
- nothing breaks the API;
- the typecheck, story tests and visual check pass;
- Looks right is not lower than before;
- no AI proposal is waiting.

Your branch rules still apply. If they need a review, the pull request waits and says so.

### AI for new components (optional)

With `"sync": { "interpret": true }` and an `ANTHROPIC_API_KEY` repository secret, the workflow asks Claude to propose code names and descriptions, but only for components that have no accepted decision yet. Each call is capped by `sync.interpretBudget` (USD, default 0.5). The proposals come in the same pull request as `ds-sync.decisions.json` entries with the status "proposed". A person accepts them (`ds-sync decisions accept`); until then, the update waits for review.

## 8. Use the components in an app

**With AI coding agents.** Each generated React Storybook is ready for agents (Claude Code, Cursor, Copilot):
- **`AGENTS.md`:** the rules and the component index. Copy it, or point to it, from the app's own `AGENTS.md` or `CLAUDE.md`.
- **`contract.json`:** every component, its import, props and usage guidance.
- **Storybook's MCP server:** while Storybook runs (`npm run storybook`), at `http://localhost:6006/mcp`. Connect it with `claude mcp add --transport http my-ds-storybook http://localhost:6006/mcp`. The agent then looks up the real props and usage with `docs-list` and `docs-show` instead of guessing, and checks its work with `test-run`.


Both outputs are packages whose entry point is TypeScript source (`src/index.ts`), plus `tokens.css` and `tokens.json`. Use them from an app whose bundler compiles TypeScript (Vite, Next.js, Angular CLI, Vue CLI): reference the folder (for example `"my-design-system": "file:../storybook"` in the app's `package.json`, or a workspace in a monorepo), or publish it to your registry as is. ds-sync does not yet produce a precompiled library build.

**React target:**

```tsx
import { Button } from 'my-design-system-storybook';
import 'my-design-system-storybook/tokens.css';

<Button variant="primary" onClick={save}>Save</Button>
```

**Web Components target** (any framework):

```html
<script type="module">import 'my-design-system-web-components';</script>
<ds-button variant="primary">Save</ds-button>
```

- **Vue 3:** tell Vue the `ds-` tags are custom elements: `vue({ template: { compilerOptions: { isCustomElement: (t) => t.startsWith('ds-') } } })`.
- **Angular:** add `schemas: [CUSTOM_ELEMENTS_SCHEMA]` to the component or module.
- **React 19:** works directly; add `types/react.d.ts` from the package to your `tsconfig` for typed JSX.
- Form controls (checkbox, radio, switch, input) take part in `<form>` submission.

Every component's docs page shows the snippet for HTML, React, Vue, Angular and Svelte.

**Themes and brands:** set the mode attributes on `<html>`, for example `<html data-theme="dark">`; the token CSS switches values.

## 9. Optional: with Claude

Everything above works without AI. With Claude Code, two more things are possible: a guided run, and code names and descriptions a design-system engineer would ship instead of Figma's literal names. Why the work is split this way: [HYBRID.md](HYBRID.md).

**Install the plugin** (in Claude Code):

```
/plugin marketplace add shivanshu-epam/ds-to-storybook
/plugin install ds-sync@ds-sync
```

Its `ds-sync` skill runs the same commands and handles the questions that need a person:
- it reads `discovery.md` with you;
- it asks what an unclear component should do, and records your answers as overrides;
- it explains failing tests (design issue or generator issue) and summarises the reports.

**Decisions: better names and descriptions, reviewed by you.** Figma names properties for designers (`Show Leading Icon`, `isIntermediate`). Decisions turn them into code names and plain descriptions, with the evidence for each:

```bash
ds-sync review                        # one evidence file per component → .ds-sync/review/
ds-sync interpret --budget 0.5        # Claude proposes, headless (needs the claude command and your login or API key)
ds-sync decisions validate            # check ds-sync.decisions.json against Figma
ds-sync generate --decisions proposed # preview the proposals
ds-sync decisions accept --only "Checkbox,Badge" --by "<your name>"
ds-sync generate                      # applies accepted decisions only
```

Things to know:
- **Proposals are only proposals.** Proposals are never applied until accepted, except in a `--decisions proposed` preview. Accepted entries are never overwritten by a later `interpret`. A renamed prop breaks existing code that uses the old name, so accept with care.
- **Writing decisions without AI.** You can write `ds-sync.decisions.json` by hand; its schema is `engine/schemas/decisions.schema.json`.
- **Measuring against existing code.** If your team already has component code, `ds-sync eval --reference <components folder> --decisions proposed` measures how many of its props the generated API matches.

## 10. Troubleshooting

| Problem | What to do |
| --- | --- |
| `Figma rejected FIGMA_TOKEN` or HTTP 403 on the file | The token is wrong or expired, or its owner cannot open the file. Create a new token with *File content: read*; for community files, duplicate the file first. |
| `Variables API needs an Enterprise plan` | Expected on other plans: use the plugin export, which includes variables (section 4.3). |
| `Figma's rate limit for this token: it asks to wait …` | Figma's API allowance for this file is used up. Use the plugin export (section 4.3), or a token with edit access to the file. |
| "Figma rate limit hit; waiting…" | Normal on large files: ds-sync waits and retries. Responses are cached in `.ds-sync/cache`, so a second run is fast. |
| Discovery finds few components | Make sure component pages are not named like QA/test/archive pages and do not start with `_`. Check `.ds-sync/discovery.md`; force pages or sets with overrides. |
| A component is "visuals only" | It has no behaviour template (only button, checkbox, radio, switch, input, dialog and accordion patterns do). Its docs say so; the behaviour must be added by your team or a future template. |
| Storybook shows "Failed to fetch dynamically imported module" | A stale Vite cache after regenerating: stop Storybook, delete `node_modules/.cache/storybook`, start again. |
| Story tests fail on colour contrast | A design token issue: fix in Figma or accept it in `knownIssues` (section 6.1). |
| The pull request workflow cannot open pull requests | Enable "Allow GitHub Actions to create and approve pull requests" (section 7, step 3). |

More: [troubleshooting reference](../engine/claude-plugin/skills/ds-sync/reference/troubleshooting.md), [architecture](../ARCHITECTURE.md).

## 11. Updating ds-sync

- From npm: `npx @shivanshu.mathur/ds-sync@latest generate` uses the newest version.
- From source: `cd ~/ds-sync-tool && git pull && cd engine && npm ci && npm run build`.

After updating, run `generate` and review the diff: a new version may improve the generated code for the same Figma file.
