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

---

## 1. Export from Figma (feature: Figma input)

| # | Do | You should see |
| --- | --- | --- |
| 1.1 | Open your copy of the Carbon v11 community file in Figma desktop | The file opens |
| 1.2 | Plugins → Development → **ds-sync** → **Export** tab | A list of pages |
| 1.3 | Turn **Include variant renders** on, then **Select all** pages | Every page ticked |
| 1.4 | Save | `figma-export.zip` downloaded (Carbon: tens of MB; a few minutes) |
| 1.5 | Move it into `~/ds-test/carbon-e2e/` | The file is in the folder |

> Without renders, the visual check stops with a clear message: "Figma has no render of any of the … variants". That is expected, not a bug.

---

## 2. The app: project, settings, build (features: app, generate, story tests, visual, quality)

| # | Do | You should see |
| --- | --- | --- |
| 2.1 | In `~/ds-test/carbon-e2e`: `ds-sync studio` | The browser opens `http://127.0.0.1:4600/?t=…` (keep that link: it holds the session token) |
| 2.2 | ⚙ **Settings**: your name and role, AI budget per call and per run, fix rounds 3, Share learning off | Saved. Your name shows with your role |
| 2.3 | **Projects → Add project** → this folder (if it is not listed already) | The project card |
| 2.4 | **Setup → Connect the Figma file**: drop `figma-export.zip`. **What to generate:** Both | "Project setup" complete; `ds-sync.config.json` written |
| 2.5 | **Overview → Build & verify** ⏳ | **Jobs** shows the steps live: generate → install → story tests → Storybook → visual check → quality report |
| 2.6 | Wait for the job to finish | Carbon, measured on 8 Dec: about 5,998 story tests in about 18 minutes; the job ends even if some tests fail |
| 2.7 | **Components** | Every component set, with props, variants and history |
| 2.8 | **Sync** | The Figma version and the last sync |

---

## 3. The Storybook (features: React and Web Components, docs, modes, tests)

| # | Do | You should see |
| --- | --- | --- |
| 3.1 | Overview → **Start Storybook** (or `cd storybook && npm run storybook`) | Storybook at the port shown |
| 3.2 | Open **Button** → Docs | Props table with each value's Figma source, usage, a story per variant |
| 3.3 | Use the **mode** toolbar (light, dark, …) | Colours change per Figma mode |
| 3.4 | Open the **Quality report** page in the sidebar | The four gates: complete, works, looks right, sourced. On a fresh project, **Complete fails on the documentation gate**: components with no usage section or description (Carbon: 224 gaps), although every Figma property is there. Close the gaps with `ds-sync usage` 💲 and accepted decisions, or record them as reviewed: `ds-sync docs check --update-baseline` |
| 3.5 | Web Components: `cd storybook-web-components && npm install && npm run storybook` | The same components as `ds-*` custom elements |
| 3.6 | Story tests from the terminal: `cd storybook && npm run test:report` ⏳ | A compact summary: passed, failed by cause, slowest files |

**Known results on Carbon (8 Dec):** 699 of 5,998 tests fail. 641 are axe findings (501 colour contrast, mostly in Figma's own colours), and 58 are interaction tests in the filterable dropdowns, Dropdown and TextInput. They are listed in [STATUS.md](STATUS.md).

---

## 4. Matches Figma: Check & fix and the Brain (features: layer check, fix loop, brain, strokes and shadows)

| # | Do | You should see |
| --- | --- | --- |
| 4.1 | **Quality → Matches Figma, layer by layer → Check & fix** ⏳ | Jobs: generate → Storybook → check (round 1, 2, 3) → tests → visual → quality. Carbon takes about 20–25 minutes |
| 4.2 | Read the **Accuracy** section | Per dimension (structure, layout, style, visual, accessibility): matching, fixed, explained, open |
| 4.3 | Filter **Findings** by cause | Each open finding has a cause: font not installed, generator, needs a person… |
| 4.4 | **Style fixes in force** | Each fix with its strategy and "by brain" |
| 4.5 | **Revert** one fix | It disappears; the brain records a penalty for that strategy |
| 4.6 | **Accept** one open finding, with a reason | It moves to "explained", with your name |
| 4.7 | **Brain** card: Last run, per round; What it learned; Strategies | Attempts, kept, removed; the best strategy per kind of finding |
| 4.8 | Run **Check & fix** again | **Fewer attempts and fewer wasted fixes:** failures are not tried again (Carbon: 580 attempts with 204 wasted, then 372 with 5, then 369 with none) |
| 4.9 | Terminal: `ds-sync brain status` | The same learning, as text |
| 4.10 | `ds-sync brain share` | `.ds-sync/brain/share.json`: counts only, no names or values. Nothing is sent |
| 4.11 | Open `storybook/ACCURACY.md` | The account, in Markdown |

Strokes and shadows are part of the style dimension: open a Tag or a field in the findings to see "stroke" or "shadow" rows.

---

## 5. Figma changed: review per component (features: change review, plugin pairing, baseline)

| # | Do | You should see |
| --- | --- | --- |
| 5.1 | App: **Setup → Figma plugin → Create pairing code** | A code, valid for 10 minutes |
| 5.2 | Figma plugin → **Connection** → type the code → **Check** | "Connected to the ds-sync app" |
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
| 6.2 | App → **AI → Proposals** → interpret one component 💲 | Proposed names and descriptions, waiting for Accept or Reject |
| 6.3 | `ds-sync decisions accept --only Button --by "<your name>"` | The decision is accepted and used by the next generate |
| 6.4 | `ds-sync agent-test --dry-run` | The screens it would build, and the cap. No spend |

---

## 7. Agent-ready (features: AGENTS.md, contract, lookups, MCP)

| # | Do | You should see |
| --- | --- | --- |
| 7.1 | `ds-sync components` | Every component, with what it is for and whether it matches Figma |
| 7.2 | `ds-sync component Button --json` | Import, props, values with their Figma source, accuracy |
| 7.3 | `ds-sync tokens blue` | Tokens, CSS variables, values per mode |
| 7.4 | `ds-sync agents init --dir ~/some-app --from ~/ds-test/carbon-e2e/storybook` | A ds-sync section in `~/some-app/AGENTS.md`. Run it twice: no duplicate |
| 7.5 | Open `storybook/AGENTS.md`, `contract.json` and `storybook-web-components/custom-elements.json` | The rules for agents, the API contract and the Custom Elements Manifest |
| 7.6 | With Storybook running: the MCP endpoint `http://localhost:<port>/mcp` | The Storybook MCP server answers (used by Claude Code, Cursor…) |

---

## 8. Drupal (features: SDC theme, showcase, parity)

**8a. Without Drupal (always possible):**

| # | Do | You should see |
| --- | --- | --- |
| 8.1 | `cd storybook-web-components && npm run build:lib && cd ..` | `dist/components.js`, `dist/tokens.css` |
| 8.2 | `ds-sync drupal --from storybook-web-components --dir drupal --theme ds_carbon` | `drupal/ds_carbon/` (info.yml, libraries.yml, `components/*/`) and `drupal/ds_sync_showcase/` |
| 8.3 | Open `drupal/ds_carbon/components/button/button.component.yml` | Variant axes as `enum`, booleans, text props, slots |

**8b. With a real Drupal 11** (needs step 0.6):

```bash
cd ~/ds-test && composer create-project drupal/recommended-project d11 && cd d11
composer require drush/drush
vendor/bin/drush site:install standard --db-url=sqlite://sites/default/files/.ht.sqlite -y
cp -R ~/ds-test/carbon-e2e/drupal/ds_carbon web/themes/custom/
cp -R ~/ds-test/carbon-e2e/drupal/ds_sync_showcase web/modules/custom/
vendor/bin/drush theme:enable ds_carbon && vendor/bin/drush en ds_sync_showcase -y
vendor/bin/drush runserver 127.0.0.1:8888
```

| # | Do | You should see |
| --- | --- | --- |
| 8.4 | Open `http://127.0.0.1:8888/ds-sync/showcase/button` | Every Button state, rendered by Drupal |
| 8.5 | WC Storybook running on 6007, then `ds-sync drupal check --url http://127.0.0.1:8888 --storybook http://localhost:6007` ⏳ | `DRUPAL-PARITY.md`: per state same, close or differs, plus axe results |

Against the stand-in page on 8 Dec: 233 of 283 states the same, 38 close, 0 differ, 12 not compared. A real Drupal run is still to be done: see [STATUS.md](STATUS.md).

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

## When you are done

- Stop Storybooks with Ctrl+C, and the app with Ctrl+C in its terminal.
- Everything stays in `~/ds-test/carbon-e2e`. Delete it to start again.
- Something wrong? Note the step number and what you saw instead. [STATUS.md](STATUS.md) lists what is known.
