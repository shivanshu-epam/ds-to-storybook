# ds-sync: the whole project, end to end

> One document for everything from the first commit (12 Nov 2026) to the studio (7 Dec 2026). It covers how the project started, where the plan changed and why, what was built, the architecture (HLD and LLD), every flow, every Storybook generated with its Figma file and accuracy, the folder structure, and what is left.
>
> **Snapshot:** branch `studio` (PR #19), npm `@shivanshu.mathur/ds-sync` 0.4.0, 106 commits, 19 pull requests, 245 engine tests, about 20,000 lines of engine TypeScript.

**Contents**

1. [At a glance](#1-at-a-glance)
2. [How it started](#2-how-it-started)
3. [Timeline](#3-timeline)
4. [Where the plan changed, and why](#4-where-the-plan-changed-and-why)
5. [Approaches taken, and why](#5-approaches-taken-and-why)
6. [HLD: high-level design](#6-hld-high-level-design)
7. [LLD: low-level design](#7-lld-low-level-design)
8. [Flows](#8-flows)
9. [Storybooks created, Figma files and accuracy](#9-storybooks-created-figma-files-and-accuracy)
10. [Cost model](#10-cost-model)
11. [Folder structure](#11-folder-structure)
12. [CLI reference](#12-cli-reference)
13. [Testing and verification](#13-testing-and-verification)
14. [Security and privacy](#14-security-and-privacy)
15. [Done, left, and known limits](#15-done-left-and-known-limits)
16. [Pull requests and releases](#16-pull-requests-and-releases)
17. [Where to read more](#17-where-to-read-more)

---

## 1. At a glance

**What it is.** ds-sync turns a Figma design system into a **tested, documented, agent-ready Storybook**, in React or Web Components (Lit). It then **verifies the result against Figma** and **keeps it in sync** through reviewed pull requests. Its core is deterministic. AI is used only for judgement calls: it proposes, a person accepts.

| Measure | Value |
| --- | --- |
| Design systems run end to end | 3: Design System AI (our test file), Blade (Razorpay), Carbon v11 (IBM) |
| Largest system | Carbon: 218 components, 4,387 variants, 23 Figma modes |
| Best accuracy (Design System AI) | Complete 43/44 · Works 633/633 · Looks right 791/828 (95.5%) · Sourced 27/27 |
| Outputs | React + TS + CSS Modules; Lit Web Components; tokens (CSS, DTCG JSON, TS); `AGENTS.md`, `contract.json`, Storybook MCP |
| Ways to use it | CLI · **studio** (local web app) · Claude Code plugin · GitHub workflow · Figma plugin |
| Cost per regeneration | $0 (deterministic). AI is a one-off cost per component, about $0.2–0.3 |
| Engine tests | 245 passing, no network and no AI needed |
| Package | `@shivanshu.mathur/ds-sync` 0.4.0 on npm (MIT) |

```mermaid
flowchart LR
    A["Figma design system"] --> B["ds-sync<br/>deterministic compiler"]
    B --> C["Storybook<br/>React or Web Components"]
    C --> D["Verified<br/>story tests · axe · visual vs Figma"]
    D --> E["Agent-ready<br/>MCP · AGENTS.md · contract.json"]
    F["AI: proposals only"] -. "accepted by a person" .-> B
    G["Figma changes"] --> H["Pull request<br/>summary · triage · checks"]
    H --> C
```

---

## 2. How it started

| Item | Starting point (12 Nov 2026) |
| --- | --- |
| Ask | "Take any organisation's Figma design system and produce a production-ready Storybook in the team's own stack, then keep it in sync" |
| First artefacts | ~20 hand-written `*-story-skill.md` prompt files (one per component: button, accordion, …). These were prompts for an agent to write stories, and are now git-ignored prototypes |
| Strategy | [STRATEGY.md](STRATEGY.md): 20 chapters on market, extraction, architecture options, agent design, validation, sync, security, MVP |
| First commit | `2767e92`, "Add Figma-to-Storybook POC: ds-sync engine and generated Storybook" |
| Test file | Figma "Design system AI" (`I983NcgqSiY14YkpJbwjG8`), 21 component sets at the time |
| Constraint found on day 1 | The Figma Variables REST API is Enterprise-only, so tokens came from a manual JSON export (`engine/inputs/figma-variables.json`). This later led to the Figma plugin |

**The first decision**, which still holds: **don't let an agent write components**. Use a deterministic compiler, and keep AI only for judgement.

| Option | Cost | Accuracy | Repeatable | Verdict |
| --- | --- | --- | --- | --- |
| Agent only (agent reads Figma MCP, writes code) | High, on every run and every change | Unprovable; differs between runs | No | Rejected (the skill-file prototypes) |
| Scripts only | ~$0 | High for what Figma states; can't invent names or usage | Yes | Not enough alone |
| **Hybrid**: compiler + AI proposals accepted by a person + automatic checks | ~$0 per run, plus one-off AI per component | Measurable and gated | Yes | **Chosen** |

**Principles set on day 1** ([PLAN.md](../PLAN.md) §2):

1. Deterministic core; AI only for judgement.
2. Figma is the source for looks; WAI-ARIA patterns are the source for behaviour.
3. Check before trusting: every story is a test, and the output is compared with Figma.
4. Show the full code API.
5. Changes reach code only as pull requests.
6. Secrets never enter the repo.

---

## 3. Timeline

```mermaid
timeline
    title ds-sync, 12 Nov to 7 Dec 2026
    12 Nov : POC engine + Storybook
           : Phase A auto-discovery
           : Phase B CLI, init, skill, CI, Figma plugin
           : Phase C Web Components
    13 Nov : Phase D behaviour (switch, radio, input, dialog)
           : Tests in every Figma mode
           : Visual check vs Figma
           : Phase E change summary, CI loop
           : Blade as second system
           : Fidelity audit, Hybrid AI phase 1
    14-18 Nov : Slots, behaviour from structure
              : Scorecards, audit
              : Combobox, menu, listbox
              : Consistent names, one prop per slot
              : Reference mode rejected
    23-25 Nov : Foundations, fonts, docs lint, 0.2.0
              : Plugin export, Carbon as third system
              : Docs engine, code mode, enhance mode, 0.3.0
    3-4 Dec : npm scoped publish, 0.4.0
            : Code mode on all of Carbon
            : Agent-ready output, quality gates, demo
    5-7 Dec : Fidelity 81.2 to 95.5 percent
            : Agent test, triage, lessons
            : ds-sync studio
```

| Date | Phase | What landed | Key commit or PR |
| --- | --- | --- | --- |
| 12 Nov | POC | Figma REST → IR → specs → React Storybook for 21 sets; drift report against code | `2767e92` |
| 12 Nov | **A**: any Figma file | Auto-discovery of component sets, frame classification, generic template | `b4c27c6` |
| 12 Nov | **B**: anyone can run it | `ds-sync init`, installable CLI, Claude Skill, GitHub workflow, Figma plugin | `e1ef65d` |
| 12 Nov | Sync proven | A one-variant colour edit in Figma became a pull request with a 5-line CSS override | PR #1 |
| 12 Nov | **C**: any stack | Lit Web Components target and platform-neutral tokens | `7652854` |
| 12–13 Nov | **D**: behaviour | Switch, radio (control/field/group), input, dialog; tests in every Figma mode; `knownIssues` | `7bbb4f2`…`4beeaf7` |
| 13 Nov | Visual check | `ds-sync visual`: every Figma variant vs Storybook, pixel by pixel. It found 11 generator bugs | `cce8067` |
| 13 Nov | **E**: keep in sync | Change summary, before/after renders, version polling, visual check in CI | `39e9f96` |
| 13 Nov | Release-ready | npm package, MIT, release workflow; Blade as an unseen second system | `f5e6a8b` |
| 13 Nov | Fidelity phase | Audit, documentation standard, quality framework | `30e231d` |
| 13 Nov | **Hybrid AI 1** | Reviewed decisions, Claude Code plugin, Blade benchmark | `1fa8207` |
| 13–14 Nov | Hybrid 2–4 | Slots, behaviour from structure, responsive axes, scorecards, `audit` | `1c77f0f`, `e7e3526` |
| 17 Nov | Behaviour | Combobox, menu button, listbox, menu (from structure) | `8818e86` |
| 18 Nov | API quality | Consistent prop names; one prop per slot | `ea48d4a`, `07661eb` |
| 23 Nov | Foundations | Foundations pages, the team's own font files, docs lint; **0.2.0** | `3489ff2` (PR #3) |
| 23 Nov | **Plugin export** | Read Figma without the API; Carbon v11 untuned as a third system | `c742ffc` |
| 24–25 Nov | **Docs engine** | Doc specs, coverage, code mode, decision roles, usage guidance, enhance mode; **0.3.0** | `ead4456`…`5d6eb06` (PRs #5, #6) |
| 3 Dec | Publish | npm `@shivanshu.mathur/ds-sync`; code mode on all of Carbon; **0.4.0** | PRs #8, #9, #10 |
| 4 Dec | **Agent-ready + proof** | Storybook MCP, `AGENTS.md`, `contract.json`; quality report; one-command demo | PR #11 |
| 5–7 Dec | **Fidelity** | Looks right 81.2% → 92% → 93.7% → 95.5% | PRs #13, #14, #15 |
| 7 Dec | AI loop | Agent build test, sync triage, learning from reviews | PRs #16, #17, #18 |
| 7 Dec | **Studio** | `ds-sync studio`: the whole tool in a local web app; first run as a new customer | PR #19 |

---

## 4. Where the plan changed, and why

| # | When | Plan before | Plan after | Trigger / reason |
| --- | --- | --- | --- | --- |
| 1 | 12 Nov | Agent writes stories from per-component skill prompts | Deterministic compiler; AI only for judgement | Cost per run, results that change between runs, and no way to prove accuracy |
| 2 | 12 Nov | Component pages and node ids listed by hand | Auto-discovery (Phase A) | Has to work on any file |
| 3 | 12 Nov | React only | **Layers**: Web Components for every framework, React kept (Phase C) | One adapter per framework doesn't scale; Lit gives byte-identical CSS |
| 4 | 13 Nov | Tests in light mode only | Every story in **every Figma mode**; contrast issues accepted per mode with a reason | Dark mode and brand B hid 45 contrast failures |
| 5 | 13 Nov | Discovery read the file at depth 2 | Breadth-first deep scan, re-read where Figma truncates | Blade keeps sets 6 levels down: 11 found → 108 |
| 6 | 13 Nov | Target: "look exactly like blade.razorpay.com" | Target: **100% of what Figma specifies**; API and docs proposed by AI and accepted | Only 34% of Blade's props exist in Figma at all; the live site isn't built from Figma |
| 7 | 13 Nov | AI generates code | **AI writes decisions (data)**, never code; a person accepts | Reviewable, repeatable, cheap to re-apply |
| 8 | 18 Nov | Reference mode: probe the live site/repo as input | **Rejected**: Figma-only input | The Figma copy, Blade's code and the live site are three different designs |
| 9 | 23 Nov | REST API is the main input | **Plugin export** (`figma-export.zip`) preferred | Works on every plan, needs no token, no rate limits; Carbon's file is too big for the API |
| 10 | 23 Nov | Tests per mode for all 21 collections (46 runs) | Per-mode runs only for collections that hold colours | Carbon: 46 runs × 875 stories |
| 11 | 24 Nov | Figma-only (decision of 18 Nov) | **Both modes**: generate from Figma, or document the team's own code (code mode) | Teams with code want their components in Storybook; code wins for API, Figma for visuals |
| 12 | 24 Nov | Docs = Figma text verbatim | **Documentation engine**: doc spec, coverage gate, cited usage guidance | Carbon Button audit: Figma-shaped docs aren't developer docs |
| 13 | 25 Nov | ds-sync owns the whole Storybook | Plus **enhance mode**: add to an existing Storybook, never overwrite | Teams that already have a Storybook |
| 14 | 3 Dec | Unscoped `ds-sync` on npm | `@shivanshu.mathur/ds-sync` | Name taken; personal scope |
| 15 | 4 Dec | [FUTURE-READY.md](FUTURE-READY.md): "agent platform for any design system" | [END-TO-END.md](END-TO-END.md): focus on **low cost + proven accuracy**, demo first | The strategy drifted from the goal; accuracy wasn't proven yet |
| 16 | 4 Dec | Looks right = % pixel match | **Matched or explained**: each difference has a classified cause | Anti-aliasing can never reach 100%; an averaged score hides real bugs |
| 17 | 7 Dec | Agent-ready was a claim | **Agent test** makes it a number (on demand, capped) | Prove the MCP/AGENTS.md output helps |
| 18 | 7 Dec | Every Figma update needs a person | **Triage**: teams may let trusted kinds merge alone; default is still a person | Less review for safe changes, with nothing breaking |
| 19 | 7 Dec | CLI only | **Studio**: local web app that runs the same CLI | To sell it, teams must use it without a terminal |
| 20 | 7 Dec | Run the real agent test now | **Software first**; real run later | Your decision: build the product before spending |

---

## 5. Approaches taken, and why

| Problem | Approach | Rejected alternative | Why |
| --- | --- | --- | --- |
| Figma JSON is huge and unstable | **IR** (`ir/types.ts`): one normalised model; nothing after it reads Figma JSON | Templates read Figma directly | One boundary; two inputs (REST, export) feed the same model |
| Hundreds of variants → CSS bloat | **Style compiler**: for each CSS property, the smallest set of axes it depends on; `:where()` selectors | One rule per variant | Padding that varies by Size becomes 3 rules, not 300 |
| React and Lit drift | **One model, two renderers**; CSS computed once | Separate generators | Identical looks by construction |
| Behaviour can't come from Figma | **Archetypes** (WAI-ARIA) + **behaviour packs** found by structure (bound properties, layer shape) | Matching by component name | Works across systems with different names |
| Proving it works | **Every story is a test**: render + play + axe, in every Figma mode | Snapshot tests | Catches behaviour and contrast, per theme |
| Proving it looks right | **Visual check**: Figma's own PNG vs a Storybook screenshot, pixelmatch, **cause classified** | Eyeballing | Turned fidelity into a number, and found real bugs |
| Accuracy as one claim | **Four gates**: Complete, Works, Looks right, Sourced; no averaged score | One % score | An average hides failures |
| Design issues found by tests | `knownIssues` per component and mode, **with a reason** | Turning axe off | Everything else stays strict; issues stay visible |
| Sync with Figma | **Polling** (one version call), cache of "no-op" versions | Figma webhooks | Webhooks need a hosted receiver |
| Review load | **One PR per update**, labelled by kind, change summary + before/after renders | One PR per kind | Labels triage just as well with less overhead |
| AI accuracy and cost | AI writes **decisions** with evidence and confidence; schema-checked; a person accepts | AI writes code | Cheap to re-apply; reviewable; deterministic generator |
| Measuring AI | **Blade as an answer key**: AI sees only Figma; scored against Blade's real code | Trusting the model | Turns "how good is the AI" into a number |
| Variables need Enterprise | **Figma plugin export** (variables, styles, renders, all in one zip) | Manual JSON | Any plan, no token, no rate limit |
| Teams with real code | **Code mode**: their components; Figma ↔ code map (name matching + `map-code` skill) | Always generate | Code wins for API and behaviour, Figma for visuals |
| Teams with a Storybook | **Enhance mode**: `.figma.stories` added next to theirs | Replace | Never overwrite hand-written work |
| Docs quality | **Doc spec** per component + reference specs per archetype + coverage gate + cited usage | Free prose | Each sentence cites its source |
| Agents using the DS | **Storybook MCP + `AGENTS.md` + `contract.json`**, then the **agent test** | Our own MCP server first | Use the platform; make the content correct |
| AI repeating mistakes | **Lessons** from reviewers' edits, stored in the decisions file | Fine-tuning | Free, readable, editable data |
| Auto-merge safety | **Triage**: API diff from `contract.json`, checks, quality, pending proposals | Merge any green PR | Breaking changes always need a person |
| Selling to non-engineers | **Studio**: `node:http` + SSE + one HTML file; each button runs the CLI | Hosted SaaS; Electron | Zero new dependencies; files and keys stay on the machine; same results as the terminal |

---

## 6. HLD: high-level design

### 6.1 System context

```mermaid
flowchart TB
    subgraph People
        DS["Design-system team<br/>engineers + designers"]
        AG["AI coding agents<br/>Claude, Cursor, Copilot"]
    end
    subgraph Sources
        FIG["Figma file<br/>components · variables · docs frames"]
        EXP["figma-export.zip<br/>from the ds-sync Figma plugin"]
        CODE["Team's component code<br/>optional: code mode"]
        OLD["Existing Storybook<br/>optional: enhance mode"]
    end
    subgraph DSSYNC["ds-sync"]
        ENG["Engine<br/>TypeScript CLI"]
    end
    subgraph External
        GH["GitHub<br/>Actions · PRs"]
        CL["Claude<br/>claude -p or API key"]
        NPM["npm registry"]
    end
    FIG -->|"REST API, token"| ENG
    EXP -->|"no token"| ENG
    CODE --> ENG
    OLD --> ENG
    DS -->|"studio · CLI · Claude Code"| ENG
    ENG -->|"judgement calls, capped"| CL
    ENG --> SB["Storybooks<br/>React · Web Components"]
    SB -->|"MCP · AGENTS.md · contract.json"| AG
    ENG -->|"PR with evidence"| GH
    NPM -->|"npx @shivanshu.mathur/ds-sync"| DS
```

### 6.2 Containers (entry points around one engine)

```mermaid
flowchart LR
    subgraph Surfaces
        ST["Studio<br/>browser page + local server"]
        CLI["CLI<br/>ds-sync &lt;command&gt;"]
        CCP["Claude Code plugin<br/>6 skills · 1 agent · 1 hook"]
        WF["GitHub workflow<br/>ds-sync.yml"]
        FP["Figma plugin<br/>export zip"]
    end
    ST -->|"child processes"| CLI
    CCP -->|"runs"| CLI
    WF -->|"runs"| CLI
    FP -->|"file"| CLI
    CLI --> CORE["Engine core<br/>read · IR · generate · verify · sync · AI"]
    CORE --> OUT["Generated projects<br/>+ .ds-sync/ reports"]
```

| Surface | User | Role | Where |
| --- | --- | --- | --- |
| **Studio** | Anyone, no terminal | Upload export, keys, Build & verify with live progress, results, AI review, agent test | `engine/src/studio`, `engine/studio/index.html` |
| **CLI** | Engineers, CI | All the work | `engine/src/cli.ts` |
| **Claude Code plugin** | Claude on a person's behalf | Runs the CLI; answers review files; asks only what a person must decide | `engine/claude-plugin` |
| **GitHub workflow** | The repo, every weekday | Poll → generate → test → visual → quality → triage → PR | `engine/templates/github-workflow.yml`, `.github/workflows/ds-sync.yml` |
| **Figma plugin** | Designers, any plan | Export variables, styles, components, renders | `plugin/` (shipped in the npm package as `figma-plugin/`) |

### 6.3 Layers of the engine

```mermaid
flowchart TB
    subgraph L1["1. Read"]
        R1["figma/client.ts<br/>REST + cache + retries"]
        R2["figma/export.ts<br/>ExportReader (zip)"]
        R3["code/analyze.ts<br/>team code (TS types)"]
        R4["enhance/existing.ts<br/>existing CSF/MDX"]
    end
    subgraph L2["2. Model"]
        M1["discover/"]
        M2["ir/ build + extract"]
        M3["spec/ · docspec/"]
        M4["decisions/ (accepted data)"]
    end
    subgraph L3["3. Generate"]
        G1["generate/tokens · styles"]
        G2["generate/templates (React)"]
        G3["generate/wc (Lit)"]
        G4["generate/code (code mode)"]
        G5["generate/docs · foundations · agents"]
    end
    subgraph L4["4. Verify"]
        V1["story tests (Vitest + axe), per mode"]
        V2["visual/ (pixelmatch)"]
        V3["docs/lint · docspec/check"]
        V4["quality/ · audit/ · scorecard"]
        V5["agenttest/"]
    end
    subgraph L5["5. Sync"]
        S1["changes/ (diff versions)"]
        S2["changes/triage"]
    end
    subgraph L6["6. AI (optional)"]
        A1["review/ evidence"]
        A2["ai/interpret · usage · codemap"]
        A3["eval/ (Blade answer key)"]
    end
    L1 --> L2 --> L3 --> L4
    L2 --> L5
    L2 --> L6
    L6 -->|"proposals"| M4
```

### 6.4 Deployment modes

| Mode | Runs on | Figma input | AI | Output goes to |
| --- | --- | --- | --- | --- |
| Studio (local) | The user's machine, 127.0.0.1 | Upload of the plugin export (or link + token) | User's Claude Code login or API key in `.env` | Project folder |
| CLI (local) | Developer machine | Export or REST | Same | Project folder |
| CI | The customer's GitHub runners | REST (`FIGMA_TOKEN` secret) or committed export | Optional `ANTHROPIC_API_KEY` secret | Pull request |
| Claude Code | Interactive session | Either | The session itself ($0 extra) | Decisions file |

No server of ours exists: tokens, exports and source code stay with the customer (decision 8, 24 Nov).

---

## 7. LLD: low-level design

### 7.1 Engine modules

| Module | Files | Responsibility | Main outputs |
| --- | --- | --- | --- |
| `cli.ts` | 1 | Command parsing, context, `figmaClient()` choosing export vs REST | — |
| `config.ts`, `init.ts` | 2 | Config schema/loading; `init` and `buildConfig()` (shared with the studio); `ensureIgnored` | `ds-sync.config.json` |
| `figma/` | client, export, types | REST client (cache by URL, 429 Retry-After, 5xx backoff 2/6/18 s); `ExportReader` for `ds-sync/figma-export@1` | Cached responses |
| `discover/` | discover | Find all sets (top-level, by id, deep breadth-first scan); classify frames; choose a template | `discovery.md/json` |
| `ir/` | build, extract, types | Figma → IR: variants, parts, styles, bound variables, docs frames, hashes | `figma-ir.*.json` |
| `spec/`, `docspec/` | build, check, types | Component specs; doc specs; coverage | `DOCS-COVERAGE.md`, `docspec/` |
| `generate/` | index, project, tokens, styles, icons, fonts, foundations, docs, agents, promote, scorecard, `templates/`, `wc/`, `code/` | The compiler: tokens, CSS, components, stories, MDX, project scaffold, agent files | Storybook projects |
| `decisions/` | decisions | Validate/accept/reject; apply accepted (or previewed) entries; lessons | `ds-sync.decisions.json` |
| `review/` | review | One evidence file per component (+ relevant lessons) | `.ds-sync/review/*` |
| `ai/` | interpret, usage, codemap | Headless `claude -p` with the plugin; budget per call; usage tracking | Proposals |
| `eval/` | eval | Compare the generated API with a reference library | Name/capability match |
| `code/` | analyze, api, map | Read the team's code API; map Figma props to code props | Code map |
| `enhance/` | enhance, existing | Read an existing Storybook; add `.figma.stories` | Added stories |
| `visual/` | visual | Figma PNG vs Storybook screenshot; cause classification | `visual/report.html`, `summary.json` |
| `quality/` | quality | Four gates from results on disk | `quality.json`, `QUALITY.md`, Storybook page |
| `audit/` | audit | Per-component scorecards | `audit.md` |
| `docs/` | lint | Docs pages against the standard | `docs-lint.md` |
| `changes/` | changes, triage | Diff two Figma versions; labels; triage verdict | `changes.md/json`, `triage.md/json` |
| `diff/`, `report/` | diff, html | Older drift report (spec vs code) | `report.html` |
| `agenttest/` | agenttest | Agent rebuilds Figma example screens; 4 scores; baseline | `agent-test/report.md` |
| `studio/` | server, jobs | Local HTTP server, auth, SSE, job runner, Storybook process | The studio |
| `util/` | core, reserved | Logging, `.env` load/`setEnvValue`, reserved words | — |

### 7.2 Module dependencies

```mermaid
flowchart LR
    cli --> init & figma & discover & ir & generate & visual & quality & changes & review & ai & decisions & agenttest & studio
    studio -->|"spawns"| cli
    discover --> figma
    ir --> figma
    ir --> discover
    generate --> ir
    generate --> decisions
    generate --> spec
    generate --> docspec
    generate --> code
    changes --> ir
    changes --> generate
    review --> ir
    ai --> review
    ai --> decisions
    quality --> visual
    quality --> docspec
    quality --> decisions
    agenttest --> visual
    enhance --> generate
```

### 7.3 The IR (the boundary between Figma and the generators)

```mermaid
classDiagram
    class FigmaIR {
      fileKey
      fileName
      version
      variables
      components
    }
    class IRComponentSet {
      nodeId
      name
      page
      description
      properties
      variants
      docFrames
      hash
    }
    class IRProperty {
      name
      type
      default
      options
    }
    class IRVariant {
      nodeId
      name
      values
      style
      parts
    }
    class IRPart {
      path
      parent
      type
      text
      instanceOf
      refs
      hidden
      instanceProps
    }
    class IRStyle {
      fills
      strokes
      cornerRadius
      padding
      gap
      layout
      sizing
      minMax
      textStyle
      shadows
      paintBox
    }
    FigmaIR "1" --> "*" IRComponentSet
    IRComponentSet "1" --> "*" IRProperty
    IRComponentSet "1" --> "*" IRVariant
    IRVariant "1" --> "*" IRPart
    IRVariant --> IRStyle
    IRPart --> IRStyle
```

Rules that matter: values keep their **bound variable id** (→ token, not hex); True/False axes → booleans; repeated layers get distinct paths (`field`, `field#2`); icons are found by shape, not only by name; every set has a content `hash` (unchanged sets are skipped).

### 7.4 Data files and their relations

```mermaid
erDiagram
    CONFIG ||--o{ TARGET : "generate.targets"
    CONFIG ||--o{ KNOWN_ISSUE : "overrides.knownIssues"
    CONFIG ||--|| FIGMA_SOURCE : "figma.fileKey / figma.export"
    DECISIONS ||--o{ DECISION : "per component set"
    DECISIONS ||--o{ LESSON : "from reviews"
    DECISION ||--o{ PROP_DECISION : "names, descriptions, roles, code map"
    TARGET ||--|| STORYBOOK : "outDir"
    STORYBOOK ||--|| CONTRACT : "contract.json"
    STORYBOOK ||--|| QUALITY : "quality.json"
    STORYBOOK ||--|| TOKEN_MAP : "token-map.json"
    STORYBOOK ||--|| VISUAL_MANIFEST : "visual-manifest.json"
    QUALITY }o--|| VISUAL_SUMMARY : "reads"
    QUALITY }o--|| TEST_RESULTS : "reads"
    TRIAGE }o--|| CHANGES : "reads"
    TRIAGE }o--|| CONTRACT : "before vs after"
```

| File | Owner | Purpose |
| --- | --- | --- |
| `ds-sync.config.json` | Team (git) | Figma source, targets, mode attributes, overrides, `knownIssues`, `sync.*` |
| `ds-sync.decisions.json` | Team (git) | Proposed / accepted / rejected entries with evidence, the AI's original (`ai`) and lessons |
| `ds-sync.docs-baseline.json` | Team (git) | Reviewed documentation gaps for the docs gate |
| `figma-export.zip` | Designer | `manifest.json` (format, fileKey, fileName, exportedAt, `renders.png.ids`), nodes, variables, SVG/PNG renders |
| `.env` | Local only, mode 0600 | `FIGMA_TOKEN`, `ANTHROPIC_API_KEY` |
| `<storybook>/contract.json` | Generated | Per-component API: props, values, defaults, Figma source, status |
| `<storybook>/AGENTS.md` | Generated | How agents should use the design system |
| `<storybook>/quality.json`, `QUALITY.md` | Generated | Four gates |
| `.ds-sync/` | Local working dir | Cache, IR history, discovery, visual report, changes, review files, agent-test reports |

### 7.5 Decision lifecycle

```mermaid
stateDiagram-v2
    [*] --> proposed: interpret / usage / map (AI)
    proposed --> accepted: decisions accept (person)
    proposed --> rejected: decisions reject (person)
    proposed --> proposed: person edits, AI original kept
    accepted --> stale: Figma set changed (hash)
    stale --> proposed: re-interpret
    accepted --> [*]: applied by generate
    rejected --> [*]: becomes a lesson
    note right of accepted
        Edits vs the AI original
        are recorded as lessons
    end note
```

### 7.6 Studio internals

| Piece | Design |
| --- | --- |
| Server | `node:http`, **127.0.0.1 only**, port 4600 by default (next free port) |
| Auth | Random session token in the opened URL (`#t=`); `X-DS-Sync-Token` header for `/api`; `?t=` for SSE; HttpOnly SameSite=Strict cookie `ds_sync_studio` for `/files` |
| Anti-rebinding | Host must be `127.0.0.1`/`localhost`; a foreign Origin is refused |
| Endpoints | `GET /` · `GET /files/*` (`.ds-sync/` only) · `GET /api/events` (SSE) · `GET /api/state` · `POST /api/export` (zip ≤ 1 GB, validated by `ExportReader`) · `/api/keys` · `/api/setup` · `/api/proposal` · `/api/run` · `/api/stop` · `/api/storybook/stop` |
| Jobs | build, generate, tests, visual, quality, storybook, changes, review, interpret, decisions, agent-test-plan, agent-test |
| Runner | One job at a time (`Busy` → 409); each step is a child process in its own process group (`killTree` on Stop); events `log`, `step`, `job`, `state`; replay buffer of 4,000 events |
| Storybook | Long-lived child; `--exact-port`; ready when `index.json` answers; free port checked on 127.0.0.1, ::1 and the wildcard |
| Same results as the terminal | Each button runs `process.execPath` + this CLI, so the studio and the terminal always agree |
| UI | One HTML file, vanilla JS/CSS, light/dark, safe Markdown renderer (escape first) |
| Speed | Export details cached by size + mtime: `/api/state` 580 ms → 7–45 ms on Carbon |

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> running: POST /api/run
    running --> running: step done, next step
    running --> done: last step exit 0
    running --> failed: step exit not 0
    running --> stopped: POST /api/stop (killTree)
    done --> idle
    failed --> idle
    stopped --> idle
    running --> running: second run → 409 Busy
```

---

## 8. Flows

### 8.1 Generate pipeline

```mermaid
flowchart TD
    A["Read config<br/>+ .env"] --> S{"figma.export<br/>present?"}
    S -->|yes| EX["ExportReader<br/>figma-export.zip"]
    S -->|no| API["FigmaClient<br/>REST + cache"]
    EX --> B["Discover<br/>sets · frames · template choice"]
    API --> B
    B --> D["Extract IR<br/>variants · parts · styles · variables · docs"]
    D --> DEC["Apply accepted decisions<br/>names · descriptions · roles · code map"]
    D --> TK["Tokens<br/>CSS · DTCG · TS · token-map"]
    DEC --> TPL["Templates<br/>style model → compiled CSS<br/>props · stories · docs"]
    TK --> TPL
    TPL --> T{"Each target"}
    T -->|react| R["React: .tsx · .module.css · .stories.tsx · .mdx"]
    T -->|web-components| W["Lit: ds-*.ts · .css · .stories.ts · .mdx"]
    T -->|react-code| C["Code mode: stories for the team's components"]
    R --> O["Write project<br/>+ GENERATION-REPORT · contract.json · AGENTS.md · visual-manifest"]
    W --> O
    C --> O
    O --> X{"Built from an older<br/>Figma version?"}
    X -->|yes| CH["changes.md + before/after renders"]
```

### 8.2 Discovery and template choice

```mermaid
flowchart TD
    S["Component set"] --> F{"Family with<br/>Control / Field / Group?"}
    F -->|"checkbox"| CB["checkbox template"]
    F -->|"radio + selected axis"| RD["radio · radio-field · radio-group"]
    F -->|no| N{"Structure and properties"}
    N -->|"button: Variant + State"| AC["action"]
    N -->|"accordion item"| AD["accordion / disclosure"]
    N -->|"on/off axis"| SW["switch pack"]
    N -->|"dialog/modal"| DG["dialog pack"]
    N -->|"Placeholder text prop"| IN["input pack"]
    N -->|"trigger + list"| CO["combobox · menu · listbox"]
    N -->|"else"| GE["generic: visuals,<br/>behaviour 'not specified'"]
    O["config overrides"] -.-> F
    O -.-> N
```

### 8.3 Style compiler

```mermaid
flowchart LR
    V["Variants × roles × CSS properties"] --> T["Value table"]
    T --> MIN["Smallest set of axes<br/>each value depends on<br/>+ few per-variant overrides"]
    ST["State axes<br/>Hover · Focus · Pressed · Disabled · Checked"] --> SEL[":hover · :focus-visible ·<br/>data-force-state · :has(:checked)"]
    TKR["Token resolver<br/>by variable id, then value"] --> RULES
    MIN --> RULES[":where(...) rules"]
    SEL --> RULES
```

### 8.4 Verify: tests, visual check, quality gates

```mermaid
sequenceDiagram
    participant U as User / CI / Studio
    participant V as Vitest + Playwright
    participant SB as Storybook
    participant VC as ds-sync visual
    participant F as Figma renders
    participant Q as ds-sync quality
    U->>V: story tests, one project per Figma mode
    V->>SB: render each story, run play, axe
    V-->>U: test-results.json
    U->>SB: start (exact port, wait for index.json)
    U->>VC: visual --url
    VC->>F: PNG per variant (export or API, 2x)
    VC->>SB: screenshot the Figma Variants story
    VC->>VC: pixelmatch, size, cause
    VC-->>U: report.html + summary.json
    U->>Q: quality --dir --tests
    Q-->>U: quality.json + QUALITY.md + Storybook page
```

| Gate | Passes when | Source |
| --- | --- | --- |
| **Complete** | Every component, property, value, designed variant and docs frame is in Storybook, or a reviewed decision says why not | IR vs generated output, docs gate |
| **Works** | Every story renders, plays and passes axe in every Figma mode, apart from reviewed known issues | `test-results.json` |
| **Looks right** | Every variant ≤ 2% pixels and ±1 px size, **or** its difference has a classified, accepted cause | `visual/summary.json` |
| **Sourced** | Every name, description and usage sentence comes from Figma, code or an accepted decision | decisions + docs |

Visual causes: `anti-aliasing` · `offset` · `size` · `colour` · `other`. Only renderer differences (`anti-aliasing`, a pixel of `offset`) count as explained.

### 8.5 Sync loop: Figma change → pull request (with triage)

```mermaid
flowchart TD
    T["Weekday cron / manual"] --> ST["ds-sync status<br/>1 API call"]
    ST -->|same version| S1["Stop"]
    ST -->|newer| CA{"Version already<br/>seen? (cache)"}
    CA -->|yes| S2["Stop"]
    CA -->|no| GEN["generate + changes.md + renders"]
    GEN --> DIFF{"Anything but<br/>version lines?"}
    DIFF -->|no| REM["Remember version"] --> S3["Stop, no PR"]
    DIFF -->|yes| AI{"sync.interpret +<br/>API key?"}
    AI -->|yes| INT["interpret new sets<br/>capped, as proposals"]
    AI -->|no| TEST
    INT --> TEST["npm ci · typecheck · story tests per mode"]
    TEST --> VIS["build Storybook · visual"]
    VIS --> QL["quality"]
    QL --> TR["triage<br/>contract before vs after"]
    TR --> PR["Open/update PR<br/>labels · summary · verdict"]
    PR --> V{"Verdict"}
    V -->|"Merged on its own<br/>(trusted kind, nothing breaks,<br/>checks pass, quality not down,<br/>no proposal waiting)"| AM["Auto-merge<br/>(opt-in)"]
    V -->|"Needs a person"| REV["Review"]
    V -->|"Breaking change"| REV
```

### 8.6 Hybrid AI loop (with lessons)

```mermaid
flowchart LR
    G["generate"] --> RV["review<br/>evidence per component<br/>+ relevant lessons"]
    RV --> IP["interpret<br/>claude -p + plugin<br/>budget per call"]
    IP --> HK["hook: validate-decisions<br/>schema + Figma check"]
    HK --> P["proposed entries"]
    P --> PER{"Person"}
    PER -->|accept| A["accepted"]
    PER -->|edit then accept| A
    PER -->|reject| R["rejected"]
    A --> G
    PER -. "difference vs AI original" .-> L["lessons"]
    R -.-> L
    L --> RV
    A --> EV["eval vs Blade's code<br/>(answer key)"]
```

| AI step | Command / skill | Output | Gate |
| --- | --- | --- | --- |
| Names + descriptions | `interpret` / `interpret-component` | decisions | Person accepts |
| Usage guidance | `usage` / `write-usage` | Usage section, every sentence cited | Cited-source check + person |
| Code map gaps | `map` / `map-code` | `code` block per set | Checked against the code's API + person |
| Fidelity causes | `diagnose-fidelity` | Cause notes | Person |
| Review help | `review-decisions` | Summary for the reviewer | — |
| Agent test | `agent-test` | Scores per screen | Information only, never a gate |

### 8.7 Code mode and enhance mode

```mermaid
flowchart LR
    subgraph Code["Code mode (react-code)"]
        CA["code/analyze<br/>team's TS types"] --> CM["code/map<br/>Figma prop ↔ code prop<br/>(name matching)"]
        CM --> GAP{"Unmatched?"}
        GAP -->|yes| MC["map-code skill<br/>proposals"]
        GAP -->|no| CS["Stories of the team's components<br/>with Figma values"]
        MC --> CS
    end
    subgraph Enh["Enhance mode"]
        EX["enhance/existing<br/>their CSF + MDX"] --> PV["Preview .figma.stories"]
        PV --> AP["enhance apply<br/>add next to theirs, never overwrite"]
    end
```

Rule (decision 2, 24 Nov): **code wins** for API and behaviour, **Figma wins** for visuals and tokens, and every conflict is listed.

### 8.8 Agent build test

```mermaid
sequenceDiagram
    participant U as User
    participant AT as ds-sync agent-test
    participant C as Claude (headless, capped)
    participant SB as Generated Storybook
    U->>AT: --dry-run
    AT-->>U: 16 screens, total cap ($0.50 each)
    U->>AT: run (accepted cap)
    loop each Figma example screen
        AT->>C: screen render + rules (write one story only, Storybook MCP only)
        C->>SB: read AGENTS.md, contract.json, MCP
        C-->>AT: story file
        AT->>AT: builds (typecheck) · on-system · looks right (compare) · accessible (axe)
    end
    opt --baseline
        AT->>C: same, without AGENTS.md, contract, MCP
    end
    AT-->>U: report.md (scores and the difference)
```

### 8.9 Studio: a new customer's first run

```mermaid
sequenceDiagram
    participant B as Browser page
    participant S as Studio server (127.0.0.1)
    participant J as JobRunner
    participant C as ds-sync CLI (child)
    participant SB as Storybook (child)
    B->>S: GET / (token in #t=)
    B->>S: GET /api/events?t= (SSE)
    B->>S: POST /api/export (zip)
    S->>S: ExportReader check → figma-export.zip, buildConfig()
    B->>S: POST /api/keys (stored in .env, 0600, never echoed)
    B->>S: POST /api/run {job: build}
    S->>J: start steps
    J->>C: generate
    J->>C: npm install (if needed)
    J->>C: vitest run (default + json reporters)
    J->>SB: storybook --exact-port, wait for index.json
    J->>C: visual --url (skipped when the export has no renders)
    J->>C: quality --dir --tests
    J-->>B: log / step / job / state events
    B->>S: GET /api/state → gate tiles, links
```

### 8.10 Figma plugin export

```mermaid
flowchart LR
    D["Designer opens the file"] --> P["ds-sync plugin<br/>Plugins → Development"]
    P --> PG["Read page by page<br/>yield to Figma · cancellable<br/>skip unreadable layers"]
    PG --> V["Variables + modes + aliases"]
    PG --> N["Component sets + nodes"]
    PG --> R["Renders: SVG icons,<br/>PNG variants (optional)"]
    V & N & R --> Z["figma-export.zip<br/>manifest ds-sync/figma-export@1"]
    Z --> E["Studio upload or<br/>figma.export in config"]
```

---

## 9. Storybooks created, Figma files and accuracy

### 9.1 Every Storybook

| # | Storybook | Figma file (key) | Read via | Target | Components | Stored |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `storybook/` | Design system AI (`I983NcgqSiY14YkpJbwjG8`) | REST + variables JSON | React | 44 | Committed |
| 2 | `storybook-web-components/` | Design system AI | same | Lit WC | 44 | Committed |
| 3 | `local-examples/blade/storybook` | Blade Design System (Community) (Copy) (`3jauvx171CHyyXCixmHoY0`) | REST (deep scan, ~25 min uncached) | React | 131 | Local only |
| 4 | `local-examples/blade/storybook-web-components` | Blade | same | Lit WC | 131 | Local only |
| 5 | `local-examples/carbon/storybook` | (v11) Carbon Design System (Community) (`82tmLJSf5qshxuZgV9pJv2`) | Plugin export (14 MB, ~258k layers) | React | 218 | Local only |
| 6 | `local-examples/carbon/storybook-web-components` | Carbon v11 | same | Lit WC | 218 | Local only |
| 7 | `local-examples/carbon/storybook-code` | Carbon v11 + `@carbon/react` | Export + code | React (code mode) | 54 | Local only; config in `examples/carbon/` |
| 8 | Studio "new customer" folder | Carbon v11 export (no renders) | Studio upload, no token | React | 218 (4,387 variants, 23 modes) | Scratch (test run) |

### 9.2 Accuracy per Storybook (latest measured)

| Storybook | Complete | Works (story tests) | Looks right (visual) | Sourced | Tokens bound → token |
| --- | --- | --- | --- | --- | --- |
| **Design System AI, React** | ✓ 43/44 components; 136/137 props; 297/297 values; 828/828 variants | ✓ **633/633** (3 modes) | **791/828 = 95.5%** matched or explained; 736/828 = 88.9% strict match | ✓ 27/27 accepted usage | 256 / 256 bound (10 raw) |
| Design System AI, WC | same model | ✓ **435/435** | Same CSS as React (byte-identical by design) | same | same |
| Blade, React | 131/131 components | 259/405 (all 146 failures: contrast in Blade's palette) | 4,001 variants: **2,246 match (56%)**, 1,448 check, 307 differ | Names + descriptions accepted; usage not drafted | 0 (variables need the plugin export; 465 bound, no token) |
| Blade, WC | 131/131 | same pattern | — | same | same |
| Carbon, React (generated) | 218/218 | **630/656** (default mode; was 547/661) | Not measured (export without PNG renders) | 36/54 described from Figma | 81 mapped, 204 bound without a token value |
| Carbon, WC (generated) | 218/218 | **628/655** | — | — | same |
| **Carbon, code mode** | 47/54 components; 348/353 props; 1,933/1,991 variants | ✓ **209/209** | Not run (needs renders) | 0/54 accepted (48 proposals waiting) | n/a (Carbon's own CSS) |
| Studio new-customer run (Carbon) | Generated 218 | Story run hangs after ~40 min (218 × 23 modes) | Skipped: no renders in export | — | — |

### 9.3 Design System AI: how accuracy grew

| Date | Change | Story tests | Visual |
| --- | --- | --- | --- |
| 12 Nov | Phase B, React | 78/79 | — |
| 13 Nov | Radio | 81/82 | — |
| 13 Nov | Tests in every mode; contrast accepted per mode | 246/246 | — |
| 13 Nov | Visual check, first run (1,340 variants, 21 comps) | — | 516 match · 162 close · 356 differ (**38.5%**) |
| 13 Nov | 11 generator bugs fixed | 306/306 (27 comps) | 910 match · 358 close · 72 differ (**67.9%**) |
| 4 Dec | Quality gates; "matched or explained" (828 variants, 44 comps) | 534/534 | **~70%** match → **81.2%** matched or explained |
| 5 Dec | Sizes and spacing as Figma resolves them (PR #13) | 633/633 | 672 → 762 (**92.0%**) |
| 7 Dec | Nested components as Figma places them (PR #14) | 633/633 | **93.7% → 95.5%** (791/828) |
| 7 Dec | InputField value text (PR #15) | 633/633 | 95.5% |

```text
Looks right, Design System AI (matched or explained, % of variants)
13 Nov  first run    ███████▋             38.5
13 Nov  11 bug fixes █████████████▌       67.9
04 Dec  gates        ████████████████▏    81.2
05 Dec  PR #13       ██████████████████▍  92.0
07 Dec  PR #14       ███████████████████  95.5
```

**What's left in the 37 open variants:** Dialog Form/Alert/Confirmation (2.2–5.9%, "other"), Viewports frames (size: Figma fixed frames vs content height), InputField focus/read-only/disabled (~3.6–4.4%), Danger button focus ring (colour: `#c81e1e` vs `#4f46e5`, a focus-token choice), DatePicker DateTime (2.4%).

### 9.4 Blade and Carbon: what each system taught the engine

| System | Found | Fixed in the engine (generic, not tuned) |
| --- | --- | --- |
| Blade | Sets 6 levels deep; True/False axes; icons not named "Icon/"; `value` clashes; focus rings as separate components; nested components ignoring parent config (109/332) | Deep discovery; booleans; icons by shape; renamed native clashes; nested instance model; slots; responsive axes |
| Blade (AI) | Name match with Blade's code 70 → 71/207 (34%); 143 descriptions; 110 designer questions; ~$6.05 for 28 components | Instance-swap names dropped; scoring by capability, not only names |
| Carbon | Tokens matched by value (5 refs, 2,392 hard-coded colours); invalid CSS names (3,845); reserved words; duplicate icons; bad mode keys | Bind by variable id (2,970 refs); sanitised names; reserved words; numbered collisions; identifier keys |
| Carbon (a11y) | 74 icon-only buttons with no name; 36 nested controls | Hidden label → `aria-label`; controls inside controls → container (74 → 0; 36 → 3) |
| Carbon (studio) | Port check passed wrongly; no renders → "100% differ"; silent tests; slow state | Per-address port check + `--exact-port`; skip visual with reason; default reporter; cached export details |

---

## 10. Cost model

| Item | Cost | When |
| --- | --- | --- |
| Read, generate, test, visual, quality, publish | **$0** (local or the customer's CI) | Every run |
| Figma | $0 with the plugin export; 1 API call per CI run when nothing changed | Every run |
| `interpret` (names, descriptions) | ~$0.22 per component (Blade: $6.05 for 28) | Once, then only when that set's hash changes |
| `usage` (guidance) | ~$0.27 per component (measured) | Same |
| `map` (code mode gaps) | Similar; Carbon's 46 drafted in a session at no extra cost | Same |
| `agent-test` | ≤ $0.50 per screen cap (Design System AI: 16 screens ≤ $8.00) | Only on demand, after accepting the cap |
| Alternative | $0 beyond a Claude subscription (skills run in an interactive session) | Any time |

Example: Carbon, 54 real components, all AI steps headless, is about $40 once. After that, regenerating costs $0.

---

## 11. Folder structure

```text
ds to storybook/
├── README.md                      Product overview, quick start (studio first)
├── PLAN.md                        Phase plan A–F and status (history)
├── ARCHITECTURE.md                Engine architecture with flow diagrams
├── LICENSE                        MIT
├── ds-sync.config.json            Config for this repo's example (Design System AI)
├── ds-sync.decisions.json         Reviewed AI decisions for Design System AI
├── ds-sync.docs-baseline.json     Reviewed docs gaps
├── docs/
│   ├── PROJECT-JOURNEY.md         ← this document
│   ├── STRATEGY.md                Original 20-chapter strategy (before the build)
│   ├── HYBRID.md                  Blade benchmark, hybrid AI, Carbon, agent test, lessons
│   ├── REFERENCE-MODE.md          Why reference mode was rejected
│   ├── DOCS-ENGINE.md             Documentation engine; the 10 decisions of 24 Nov
│   ├── FUTURE-READY.md            Agent-ready strategy (4 Dec)
│   ├── END-TO-END.md              Correction: accuracy + cost first; demo plan
│   ├── GETTING-STARTED.md         Install and use (incl. "Without a terminal")
│   ├── RELEASING.md               npm release steps
│   ├── fidelity/                  Audit, standard, quality framework, roadmap, doc skill
│   └── pilots/carbon-button.md    Docs-engine pilot
├── engine/                        The npm package @shivanshu.mathur/ds-sync
│   ├── src/
│   │   ├── cli.ts · config.ts · init.ts · pipeline.ts · version.ts
│   │   ├── figma/       REST client, ExportReader, types
│   │   ├── discover/    set discovery, frame classification
│   │   ├── ir/          Figma → IR
│   │   ├── spec/ docspec/   component and doc specs, coverage
│   │   ├── generate/    tokens, styles, templates/ (React), wc/ (Lit), code/, docs, agents, fonts, icons
│   │   ├── decisions/   decisions file: validate, accept, reject, apply, lessons
│   │   ├── review/ ai/ eval/   evidence, Claude calls, scoring vs a reference
│   │   ├── code/ enhance/      code mode, existing Storybooks
│   │   ├── visual/ quality/ audit/ docs/   verification
│   │   ├── changes/     version diff + triage
│   │   ├── agenttest/   agent build test
│   │   ├── studio/      server.ts, jobs.ts
│   │   └── util/        core (env, logging), reserved words
│   ├── studio/index.html      The studio page (one file)
│   ├── claude-plugin/         6 skills, 1 agent, 1 validation hook
│   ├── archetypes/            7 WAI-ARIA behaviour contracts (yaml)
│   ├── references/            24 reference doc specs per archetype
│   ├── standards/ schemas/    production-ready standard; JSON schemas
│   ├── templates/             github-workflow.yml installed by init --ci
│   ├── inputs/                variables JSON for Design System AI
│   ├── test/                  44 test files, 245 tests, recorded fixtures
│   ├── figma-plugin/          copy of plugin/ made by build (git-ignored)
│   └── CHANGELOG.md · README.md · package.json
├── plugin/                    Figma plugin: manifest.json, code.js, ui.html
├── storybook/                 Generated React Storybook (Design System AI)
├── storybook-web-components/  Generated Lit Storybook (Design System AI)
├── examples/carbon/           Carbon config, decisions, baseline, code packages
├── scripts/demo.sh            One-command demo
├── .github/workflows/         ds-sync.yml (sync), release.yml (npm)
├── local-examples/            git-ignored: Blade and Carbon runs
└── .ds-sync/                  git-ignored: cache, reports, visual, changes
```

Inside a generated Storybook:

```text
storybook/
├── src/components/<Name>/   Name.tsx · Name.module.css · Name.stories.tsx · Name.mdx · figma.json
├── src/tokens/              tokens.css · tokens.json (DTCG) · tokens.ts
├── .storybook/              mode toolbar, a11y = error, MCP addon
├── vitest.config.ts         one project per Figma mode
├── AGENTS.md · contract.json        for agents
├── QUALITY.md · quality.json        four gates
├── GENERATION-REPORT.md · token-map.json · visual-manifest.json · scorecard.json
└── DOCS-COVERAGE.md · docspec/
```

---

## 12. CLI reference

| Group | Commands |
| --- | --- |
| Start | `studio [folder]` · `init` |
| Read and build | `discover` · `generate` · `extract` · `spec` · `analyze` · `run` |
| Verify | `visual` · `quality` · `audit` · `docs lint` · `docs check` · `agent-test` |
| Sync | `status` · `changes` · `triage` |
| AI | `review` · `interpret` · `usage` · `map` · `decisions validate/accept/reject` · `eval` |
| Existing Storybook | `enhance apply` |
| Older drift report | `report` |

Common flags: `--source auto|api|export`, `--figma-version`, `--refresh`, `--decisions accepted|proposed|none`, `--budget`, `--only`, `--dry-run`.

---

## 13. Testing and verification

| Layer | What | Count / result |
| --- | --- | --- |
| Engine unit + integration | Recorded Figma fixtures, no token, no AI | **245 tests** in 44 files (64 → 91 → 245 over the project) |
| Studio | Real child processes stand in for ds-sync: auth, Host/Origin, upload, `.env`, path tricks, SSE, Busy/Stop, agent-test confirmation, port taken on one address | 14 tests |
| Release | `npm pack` contents, studio and plugin shipped | `release.test.ts` |
| Generated story tests | Render + play + axe, every Figma mode | 633 (React) + 435 (WC) on Design System AI |
| Visual | Figma renders vs Storybook | 828 variants on Design System AI; 4,001 on Blade |
| Docs | Lint against the standard; gate against the baseline | 0 lint errors on Carbon's 218 pages |
| Typecheck | Generated projects and engine | Clean |
| Real runs | GitHub workflow (polling, no-op, cache paths); PR #1 end to end; studio in the browser; Carbon via the built CLI | Done |

---

## 14. Security and privacy

| Risk | Control |
| --- | --- |
| Figma token, API key leaks | `.env` (mode 0600), git-ignored; never sent back to the studio page; a value with a line break is refused |
| Another website drives the studio | 127.0.0.1 only; session token; Host check (DNS rebinding); Origin check |
| Path traversal via `/files` | Only `.ds-sync/`; `..` and absolute paths → 404 |
| Runaway processes | Process groups; `killTree`; Ctrl-C stops Storybook too |
| AI spend | Budget per call; agent test needs an explicit cap acceptance; AI optional everywhere |
| AI writes bad code | AI never writes code: only schema-checked decisions, accepted by a person |
| Bad auto-merges | Off by default; only trusted kinds; never with a breaking API change, failed checks, lower quality or pending proposals |
| Customer data | No server of ours; everything runs on the customer's machine or CI |
| Public repo | `local-examples/`, `.claude/`, `engine/.env` never committed |

---

## 15. Done, left, and known limits

### 15.1 Status by area

| Area | Status |
| --- | --- |
| Figma read: REST + plugin export | ✅ Done |
| Discovery on any file (deep, nested) | ✅ Done (3 systems) |
| React + Web Components generation | ✅ Done |
| Tokens per Figma mode | ✅ Done |
| Behaviour: button, checkbox, accordion/disclosure, switch, radio, input, dialog, combobox, menu, listbox | ✅ Done |
| Story tests per mode + known issues | ✅ Done |
| Visual check + causes + quality gates | ✅ Done |
| Docs engine, usage guidance, docs gate | ✅ Done (React first) |
| Code mode, enhance mode | ✅ Done (Carbon pilot) |
| Agent-ready output | ✅ Done |
| Sync workflow, change summary, triage | ✅ Done |
| Hybrid AI + lessons + eval | ✅ Done |
| Agent test | ✅ Built; ⏳ not run for real (your call: software first) |
| Studio | ✅ Built and checked (PR #19 open) |
| npm | ✅ 0.4.0 published; ⏳ trusted publishing to fix |

### 15.2 What's left

| # | Item | Owner | Why it matters |
| --- | --- | --- | --- |
| 1 | Merge PR #19 (studio) | You | Ships the studio |
| 2 | Story tests on very large systems (Carbon: 218 × 23 modes hangs) | Engine (session card proposed) | Studio "Build & verify" must finish on big systems |
| 3 | Re-export Carbon with renders | You (Figma) | Looks right for Carbon (generated and code mode) |
| 4 | Re-export Design System AI variables via the plugin | You (Figma) | Replace the old manual JSON |
| 5 | Review Carbon's 48 proposals | You | Sourced gate for code mode |
| 6 | Real agent test run (≤ $8) | You approve spend | Turn "agent-ready" into a number |
| 7 | Close the last 37 Design System AI variants | Engine + design | Looks right gate → pass |
| 8 | Fix npm trusted publishing | You (npm login, 2FA) | Releases from CI |
| 9 | Rehearse the demo | You | Selling |
| 10 | Validation states as booleans; "drop" decision for non-API props | Engine | Carbon API match |
| 11 | Web Components catch-up on doc-engine features | Engine | Decision 7 |
| 12 | Hosted mode, multiple systems, roles, audit log (Phase F) | Later | Enterprise |

### 15.3 Known limits

- Behaviour exists only for the archetypes above; other interactive components are visuals, and the report says so.
- Remaining visual differences are rasteriser differences (anti-aliasing), fixed-size Figma frames, and a few real gaps; all are listed, none hidden.
- Deep REST discovery is slow on huge files (Blade ~25 min uncached); the plugin export avoids it.
- Three-way merge with hand-edited generated code isn't built (generated folders are owned by ds-sync).
- Vue/Angular/Svelte run the Web Components; running them in real apps of those frameworks isn't verified yet.

---

## 16. Pull requests and releases

| PR | Branch | Title | State |
| --- | --- | --- | --- |
| #1 | ds-sync/figma-update | Figma edit → PR, proven end to end | Closed (demo) |
| #2 | ds-sync/figma-update | Figma update | Closed |
| #3 | hybrid-ai-phase-1 | Hybrid AI layer, slots and behaviour from structure (phases 1–3) | Merged |
| #4 | ds-sync/figma-update | Update Storybook from Figma (workflow) | Merged |
| #5 | hybrid-ai-phase-1 | Docs engine, code mode, usage guidance, enhance mode | Merged |
| #6 | release-0.3.0 | Release 0.3.0 | Merged |
| #7 | ds-sync/figma-update | Update Storybook from Figma (workflow) | Merged |
| #8 | npm-scoped-name | Publish as `@shivanshu.mathur/ds-sync` | Merged |
| #9 | code-mode-coverage | Code mode for a whole library | Merged |
| #10 | release-0.4.0 | Release 0.4.0 | Merged |
| #11 | demo-readiness | Agent-ready Storybooks, proven accuracy, one-command demo | Merged |
| #12 | release-0.4.0-fix | Hook finds ds-sync without a build | Merged |
| #13 | fidelity-size | Sizes and spacing (81.2% → 92%) | Merged |
| #14 | fidelity-rest | Nested components (92% → 95.5%) | Merged |
| #15 | fidelity-inner-text | InputField's Value/Text | Merged |
| #16 | agent-test | Agent build test | Merged |
| #17 | sync-autonomy | Sync triage | Merged |
| #18 | learn-from-reviews | Learning from reviews | Merged |
| #19 | studio | ds-sync studio | **Open** |

| Version | Date | Highlights |
| --- | --- | --- |
| 0.2.0 | 23 Nov | Hybrid AI, behaviour from structure, foundations, fonts, docs lint |
| 0.3.0 | 25 Nov | Plugin export, Carbon, docs engine, code mode, usage, enhance |
| 0.4.0 | 3–4 Dec | Scoped npm name, code mode for a whole library, agent-ready output, quality gates |
| Unreleased | 7 Dec | Fidelity 95.5%, agent test, triage, lessons, **studio** |

---

## 17. Where to read more

| Topic | Document |
| --- | --- |
| Engine internals | [ARCHITECTURE.md](../ARCHITECTURE.md) |
| Phase-by-phase history | [PLAN.md](../PLAN.md) |
| Original strategy | [STRATEGY.md](STRATEGY.md) |
| Hybrid AI, Blade, Carbon, agent test, lessons | [HYBRID.md](HYBRID.md) |
| Why reference mode was rejected | [REFERENCE-MODE.md](REFERENCE-MODE.md) |
| Docs engine and the 10 decisions | [DOCS-ENGINE.md](DOCS-ENGINE.md) |
| Agent-ready strategy | [FUTURE-READY.md](FUTURE-READY.md) |
| Accuracy definition, cost, demo plan | [END-TO-END.md](END-TO-END.md) |
| Install and use | [GETTING-STARTED.md](GETTING-STARTED.md) |
| Fidelity audit and standard | [fidelity/](fidelity/README.md) |
