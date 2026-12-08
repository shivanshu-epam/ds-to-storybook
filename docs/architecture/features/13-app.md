# 13. The ds-sync app

**What:** `ds-sync studio` opens the whole tool in the browser, on this machine. It covers projects, setup, build and verify, Figma changes, components, quality, accuracy, the brain, AI and settings. Every button runs the CLI command a person would type, so the app and the terminal always agree.

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>React + Material 3] -- "/api/* + session token" --> S[Studio server<br/>127.0.0.1:4600]
  FP[Figma plugin] -- "/plugin/* + pairing token" --> S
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
  PR[Projects<br/>dashboard of all projects] --> OV[Overview<br/>status, Build & verify]
  OV --> SU[Setup<br/>connect Figma, keys, plugin pairing]
  OV --> CH[Changes<br/>change sets per component]
  OV --> CO[Components<br/>props, variants, history]
  OV --> SY[Sync<br/>versions and history]
  OV --> QU[Quality<br/>gates, Accuracy, Brain]
  OV --> AI[AI<br/>proposals, agent test]
  OV --> JO[Jobs<br/>live steps and log]
  PR --> SE[Settings<br/>profile, theme, check and AI defaults]
```

## Sequence: Build & verify

```mermaid
sequenceDiagram
  actor User
  participant UI as App page
  participant S as Studio server
  participant R as Job runner
  participant CLI as ds-sync (child)
  User->>UI: Build & verify
  UI->>S: POST /api/run (token)
  S->>R: plan: generate, install, tests, storybook, visual, quality
  loop each step
    R->>CLI: spawn command in the project folder
    CLI-->>R: output lines
    R-->>UI: events (progress, log)
  end
  R->>S: result, history
  UI-->>User: gates, links to Storybook and reports
```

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

## Code

`engine/src/studio/*` (server, jobs, project, store, changesets, profile) and `engine/app/src/*` (the screens).
