# ds-sync as a product customers run themselves

> **Status:** 8 Dec 2026. This file records the brainstorm on making ds-sync sellable and self-service: the 11 points raised, what exists for each today, what was decided, and what comes next.
> **Built in round 1:** the validation and fix loop (`ds-sync check --fix`, the app's **Check & fix** and its Accuracy section).
> **Built in round 2 (8 Dec, later):**
> - the loop's **brain**, which learns which fix works for which kind of difference (ADR-018);
> - the **AI tier**, whose fixes are kept only when measured (ADR-019);
> - **agent-ready** lookups and accuracy per component;
> - the **profile**;
> - **several Figma files** (ADR-020);
> - **Drupal** (ADR-013);
> - **strokes and shadows** in the check;
> - generator gaps closed.
>
> Measured results: [13-hard-test.md](13-hard-test.md). How to use it: [docs/GETTING-STARTED.md](../docs/GETTING-STARTED.md).

## The goal

A design-system team buys ds-sync and turns their Figma library into a Storybook that matches Figma, **without us (or Claude, run by us) fixing what comes out**.

That changes one thing above all. Today, when the Storybook differs from Figma, a person finds the difference and fixes the generator. A product has to:
1. find the difference itself;
2. fix what it can;
3. say plainly what it could not fix, and why.

## Decisions taken (8 Dec 2026)

| Question | Decision | Record |
| --- | --- | --- |
| What to build first | The validation and fix loop | This file |
| Fixes the loop can make on its own | Applied automatically, listed for review, and any can be reverted | ADR-016 |
| What AI may change | Decisions and overrides in `ds-sync.decisions.json` only, never generated code | ADR-016 |
| AI in the loop | The deterministic loop first, AI next round | ADR-016 |
| How the loop learns | A bandit over fix strategies, per project, plus a prior shipped with the engine; sharing counts is opt-in | ADR-018 |
| AI fixes | Through the same measurement as every fix; kept only when confirmed; capped per call and per run | ADR-019 |
| Several Figma files | Each file read as one is; a project view merges them; library instances by component key | ADR-020 |
| Integrations this round | Drupal only, as Single-Directory Components over the Web Components | ADR-013 |
| When a Storybook is "accurate" | Every finding is fixed or explained, per dimension | ADR-017 |
| Angular and Vue | Generated wrappers over the Web Components core | ADR-015 |
| Hosting and sign-in | Parked: comes after the loop and the profile | ADR-002 note, Q19 |
| Profile and settings | After the loop | Q21 |

## The 11 points

### 1. Customers run it without us

- **Exists:**
  - The CLI, the local studio app and the Figma plugin take a customer from a Figma file to a tested Storybook.
  - The quality report says what is complete, what works, what looks right and what is sourced.
- **Missing until this round:** when something differed from Figma, only a person who knows the generator could find which layer and fix it.
- **Built this round:** `ds-sync check --fix`:
  - it measures every layer;
  - it fixes what Figma's own values can restate;
  - it reports the rest, each item with its cause.
- **Built in round 2:** the brain chooses among several fix strategies and learns from each result; the AI tier takes what the strategies leave, within a budget.
- **Next:** a first-run guide in the app that needs no terminal.

### 2. 100% Figma-to-Storybook accuracy, the hybrid approach

- **Meaning, as decided:** 100% means *every finding is fixed or explained*, not every pixel equal. Fonts render differently in browsers, and some Figma palettes fail contrast; those differences are explained, not hidden.
- **The hybrid:**
  1. Deterministic generation does most of the work.
  2. The deterministic loop restates Figma values the generator got wrong.
  3. A person (or AI, next round) decides what needs judgement.
  4. Every step is a line in the decisions file that can be reviewed and reverted.
- **First result (Ant Design, 95 components, one round):**

  | | Before | After |
  | --- | --- | --- |
  | Open findings | 261 | 211 |
  | Findings a style fix could restate | 53 | — |
  | Style fixes kept | — | 19 |
  | Findings fixed | — | 52 |
  | Fixes removed again (changed nothing) | — | 1 |

  The 211 still open are real generator gaps, reported in the engine report:
  - repeated instances collapsed or reordered;
  - a maximum width bound to a variable;
  - negative spacing;
  - nested sizes on copies;
  - submenu sizes.
- **Round 2:** the generator closed those gaps (repeated instances, negative spacing, nested sizes on copies), and the check now measures strokes and shadows too. On Ant, structure went from 84 open to 0 and style from 4 to 0. The full before-and-after, with Carbon, is in [13-hard-test.md](13-hard-test.md).

### 3. Agent-ready (as Astryx describes it)

- **Exists:**
  - Every generated Storybook ships `AGENTS.md` and `contract.json`, the real props and values with their Figma source.
  - Storybook's own MCP server serves the stories.
  - `ds-sync agent-test` measures whether an agent can rebuild the Figma example screens with the system.
- **Decided:** no new MCP server of our own (ADR-012).
- **Built in round 2:**
  - accuracy per component in `contract.json` and `AGENTS.md`;
  - lookups for agents: `ds-sync component <Name>`, `components`, `tokens`;
  - `ds-sync agents init`, which adds a ds-sync section to the app's own `AGENTS.md` or `CLAUDE.md`;
  - the same agent files for the Web Components, plus `custom-elements.json`;
  - an `improve-accuracy` skill in the Claude plugin.

### 4. More frameworks (React, Angular, Vue)

- **Exists:** React and Lit Web Components, from the same IR and the same CSS.
- **Decided:** the Web Components are the core. Angular and Vue get thin generated wrappers over them (ADR-015). A style fix from the loop reaches every framework at once, because the CSS is shared.
- **Next:**
  - the Angular wrapper and its Storybook;
  - then Vue.

### 5. More than one Figma file

- **Built in round 2 (ADR-020):** `figma.files` lists the files with their roles. Each is read as a single file is; a project view merges them:
  - library instances resolved by component key;
  - variables merged by precedence, with conflicts listed;
  - duplicates stop the run or keep the first;
  - a snapshot of the versions read.

  Tested end to end on three exports (foundations, components with a library Button, icons).
- **Next:**
  - a real two-file Figma test;
  - per-file change sets in the app and the plugin;
  - `ds-sync changes` across files.

### 6. Sign-in and persistence

- **Exists:**
  - The studio keeps its state in `~/.ds-sync/studio.db` (SQLite).
  - Approved state stays in git, in the project folder.
  - The plugin pairs with one project through its own token.
- **Decided:** hosting and sign-in are parked (Q19). Until then the product runs on the customer's machine, or in their CI.

### 7. Automated validation and fixing, with revalidation

- **Built this round.** `ds-sync check --fix` loops through these steps:
  1. Generate.
  2. Measure every layer of every Figma variant in the browser.
  3. Write style fixes.
  4. Regenerate.
  5. Measure again.

  It stops when:
  - nothing a fix can restate is left;
  - a round makes no progress;
  - the round limit is reached.
- **Rules that keep it honest:**
  - A fix only restates Figma's own value, on an allow-listed property, and only in the variants where Figma states that value.
  - A fix that changed nothing is removed again.
  - A fix a person reverted is never made again.
  - Every component is measured again after each round, so a fix that broke something elsewhere shows up.
- **Findings** fall into four classes: generator, design, renderer, needs-decision. Each one is open, fixed, explained or accepted (by a person, with a reason).
- **The account:**
  - `ACCURACY.md` next to the Storybook;
  - the Accuracy section in the app;
  - a "Matches Figma" quality gate;
  - `.ds-sync/check/engine-report.json`, which the customer may send us. Nothing is sent on its own.
- **Built in round 2:**
  - **The brain** (ADR-018): eight strategies, a reward from every measurement, memory per project in `.ds-sync/brain/`, a prior shipped with the engine, and candidates to build into the generator.
  - **The AI tier** (ADR-019): Claude gets the evidence and past attempts; its fixes are kept only when the next measurement confirms them; it is capped per call and per run.

### 8. Profile and settings

- **Built in round 2:** in the app's Settings:
  - a name and a role;
  - the Check & fix defaults: rounds, AI on or off, budgets per call and per run;
  - **Share learning**, off by default.

  The CLI reads the same profile, or `DS_SYNC_USER`. Review rights come with sign-in.

### 9. Integrations (Drupal and others)

- **Decided:** Drupal gets Single Directory Components wrapping the existing Web Components, plus the tokens (ADR-013).
- **Built in round 2:**
  - `ds-sync drupal` writes the theme (one `component.yml` and Twig template per element) and a showcase module;
  - `ds-sync drupal check` measures Drupal against Storybook: upgrade, axe and pixels per state.

  The real Drupal 11 run waits on PHP on the test machine. Results so far: [13-hard-test.md](13-hard-test.md).

### 10. The overall architecture

- The engine stays the only compiler (ADR-001). Everything else (CLI, studio, plugin, CI) drives it.
- The decisions file is the one place where people, the loop and AI change what is generated. Generated code is never edited by hand.
- The target architecture is in [04-architecture/target-architecture.md](04-architecture/target-architecture.md). This round added the check step between generate and quality:

```
Figma export ──► IR ──► generate ──► Storybook (React, Web Components)
                         ▲   │
                         │   └──► check manifest (what Figma says, per variant × layer)
   ds-sync.decisions.json│                │
   (names, archetypes,   │      measure in the browser ──► findings ──► style fixes (auto, revertible)
    style fixes,         │                                     │              │
    accepted findings) ◄─┴─────────────────────────────────────┴──────────────┘
                                                               └──► ACCURACY.md · app · quality gate · engine report
```

### 11. The key decisions

- ADR-015, ADR-016 and ADR-017 were added. ADR-002 notes that hosting is parked.
- Open questions Q19–Q22 cover hosting, the AI provider and who pays, the profile, and the accuracy bar.
- See [10-decisions-and-risks/](10-decisions-and-risks/).

## Not done yet

- Angular and Vue.
- Hosting and sign-in.
- Integrations other than Drupal.
- The pack templates (button, checkbox, accordion), which emit no `data-layer` and are listed as not checked.
- A real two-file Figma test, and per-file change sets.
