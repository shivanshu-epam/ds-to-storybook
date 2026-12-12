# Test every feature, end to end, on one design system

> One Figma file (Carbon v11 here; any component library works), every feature, in order. Each step says **what to do** and **what you should see**. Steps marked 💲 cost money (Claude), and steps marked ⏳ take a long time on a file of Carbon's size.

## The route

```mermaid
flowchart LR
  A[Step 0: Set up once] --> B[Step 1: Export from Figma]
  B --> C[Step 2: App: project + build]
  C --> D[Step 3: Storybook]
  D --> E[Step 4: Quality, Check & fix,<br/>Brain]
  E --> F[Step 5: Change review]
  F --> G[Step 6: AI 💲]
  G --> H[Step 7: Agents]
  H --> I[Step 8: Drupal]
  I --> J[Step 9: CI, triage, docs]
  J --> K[Step 10: Several files,<br/>code mode]
```

**Time:** about 2–3 hours for everything on Carbon, mostly waiting (⏳). **Machine:** 16 GB RAM is enough; close other Storybooks while the story tests run (they peak at about 3 GB).

---

## 0. Set up once

| # | Do | You should see |
| --- | --- | --- |
| 0.1 | `node -v` | `v22.13` or newer |
| 0.2 | `cd ~/Desktop/"ds to storybook"/engine && npm ci && npm run build:app` | The app built into `engine/studio/app/` |
| 0.3 | Add the command for this terminal session (the new features are not on npm yet; the box below) | `ds-sync --version` prints `0.4.0` |
| 0.4 | Figma desktop → **Plugins → Development → Import plugin from manifest…** → `plugin/manifest.json` in this repository | "ds-sync" appears under Plugins → Development |
| 0.5 | Optional, for 💲 steps: run `claude`, then `/login` | Claude Code answers |
| 0.6 | Optional, for real Drupal (step 8b): install Homebrew, then `brew install php composer` | `php -v` prints 8.3 or newer |

```bash
ds-sync() { "$HOME/Desktop/ds to storybook/engine/node_modules/.bin/tsx" "$HOME/Desktop/ds to storybook/engine/src/cli.ts" "$@"; }
```

Use a **new, empty folder** for the test, for example `~/ds-test/carbon-e2e`. Do not use the repository's own `storybook/` folders.

```bash
mkdir -p ~/ds-test/carbon-e2e && cd ~/ds-test/carbon-e2e
```

**The terminal is needed once.** After the first `ds-sync studio` (step 2.1), the app offers **Create on Desktop**: a `ds-sync.command` file (Windows: `ds-sync.cmd`) that opens the app for this folder with a double-click. Everything after that is a button in the app. Double-clicking it while the app runs opens the running app instead of starting a second one.

---

## 1. Export from Figma (feature: Figma input)

| # | Do | You should see |
| --- | --- | --- |
| 1.1 | Open your copy of the Carbon v11 community file in Figma desktop | The file opens |
| 1.2 | Plugins → Development → **ds-sync** → **Export** tab | A list of pages |
| 1.3 | Turn **Include variant renders** on, then **Select all** pages | Every page ticked |
| 1.3b | Or **Deselect all**, then tick only the pages you want | "N of M" next to Pages; Export stays off with none ticked |
| 1.4 | Save | `figma-export.zip` downloaded (Carbon: tens of MB; a few minutes) |
| 1.5 | Move it into `~/ds-test/carbon-e2e/` | The file is in the folder |

> Without renders, the visual check stops with a clear message: "Figma has no render of any of the … variants". That is expected, not a bug.

---

## 2. The app: project, settings, build (features: app, generate, story tests, visual, quality)

| # | Do | You should see |
| --- | --- | --- |
| 2.1 | In `~/ds-test/carbon-e2e`: `ds-sync studio` | The browser opens `http://127.0.0.1:4600/#t=…` (keep that link: it holds the session token). If 4600 is taken, the next free port (up to 4609); the terminal says which. The folder is listed as a project only if it already has `ds-sync.config.json`; otherwise the app opens on **Welcome** (step 12) |
| 2.2 | Your avatar (top right) → **Settings → Open without the terminal → Create on Desktop** | `ds-sync.command` on your Desktop; **Show in Finder** points to it. Stop the app (Ctrl+C), double-click the file: the app opens again. Double-click once more: the same app comes to the front, no second one |
| 2.3 | Avatar → **Settings**: your name and role, AI budget per call and per run, fix rounds 3, Share learning off | Saved. Your name shows with your role |
| 2.4 | **Projects → New project → A Figma design system**: drop `figma-export.zip` → **Where**: **Choose…** this folder, a name, **Both** → **Create project** | The project opens on **Activity**, building. `ds-sync.config.json` written. **No Figma link or token is needed:** the export carries the file's key. The link and token are in the project's **Settings** tab, under **Automatic sync (optional)** |
| 2.5 | (A folder that is a ds-sync project already) Welcome → **Already have a ds-sync folder? Add it**, or the wizard's first step → **add a folder that is already set up** | The project, listed without building |
| 2.6 | **Run everything** (the project's header, top right) ⏳ | **Activity** shows the steps live: generate → Storybook → check & fix (rounds) → story tests → visual check → quality report |
| 2.7 | Wait for the job to finish | Carbon, measured on 8 Dec: about 5,998 story tests in about 18 minutes; the job ends even if some tests fail |
| 2.8 | **More** (next to Run everything) | A menu: Generate only, Story tests, Visual check, Recount quality, Start Storybook, Project settings. Each runs on its own |
| 2.9 | **Components** tab | Every component set, with props, variants and history |
| 2.10 | **Changes** tab | What changed in Figma since the last build (**Compare**), the change sets to review, and names suggested by AI |

---

## 3. The Storybook (features: React and Web Components, docs, modes, tests)

| # | Do | You should see |
| --- | --- | --- |
| 3.1 | **More → Start Storybook** (Run everything leaves it running) | Storybook at the port shown |
| 3.2 | Open **Button** → Docs | Props table with each value's Figma source, usage, a story per variant |
| 3.3 | Use the **mode** toolbar (light, dark, …) | Colours change per Figma mode |
| 3.4 | Open the **Quality report** page in the Storybook's sidebar | The four gates: complete, works, looks right, sourced (in the app: Coverage, Story tests, Visual match, Usage docs). On a fresh project, **Complete fails on the documentation gate**: components with no usage section or description (Carbon: 224 gaps), although every Figma property is there. Close the gaps with `ds-sync usage` 💲 and accepted decisions, or record them as reviewed: `ds-sync docs check --update-baseline` |
| 3.5 | Web Components: `cd storybook-web-components && npm install && npm run storybook` | The same components as `ds-*` custom elements |
| 3.6 | Story tests from the terminal: `cd storybook && npm run test:report` ⏳ | A compact summary: passed, failed by cause, slowest files |

**Known results on Carbon (8 Dec):** 699 of 5,998 tests fail. 641 are axe findings (501 colour contrast, mostly in Figma's own colours), and 58 are interaction tests in the filterable dropdowns, Dropdown and TextInput. They are listed in [STATUS.md](STATUS.md).

---

## 4. Matches Figma: Check & fix and the Brain (features: layer check, fix loop, brain, strokes and shadows)

**Run everything** already checked every layer and fixed what Figma's own values can restate. This step reads the result.

| # | Do | You should see |
| --- | --- | --- |
| 4.1 | **Quality** tab (if you skipped step 2.6: **Run everything** in the header ⏳) | A summary of the five checks, then each check folded: Coverage, Story tests, Visual match, Usage docs, **Layer match** (was "Matches Figma"). Carbon's run takes about 20–25 minutes |
| 4.2 | Read the **Accuracy** numbers | Per dimension (structure, layout, style, visual, accessibility): matching, fixed, explained, open |
| 4.3 | The view **Needs your eye** | One **card per variant**: three thumbnails (Figma, Storybook, the difference with its %) and one row per difference, each with an icon (width, height, padding, radius, fill, stroke, shadow, text, missing layer…) and the values as `333.3 → 329.8 px −3.6`, colours as swatches |
| 4.4 | Click a thumbnail | **Compare**: Figma and Storybook side by side, or **Swipe** between them |
| 4.5 | On a card: **Fix in Figma** | Figma opens at that variant (needs the Figma file open in the desktop app or the browser) |
| 4.6 | On a card: **Report** | The card's differences copied as text, to paste into an issue for the ds-sync team |
| 4.7 | On a card: **Accept all N**, pick a reason chip (or type one) | Every difference on the card moves to "Accepted", with your name and the reason. **Reopen** undoes it |
| 4.8 | Filter by **Cause** (ds-sync, Design, Renderer, Needs your eye) and **Dimension** | The cards narrow down; 12 per page |
| 4.9 | **Fixes ds-sync made** (folded section) | Each fix with its strategy and "by brain"; **Revert** one: it disappears and the brain records a penalty for that strategy |
| 4.10 | **What the fixer learned** (was "Brain", in Quality → Layer match): Last run, per round; What it learned; Strategies | Attempts, kept, removed; the best strategy per kind of finding |
| 4.11 | **Run everything** again | **Fewer attempts and fewer wasted fixes:** failures are not tried again (Carbon: 580 attempts with 204 wasted, then 372 with 5, then 369 with none) |
| 4.12 | What the fixer learned → **Save learning to share** | A link to `.ds-sync/brain/share.json`: counts only, no names or values. Nothing is sent |
| 4.13 | Terminal (optional): `ds-sync brain status`, `storybook/ACCURACY.md` | The same learning and account, as text |

Strokes and shadows are part of the style dimension: a Tag or a field shows "stroke" or "shadow" rows.

---

## 5. Figma changed: review per component (features: change review, plugin pairing, baseline)

| # | Do | You should see |
| --- | --- | --- |
| 5.1 | App: the project's **Settings → Figma plugin → Create pairing code** | A code, valid for 10 minutes |
| 5.2 | Figma plugin → **Connection** → type the code → **Check** | "Connected to the ds-sync app". The plugin looks for the app on ports 4600–4609 and remembers where it found it, so an app on 4601 pairs too. If you updated ds-sync, **restart the app** first (an app started before this version does not answer the plugin's search) and re-import the plugin's manifest |
| 5.3 | In Figma, change one thing: for example a Button's fill, and a Tag's text | — |
| 5.4 | Plugin → **Changes** tab → scan | Button (look) and Tag (content) listed as changed |
| 5.5 | Approve Button, reject Tag, then send the review | The app's **Changes** screen shows a change set, waiting for review |
| 5.6 | App → Changes → open it → **Apply** | Only Button regenerates; `ds-sync.baseline.json` moves forward; Tag stays as before |
| 5.7 | Without the plugin: drop a newer `figma-export.zip` on **Changes** | The same change set, approved in the app |
| 5.8 | Terminal: `ds-sync changes` | `.ds-sync/changes.md`: what changed, in words |

---

## 6. AI 💲 (features: AI fixes, interpretation, agent test)

Set limits first: Settings → AI budget per call **0.25**, per run **1.80**.

| # | Do | You should see |
| --- | --- | --- |
| 6.1 | 💲 `ds-sync check --fix --ai --budget-total 1.8 --budget 0.25 --model sonnet` | AI fixes listed as `by: ai:sonnet` with their cost. Each is kept only if the next measurement confirms it. The run stops at $1.80 |
| 6.2 | App → **Changes → Suggested by AI** → **Suggest** for one component 💲 | Proposed names and descriptions, waiting for Accept or Reject |
| 6.3 | `ds-sync decisions accept --only Button --by "<your name>"` | The decision is accepted and used by the next generate |
| 6.4 | `ds-sync agent-test --dry-run` | The screens it would build, and the cap. No spend |

---

## 7. Agent-ready (features: AGENTS.md, contract, lookups, MCP)

| # | Do | You should see |
| --- | --- | --- |
| 7.1 | **Integrations → Coding agents** | **Agent-ready**, with how many components are described for agents and how many are checked as matching Figma |
| 7.2 | **Connect an agent to the Storybook → Copy** (start Storybook first if it asks) | `claude mcp add --transport http ds-sync http://localhost:<port>/mcp` on the clipboard. Paste it in a terminal where Claude Code runs |
| 7.3 | **The guide agents read → View** | `AGENTS.md`: the components, their props, the tokens and the rules |
| 7.4 | **Add to my app → Add**, type an app folder (for example `~/some-app`) | A "Design system" section in `~/some-app/AGENTS.md` (or `CLAUDE.md` if that is what it has). Run it twice: no duplicate |
| 7.5 | Terminal (optional): `ds-sync components`, `ds-sync component Button --json`, `ds-sync tokens blue` | The same lookups agents use: components, props with their Figma source, tokens per mode |
| 7.6 | Open `storybook/contract.json` and `storybook-web-components/custom-elements.json` | The API contract and the Custom Elements Manifest |

---

## 8. Drupal (features: SDC theme, showcase, parity)

**8a. In the app (no Drupal needed):**

| # | Do | You should see |
| --- | --- | --- |
| 8.1 | **Drupal** (left navigation) | Three steps: Web Components, Drupal theme, Compare with Storybook |
| 8.2 | If the project makes React only: **Add Web Components** | The step is done; nothing in the React Storybook changes |
| 8.3 | **Integrations → Drupal**: **Theme name** (`ds_carbon`) → **Build the Drupal theme** ⏳ | Activity: generate the Web Components (if needed) → install → bundle (`build:lib`) → write the theme → pack. Then **Download ds_carbon.zip** and "N components · M states" |
| 8.4 | Open the zip | `ds_carbon/` (info.yml, libraries.yml, `components/*/`) and `ds_sync_showcase/`. Building blocks (parts other components use inside them) are not components of their own: Carbon has 130 of 218 as Drupal components, and the page says so |
| 8.5 | **How to install it in Drupal → Copy the steps** | The drush commands, for whoever runs the Drupal site |

**8b. With a real Drupal 11** (needs step 0.6; this part is for the Drupal developer):

```bash
cd ~/ds-test && composer create-project drupal/recommended-project d11 && cd d11
composer require drush/drush
vendor/bin/drush site:install standard --db-url=sqlite://sites/default/files/.ht.sqlite -y
```

Unzip `ds_carbon.zip`, copy `ds_carbon/` to `web/themes/custom/` and `ds_sync_showcase/` to `web/modules/custom/`, then:

```bash
vendor/bin/drush theme:enable ds_carbon && vendor/bin/drush en ds_sync_showcase -y && vendor/bin/drush cr
```

```bash
vendor/bin/drush runserver 127.0.0.1:8888
```

| # | Do | You should see |
| --- | --- | --- |
| 8.6 | Open `http://127.0.0.1:8888/ds-sync/showcase/button` | Every Button state, rendered by Drupal |
| 8.7 | App → Integrations → Drupal → **Compare Drupal with Storybook**: site address `http://127.0.0.1:8888` → **Compare** ⏳ | The app starts the Web Components Storybook and compares state by state: "N of M match", the counts per verdict (same, close, different) and **Full report** (`DRUPAL-PARITY.md`, with axe results) |

Against the stand-in page on 8 Dec: 233 of 283 states the same, 38 close, 0 differ, 12 not compared. A real Drupal run is still to be done: see [STATUS.md](STATUS.md). The same from the terminal: `ds-sync drupal --from storybook-web-components --dir drupal --theme ds_carbon`, then `ds-sync drupal check --url http://127.0.0.1:8888 --storybook http://localhost:6007`.

---

## 9. CI, triage, docs and audit (features: CI sync, triage, docs engine)

| # | Do | You should see |
| --- | --- | --- |
| 9.1 | `ds-sync init --ci` (in a git repository) | `.github/workflows/ds-sync.yml` |
| 9.2 | `ds-sync status` | "up to date" or "Figma is newer" |
| 9.3 | `ds-sync triage --checks success` | `.ds-sync/triage.md`: auto, review or breaking, with reasons |
| 9.4 | `ds-sync docs lint` and `ds-sync docs check` | Docs gaps per page |
| 9.5 | `ds-sync audit --tests storybook/test-results.json` | Scorecards per fidelity measure |
| 9.6 | `ds-sync quality --tests storybook/test-results.json` | The Quality report page is updated |

---

## 10. Several Figma files, and code mode (features: multi-file, code mode, enhance)

**Several files** (needs two files where one uses the other as a library):

```json
{
  "figma": {
    "files": [
      { "id": "foundations", "role": "foundations", "export": "foundations.zip" },
      { "id": "components", "role": "components", "export": "components.zip" }
    ],
    "tokenPrecedence": ["foundations", "components"],
    "duplicates": "error"
  }
}
```

| # | Do | You should see |
| --- | --- | --- |
| 10.1 | Export each file with the plugin, set the config above, `ds-sync generate` | One Storybook; tokens from foundations; library instances resolved |
| 10.2 | `ds-sync status` | The version per file |

**Code mode** (a team with its own components): set `"generate": { "code": { "from": "../app/src/components" } }`, then `ds-sync generate` → stories render your components. `ds-sync enhance apply` adds `.figma.stories` next to your existing stories. `ds-sync eval --reference <folder>` scores the generated API.

---

## 11. No design system yet: Figma screens, or a website (features: Make components, website reader)

**11a. Figma screens without components** (any file of designed screens):

| # | Do | You should see |
| --- | --- | --- |
| 11.1 | Figma → Plugins → ds-sync → **Components** → **Find components** | The parts the screens repeat (buttons, fields, cards…), each with a thumbnail, how often it is used, its variants (Primary, Secondary, Outline… and Small, Medium, Large) and a name, guessed when the layers are called "Frame 12" |
| 11.2 | Untick what is not a component, rename the rest, then **Make components** | A page **Components (ds-sync)** with one component set per part, its variants, and a Label text property. Tick **Also replace those layers…** to swap the screens' layers for instances (⌘Z undoes it) |
| 11.3 | **Export** → **Export for ds-sync**, and in the app the project's **Settings → Connect a source** → drop the .zip | The project is set up; **Run everything** works as for a design system |

**11b. A website** (no Figma at all):

| # | Do | You should see |
| --- | --- | --- |
| 11.4 | **Projects → New project → A website**: the address and how many pages (default 10), then where it goes → **Create project** ⏳ | Activity: a browser (once, about 150 MB), then "Read the components of …": buttons, links, fields, selects, checkboxes, radios, switches, badges, cards, avatars, with every look and size, and the site's colours, radii and spacing as tokens |
| 11.5 | **Run everything** | A Storybook of those components; the visual check compares each variant with the **website's own screenshot**. On a 3-page test site: 6 components, 15 of 15 story tests, every layer matching |
| 11.6 | The project's **Settings → Read the website again** | A newer read, reviewed under **Changes** like a newer Figma export |
| 11.7 | Terminal (optional): `ds-sync from-website https://example.com --pages 10` | `figma-export.zip` from the site; `ds-sync generate` reads it like the plugin's |

Public pages only: nothing is clicked or submitted, and pages behind a sign-in are not read.

---


### 11.4 Screen → Storybook (its own section in the app)

Not part of a project's Setup: **Screens** in the left menu.

1. **The screen**: in Figma, select the screen's frame → right-click → **Copy link**, and paste it. The step gets a tick when the link has a `node-id`.
2. **The Figma file**: drop the plugin's export of that file (plugin → Export, with the pages that hold the screen and its components). Without it, ds-sync uses the Figma API (needs a token; Starter plans allow few reads).
3. **New parts (optional)**: **Claude picks and names the new parts**, with *At most (USD)* (default 0.50, 0.05–2). Uses your Claude Code login.
4. **Where it goes**: React / Web Components / Both, a name, and a folder (empty: `~/ds-sync-screens/<screen>`).
5. **Build the Storybook**. Expect: a new project, its Activity tab with *Read the Figma screen*, then *Run everything* starting on its own (generate, install, Storybook, check & fix, story tests, visual check, quality).
6. Back on **Screens**, *Screens built* lists it with its component count and whether it is checked.

CLI: `ds-sync from-screen "<link>" --from figma-export.zip [--ai --budget 0.5]`.

### 11.4b Website → Storybook (Screens section)

1. **Screens** → **A website**. Address (e.g. `https://example.com`), Pages (1–30), where it goes (Choose… for the folder).
2. **Build the Storybook**. Expect: *Read the website* (first time also *Get a browser* and *Install Chromium*), then *Run everything* on its own.
3. *Built here* lists it with a globe icon.

### 11.6 Plugin: Reviewed, and what changed

1. Changes → **Scan**. On a changed component press **What changed**: a table *Where · Before · Now* (colour swatches for fills). Needs the plugin paired with the app; offline it says so.
2. Approve or reject: the component leaves the list for **Reviewed** at the bottom (folded), with **Undo**. When nothing is waiting: *Everything is reviewed*.

### 11.7 Run everything in the project's header; choosing a folder

- Open any set-up project: **Run everything** and **More** (one step, Storybook, settings) are in its header on every tab (Run everything waits while a job runs; the job chip in the top bar shows it).
- **New project → Where** → **Choose…** opens Finder's folder dialog (on a Mac); pick a folder and its path fills in.

### 11.5 Projects page

- One row per project: name (with the folder when two names are the same), source, status, Layer match %, components, last run. A click opens the project.
- **Recent activity** (top right) opens a drawer on the right; it scrolls inside; Esc, the × or a click outside closes it.

## 12. The app's layout and a first run (Wix Design System)

The left menu has **Projects** and **Screens** only. Inside a project: its header (name, folder · source, one status, **Run everything**, **More**) and one row of tabs: **Overview · Changes · Components · Quality · Activity · Integrations · Settings**. Settings and the theme are in your avatar's menu, top right.

| # | Do | You should see |
| --- | --- | --- |
| 12.1 | Start the app in an empty folder with a new home: `DS_SYNC_HOME=$(mktemp -d) ds-sync studio --port 4630` in an empty folder; open the page **without** the `#t=` link | The start page: the logo, what ds-sync does, the command to copy |
| 12.2 | Open the printed link | **Welcome**: "Turn Figma into a tested Storybook" and three cards: A Figma design system, One Figma screen, A website. No project is listed |
| 12.3 | **A Figma design system** → **I'll send it from the plugin later** → Next → a name and an existing folder → **Create project** | Four steps (What you have, Source, Where, Create). The project opens on its **Settings** tab with the plugin pairing |
| 12.4 | Its **Overview** | **Next step** first (one button: here *Connect a source*), then **Get started**: 5 steps that tick themselves (source, first build, plugin (optional), first review, Storybook); **Hide** removes it |
| 12.5 | Each tab with nothing in it yet | An empty state that says what will appear and the one button that gets it there |
| 12.6 | Old links: `#/p/<id>/sync`, `/jobs`, `/drupal`, `/ai`, `/agents`, `/setup` | Changes, Activity, Integrations, Integrations, Integrations, Settings |
| 12.7 | Project **Settings → Remove from the list**, also for the folder the app started in | Gone from the list; the folder is unchanged. Start the app there again: it stays off the list until you add it again |
| 12.8 | Avatar → **Dark theme**, then **Same as the system** | The whole app in Wix's dark colours, then back |
| 12.9 | The browser's network list on any page | Requests only to `127.0.0.1` (fonts and icons are bundled) |
| 12.10 | The Figma plugin, in Figma's light and dark themes | Madefor and the same blue as the app |

## When you are done

- Stop Storybooks with Ctrl+C, and the app with Ctrl+C in its terminal (or close the window the Desktop file opened).
- Everything stays in `~/ds-test/carbon-e2e`. Delete it to start again.
- Something wrong? Note the step number and what you saw instead. [STATUS.md](STATUS.md) lists what is known.
