# 13. The ds-sync app

**What:** `ds-sync studio` opens the whole tool in the browser, on this machine. It covers projects, setup, Run everything, Figma changes, components, quality, accuracy, the brain, AI, agents, Drupal and settings. Every button runs the CLI command a person would type, so the app and the terminal always agree.

**For people who do not use a terminal:** after the first start, **Create on Desktop** (a banner on Projects, and Settings) writes `ds-sync.command` (Windows `ds-sync.cmd`, elsewhere `ds-sync.sh`). Double-clicking it runs `ds-sync studio <folder>` with the same Node and ds-sync that wrote it. A second double-click finds the running app through `~/.ds-sync/studio.json` (owner-only: port, token, process, folder) and opens it instead of starting another.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React + Material 3] -- "/api/* + session token" --> S[Studio server<br/>127.0.0.1:4600–4609]
  FP[Figma plugin] -- "/plugin/hello on 4600–4609,<br/>then /plugin/* + pairing token" --> S
  L[ds-sync.command<br/>on the Desktop] -- "studio.json: already running?" --> S
  S --> J[Job runner<br/>one job at a time,<br/>steps = CLI commands]
  J --> CLI[ds-sync child processes]
  S --> SB[Storybook it started<br/>outlives jobs]
  S --> DB[(~/.ds-sync/studio.db<br/>projects, change sets,<br/>activity, jobs, settings)]
  CLI --> PF[(project folders)]
  S -- server-sent events --> B
```

## Screens

```mermaid
flowchart TB
  PR[Projects<br/>dashboard of all projects] --> OV[Overview<br/>status, Run everything,<br/>Run one step, AI agents]
  OV --> SU[Setup<br/>connect Figma, keys, plugin pairing]
  OV --> CH[Changes<br/>change sets per component]
  OV --> CO[Components<br/>props, variants, history]
  OV --> SY[Sync<br/>versions and history]
  OV --> QU[Quality<br/>gates, Matches Figma cards, Brain]
  OV --> DR[Drupal<br/>build theme, zip, compare]
  OV --> AI[AI<br/>proposals, agent test]
  OV --> JO[Jobs<br/>live steps and log]
  PR --> SE[Settings<br/>profile, theme, check and AI defaults,<br/>Desktop launcher]
```

## Sequence: Run everything

```mermaid
sequenceDiagram
  actor User
  participant UI as App page
  participant S as Studio server
  participant R as Job runner
  participant CLI as ds-sync (child)
  User->>UI: Run everything
  UI->>S: POST /api/run (token)
  S->>R: plan "check": generate, Storybook, check & fix rounds, tests, visual, quality
  loop each step
    R->>CLI: spawn command in the project folder
    CLI-->>R: output lines
    R-->>UI: events (progress, log)
  end
  R->>S: result, history
  UI-->>User: gates, links to Storybook and reports
```

## Matches Figma, for designers

The Accuracy section groups findings into **one card per variant**: the Figma render, the Storybook render and their pixel difference (from `.ds-sync/visual/<Component>/<node>-figma|code|diff.png`), then one row per difference with an icon per property and the values as deltas or colour swatches. A thumbnail opens a side-by-side or swipe comparison. Per card: **Accept all** (one request, `findings: [...]`, with a reason chip), **Reopen**, **Fix in Figma** (a link to the node) and **Report** (the differences as text).

## Figma plugin pairing

The plugin probes `GET /plugin/hello` (no token; answers `{app: 'ds-sync'}`) on ports 4600–4609 at once, tries the pairing code or token on each app that answers, and remembers the port per file. A pairing code is valid only in the app that created it, so the search matters when more than one app runs.

## Safety

- **Network:** the server listens on 127.0.0.1 only and accepts only `localhost` or `127.0.0.1` as the Host, with no foreign Origin.
- **Access:** every `/api` call needs the random token from the link the app printed.
- **Keys** are written to `.env` (owner-only, git-ignored) and never sent back to the page.

## Profile

Name, role, AI defaults (per call and per run), check rounds, and "share learning" (off). Fixes, accepts and reverts record who did them. The CLI uses the same name, or `DS_SYNC_USER`.

## Run it

```bash
npx @shivanshu.mathur/ds-sync studio          # in the design system's folder
```

```bash
ds-sync launcher                              # the Desktop file, from the terminal (--dir to put it elsewhere)
```

## Code

`engine/src/studio/*` (server, jobs, project, store, changesets, profile, launcher, plugin-api) and `engine/app/src/*` (the screens; `screens/run.tsx` for Run everything and Run one step).
