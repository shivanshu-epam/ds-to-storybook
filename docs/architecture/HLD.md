# High-level design (HLD)

> **What ds-sync is:** a tool that turns a Figma design system into a tested Storybook, proves the Storybook matches Figma, fixes what does not, and keeps the two in sync.
> **Version:** engine 0.4.0, 8 Dec 2026. Details per module: [LLD.md](LLD.md). Per feature: [features/](features/README.md).

## 1. System context

Who and what ds-sync talks to.

```mermaid
flowchart LR
  designer([Designer]) -->|designs, approves changes| figma[Figma file]
  figma -->|ds-sync plugin export .zip<br/>or REST API + token| dssync[[ds-sync<br/>engine + app]]
  dse([Design-system engineer]) -->|CLI or app| dssync
  dssync -->|generates, checks, fixes| sb[Generated Storybook<br/>React or Web Components]
  sb -->|stories, docs, MCP, contract.json| dev([App developer / AI agent])
  sb -->|WC bundle| drupal[Drupal theme<br/>Single-Directory Components]
  dssync -->|optional, capped| claude[Claude Code]
  ci[GitHub Actions] -->|scheduled: status, generate, checks, triage| dssync
  ci -->|pull request| repo[(Git repository)]
```

**Boundaries:**
- Everything runs on the user's machine or their CI runner. There is no ds-sync server.
- Nothing is sent anywhere, except Figma calls (when a token is used) and Claude calls (only when AI is turned on).
- Learning is shared only as a file the user chooses to send.

## 2. Building blocks (containers)

```mermaid
flowchart TB
  subgraph Figma
    plugin[Figma plugin<br/>plugin/code.js + ui.html]
  end
  subgraph Local machine
    cli[Engine CLI<br/>Node 22+, TypeScript<br/>engine/src]
    app[ds-sync app<br/>React + Material 3<br/>engine/app]
    server[Studio server<br/>127.0.0.1:4600<br/>engine/src/studio]
    db[(~/.ds-sync/studio.db<br/>SQLite)]
    proj[(Project folder<br/>config, decisions, baseline,<br/>.ds-sync/)]
    gen[Generated Storybook<br/>storybook/ or storybook-web-components/]
  end
  skills[Claude Code plugin<br/>engine/claude-plugin]
  plugin -- export .zip / paired review --> server
  app <-- HTTP + token --> server
  server -- runs the same CLI commands --> cli
  server --- db
  cli --- proj
  cli -- writes --> gen
  cli -- claude -p --> skills
```

| Block | Job | Tech |
| --- | --- | --- |
| Figma plugin | Exports the file (pages, variables, renders) without API limits; reviews changes per component inside Figma | Figma Plugin API, plain JS |
| Engine CLI | Every capability, as commands (`generate`, `check`, `visual`, `quality`, `drupal`…) | Node 22+, TypeScript, Playwright from the generated project |
| Studio server + app | The same commands with buttons, live jobs, projects, change review, settings | `node:http`, `node:sqlite`, React, Material Web |
| Generated Storybook | The output: components, stories, docs, tokens, tests, agent files | Storybook 10, React + CSS Modules, or Lit Web Components, Vitest |
| Claude Code plugin | Skills for the optional AI steps (interpret, fix-finding, usage, map-code…) | Claude Code skills, JSON schemas |
| GitHub workflow | Scheduled sync: status, generate, tests, checks, triage, pull request | GitHub Actions template |
| Drupal output | Theme of Single-Directory Components and a showcase module | Twig, YAML, the WC bundle |

## 3. The main flow

```mermaid
flowchart LR
  A[Read Figma<br/>export or REST] --> B[Discover<br/>component sets, frames]
  B --> C[IR<br/>normalized snapshot]
  C --> D[Decisions<br/>names, roles, fixes]
  D --> E[Generate<br/>components, stories, docs, tokens]
  E --> F[Verify<br/>story tests, visual, layer check]
  F --> G{Accurate?}
  G -- no --> H[Brain picks a fix strategy<br/>writes Figma's values]
  H --> E
  G -- yes, or nothing left --> I[Report<br/>ACCURACY.md, QUALITY.md]
  I --> J[Ship<br/>Storybook, agents, Drupal, PR]
```

## 4. Design principles

| Principle | What it means in practice |
| --- | --- |
| Deterministic first | Same Figma version + same decisions = same output. AI is optional, and never writes generated code |
| Figma's values only | A fix restates a Figma value or a Figma sizing mode (fixed, hug, fill). Nothing is invented |
| Measured, not assumed | "Accurate" = every finding fixed or explained, layer by layer. An AI fix is kept only if the next measurement confirms it |
| Judgement is written down | Names, roles and fixes live in `ds-sync.decisions.json` with evidence and status. A person accepts |
| One engine, two faces | The app runs the CLI commands as child processes, so the app and the terminal always agree |
| Local and private | The server listens on 127.0.0.1, each session has a token, and keys live in `.env`. Learning holds no names or values |
| Files in git | Config, decisions, baseline and brain memory are files. The app's database holds only operational history |

## 5. Data stores

| Store | Where | Holds | In git? |
| --- | --- | --- | --- |
| Config | `ds-sync.config.json` | Figma source(s), targets, options | Yes |
| Decisions | `ds-sync.decisions.json` | Names, roles, archetypes, usage, style fixes, accepts | Yes |
| Baseline | `ds-sync.baseline.json` + `.ds-sync/baseline/` | The last approved sync | Yes (json) |
| Work area | `.ds-sync/` | IR cache, discovery, check results, visual results, brain memory | Brain: optional |
| Keys | `.env` | `FIGMA_TOKEN`, `ANTHROPIC_API_KEY` | Never |
| App state | `~/.ds-sync/studio.db` | Projects, change sets, approvals, activity, jobs, settings | No |
| Output | `storybook/`, `storybook-web-components/`, `drupal/` | Generated projects | Yes |

## 6. Deployment

```mermaid
flowchart LR
  npm[(npm: @shivanshu.mathur/ds-sync)] --> laptop[Engineer's machine<br/>npx ds-sync / ds-sync studio]
  npm --> runner[CI runner<br/>pinned version]
  laptop --> git[(Git)]
  runner --> git
  git --> host[Storybook hosting<br/>any static host]
  git --> site[Drupal site<br/>theme + module]
```

- **One package.** It holds the CLI, the built app, the Figma plugin, the Claude Code plugin, the schemas and the brain's prior.
- **The generated Storybooks are plain projects:** `npm install`, `npm run storybook`, `npm run build-storybook`.
- **Hosting and sign-in for a shared, multi-user service are designed but not built.** See `production-platform/`.

## 7. Quality attributes

| Attribute | How | Measured (8 Dec 2026) |
| --- | --- | --- |
| Accuracy | Layer check + pixels + story tests + axe, per Figma mode | Ant: 439 → 283 open findings, structure and style 0 open. Carbon: 1,807 → 550 open (layer check), style 0 open |
| Learning | Contextual bandit + exact memory per finding | Ant second run: 19 attempts instead of 32, 0 wasted instead of 13 |
| Scale | A Figma mode runs only the components its tokens change; the test report is written module by module | Carbon: 918 component runs instead of 5,014; 17.7 min, 3.0 GB, 5,998 tests |
| Security | 127.0.0.1 only, Host and Origin checks, a token per session, keys never returned to the page | — |
| Cost control | AI only with `--ai`, a cap per call and per run | $0 by default |

## 8. Key decisions

All are recorded in [production-platform ADRs](../../production-platform/10-decisions-and-risks/architecture-decision-records.md):
- ADR-006 and ADR-007: change sets approved per component;
- ADR-013: Drupal as Single-Directory Components over the Web Components;
- ADR-018: the brain (a bandit);
- ADR-019: AI fixes kept only when measured;
- ADR-020: several Figma files.
