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
| 2.3 | Avatar → **Settings**: Profile (your name and role), **AI & spending** (budget per call and per run, fix rounds 3, Share learning off) | One page per section on the right, your name and role above the menu on the left. Saved |
| 2.4 | **Projects → New project → A Figma design system**: drop `figma-export.zip` → **Details**: a name, a picture (optional), **Choose…** this folder, **Both** → **Create and build** | The project opens on **Home**, building (the top bar shows the job; **Activity** its steps). `ds-sync.config.json` written. **No Figma link or token is needed:** the export carries the file's key. The link and token are in the project's **Settings**, under **Automatic sync (optional)** |
| 2.5 | (A folder that is a ds-sync project already) Welcome → **Already have a ds-sync folder? Add it**, or the wizard's first step → **add a folder that is already set up** | The project, listed without building |
| 2.6 | On **Home**: **⋯ → Rebuild & check** ⏳ | First a dialog: what it does, how long it took last time, no cost; **Start**. **Activity** shows the steps live: generate → Storybook → check & fix (rounds) → story tests → visual check → quality report |
| 2.7 | Wait for the job to finish | Carbon, measured on 8 Dec: about 5,998 story tests in about 18 minutes; the job ends even if some tests fail |
| 2.8 | **⋯** on Home | Rebuild & check, then single steps: Rebuild code only, Story tests, Visual check, Refresh scores; and Project settings. Each runs on its own |
| 2.9 | **Components** (sidebar) | Every component as a card with its render (or a table), with props, variants and history |
| 2.10 | **Changes** (sidebar) | What changed in Figma since the last build (**Compare**), the change sets to review, and names suggested by AI |
| 2.11 | **Home**, after a build | Not the Quality list again: **Match with the design** (one %, how many checks are at 100%, the one furthest away, and ↑/↓ points since the scores last moved), **Waiting for you** (a failed job, Figma changes to review, variants to decide, Claude's suggestions, files to merge, each a link; or "Nothing waits for you"), **The package(s)** (name, version, `npm install` to copy, Private or ready to publish), **Latest release** (version, date and what changed) and **Recent activity** (the last 5 jobs and reviews) |
| 2.12 | **Quality** | The five checks with what is left and their buttons, each with ↑/↓ points since the scores last moved ("Arrows: … since <date>") |
| 2.13 | Hand edits: in `storybook/src/components/<Any>/<Any>.module.css` change a value; add a file `<Any>.mine.stories.tsx` next to it; then **⋯ → Rebuild code only** | Both survive. The log says "your edits kept: 1 changed file(s); 1 added file(s)"; `GENERATION-REPORT.md` ends with **Your edits** (the stylesheet edit read by rule: "<selector>: gap 2px → 13px"); **Changes** ends with **Your edits to the code** listing both |
| 2.14 | Hand edits, merged: after 2.13, change a different value of the same component in Figma, export, apply it, rebuild | The file has both your edit and the design's change (**Merged**). Change the same line in Figma as you did by hand: your file stays, the design's version is in `storybook/.ds-sync/incoming/…`, Home's **Waiting for you** says a file needs merging by hand |
| 2.15 | Publishing: set `"private": false` in `storybook/package.json`, rebuild | Still `false` after the build (and any `license`, `repository`, `publishConfig` you added); the version still moves on each release. Home's package tile says **Ready to publish** |

---

## 3. The Storybook (features: React and Web Components, docs, modes, tests)

| # | Do | You should see |
| --- | --- | --- |
| 3.1 | Home's main action **Start Storybook** (or the foot of the sidebar) | Storybook at the port shown; the button becomes **Open Storybook** |
| 3.2 | Open **Button** → Docs | Props table with each value's Figma source, usage, a story per variant |
| 3.3 | Use the **mode** toolbar (light, dark, …) | Colours change per Figma mode |
| 3.4 | Open **Guides › Component status** in the Storybook's sidebar | The four gates: complete, works, looks right, sourced (in the app: Coverage, Story tests, Visual match, Usage docs). On a fresh project, **Complete fails on the documentation gate**: components with no usage section or description (Carbon: 224 gaps), although every Figma property is there. Close the gaps with `ds-sync usage` 💲 and accepted decisions, or record them as reviewed: `ds-sync docs check --update-baseline` |
| 3.5 | Web Components: `cd storybook-web-components && npm install && npm run storybook` | The same components as `ds-*` custom elements |
| 3.6 | Story tests from the terminal: `cd storybook && npm run test:report` ⏳ | A compact summary: passed, failed by cause, slowest files |

**Known results on Carbon (8 Dec):** 699 of 5,998 tests fail. 641 are axe findings (501 colour contrast, mostly in Figma's own colours), and 58 are interaction tests in the filterable dropdowns, Dropdown and TextInput. They are listed in [STATUS.md](STATUS.md).

---

## 4. Quality: compare with the design, and decide (features: layer check, fix loop, brain, strokes and shadows)

**Rebuild & check** already checked every layer and fixed what Figma's own values can restate. Quality shows what is left, for you to decide.

| # | Do | You should see |
| --- | --- | --- |
| 4.1 | **Quality** (sidebar; if you skipped step 2.6: **⋯ → Rebuild & check** on Home ⏳) | The five checks as one list: Coverage, Story tests, Visual match, Usage docs (optional), **Layer match**, each with a bar, %, what is left in one sentence and the button that closes it. Then two tabs: **To decide** (one card per variant that differs) and **Visual report**. Carbon's run takes about 20–25 minutes |
| 4.2 | Read a card | The component and its variant; **the design and Storybook side by side**, large; what differs, one row each with an icon (width, height, padding, radius, fill, stroke, shadow, text, missing layer…) and the values as `333.3 → 329.8 px`, colours as swatches; the first four, then **Show all** |
| 4.3 | Click the pictures | **Compare**: side by side, **Swipe** or **Difference**; **Looks right: accept** and **Fix in Figma** right there |
| 4.4 | On a card: **Fix in Figma** | Figma opens at that variant (needs the Figma file open in the desktop app or the browser) |
| 4.5 | On a card: **Copy report** | The card's differences copied as text, to paste into an issue |
| 4.6 | On a card: **Looks right: accept**, pick a reason chip (or type one) → **Accept** | The card leaves **To review** for **Accepted**, with your name and the reason. There, **Reopen** puts it back |
| 4.7 | The filter (**Every kind**, Size and position, Colour spacing and type, Pixels, Behaviour and accessibility) and the search | The cards narrow down; 12 at a time, then **Show more** |
| 4.8 | **Fixed** | The variants ds-sync fixed itself with the design's own values |
| 4.9 | **Details** (top right), or click a score tile | A panel on the right: each check with what it left open (a tile opens its own check), **Fixes ds-sync made** (each "by the fixer", with **Revert**: the fix goes, and the fixer records a penalty for that strategy), **What the fixer learned**, the score history. Esc closes it |
| 4.10 | **What the fixer learned** (in Details): Last run, per round; What it learned; Strategies | Attempts, kept, removed; the best strategy per kind of difference |
| 4.11 | **Rebuild & check** again | **Fewer attempts and fewer wasted fixes:** failures are not tried again (Carbon: 580 attempts with 204 wasted, then 372 with 5, then 369 with none) |
| 4.12 | What the fixer learned → **Save learning to share** | A link to `.ds-sync/brain/share.json`: counts only, no names or values. Nothing is sent |
| 4.13 | Terminal (optional): `ds-sync brain status`, `storybook/ACCURACY.md` | The same learning and account, as text |
| 4.14 | Quality, above the details | Three columns by cause: **Your setup** (fonts the browser does not have, **How to load a font** with the config to add), **The design** (differences yours to decide; contrast in the design's palette), **The code** (what the fixer left, **Fix with AI** with its cap) |
| 4.15 | **Rebuild & check** on a project, then Quality → Details → **Layer match** | Two more checks listed: **Tokens** ("n/m values follow their token") and **Flexibility** ("n/m layers hold longer text") |
| 4.16 | The filter → **Tokens and flexibility** | Rows such as *Fill from its token: A token in Figma → a fixed value #ffffff*, and *Grows wider with its text: Stays 64px: with longer text, "Label" sticks out by 27px*. Both are open, with no Fix button: they are the generator's to fix |
| 4.17 | A project whose decisions file has old **Freeze a hug size** fixes (Carbon e2e) | Those fixes are no longer applied. A pin a person accepted stays, and its finding is open, saying it *matches only because a fix pins* the size. **The code** cause counts them under *Also for ds-sync's generator* |
| 4.18 | A design whose font is not loaded | **Your setup** says its differences are *not measured yet* and count as open (they used to be *explained*). A font loaded under another name (Fontsource's "IBM Plex Sans Variable") counts as loaded |
| 4.18b | A design in Apple's SF Pro, on a computer without it (Blade, Ant Design) | Layer match and Visual match say how many are *not measured here*, with the font; Quality's list has a **Not measured here** tab; **Why not measured** explains it and how to install SF Pro to measure them. ACCURACY.md has a "Not measured here" section and leaves them out of Checked and Open |
| 4.19 | **Fix with AI** after 4.15 | AI gets neither token nor flexibility rows, and a fix that would write a px width or height on a layer that hugs or fills is dropped (*would pin a size Figma works out*) |
| 4.20 | Any check on the list that is not at 100% | Its sentence says what is left and who can fix it, and its button closes it: **Decide** opens To decide, **Fix with AI** asks for the cost first, **Draft with AI** (Usage docs) drafts guidance to accept in Components, **Load the fonts** says how. Coverage is never 100% while it has open items; a component with one design needs no Variants section |
| 4.21 | 💲 Settings → **Claude**: *After each check, Claude suggests…* on, then **Rebuild & check** (or **Ask AI** in To decide) | A step *AI verdicts on the new differences (at most $…)*. Cards then show **AI: looks right, accept it** / **the code should change** / **the design should change**, how sure, and why. A filter by AI verdict. Run it again: only variants with new differences are judged |
| 4.22 | **Accept the AI's picks (n)** in To decide | A dialog lists each pick with its reason before anything changes. **Accept n**: they move to Accepted with the AI's reason and your name, and Visual match / Layer match go up after the scores refresh |
| 4.23 | Quality → **Visual report** | A summary (n of m look like the design, a bar by result), **Differ / Look right / All**, a cause filter and a search; each card shows the design, Storybook and the difference picture side by side, with % and cause. Click a card: compare closely. **Decide the n that differ** opens To decide |
| 4.24 | **Home** of a built project | One ring, **Matches the design** (Layer match), the five checks as small meters, and **To reach 100%** with only the checks not at 100%, each with its button. No activity card: **Last built** is in the facts strip |
| 4.25 | **Changes** with a Figma token set (Settings) | **Check Figma** next to Upload; its result on top: *Figma changed since the last build: n components* with what changed. Without a token there is no button. No *Suggested by AI* card here: Components has **Suggest names** / **Draft usage**, an **AI** mark on components with a suggestion, and the suggestion on the component's page |
| 4.26 | **Integrations** | Three goals: *Keep it in step with Figma*, *Use it in your app*, *Use it in Drupal* (optional), each with *Step n of m*, the current step open with its button, done steps checked. Connecting the plugin checks off its first three steps |

Strokes and shadows are part of the style dimension: a Tag or a field shows "stroke" or "shadow" rows. What "accurate" means since 13 Dec 2026 (pins count as open, values follow tokens, layers hold longer text, fonts first): [PRODUCTION-READY.md](PRODUCTION-READY.md) §2.1.

---

## 5. Figma changed: review per component (features: change review, plugin pairing, baseline)

| # | Do | You should see |
| --- | --- | --- |
| 5.0 | Open the Figma plugin (light and dark Figma) | It looks like the app: the ds-sync logo and the file at the top, the connection as a soft badge, tabs **Changes · Components · Export · Connection** with a blue line under the open one, white cards on a grey page, black main buttons (white in dark Figma), blue text buttons |
| 5.1 | App: the project's **Integrations → Figma plugin → Get a code** | A code, valid for 10 minutes |
| 5.2 | Figma plugin → **Connection** → type the code → **Check** | "Connected to the ds-sync app". The plugin looks for the app on ports 4600–4609 and remembers where it found it, so an app on 4601 pairs too. If you updated ds-sync, **restart the app** first (an app started before this version does not answer the plugin's search) and re-import the plugin's manifest |
| 5.3 | In Figma, change one thing: for example a Button's fill, and a Tag's text | — |
| 5.4 | Plugin → **Changes** tab → scan | Button (look) and Tag (content) listed as changed, in a **Changed** card: each row has its kinds, ⌖ (show on canvas) top right, **What changed** (the values before and now), **Reject** and **Approve**. A decided row moves to **Reviewed** (folded), where a rejected one takes a reason and ↶ puts it back |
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
| 9.6 | `ds-sync quality --tests storybook/test-results.json` | The Component status page is updated |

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
| 11.3 | **Export** → **Export for ds-sync**, and in the app the project's **Settings → Connect a source** → drop the .zip | The project is set up; **Rebuild & check** works as for a design system |

**11b. A website** (no Figma at all):

| # | Do | You should see |
| --- | --- | --- |
| 11.4 | **Projects → New project → A website**: `https://labs.google/disco`, pages to read (default 10). **Which pages** shows *Only labs.google/disco* (chosen) and *All of labs.google*; leave **Claude names and describes…** off. **Details**: the folder suggested is `~/ds-sync-screens/labs-google-disco` (with `-2` if a project already uses it) → **Create and build** ⏳ | Activity: a browser (once, about 150 MB), then "Read the design system of https://labs.google/disco (up to 10 pages)" (about 7 s), then *Rebuild & check* on its own, its steps saying *Website → Storybook* and *against the website*. Disco: Button, Chip, Badge (the green "New"), Link; 8 colours, 11 text styles, 6 page sections |
| 11.5 | **Open Storybook** | **Introduction › About**: the site's name and line, the picture of its first page, cards (Components, Colours, Text styles, Page sections; a card opens its page), how it was named, the pages read. **Foundations**: Colors (`primary`, `text`, `surface`, `text-muted`, then hues), **Typography** largest first (Display, Headline, Title, Body, Label) in the site's own words, Spacing, Radius (and **Elevation** and **Icons** when the site has shadows or SVG icons). **Components › Button** directly under Components; its docs say what a button is for, then "On labs.google/disco: 2 uses … “Join the waitlist”, “Sign up for the waitlist”", with no mention of Figma. **Patterns › Page sections**: Hero, Gallery, Footer… as pictures. No "Get started" checklist in the sidebar |
| 11.5b | Home → **How close to the design** | Coverage and Story tests 100%; Visual match and Layer match compare each variant with **its screenshot on the website** (Disco: Chip and Link match; Button is 2 px narrower, from the Google Sans build) |
| 11.6 | The project's **Settings** | *Found*: 4 components (4 variants), 8 colours, 11 text styles, 0 shadows, 0 icons, 6 page sections; *Names*: by ds-sync's rules. **Read the website again** (with **Which pages** and the Claude switch) says what it does first, then reads and rebuilds |
| 11.6b 💲 | Settings → turn on **Claude names and describes…** → **Read the website again** (needs Claude Code or the project's Anthropic key) | The dialog says *Claude names and describes them (up to $0.50 …)*. *Names*: By Claude, with its cost; About shows Claude's summary; components, variants, colours and sections carry Claude's names. Read again without a site change: "reusing what Claude said … (no cost)" in the log |
| 11.7 | Terminal (optional): `ds-sync from-website https://labs.google/disco --pages 10` (`--scope site` for all of labs.google; `--ai --budget 0.5` for Claude's names) | `figma-export.zip` from the site; `ds-sync generate` reads it like the plugin's |

Public pages only: nothing is clicked or submitted, and pages behind a sign-in are not read.

---


### 11.4 Screen → Storybook (New project → One Figma screen)

From **Projects → New project → One Figma screen**.

1. **The screen's link**: in Figma, select the screen's frame → right-click → **Copy link**, and paste it. It needs a `node-id`.
2. **The file (recommended)**: drop the plugin's export of that file (plugin → Export, with the pages that hold the screen and its components). Without it, ds-sync uses the Figma API (needs a token; Starter plans allow few reads).
3. Optional: **Claude decides which repeated parts are components and names them** (at most $0.50). Uses your Claude Code login.
4. **Details**: a name, a picture (optional), a folder (empty: `~/ds-sync-screens/<screen>`), React / Web Components / Both.
5. **Create and build**. Expect: the project opens on **Home**; *Read the Figma screen*, then *Rebuild & check* on its own (generate, install, Storybook, check & fix, story tests, visual check, scores).
6. On **Projects**, its card shows a render from the screen (or your picture); the filter **Figma screens** lists it.

CLI: `ds-sync from-screen "<link>" --from figma-export.zip [--ai --budget 0.5]`.

### 11.4b Website → Storybook (New project → A website)

1. **New project → A website**: Address (e.g. `https://example.com`), Pages to read (1–30) → **Details** (name, picture, folder with **Choose…**).
2. **Create and build**. Expect: *Read the website* (first time also *Get a browser* and *Install Chromium*), then *Rebuild & check* on its own.
3. On **Projects**, the filter **Websites** lists it; its card shows a screenshot from the site.

### 11.6 Plugin: Reviewed, and what changed

1. Changes → **Scan**. On a changed component press **What changed**: a table *Where · Before · Now* (colour swatches for fills). Needs the plugin paired with the app; offline it says so.
2. Approve or reject: the component leaves the list for **Reviewed** at the bottom (folded), with **Undo**. When nothing is waiting: *Everything is reviewed*.

### 11.7 Getting the latest; choosing a folder

- On **Home**, the **Source** fact has **Read again** (a website or a screen) or **Upload newer** (a Figma export); **Changes** has it too. A dialog first says what it does and how long it took last time. While another job runs, **Start** waits (jobs run one at a time; the top bar shows which).
- **New project → Details → Choose…** opens Finder's folder dialog (on a Mac); pick a folder and its path fills in.

### 11.5 Projects page

- Cards (the default) or a list: the toggle at the right of the toolbar; the app remembers it. A card: the project's picture, its name (with the folder when two names are the same), its state and match %; **⋯** for Open, Review, Quality, Activity, Settings. The list: name, source, state, match, components, last run ("Outside the app" when it was built from the terminal).
- The filter (All projects, Needs you, Figma design systems, Figma screens, Websites) and the search narrow both.
- **Recent activity** (top right) opens a drawer on the right; it scrolls inside; Esc, the × or a click outside closes it.

## 12. The app's layout and a first run (Wix Design System)

Laid out like Wix's dashboard. A top bar on every page: the logo, the project you are in (a switcher to the others) or **All projects**, the running job, and your avatar (Settings, AI & spending, theme). Inside a project, a sidebar: **Home · Changes · Components · Quality · Activity · Integrations**, then **Settings**, and **Collapse** at its foot. A page's main action is the black button; each action has one button.

| # | Do | You should see |
| --- | --- | --- |
| 12.1 | Start the app in an empty folder with a new home: `DS_SYNC_HOME=$(mktemp -d) ds-sync studio --port 4630` in an empty folder; open the page **without** the `#t=` link | The start page: the logo, what ds-sync does, the command to copy |
| 12.2 | Open the printed link | **Welcome**: three picture tiles in one row: A Figma design system, One Figma screen, A website. No project is listed |
| 12.3 | **A Figma design system** → **I'll send it from the plugin later** → Next → **Details**: a name, an existing folder (**Choose…** is inside the field), a picture → Next → **Create and build** | Four steps (What you have, Source, Details, Create), each in a card as wide as Projects. Details: name and folder on the left, the picture on the right, **Generate** as three tiles with the React and Web Components logos. Create: from → to with pictures, four small facts (folder, code, time, cost), and Generate → Check & fix → Test → Ready as icons. A project with no export opens on **Integrations** to connect the plugin |
| 12.4 | Its **Home** | **Get started**, like Wix's setup list: the steps done struck through, the current one open with its button, the others with a link (Connect the Figma plugin is optional). **Hide** removes it. The sidebar stays the same while it is open |
| 12.5 | Each page with nothing in it yet | An empty state that says what will appear and the one button that gets it there |
| 12.6 | Old links: `#/p/<id>/sync`, `/jobs`, `/drupal`, `/ai`, `/agents`, `/setup`, and `#/screens` | Changes, Activity, Integrations, Integrations, Integrations, Settings, and Projects |
| 12.7 | **Projects** → a project's **⋯ → Delete…** (card or list), or its **Settings → Delete project**, also for the folder the app started in | A dialog naming the folder that stays. Gone from the list; the folder is unchanged. Start the app there again: it stays off the list until you add it again |
| 12.8 | Avatar → **Dark theme**, then **Same as the system** | The whole app in Wix's dark colours (main buttons turn white), then back |
| 12.9 | The browser's network list on any page | Requests only to `127.0.0.1` (fonts and icons are bundled) |
| 12.10 | The Figma plugin, in Figma's light and dark themes | Madefor and the same blue as the app |
| 12.11 | Project **Settings → Picture → Choose a picture** (PNG, JPEG, WebP or GIF, up to 4 MB) | Its card on **Projects** shows it. **Use the design's render** (only there once you chose one) goes back to the render |
| 12.12 | Narrow the window below 1000 px | The project's sidebar keeps only its icons (each named on hover); Settings stacks its menu above the page |
| 12.13 | Home | The facts strip (Source, Built, Matches the design, Storybook) has no buttons; a long source name wraps. One button per action: Storybook only in the heading (or ⋯), Upload newer / Read again in ⋯. **Next step** has no coloured edge and no button the heading already has |
| 12.14 | Home → **How close to the design** → a check | Each check in a sentence, with how many are left to look at; clicking one opens Quality with that check's details (`#/p/<id>/quality/<check>`) |
| 12.15 | **Collapse** at the sidebar's foot; reload | Icons only (each named on hover), still folded after the reload; **Expand** brings the names back |
| 12.16 | Start a job (Rebuild & check, or Changes → **Check**), open **Activity** | The live job: a small *Running* badge whose hourglass turns (not a button) and a red outline **Stop**. Below, the history in columns: steps as dots, time, how long; the running job is not listed twice |
| 12.17 | Cards on Home, Activity, Changes, Integrations | The same soft shadow on every card |
| 12.18 | **Changes** on a Figma project | How a change reaches the code (Sent from Figma → You review → Applied), with where each stands; **To review / All**; each update says which components it touches and the kinds of change. An update with nothing in it says *Nothing new* and isn't counted as waiting. **Check** (Check Figma for changes) finishes on a project made from an export |
| 12.19 | **Integrations → Figma plugin** | Three steps: add the plugin (manifest path, **Copy**), open it in the file, **Get a code** (a 6-letter code with a countdown; the card turns *Connected* by itself). Connected files listed, with **Disconnect all** |
| 12.20 | **Quality** with differences open → **Fix with AI** | A dialog first: what it does, its cap, that fixes are kept only when measured better and design differences stay for you. **Cancel** spends nothing. Disabled when Claude Code isn't installed |

## When you are done

- Stop Storybooks with Ctrl+C, and the app with Ctrl+C in its terminal (or close the window the Desktop file opened).
- Everything stays in `~/ds-test/carbon-e2e`. Delete it to start again.
- Something wrong? Note the step number and what you saw instead. [STATUS.md](STATUS.md) lists what is known.
