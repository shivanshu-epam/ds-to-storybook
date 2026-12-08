# How ds-sync was built

> The approach, the order and the lessons, as flows. The full story, with every commit and pull request, is [PROJECT-JOURNEY.md](../PROJECT-JOURNEY.md).

## The build loop we used every day

Every improvement went through the same loop. Nothing was tuned for one design system: a fix goes into the compiler, so it applies to every component of every system.

```mermaid
flowchart LR
  R[Run on a real system<br/>Design System AI, Blade,<br/>Carbon, Ant] --> M[Measure<br/>tests, pixels, layers]
  M --> C[Classify each difference<br/>generator bug? Figma? renderer?]
  C --> F[Fix the compiler<br/>never the output]
  F --> T[Regression test<br/>a fixture of the shape]
  T --> R
```

## The order it was built in

```mermaid
timeline
  title ds-sync, 12 Nov to 8 Dec 2026
  12 Nov : Compiler POC (Figma REST → IR → React Storybook)
         : Discovery for any file, CLI, CI, Figma plugin
         : Web Components (Lit)
  13 Nov : Behaviour (switch, radio, input, dialog)
         : Tests in every Figma mode
         : Visual check against Figma
         : Change summary and sync in CI
         : Hybrid AI: decisions, not code
  14-18 Nov : Slots, behaviour from structure
            : Combobox, menu, listbox
  23-25 Nov : Plugin export (no API limits)
            : Docs engine, code mode, enhance mode
  3-4 Dec : npm package 0.4.0
          : Agent-ready output, quality gates
  5-7 Dec : Looks right 81% → 95.5%
          : Agent test, triage, learning from reviews
          : ds-sync studio (the app)
  8 Dec : Layer-by-layer check and fix loop
        : The brain (learning fix strategies)
        : AI fixes, strokes and shadows
        : Agent lookups, Drupal, several Figma files, profile
```

## The big choices, and why

```mermaid
flowchart TD
  A[Agent writes components?] -->|cost every run, different every run,<br/>no proof| B[Compiler + AI for judgement only]
  B --> C[AI output = decisions<br/>data a person accepts]
  D[Figma REST API only?] -->|variables are Enterprise-only,<br/>large files hit rate limits| E[Figma plugin export .zip<br/>works on every plan]
  F[Score = % pixels?] -->|anti-aliasing never reaches 100%,<br/>an average hides bugs| G[Every difference fixed<br/>or explained, with a cause]
  H[Fix rules hard-coded?] -->|one strategy fails the same way<br/>on every component| I[A brain: a bandit that learns<br/>which strategy works per kind]
  J[CLI only?] -->|teams need it without a terminal| K[Local app that runs the same CLI]
  L[One framework adapter each?] -->|does not scale| M[Web Components for every framework,<br/>React kept, Drupal from the WC]
```

| Decision | Record |
| --- | --- |
| AI writes decisions and overrides only; Figma-value fixes are automatic | ADR-016 in [architecture-decision-records.md](../../production-platform/10-decisions-and-risks/architecture-decision-records.md) |
| Git is the record of approved state | ADR-003 |
| Accurate = every finding fixed or explained, per dimension | ADR-017 |
| The brain: contextual bandit plus in-context learning, no model training | ADR-018 |
| AI fixes are kept only when the next measurement confirms them | ADR-019 |
| Several Figma files merged into one project view | ADR-020 |
| Drupal through Web Components as Single-Directory Components | ADR-013 |

## How it is built (stack)

```mermaid
flowchart LR
  subgraph Input
    P[Figma plugin<br/>plain JS]
    R[Figma REST<br/>with a token]
  end
  subgraph Engine [engine/ · Node 22, TypeScript]
    IR[IR] --> G[Generators<br/>React, Lit, Drupal]
    CK[Checks<br/>Playwright, pixelmatch, axe]
    BR[Brain<br/>bandit + memory]
  end
  subgraph Output [Generated project]
    SB[Storybook 10<br/>Vite 8, Vitest 5]
  end
  subgraph App [engine/app]
    UI[React + Material 3]
    SV[node:http + node:sqlite]
  end
  P & R --> IR
  G --> SB
  SB --> CK --> BR --> G
  UI <--> SV --> Engine
```

- **No ds-sync server:** everything runs locally or in CI.
- **Few dependencies:** the engine uses Node's own HTTP and SQLite; the browser tools come from the generated project.
- **Optional AI:** Claude Code's `claude -p` with a hard budget per call and per run.

## How quality was kept

| Guard | What it does |
| --- | --- |
| Engine tests | Vitest unit and fixture tests for every generator shape, every check rule and the brain (`engine/test/`) |
| Real systems | Each feature is run on Carbon and Ant scratch copies. Results go in [13-hard-test.md](../../production-platform/13-hard-test.md) |
| Typecheck | `npx tsc --noEmit` for the engine and the app |
| No hand edits to output | A wrong output is a compiler bug, fixed in the compiler |
| Honest numbers | A number that turned out wrong is corrected in the docs, with the cause |

## Systems it was proven on

| System | What it taught the engine |
| --- | --- |
| Design System AI (our test file) | The first pipeline, modes, the visual check |
| Blade (Razorpay) | Deep nesting (sets 6 levels down), slots, the limits of "match the live site" |
| Carbon (IBM) | A file too large for the API (so: the plugin export), code mode, Drupal parity |
| Ant Design | The layer check and fix loop, the brain's learning numbers |

## Lessons

1. **Measure before claiming.** Several "fixed" results were wrong until measured (see the hard test).
2. **A fix belongs in the compiler.** Patching output does not survive the next Figma change.
3. **Explain what cannot match.** Fonts not installed, anti-aliasing, a renderer offset: named causes, not a lower score.
4. **Learning needs memory per finding.** The brain's biggest win was simply not repeating a failure: on Ant, the second run wasted 0 attempts instead of 13.
