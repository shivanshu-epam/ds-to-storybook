# High-level design (HLD)

> **What ds-sync is:** a tool that turns a design system into a tested Storybook. The design system can be a Figma file, one Figma screen or a website. ds-sync proves the Storybook matches the source, fixes what does not, and keeps the two in sync.
> **Version:** engine 0.4.0, 14 Dec 2026.
> - Details per module: [LLD.md](LLD.md).
> - Per feature: [features/](features/README.md).
> - The same picture as a slide: "How it is built" in the deck (https://claude.ai/artifact/7rFxxVutUFhZx5qjHpmMrw).

## 1. System context

Who and what ds-sync talks to.

```mermaid
flowchart LR
  designer([Designer]) -->|designs, approves changes| figma[Figma file]
  figma -->|ds-sync plugin export .zip<br/>or REST API + token| dssync[[ds-sync<br/>app + engine<br/>on your computer]]
  site[Public website] -->|pages read in a browser,<br/>nothing submitted| dssync
  dse([Design-system engineer]) -->|app, terminal| dssync
  dssync -->|generates, checks, fixes| sb[Generated Storybook<br/>React and/or Web Components]
  sb -->|npm package| dev([App developer])
  sb -->|contract.json, AGENTS.md, MCP| agent([AI coding agent])
  sb -->|WC bundle| drupal[Drupal theme<br/>Single-Directory Components]
  dssync -.->|optional: claude -p,<br/>Sonnet, capped per call| claude[Claude Code]
  ci[GitHub Actions] -->|scheduled: status, generate,<br/>checks, triage| dssync
  ci -->|pull request| repo[(Git repository)]
```

**Boundaries:**
- Everything runs on the user's machine or their CI runner. There is no ds-sync server in the cloud.
- Data leaves the machine only for:
  - Figma API calls, when a token is used instead of the plugin export;
  - website pages, when a project starts from a site;
  - Claude calls, only when AI is turned on, each with a dollar cap;
  - npm, when the user publishes or installs.
- Learning is shared only as a file the user chooses to send. It holds counts, with no names or values.

## 2. The layers

The view the deck shows, top to bottom. Each layer only calls the one below it, except the terminal and CI, which call the engine directly.

```mermaid
flowchart TB
  subgraph L1[Interfaces: where people work]
    plugin[Figma plugin<br/>Plugin API, plain JS]
    app[ds-sync app<br/>React 18, Wix Design System, Vite]
    term[Terminal<br/>npx ds-sync command]
    gha[GitHub Actions<br/>scheduled sync]
  end
  subgraph L2[Studio server: node:http on 127.0.0.1:4600]
    api[HTTP API<br/>/api with a session token<br/>/plugin with a pairing token]
    sse[Live events<br/>server-sent]
    runner[Job runner<br/>one job at a time]
    db[(studio.db<br/>node:sqlite)]
  end
  subgraph L3[Engine: Node 22, TypeScript]
    read[Read<br/>Figma, website, screen → IR]
    gen[Generate<br/>React, Lit, docs, tokens]
    measure[Measure<br/>Playwright, pixelmatch]
    fix[Fix & learn<br/>bandit brain, AI if on]
    rel[Release<br/>semver, changelog, contract]
  end
  subgraph L4[Files: the project folder, ready for git]
    cfg[ds-sync.config.json<br/>decisions, baseline]
    work[.ds-sync/<br/>IR, checks, brain]
    out[storybook/, storybook-web-components/,<br/>drupal/]
  end
  plugin --> api
  app <--> api
  api --- sse
  api --> runner
  runner --- db
  runner -->|each step: a CLI command,<br/>as a child process| L3
  term --> L3
  gha --> L3
  read --> gen --> measure --> fix --> rel
  fix -->|next round| gen
  L3 <-->|plain files| L4
```

## 3. Building blocks and tech

| Block | Job | Tech | Code |
| --- | --- | --- | --- |
| Figma plugin | Exports the file without API limits: pages, variables, renders. Reviews changes per component inside Figma, then sends the review to the app | Figma Plugin API, plain JS, one HTML UI in the app's look | `plugin/` (copied into the package as `figma-plugin/`) |
| ds-sync app | All projects and New project (Figma file, one screen, a website or a folder). In a project, its own sidebar: Home, Changes, Components, Quality, Activity, Integrations, Settings. Your menu: Settings, AI & spending, theme | React 18, `@wix/design-system`, Madefor fonts bundled locally, Vite. No request leaves 127.0.0.1 | `engine/app/` (built into `studio/app/`) |
| Studio server | Serves the app, the API and the plugin routes. Runs jobs and keeps their history | `node:http`, `node:sqlite`, server-sent events. No framework | `engine/src/studio/` |
| Engine CLI | Every capability as a command: `generate`, `check`, `visual`, `quality`, `from-website`, `from-screen`, `drupal`… | Node 22.13+, TypeScript (tsx in development, tsc for the release). Four runtime dependencies: `pixelmatch`, `pngjs`, `typescript`, `yaml` | `engine/src/` |
| Browser | Renders and measures every variant; reads websites | Playwright and Chromium, taken from the generated project (or `~/.ds-sync/browser` for websites), not a dependency of the engine | `visual/browser.ts`, `website/crawl.ts` |
| Generated React Storybook | Components, stories, docs, tokens, story tests, agent files, npm package | Storybook 10.6, React 19, CSS Modules, Vite 8, Vitest 5 browser mode with Playwright, axe (addon-a11y), `@storybook/addon-mcp` | written by `generate/` |
| Generated Web Components | The same components as custom elements, plus a library bundle | Lit 3.3, Storybook 10.6 web-components-vite, `custom-elements.json` | `generate/wc/` |
| Drupal output | A theme of Single-Directory Components and a showcase module | Twig, YAML, the WC bundle; Drupal 10.3+ / 11 | `generate/drupal/` |
| Claude Code plugin | Skills for the optional AI steps: interpret, judge-difference, fix-finding, write-usage, read-website, map-code… | Claude Code skills, JSON schemas | `engine/claude-plugin/` |
| GitHub workflow | Scheduled sync: status, generate, tests, checks, triage, pull request | GitHub Actions template | `engine/templates/` |

## 4. The main flow

```mermaid
flowchart LR
  A[Read<br/>plugin export, REST,<br/>website or one screen] --> B[Discover<br/>component sets, frames]
  B --> C[IR<br/>normalized snapshot]
  C --> D[Decisions<br/>names, roles, fixes]
  D --> E[Generate<br/>components, stories, docs, tokens]
  E --> F[Verify<br/>story tests, visual, layer check]
  F --> G{Accurate?}
  G -- no --> H[Brain picks a fix strategy<br/>writes the source's values]
  H --> E
  G -- yes, or nothing left --> I[Report<br/>ACCURACY.md, QUALITY.md]
  I --> J[Release<br/>version, changelog, contract,<br/>Storybook, agents, Drupal, PR]
```

A website and one Figma screen enter at **Read**:
- `from-website` and `from-screen` each write the same `figma-export.zip` the plugin writes;
- everything after that is the same code.

## 5. Main calls

### 5.1 Rebuild & check from the app

```mermaid
sequenceDiagram
  actor User
  participant UI as App (browser)
  participant S as Studio server
  participant R as Job runner
  participant CLI as ds-sync (child process)
  participant SB as Storybook (Vite)
  User->>UI: ⋯ → Rebuild & check
  UI->>S: POST /api/projects/:id/run, job check, with the session token
  S->>R: plan: generate, install, start Storybook, check --fix, tests, visual, quality, AI verdicts (if on)
  loop each step
    R->>CLI: spawn the command in the project folder
    CLI->>SB: Playwright opens each variant (check, visual)
    CLI-->>R: output lines, exit code
    R-->>UI: server-sent events (step, progress, log)
  end
  R->>S: result → jobs, quality history (studio.db)
  UI-->>User: Home, Quality, Activity update
```

### 5.2 A design change from Figma

```mermaid
sequenceDiagram
  actor D as Designer
  participant P as Figma plugin
  participant S as Studio server
  participant E as Engine
  D->>P: Changes tab: approve per component, Send review
  P->>S: GET /plugin/hello on 4600–4609, then POST /plugin/changes + pairing token
  S->>S: change set + approvals (studio.db)
  Note over S: a person presses Apply in the app
  S->>E: generate with only the approved changes, then the checks
  E-->>S: new version, changelog entry, quality
```

### 5.3 An AI call (only when AI is on)

```mermaid
sequenceDiagram
  participant E as Engine step (judge, check --ai, usage, from-website --ai)
  participant C as claude -p
  E->>C: /ds-sync:skill evidence-file<br/>--model sonnet --strict-mcp-config<br/>--json-schema, --allowedTools Read<br/>--max-budget-usd cap
  C-->>E: JSON that must match the schema
  alt the call hit its cap (error_max_budget_usd)
    E->>E: stop the run, say which cap to raise
  else an answer
    E->>E: a proposal: kept only if the next measurement confirms it,<br/>or a person accepts it
  end
```

## 6. What sets it apart

### 6.1 Deterministic first: the cost model

- **Scripts do the work.** Reading, generating, measuring and fixing are code, so the same input gives the same output and a run costs nothing.
  - On Carbon, the brain ran 830 fixes with no AI call; they closed 2,570 differences.
- **AI only for judgement and leftovers,** and every call is bounded:
  - Sonnet by default;
  - `--strict-mcp-config`, so the user's own MCP servers don't add cost;
  - `--max-budget-usd` per call and a total per run. The app's defaults: $0.30 a call ($0.15 for a verdict) and $2 a run, in **AI & spending**;
  - a call that reaches its cap stops the run with a clear message.
- **When AI runs at all:**
  - The fix loop's AI arm is off by default (`checkAi`).
  - Verdicts on new differences run after a check only when Claude Code is connected. They come with auto-accept of small differences by fixed rules (`ai/autoaccept.ts`).
  - Both can be switched off.
- **One typical call** costs about $0.09. A website's AI reading is cached by a hash of what was read, so reading the same site again costs nothing.

### 6.2 The brain: automated learning

- **What it is:** a contextual bandit.
  - **Context:** the finding's signature.
  - **Arms:** fix strategies (restate, exact, important, grow, stretch, pin, ai, ask).
  - **Reward:** what the next measurement shows.
- **How it scores:**
  - +1 when a fix closes all its findings;
  - −1 when it changes nothing;
  - −2 when it breaks something else;
  - −3 when a person reverts it.
- **How it chooses:** UCB1 over the counts.
  - An arm that keeps failing for a kind of finding is skipped, and those findings go to a person.
  - A shipped prior gets a project started.
- **It is counts in files a person can read:** `.ds-sync/brain/episodes.jsonl` and `policy.json`. No model is trained.

### 6.3 Agent-ready

Every build writes three things for agents:
- `contract.json`: components, props, values and tokens;
- `AGENTS.md`: the rules for using them;
- the generated Storybook's MCP server (`@storybook/addon-mcp`), whose `docs-list`, `docs-show` and `test-run` tools agents can call.

On top of that:
- **Lookups for agents:** `ds-sync component`, `components` and `tokens`.
- **`agents init`:** puts the rules into an app's own `AGENTS.md`.
- **`agent-test`:** measures whether an agent can rebuild the design system's example screens.

## 7. Design principles

| Principle | What it means in practice |
| --- | --- |
| Deterministic first | The same source version and the same decisions give the same output. AI is optional, and never writes generated code directly |
| The source's values only | A fix restates a Figma value or a Figma sizing mode (fixed, hug, fill). Nothing is invented |
| Measured, not assumed | "Accurate" means every finding is fixed or explained, layer by layer. An AI fix is kept only if the next measurement confirms it |
| Judgement is written down | Names, roles and fixes live in `ds-sync.decisions.json`, with evidence and status. A person accepts |
| One engine, every face | The app runs the CLI commands as child processes, so the app, the terminal and CI always agree |
| Hand edits survive | A build records what it wrote. An edit a person made is kept, merged (`git merge-file`), or set aside to merge by hand |
| Local and private | The server listens on 127.0.0.1 with Host and Origin checks and a token per session. Keys live in `.env`. Learning holds no names or values |
| Files in git | Config, decisions, baseline and brain memory are files. The app's database holds only operational history |

## 8. Data stores

| Store | Where | Holds | In git? |
| --- | --- | --- | --- |
| Config | `ds-sync.config.json` | Sources (Figma, website, screen), targets, options | Yes |
| Decisions | `ds-sync.decisions.json` | Names, roles, archetypes, usage, style fixes, accepts | Yes |
| Baseline | `ds-sync.baseline.json` + `.ds-sync/baseline/` | The last approved sync | Yes (json) |
| Work area | `.ds-sync/` | IR cache, discovery, check and visual results, brain memory, website reading | Brain: optional |
| Hand-edit records | `<output>/.ds-sync/` | What each build wrote (sha1 per file), base copies, incoming conflicts | Yes |
| Keys | `.env` | `FIGMA_TOKEN`, `ANTHROPIC_API_KEY` | Never |
| App state | `~/.ds-sync/studio.db` | Projects, change sets, items, approvals, events, jobs, quality history, pairing, settings | No |
| Output | `storybook/`, `storybook-web-components/`, `drupal/` | Generated projects | Yes |

## 9. Deployment

```mermaid
flowchart LR
  npm[(npm: @shivanshu.mathur/ds-sync)] --> laptop[Engineer's machine<br/>npx ds-sync studio<br/>or the Desktop launcher]
  npm --> runner[CI runner<br/>pinned version]
  laptop --> git[(Git)]
  runner --> git
  git --> host[Storybook hosting<br/>any static host]
  git --> reg[(npm: the generated package)]
  git --> site[Drupal site<br/>theme + module]
```

- **One package.** It holds:
  - the CLI and the built app;
  - the Figma plugin and the Claude Code plugin;
  - the schemas and the brain's prior.
- **The generated Storybooks are plain projects:** `npm install`, `npm run storybook`, `npm run build-storybook`, `npm test`.
- **A shared, multi-user service is designed but not built:** hosting and sign-in. See `production-platform/`.

## 10. Quality attributes

| Attribute | How | Measured (14 Dec 2026) |
| --- | --- | --- |
| Accuracy | Layer check + pixels + story tests + axe, per Figma mode | **Layer match:**<br/>Design System AI 32,668 / 32,677<br/>Carbon 253,792 / 253,792<br/>Blade 278,845 / 279,160<br/>Ant DS 68,066 / 68,290 values.<br/>**Design System AI also:** 616 / 616 story tests, 95% of 828 variants matched or explained |
| Learning | Contextual bandit + exact memory per finding | Carbon: 830 fixes chosen by the brain, 709 kept, 2,570 differences closed, 0 AI calls |
| Scale | A Figma mode runs only the components its tokens change; the test report is written module by module | Carbon: 7,417 story tests, 4,387 variants compared |
| Cost | Scripts first; AI only with Claude Code connected, Sonnet, a cap per call and per run | $0 without Claude; about $0.09 per AI call |
| Security | 127.0.0.1 only, Host and Origin checks, a token per session, keys never returned to the page | n/a |
| Hand edits | Records of what was written; three-way merge | Kept across syncs (engine tests, and a scratch run on Design System AI) |

## 11. Key decisions

All are recorded in the [production-platform ADRs](../../production-platform/10-decisions-and-risks/architecture-decision-records.md):
- **ADR-006 and ADR-007:** change sets approved per component;
- **ADR-013:** Drupal as Single-Directory Components over the Web Components;
- **ADR-018:** the brain (a bandit);
- **ADR-019:** AI fixes kept only when measured;
- **ADR-020:** several Figma files.

Later choices, recorded in [CHANGELOG.md](../../engine/CHANGELOG.md):
- the app on the Wix Design System;
- AI on Sonnet with strict MCP isolation;
- hand edits kept across syncs.
