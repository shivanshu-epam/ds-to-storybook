# 13. The ds-sync app

**What:** `ds-sync studio` opens the whole tool in the browser, on this machine. It covers:
- projects and a New project wizard (from a Figma file, one screen, a website or a folder);
- builds and checks, with live progress;
- Figma changes approved per component;
- components, quality and what the fixer learned;
- integrations (your app, coding agents, Drupal, the Figma plugin);
- settings.

Every button runs the CLI command a person would type, so the app, the terminal and CI always agree.

**For people who do not use a terminal:**
- After the first start, **Create on Desktop** writes `ds-sync.command` (Windows `ds-sync.cmd`, elsewhere `ds-sync.sh`). It is offered in a banner on Projects and in Settings → Open ds-sync without the terminal.
- Double-clicking that file runs `ds-sync studio <folder>` with the same Node and ds-sync that wrote it.
- A second double-click finds the running app through `~/.ds-sync/studio.json` and opens it instead of starting another. That file is owner-only and holds the port, the token, the process and the folder.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React 18 + Wix Design System] -- "/api/* + session token" --> S[Studio server<br/>node:http, 127.0.0.1:4600–4609]
  FP[Figma plugin] -- "/plugin/hello on 4600–4609,<br/>then /plugin/* + pairing token" --> S
  L[ds-sync.command<br/>on the Desktop] -- "studio.json: already running?" --> S
  S --> J[Job runner<br/>one job at a time, a queue,<br/>steps = CLI commands]
  J --> CLI[ds-sync child processes]
  S --> SB[Storybook it started<br/>outlives jobs]
  S --> DB[(~/.ds-sync/studio.db<br/>node:sqlite)]
  CLI --> PF[(project folders)]
  S -- server-sent events --> B
```

**Front end** (`engine/app/src`):
- **Stack:** React 18 and `@wix/design-system` (Wix's Business Manager themes, light and dark), built with Vite.
  - The Madefor fonts and Material Symbols icons are bundled, so the page loads nothing from the internet.
- **`router.ts`:** hash routes, `#/`, `#/new`, `#/settings/<page>` and `#/p/<id>/<tab>`. Links from earlier versions redirect.
- **`store.tsx`:** projects, the current job and the queue, kept current from `/api/events`.
- **`shell.tsx`:** the top bar, the project sidebar, the project heading with its main action and ⋯ menu, and the status badge rule.
- **`screens/*`:** one file per page or part.

## Screens

```mermaid
flowchart TB
  TOP["Top bar<br/>logo → All projects · project switcher ·<br/>job chip · You menu: Settings, AI & spending, theme"]
  PR["All projects<br/>cards or list, filters, Recent activity panel,<br/>Welcome when there are none"] --> NEW["New project<br/>What do you have? → Source → Details → Create and build"]
  PR --> HOME
  subgraph P[A project: its own sidebar]
    HOME["Home<br/>match with the design, waiting for you,<br/>package, latest release, recent activity,<br/>⋯ → Rebuild & check, one step"]
    CH[Changes<br/>change sets per component,<br/>compare, your edits to the code]
    CO[Components<br/>gallery or table, variants, props, history,<br/>Claude's suggestions]
    QU[Quality<br/>the five checks with their trend,<br/>to decide, fixes made, what the fixer learned]
    AC[Activity<br/>the running job, history, logs]
    IN[Integrations<br/>your app, coding agents, agent test,<br/>Drupal, the Figma plugin]
    SE[Settings<br/>source, output, token,<br/>rename, remove]
  end
  SET[Settings<br/>profile, AI & spending, appearance,<br/>launcher, about]
```

**Status badge.** One rule (`ProjectBadge`), the same on every page:
- **Building…** while its job runs;
- **n to review** when changes wait;
- otherwise one of **Not set up**, **Not built yet**, **Run failed** or **Up to date**.

How close the code is to the design shows beside the badge, never as the state.

**Main action.** One button on Home follows where the project stands (`primaryOf`). It is the first that applies of:
1. View progress
2. See what failed
3. Review *n* changes
4. Apply approved changes
5. Build the Storybook
6. Open Storybook, or Start Storybook

The ⋯ menu has the rest:
- Rebuild & check;
- one step at a time: Rebuild code only, Story tests, Visual check, Refresh scores;
- Upload newer export, or Read the website again;
- Project settings.

## Sequence: Rebuild & check

```mermaid
sequenceDiagram
  actor User
  participant UI as App page
  participant S as Studio server
  participant R as Job runner
  participant CLI as ds-sync (child)
  User->>UI: ⋯ → Rebuild & check → Start
  UI->>S: POST /api/projects/:id/run, job check, with the token
  S->>R: plan: generate, install, start Storybook, check --fix (rounds), story tests, visual, quality, AI verdicts if Claude is connected
  loop each step
    R->>CLI: spawn the command in the project folder
    CLI-->>R: output lines
    R-->>UI: events (step, progress, log)
  end
  R->>S: result, job history, quality row
  UI-->>User: Home's trend, Quality, Activity
```

## Quality, for designers

**Quality → To decide** groups findings into **one card per variant**:
- the Figma render, the Storybook render and their pixel difference, from `.ds-sync/visual/<Component>/<node>-figma|code|diff.png`;
- one row per difference, with an icon per property and the values as deltas or colour swatches.

A thumbnail opens a side-by-side or swipe comparison.

Each card offers:
- **Accept all**: one request, `findings: [...]`, with a reason chip;
- **Reopen**;
- **Fix in Figma**: a link to the node;
- **Report**: the differences as text;
- **Check with AI**, when Claude is connected.

Each check line shows how far it moved since the last run with a different score (`previousScores`).

## Hand edits

A build records what it wrote (`generate/handedits.ts`). For a file a person edited since:
- **kept:** the source did not change it, so the edit stays;
- **merged:** both changed it, merged with `git merge-file`;
- **conflict:** the new version is set aside in `.ds-sync/incoming/`.

**Changes → Your edits to the code** lists them, with what each edit changed (for CSS, "selector: property a → b").

## Figma plugin pairing

**Integrations → Keep it in step with Figma → Get a code** gives a pairing code, valid 10 minutes and usable once. The plugin then:
1. probes `GET /plugin/hello` on ports 4600–4609 at once (no token; the app answers `{app: 'ds-sync'}`);
2. tries the pairing code or token on each app that answers;
3. remembers the port per file.

A pairing code is valid only in the app that created it, so the search matters when more than one app runs.

## Safety

- **Network:** the server listens on 127.0.0.1 only and accepts only `localhost` or `127.0.0.1` as the Host, with no foreign Origin.
- **Access:** every `/api` call needs the random token from the link the app printed. Images use a cookie set from it.
- **Keys** are written to `.env` (owner-only, git-ignored) and never sent back to the page.

## Profile and AI & spending

- **You:** name and role. Fixes, accepts and reverts record who did them. The CLI uses the same name, or `DS_SYNC_USER`.
- **AI & spending:**
  - at most per call ($0.30 by default) and per run ($2);
  - whether Check & fix uses AI (off by default);
  - fix rounds (3).
- **Claude connection:** a subscription through Claude Code, or an API key, with a connection test.
- **Share learning:** off by default.

## Run it

```bash
npx @shivanshu.mathur/ds-sync studio          # in the design system's folder
```

```bash
ds-sync launcher                              # the Desktop file, from the terminal (--dir to put it elsewhere)
```

## Code

- **Server:** `engine/src/studio/*`
  - server, http, plugin-api, jobs, project, store, changesets;
  - profile, renders, fingerprint, folders, launcher.
- **App:** `engine/app/src/*`
  - `shell.tsx` for the frame and actions;
  - `screens/run.tsx` for jobs;
  - `screens/new-project.tsx` for the wizard.
