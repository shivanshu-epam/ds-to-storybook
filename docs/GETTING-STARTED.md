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

`npx @shivanshu.mathur/ds-sync studio` opens the ds-sync app in your browser (light, dark or your system's, from the menu at the top right). It works in an empty folder, and it runs the same commands as the steps below, so you can skip to it and come back here for the details.

1. **Projects.** The folder you start it in is your first project. **Add project** adds another folder (an existing design system, or an empty one). The dashboard shows each one's status, what is waiting for you, and recent activity.
2. **Connect Figma** (project setup). Drop in the export of the ds-sync Figma plugin. The page shows where the plugin's `manifest.json` is; import it in the Figma desktop app with Plugins → Development → Import plugin from manifest. Or paste a Figma link and add a token.
3. **Keys (optional).** A Figma token if you don't use the export, and an Anthropic API key if you want AI proposals or the agent test. Both are saved to `.env` in the folder and never shown again. Without an API key, AI steps use your Claude Code login.
4. **Build & verify** (Overview). Generate, story tests, Storybook, the visual check and the quality report, with each step's progress and the live log (Jobs).
5. **Changes from Figma.** A newer export, uploaded in the app or sent from the plugin, becomes a *change set*: what changed since the last sync, one item per component (and per variable collection), with the engine's own description of each change. Approve or reject each one (a rejection can carry a note), then **Apply**: the approved changes are generated, and everything else stays as it was in the last sync. The last sync (`ds-sync.baseline.json`, in the project folder, for git) then moves forward. A rejected change stays visible as drift on the Components and Sync pages.
6. **Components, Sync, Quality.** Every generated component with its Figma source, props, open quality items and history; the versions (latest from Figma, last sync, generated code) with their history; the four quality gates.
7. **AI proposals and the agent test.** Each has a spending cap you set. The agent test only runs after you plan it (free) and accept its total cap.
8. **Settings.** **You:** your name and role. Fixes, accepts, reverts and decisions are recorded with your name; the CLI uses the same name, or `DS_SYNC_USER`. **Check & fix:** the rounds, whether AI is part of it and its budgets (per call and per run), and **Share learning**, which adds the brain's counts (no names or values) to the engine report you may send. It is off by default.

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

**4.4 Several Figma files.** Many design systems keep variables in one file, components in another and icons in a third, and place library components from one file in another. List each file under `figma.files` instead of `figma.fileKey`:

```json
"figma": {
  "files": [
    { "id": "foundations", "role": "foundations", "fileKey": "AbC…", "export": "exports/foundations.zip" },
    { "id": "components", "role": "components", "fileKey": "DeF…", "export": "exports/components.zip" },
    { "id": "icons", "role": "icons", "fileKey": "GhI…" }
  ],
  "tokenPrecedence": ["foundations", "components"],
  "duplicates": "error"
}
```

- **`id`:** your name for the file (letters, digits, `-`, `_`). **`role`:** `foundations`, `components`, `icons` or `patterns`; it sets the order files are read in. **`export`:** that file's plugin export (optional; without it, the API).
- Each file is read exactly as a single file is. ds-sync then builds one project from them:
  - **Library components are recognised by their component key.** A Card in the components file that places a Button from a library file renders the generated Button.
  - **Variables:** when two files define the same token differently, the file first in `tokenPrecedence` wins (without it, the role order), and the conflict is listed.
  - **A component two files define** stops the run (`"duplicates": "error"`, the default) or keeps the first one (`"prefer-first"`).
- `.ds-sync/project.json` records which version of each file was read, the conflicts, and how many library instances were found. `ds-sync status` says which file changed since. In the app, the project's setup page lists the files.
- A single `fileKey` (and `export`) keeps working as before. Not yet for several files: `ds-sync changes`, and per-file change sets in the app.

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

**The quality report:** `npx @shivanshu.mathur/ds-sync quality` (after the steps below, with the story tests saved by `npm run test:report` in the Storybook folder, which writes `test-results.json`). It writes `QUALITY.md` with the accuracy gates, and a *Guides › Component status* page in the Storybook (each component's status, with these gates in one line each):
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
cd storybook && npx vitest run --reporter=./.storybook/test-report.ts --outputFile.json=../.ds-sync/tests.json; cd ..
```

```bash
ds-sync audit --tests .ds-sync/tests.json
```

The generated project's reporter (`.storybook/test-report.ts`) writes Vitest's JSON format with each failure message cut to 8,000 characters. Vitest's own `--reporter=json` works too, but on a very large design system it can fail to write anything ("Invalid string length").

The audit writes `.ds-sync/audit.md` (and a short `audit-summary.md`). If a visual check of the same Figma version exists, it uses that too. With `--strict` it exits with an error when any public component fails a measure, for use as a CI gate. The GitHub workflow adds the summary to each pull request.

### Check & fix: every layer against Figma

The visual check says *that* a variant differs. `ds-sync check` says *which layer and which property*, and fixes what it can by itself:

```bash
npx @shivanshu.mathur/ds-sync check --fix
```

**What it does**, round by round (3 rounds by default):
1. Generates the Storybook.
2. Opens every Figma variant in the browser.
3. Measures each layer against what Figma says:
   - size and position;
   - padding, gap and corner radius;
   - colours;
   - text: font, size, weight, line height and letter spacing;
   - whether the layer shows.
4. Writes a **style fix** for each difference that Figma's own value can restate. A fix:
   - applies only to the variants where Figma has that value;
   - is written to `ds-sync.decisions.json`, under `"fixes"`.
5. Generates again and measures again. A fix that changed nothing is removed. Every component is measured again, so a fix that broke something elsewhere shows up.

It starts the React Storybook itself, or uses one that is already running (`--url http://localhost:6006`). Other options:
- `--rounds <1–10>`;
- `--only Button,Tag`;
- `--strict`, which exits with an error unless every finding is fixed or explained (for CI).

Without `--fix` it only measures.

**In the app:** **Check & fix** in the project's Run card does the same, then runs the story tests, the visual check and the quality report.

**What you get:**
- **`ACCURACY.md`** next to the Storybook, and the **Accuracy** section on the app's Quality page. Per dimension (structure, layout, style, visual, behaviour, accessibility), each finding is one of:
  - **fixed:** a style fix is in force;
  - **explained:** the cause is known and not the generator's. For example, a font the browser does not have changes text sizes, or Figma's own colours fail contrast;
  - **accepted:** a person accepted it as it is, with a reason;
  - **open:** a real gap.

  The Storybook is **accurate** when nothing is open; the quality report's **Matches Figma** gate says the same.
- **Style fixes in force:** each one names its component, layer, property, Figma's value and what the Storybook had. **Revert** (in the app) marks it rejected and regenerates; a rejected fix is never made again. Its finding is then yours to decide.
- **Accept as is:** for an open finding your team chooses to live with (a design choice, a difference not worth fixing). A reason is required; it is stored in `ds-sync.decisions.json` with who accepted it and when.
- **The engine report** (`.ds-sync/check/engine-report.json`): the open findings the generator should handle, with only the structure needed to reproduce them. It stays on your machine; send it to the ds-sync team if you want those gaps fixed.

Review `ds-sync.decisions.json` in your pull requests like any other change: each fix is one entry with its reason and date. Components built by the button, checkbox and accordion templates are not measured layer by layer yet; `ACCURACY.md` lists them.

### How the fix loop learns (the brain)

Restating Figma's value is not always the fix that works. A width can need the element to stop shrinking, a nested layer can need to fill its parent, a value can be overruled by a more specific rule. `check --fix` has several **fix strategies** for that, and it learns which one works for which kind of difference:

| Strategy | What it writes |
| --- | --- |
| restate | Figma's value for the property (a size along the row also stops shrinking) |
| exact | Figma's size as the size, minimum and maximum; the flex layout cannot change it |
| important | Figma's value, marked to win over a state or a later rule |
| grow | Fills what its siblings leave along the row (`flex: 1 1 0`), as Figma's *Fill* does |
| stretch | Stretches across the row (`align-self: stretch`), as Figma's *Fill* does |
| pin | A layer that hugs its content gets Figma's size, in the variants where it differs |
| ai | Claude proposes a fix (optional, below) |
| ask | Leaves it to a person |

Every value is still Figma's own or follows from Figma's sizing (*Fixed*, *Hug*, *Fill*).

**How it learns.**
- Each difference is described by its **kind**: what is measured, the layer type, its sizing and the parent's layout. The kind holds no names or values.
- For each kind, the brain keeps how often each strategy closed the difference (kept), changed nothing, or broke something else (removed).
- It picks the strategy with the best record, while still trying the others now and then.
- A strategy a person reverted counts strongly against it; one that keeps failing for a kind is not tried again, and the difference goes to a person.
- It also remembers each difference itself. A strategy that failed on the same difference in an earlier run is not tried again, and the one that fixed it is tried first. This holds while the ds-sync version and the Figma version stay the same; after an upgrade or a new design, everything gets a fresh try.
- The counts that ship with ds-sync can rule a strategy out on their own when they show it almost never works for that kind (20 tries or more, under 5% kept). Your project can still bring it back by seeing it work.

This is a simple kind of reinforcement learning (a *bandit*). No model is trained, and nothing leaves your machine.

**What it keeps** (`.ds-sync/brain/`):
- `episodes.jsonl`: every attempt and its result;
- `policy.json`: the counts per kind and strategy;
- `promote.md`: kinds of difference one strategy closes reliably (10 tries or more, at least 90% kept). These are candidates to build into the generator itself.

A new project starts from the counts that ship with ds-sync (at a low weight) and then learns from its own runs. Commit `.ds-sync/brain/` if you want CI runs to learn too.

```bash
ds-sync brain status      # what it learned: per kind of difference, the best strategy and its record
ds-sync brain share       # .ds-sync/brain/share.json: the counts only, for you to send to the ds-sync team if you choose
ds-sync brain reset --yes # forget this project's memory
```

In the app, the **Brain** card on the Quality page shows the attempts per round, what was learned and the candidates. **Revert** and **Accept as is** in the Accuracy section count too: a revert is the strongest "no", and an accepted difference is not tried again.

### AI for what the strategies leave (optional)

```bash
ds-sync check --fix --ai --budget-total 2 --budget 0.3
```

For each component with differences the strategies could not close, Claude gets the evidence:
- the differences, with Figma's and the Storybook's values;
- the CSS rule of the layer;
- up to five earlier attempts on the same kind of difference, kept and removed.

It answers with style fixes, or says a difference is the design's. Its fixes:
- go through the same measurement as every other strategy, and are **kept only if the next measurement confirms them**;
- are listed `by: ai:<model>` in `ds-sync.decisions.json`, and can be reverted like any fix.

A difference it calls the design's goes to a person; the AI never accepts one.

Each call is capped (`--budget`, per component, default $0.30) and the run stops at `--budget-total`, which you must give. It needs Claude Code (`claude`) and your login or API key. To make AI part of **Check & fix** in the app, turn it on in Settings, with the budgets you want.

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
- **Accuracy per component.** `contract.json` and `AGENTS.md` say for each component whether it matches Figma (from the last `check`), so an agent knows which components it can trust as drawn.
- **Lookups from the terminal** (no Figma calls, no Storybook needed):
  - `ds-sync component Button`: the import, each prop and its values with their Figma source, the usage guidance and the accuracy (`--json` for agents);
  - `ds-sync components`: every component, what it is for and whether it matches Figma;
  - `ds-sync tokens primary`: tokens whose name or value matches, with the CSS variable and its value in each mode.
- **In your app's repository:** `ds-sync agents init --from <generated Storybook folder>` adds a ds-sync section to the app's `AGENTS.md` (or `CLAUDE.md`): the rules, the lookups and the MCP address. Running it again updates only that section.

The Web Components output has the same `AGENTS.md` and `contract.json`, plus `custom-elements.json` (the Custom Elements Manifest that editors and Storybook read). Its Storybook MCP server has the story and test tools; Storybook has no docs tools for Web Components, so agents read the two files instead.


Both outputs are npm packages. **`npm run build`** in the generated folder writes what an app installs: one ES module with type definitions, `styles.css` (the tokens in every Figma mode, the page base and every component's styles), `fonts.css` (the font packages' imports) and the tokens as CSS and JSON. React (18 or later) comes from the app; the Web Components package keeps Lit as a dependency. `npm pack` builds and packs it into one `.tgz` an app can install before it is published; `npm publish` publishes it once `"private"` is set to false. Each sync from Figma that changes the API, the tokens or the design gives the package a new version (semver) and an entry in `CHANGELOG.md`.

The Storybook's **Guides** say the same for developers: Introduction, Installation, How to use, Theming, For AI agents, Changelog and Component status.

**React target:**

```tsx
// once, at the root of the app
import 'my-design-system-storybook/fonts.css';
import 'my-design-system-storybook/styles.css';

import { Button } from 'my-design-system-storybook';

<Button variant="primary" onClick={save}>Save</Button>
```

**Web Components target** (any framework):

```js
import 'my-design-system-web-components/fonts.css';
import 'my-design-system-web-components/styles.css';
import 'my-design-system-web-components'; // registers every element
```

```html
<ds-button variant="primary">Save</ds-button>
```

Pages without a bundler (a CMS, a static site): `npm run build:lib` writes `dist/components.js` and `dist/styles.css`, one file each with everything inside; load them with `<script type="module">` and `<link rel="stylesheet">`.

- **Vue 3:** tell Vue the `ds-` tags are custom elements: `vue({ template: { compilerOptions: { isCustomElement: (t) => t.startsWith('ds-') } } })`.
- **Angular:** add `schemas: [CUSTOM_ELEMENTS_SCHEMA]` to the component or module.
- **React 19:** works directly; add `types/react.d.ts` from the package to your `tsconfig` for typed JSX.
- Form controls (checkbox, radio, switch, input) take part in `<form>` submission.

Every component's docs page shows the snippet for HTML, React, Vue, Angular and Svelte.

**Themes and brands:** set the mode attributes on `<html>`, for example `<html data-theme="dark">`; the token CSS switches values.

### Drupal

ds-sync turns the Web Components into a Drupal theme of **Single-Directory Components** (Drupal 10.3 or 11), so site builders place the design system's components like any other.

1. Generate the Web Components (`"target": "web-components"` or `"both"`), then build the library in that folder:

   ```bash
   cd storybook-web-components && npm install && npm run build:lib && cd ..
   ```

   This writes `dist/components.js` (every element, with Lit, in one ES module) and `dist/styles.css` (the fonts and tokens).
2. Write the theme:

   ```bash
   ds-sync drupal --from storybook-web-components --dir drupal
   ```

   `drupal/<theme>/` is the theme. It has one component per element, under `components/<name>/`:
   - **`<name>.component.yml`:** the props, from Figma's variant properties (`enum`), booleans and texts; and the slots, from the element's slots.
   - **`<name>.twig`:** the element with its attributes; no logic of its own.

   `drupal/ds_sync_showcase/` is a small module whose pages render every component in its default state and with each other value: `/ds-sync/showcase` and `/ds-sync/showcase/<component>`. Add `?Theme=Dark` (any Figma mode) to see a mode.
3. Copy both into the site (`web/themes/custom/` and `web/modules/custom/`), then enable them (`drush theme:enable <theme>`, `drush en ds_sync_showcase`).
4. In a template, place a component with Drupal's own syntax:

   ```twig
   {{ include('<theme>:button', { styleVariant: 'primary', buttonText: 'Save' }, with_context = false) }}
   ```

**Check that Drupal renders it as Storybook does.** With the site and the Web Components Storybook both running:

```bash
ds-sync drupal check --url http://localhost:8888 --storybook http://localhost:6007
```

For every showcase state it:
- checks that the element upgraded;
- runs axe on each page;
- compares the pixels with the same state in Storybook.

A state is **the same** when at most 2% of its pixels differ and the sizes match. It is **close** when at most 10% differ, or when the only difference is a pixel of offset or anti-aliasing (two renderers, not two designs). Otherwise it **differs**.

The result is `.ds-sync/drupal/DRUPAL-PARITY.md`, with the differing images in `diff/`. `--only Button,Tag` limits it.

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
