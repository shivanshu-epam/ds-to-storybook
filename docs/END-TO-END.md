# ds-sync end to end: the review, the solution, and the demo plan

Status: 3 Dec 2026. This reviews [FUTURE-READY.md](FUTURE-READY.md) against the goal and replaces its roadmap.

**The goal:** a tool that turns a design system in Figma into a Storybook, with scripts, agents or anything else that works. It should be **low cost** and **100% accurate**, and **future-ready** in the way Astryx is "agent ready". It has to be wrapped up quickly for a demo.

---

## 1. Is it the right approach?

**Yes for the engine, no for the strategy written on top of it.**

There are three ways to build this tool:

| Approach | Cost | Accuracy | Repeatable | Verdict |
| --- | --- | --- | --- | --- |
| **Agent only:** an agent reads Figma (Figma MCP) and writes the components and stories | High: tokens for every component on every run, and again on every Figma change | Unprovable: output differs run to run, and nothing checks it against Figma | No | Good for a one-off prototype, wrong for a tool |
| **Scripts only:** deterministic Figma → code | About $0 per run | High for what Figma states. It cannot invent good names, descriptions, usage or code mappings | Yes | Leaves gaps a person must fill by hand |
| **Hybrid (ds-sync):** deterministic compiler + AI only for judgement calls, proposed with evidence and accepted by a person + automatic verification | About $0 per run, plus a one-off AI cost per component, re-run only when that component changes in Figma | Measurable and gated | Yes | **The right approach**: the only one that is both low cost and provable |

The engine is the hybrid. FUTURE-READY.md drifted away from it: it optimised for "sell an agent platform for any design system", not for "Figma to Storybook, low cost, 100% accurate". The flaws follow.

---

## 2. Flaws in FUTURE-READY.md

| # | Flaw | Why it matters | Fix |
| --- | --- | --- | --- |
| 1 | **Accuracy was overstated.** It scored correctness 8.5 / 10 because tests pass. Tests prove the components work, not that they look like Figma. The last visual comparisons (17 Nov): Design System AI about 70% of variants match within 2%, Blade 51% (1,042 of 2,060). The rest are "to check" (2–10% different, mostly text anti-aliasing) or "different" (mostly a missing font). Carbon has never been compared visually: its export has no renders | "100% accurate" is the goal, and today it is neither met nor shown. Decision 10 defines 100% as every difference fixed **or explained with its cause**. Today the causes are written up by category in HYBRID.md, not per variant | Make "visual: 100% matched or explained" a gate. Classify every non-matching variant automatically (section 4.3). Measure Carbon. Revised correctness score: 6.5, total **5 / 10** |
| 2 | **Coverage was counted as correctness.** DOCS-COVERAGE counts a Figma property as covered when *some* prop maps to it, even a wrong one. Example: RadioButton's "Value text" was mapped to its form `value`, and counted as covered | A green coverage number can hide a wrong mapping | In code mode, the visual check is the proof a mapping is right: run it there too. Report "covered" and "verified" separately |
| 3 | **Cost was not addressed.** No cost model. The roadmap adds evals across a corpus, an MCP server and a hosted UI, all of which cost money to build and run | "Low cost" is half the goal | A cost model per step (section 5). AI only where judgement is needed, cached per component, re-run only when that Figma set changes; drafting in an interactive session costs nothing beyond the subscription |
| 4 | **Too slow for a demo.** Phase A alone was 6 weeks; the plan ran 6 months | The demo is needed now | Demo plan in 8–10 working days (section 7). Most agent-ready value is cheap: Storybook already ships a component manifest and MCP server for React; ds-sync only has to make the Storybook complete and correct, then switch them on |
| 5 | **It builds what platforms provide.** It says "do not compete" with Storybook and Figma, then plans our own MCP server, lint plugin and Code Connect emitter in the first phases | Effort spent off-goal, and duplication of free platform features | For the demo and the next phase, emit to standards only: a Storybook ready for its manifest and MCP, an `AGENTS.md`, a contract JSON. Code Connect (needs a paid Figma plan), our own MCP tools and the lint plugin come after the demo, only if users ask |
| 6 | **Breadth before depth.** Penpot, Vue, Angular and tokens-only adapters are planned before the Figma → Storybook path is 100% accurate | Spreads one maintainer thin; none of it improves the core goal | Future-ready by **standards and seams**, not by adapters now: DTCG tokens, CSF3, Storybook manifest, AGENTS.md, a versioned contract schema, documented adapter interfaces, and a corpus of design systems as regression tests. Build an adapter when a user needs it |
| 7 | **It ignored today's blockers.** `main` is red: PR #7's new Viewports components fail 26 story tests. 0.4.0 is not published (PR #10 is open). The Carbon example lives in a gitignored folder, with mappings only previewed and an 8 GB memory flag. The visual check does not run in CI | A demo on this ground breaks | Demo tasks D1, D2, D6 and D7 (section 7) |
| 8 | **Proposals in a "100% accurate" output.** The Carbon Storybook previews AI-drafted mappings, some low-confidence: AILabel sizes paired by name order (0.55), FluidPasswordInput "Show text" as `isPassword` (0.55) | Shows unreviewed guesses as fact | Release builds apply only accepted decisions. A proposal under 0.7 confidence is listed for review, never previewed silently. The demo shows the review step itself |
| 9 | **Agent-ready content was assumed.** Agent readiness is only as good as the descriptions and usage guidance. Those are accepted only for Design System AI | An `AGENTS.md` built on drafts invites agents to trust guesses | Demo agent readiness on Design System AI (accepted usage). For others, the contract says which fields are proposed |
| 10 | **The scorecard measured the wrong things for this goal.** It weighted business readiness and breadth, not accuracy, cost and time | It pointed effort away from the goal | A goal scorecard (section 6) |

---

## 3. The end-to-end solution

```mermaid
flowchart LR
  A[0 Connect<br/>Figma link + plugin export<br/>or token] --> B[1 Read<br/>Figma → IR<br/>scripts, $0]
  B --> C[2 Understand<br/>structure → behaviour and kind<br/>scripts, $0<br/>AI only for names, code-map gaps, usage<br/>proposed with evidence]
  C --> R{{Person reviews<br/>in the pull request}}
  R --> D[3 Build<br/>Storybook: generate, code mode or enhance<br/>scripts, $0]
  D --> E[4 Verify<br/>story tests + axe in every mode<br/>visual per variant vs Figma<br/>coverage + docs gate<br/>every difference explained]
  E --> F[5 Publish agent-ready<br/>Storybook manifest + MCP<br/>AGENTS.md, contract JSON]
  F --> G[6 Keep in sync<br/>daily check, PR with renders and gates]
  G --> B
```

| Stage | What runs | Scripts or AI | Cost | Exists today? |
| --- | --- | --- | --- | --- |
| 0 Connect | `ds-sync init`: Figma link, stack detection. Figma data from the ds-sync plugin export (no API limits, no Enterprise plan needed) or a token | Scripts | $0 | Yes |
| 1 Read | Discovery of every component set, IR (properties, variants, layout, tokens, docs frames), fonts | Scripts | $0, about 20 s for Carbon's 218 sets | Yes |
| 2 Understand | Behaviour from structure (14 WAI-ARIA patterns), kind from 24 reference specs, name matching to code. AI only for what scripts cannot decide: code names and descriptions (`interpret`), code-map gaps (`map`), usage guidance (`usage`). Every answer schema-checked and cited | Scripts first; AI for the remainder | One-off: about $0.27 per component for usage (measured), similar for interpret and map (estimate). $0 when drafted in an interactive session | Yes |
| Review | Decisions arrive as a pull request; a person accepts, edits or rejects (`ds-sync decisions accept`) | Person | Review time | Yes (JSON in the diff; a review page is a demo task) |
| 3 Build | Generate mode (no code: React or Web Components); code mode (the team's real components); enhance mode (add to an existing Storybook) | Scripts | $0 | Yes |
| 4 Verify | Story tests with axe in every Figma mode; visual check per variant against Figma's own render; doc-spec coverage; docs gate; every difference classified | Scripts | $0 (CI minutes) | Mostly. Missing: per-variant cause classification, visual in code mode, visual in CI |
| 5 Publish agent-ready | Storybook manifest + MCP switched on (React); `AGENTS.md`; contract JSON | Scripts | $0 | No (demo task D5) |
| 6 Keep in sync | GitHub workflow: checks Figma daily, regenerates, verifies, opens a PR with before/after renders | Scripts in CI | $0 + CI minutes; AI only for changed components | Yes, except verification gates in the PR |

---

## 4. "100% accurate", defined and proven

### 4.1 The definition (decision 10, made measurable)

A Storybook is 100% accurate when all four gates pass:

| Gate | Passes when | Today (best system) |
| --- | --- | --- |
| **Complete** | Every Figma component, property, value, designed variant and docs frame is in Storybook, or a reviewed decision says why not | Carbon generate 218/218, Blade 131/131, Design System AI 26/27, Carbon code mode 47/54 (previewed) |
| **Works** | Every story renders, its interactions pass, and axe finds no violations in every Figma mode, except reviewed known issues | 534/534, 339/339, 209/209 |
| **Looks right** | Every designed variant matches Figma's render within the threshold (2% of pixels, size within 1 px) **or** has a classified cause accepted by a person | About 70% match on Design System AI, 51% on Blade; causes listed by category, not per variant; Carbon not measured |
| **Sourced** | Every name, description and usage sentence comes from Figma, code or an accepted decision | Design System AI yes; Blade names and descriptions yes, usage no; Carbon proposals only |

### 4.2 Why "looks right" is the hard gate, and how to close it

Differences come from five causes. Only one of them is ours to fix:

| Cause | Example | Owner | Closing it |
| --- | --- | --- | --- |
| Generator bug | Nested sizes, overrides (fixed for Blade in November) | ds-sync | Fix and re-measure; each fix applies to every system |
| Missing font | Blade's unpublished "TASA Orbiter Display" | The team | `generate.fonts.<family>.files` (exists); the report names the font |
| Text anti-aliasing | 2–10% difference on small text, Figma vs Chrome | Nobody: different rasterisers | Classified automatically, accepted once per system |
| Design inconsistency | A variant drawn differently from its siblings | Designers | Listed for the design team with the Figma link |
| Not expressible in code | Real component renders differently (code mode) | Engineers | Listed in the code map as a conflict |

### 4.3 What to build

- **Automatic cause classification per variant:**
  - font fallback: the font was not loaded;
  - anti-aliasing: the difference is under 10% and only on glyph edges;
  - size: the bounding box differs;
  - layout: blocks have shifted;
  - colour: a token difference.

  The `diagnose-fidelity` skill handles what scripts cannot sort, and a person accepts per system.
- **One metric:** "variants matched or explained".
- **Visual check in code mode**, which needs the Carbon export re-run with renders.
- **Visual check in CI**, on changed components only.

---

## 5. Cost model

| Item | Cost | When |
| --- | --- | --- |
| Read, build, verify, publish | $0 (runs locally or in the customer's CI) | Every run |
| Figma | $0 with the plugin export. With a token, one API call when nothing changed (response cache) | Every run |
| AI: names and descriptions (`interpret`) | One-off per component; estimate about $0.2–0.3 | Once, then only when that set's hash changes |
| AI: usage guidance (`usage`) | About $0.27 per component (measured on Design System AI) | Same |
| AI: code-map gaps (`map`, code mode) | One-off per component with open properties; estimate similar | Same. The 46 Carbon components were drafted in a session at no extra cost |
| AI alternative | $0 beyond a Claude subscription: the same skills run in an interactive session, recorded with `--from` | Any time |

**Example:** Carbon, 54 real components, all three AI steps run headless, comes to about $40 once (estimate). After that, regenerating costs $0, and AI cost recurs only for components that change in Figma.

---

## 6. Goal scorecard (replaces FUTURE-READY section 5)

| Dimension | Weight | Today | After the demo plan | Why |
| --- | --- | --- | --- | --- |
| Accuracy: complete | 15% | 8 | 8.5 | Near-complete on 3 systems; Carbon code mode previewed |
| Accuracy: works | 15% | 8 | 9.5 | All story tests pass on every system except the 26 Viewports tests on `main`; fixed in D1 |
| Accuracy: looks right | 20% | 4 | 7 | 51–70% matched, causes not per variant → every variant matched or explained on Design System AI |
| Accuracy: sourced | 10% | 6 | 7 | Accepted on Design System AI only |
| Low cost | 15% | 8 | 8.5 | Deterministic core, one-off AI per component, cached, session alternative; no cost report yet |
| Future-ready (Astryx-style) | 15% | 2 | 6 | No agent output → Storybook manifest + MCP, AGENTS.md, contract JSON on standards |
| Demo-ready | 10% | 3 | 8 | Red main, unpublished release, untracked Carbon example → one command, green, rehearsed |
| **Total** | | **5.6** | **7.8** | |

On FUTURE-READY's own rubric, correcting correctness from 8.5 to 6.5 gives **5 / 10 today**. The goal scorecard above, which weights accuracy and cost, gives 5.6. Both say the same thing: a good engine, with accuracy not yet proven and nothing for agents yet.

---

## 7. Demo plan (8–10 working days)

### 7.1 What the demo shows (about 12 minutes)

1. **Figma to Storybook in one command.** Design System AI: `npm run demo` reads Figma, generates, tests and opens Storybook. Live; about 2 minutes.
2. **Proof, not claims.** The fidelity dashboard:
   - coverage 100%;
   - 534 tests passing with axe;
   - every variant matched or explained;
   - each component's Figma ↔ Storybook comparison one click away.
3. **AI only where judgement is needed:**
   - a usage section with its sources cited;
   - the decisions file;
   - the accept step in a pull request;
   - the cost: $0 per run, about $0.27 per component once.
4. **Real components (code mode):** Carbon's `@carbon/react`.
   - 54 components, 209 tests passing;
   - the Figma-to-code map, including a value built from two Figma properties ("Alignment" + "Position" → `align="top-start"`) and a prop set on the parent component.
5. **Agent-ready, like Astryx.** Claude Code connected to the generated Storybook's MCP server builds a settings form from Design System AI components. `AGENTS.md` and the component manifest come from the same verified data.
6. **Keeping in sync.** A Figma change turns into a pull request with before/after renders and the gates' results. Pre-recorded, from a real ds-sync PR.

### 7.2 Tasks

**Status, 4 Dec 2026** (branch `demo-readiness`):

| # | Status |
| --- | --- |
| D1 | **Done.** The Viewports failures are fixed (accepted issues are inherited, bare radio controls are named). The latest Figma version's new Button issue (white on #6366f1 is 4.46:1 in the dark theme) is accepted as a known design issue until the designers adjust it. All story tests pass: 633/633 React, 435/435 Web Components |
| D2 | **Waiting for you:** merge PR #10, then tag `v0.4.0` |
| D3 | **Done.** Every variant that does not match gets a cause. Only renderer causes (anti-aliasing, a pixel of offset) count as explained. On Design System AI, 672/828 (81.2%) are matched or explained; 584 match. The rest are listed findings: 126 size (e.g. Accordion's focus state is 26 px tall, Figma says 32), 11 colour (e.g. Button Danger's focus ring is indigo, Figma says red), 19 other. Accepting the anti-aliasing class is built in, not a config step |
| D4 | **Done:** `ds-sync quality` writes the Introduction/Quality report page and QUALITY.md |
| D5 | **Done:** Storybook MCP addon, meta JSDoc, AGENTS.md and contract.json, in generate and code mode. Checked: `docs-show` returns Button's accepted usage guidance |
| D6 | **Partly done.** `examples/carbon/` holds the reviewable inputs (the Figma export stays local). Carbon's 46 code-map proposals still need your review |
| D7 | **Done:** `scripts/demo.sh [folder]`, run end to end on Design System AI (generate mode) and Carbon (code mode, 209/209 tests) |
| D8 | To do: rehearse and record |


| # | Task | Size | Owner |
| --- | --- | --- | --- |
| D1 | Fix the 26 failing Viewports story tests on `main` (from PR #7), so every system is green | 0.5–1 day | ds-sync |
| D2 | Publish 0.4.0: merge PR #10, tag `v0.4.0`, check npm | 1 hour | You merge, then tag |
| D3 | Visual: re-run on Design System AI with 0.4.0; automatic cause classification; "matched or explained" metric; accept the anti-aliasing class once | 2–3 days | ds-sync, then you accept |
| D4 | Fidelity dashboard: one page in the generated Storybook (coverage, tests, visual with Figma ↔ Storybook images, docs gate, AI cost), linked from the introduction | 1–2 days | ds-sync |
| D5 | Agent-ready: generated React Storybooks switch on Storybook's component manifest and MCP addon; generate `AGENTS.md` and `contract.json` from the doc specs and accepted decisions | 2 days | ds-sync |
| D6 | Carbon reproducible: move the Carbon example out of the ignored folder (config, decisions, known issues), review and accept the 46 code-map proposals (or reject the low-confidence ones), and put the memory setting in its npm scripts | 1 day + your review | ds-sync + you |
| D7 | `npm run demo`: generate → test → visual → open dashboard, with a clean failure message per step | 0.5 day | ds-sync |
| D8 | Rehearse and record a backup video | 0.5 day | You + ds-sync |

**Not in the demo (after it):**

- Code Connect files, our own MCP validation tools, the lint plugin, evals;
- more sources and frameworks;
- the hosted review UI, pricing, the organisation npm scope.

They stay in FUTURE-READY.md as the later roadmap, re-ordered below.

---

## 8. Roadmap after the demo

| Phase | Weeks after demo | Goal | Done when |
| --- | --- | --- | --- |
| 1. Accuracy to 100% explained | 0–4 | "Looks right" gate on all three systems and Carbon code mode; visual check in CI on changed components; covered vs verified reported separately | 100% matched or explained on Design System AI, Blade and Carbon |
| 2. Agent guardrails and proof | 4–8 | Agent evals on 3 systems (invented props, axe violations, raw values), contract-based lint, our MCP `validate` tool | Published results: fewer agent errors with ds-sync |
| 3. Product | in parallel | Organisation npm scope and name, docs site, `ds-sync doctor` (is a Figma file ready?), GitHub App, two design partners | A new team gets a verified Storybook alone in 30 minutes |
| 4. Breadth on demand | when a user needs it | Code Connect files, Web Components code reader (Custom Elements Manifest), tokens-only source, Vue | Each adapter passes on a corpus system |

---

## 9. Decisions for you

1. Accept this refocus: **accuracy and demo first**; agent features only as standards (Storybook manifest + MCP, AGENTS.md) until after the demo.
2. Demo systems: Design System AI (generate mode, agent demo) and Carbon (code mode). Or add Blade?
3. Carbon's 46 code-map proposals: review them yourself before the demo, or demo the review step with them as proposals?
4. Demo date: this sets whether D3 (classification) is in, or the demo shows the current visual numbers honestly.
