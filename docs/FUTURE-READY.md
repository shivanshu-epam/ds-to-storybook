# ds-sync: future-ready for any design system, ready for agents, ready to sell

> **Reviewed 3 Dec 2026: read [END-TO-END.md](END-TO-END.md) first.** That review finds this strategy drifted from the goal (Figma to Storybook, low cost, 100% accurate). It overstated accuracy, since the visual match is about 70% on Design System AI and 51% on Blade, which puts the score at 5, not 5.5. It also had no cost model and was too slow for a demo. END-TO-END.md replaces section 8's roadmap with a demo-first plan. The analysis of Astryx and the landscape below still holds.

Status: strategy proposal, 3 Dec 2026. Written after ds-sync 0.4.0 (code mode for a whole library). It answers four questions:

- What is Astryx, and what does "agent ready" mean?
- Can ds-sync work for any design system, and should it?
- How good is ds-sync today, out of 10?
- What has to happen before it can be sold?

---

## 1. Summary

- **Astryx is a design system, not a tool like ds-sync.** It is Meta's open-source React component library. Its "agent ready" claim means agents can look up the real components (a CLI, an MCP server, an `AGENTS.md` guide, a manifest of props) instead of guessing. Section 2 has the details.
- **That agent layer is becoming standard.** Storybook now generates a component manifest and an MCP server from a Storybook (preview, React only). Figma's MCP server uses Code Connect to point agents at real components. shadcn's registry has an MCP server. Within a year, every design system will be expected to have one.
- **The hard part is not the MCP server. It is the truth behind it.** An agent reading a manifest is only as good as the manifest:
  - Does the documented API match the code?
  - Does the code match Figma?
  - Is the usage guidance sourced, or invented?

  Almost no team can answer these today. ds-sync already can, with evidence, for every component.
- **Recommendation.** Position ds-sync as **the compiler that makes any design system agent-ready, and proves it**. It should not be one more MCP server. It should keep one verified contract per component and emit it to every surface agents read:
  - Storybook's manifest and MCP;
  - Figma Code Connect;
  - `AGENTS.md` and editor rules;
  - a lint step that checks the UI agents write.

  Then publish evals that show the effect.
- **Score today: 5.5 / 10 as a product to sell. The engine alone is about 8 / 10.** It loses points for breadth (Figma, React and Lit only), for agent-ready output (none yet), and for product readiness (personal npm scope, one maintainer, no website, pricing or support). The roadmap in section 8 takes it to about 8.5 in roughly six months of focused work.

---

## 2. Astryx: what it is, and what "agent ready" means

Facts below come from the Astryx README and three reviews (sources at the end). Where they disagree, both values are given.

| | Astryx |
| --- | --- |
| What | Meta's open-source design system: React components, themes, templates and tooling. MIT licence. Public beta since 28 Jun 2026; Meta says it has been used internally for eight years |
| Size | "150+" components in Meta's docs. One reviewer counted "90-plus" in the repository and 153 in a generated `AGENTS.md` |
| Stack | React 19 only. Styles authored in StyleX and shipped as compiled CSS. Themes are CSS custom properties (`defineTheme`), with ready-made themes and a Tailwind bridge |
| Agent layer | `astryx init` writes an Astryx guide into `AGENTS.md` / `CLAUDE.md`. `astryx component <name>` and `astryx docs <topic>` print props and guidance for one component or topic (one review mentions a `--dense` mode for LLM context). An MCP server exposes the same surface; reviews do not name its tools. A manifest of every component, prop and default (LogRocket) |
| Escape hatch | `swizzle` copies a component's source into your project, which you then maintain |
| Docs | Docs site, Storybook, sandbox |
| Figma | None of the pages we read mention a Figma kit or any Figma sync |
| Proof | No published evals. In LogRocket's informal test, an agent using the agent layer still made 4 prop-name errors, which TypeScript caught at build time |

**What "agent ready" means in practice:** an agent can look up the real API and guidance before it writes UI, from the same source a person reads, in a format made for agents. There are four parts:

1. **Discoverable:** list and search the components.
2. **Exact:** props, values, defaults and required props, so nothing is invented.
3. **Guided:** when to use each component, how to compose them, and what not to do.
4. **Wired in:** instructions in the agent's own files (`AGENTS.md`, rules) and a tool it can call (MCP or CLI).

**What Astryx does not do:**

- **Keep it true over time.** Nothing connects its docs to a Figma design, and the reviews describe no check that docs and code agree.
- **Check the agent's output.** Type errors were the only safety net in the test. A wrong variant name that is still a valid type, or a missing accessible label, would pass.
- **Measure it.** No evals are published.

**Lessons for ds-sync:**

- Agent readiness is now part of what a design system means. A design-system team buying ds-sync will ask for it.
- The weak points of the best example (truth over time, checks on agent output, measurement) are exactly ds-sync's strengths.
- Astryx is not a competitor. Its adopters are potential users: they design in Figma and build with Astryx, and nothing links the two. ds-sync code mode does that today for any React library.

---

## 3. The landscape: agent surfaces are becoming standard

| Surface | What it gives agents | Limits relevant to us |
| --- | --- | --- |
| **Storybook manifest + MCP** (`@storybook/addon-mcp`, preview) | A JSON manifest of documented components (names, descriptions, props, examples), built by static analysis of CSF and component types, served over MCP | React only while in preview. Only as good as the stories and types. It says nothing about Figma |
| **Figma MCP server + Code Connect** | Design context from Figma, plus links from Figma components to real code components and usage notes | Code Connect files are written by hand. Figma says it cannot guarantee accurate code from a messy design system |
| **shadcn registry MCP** | Browse, search and install registry items | Copy-in components. No link to design, and no verification |
| **A system's own CLI/MCP** (Astryx and others) | Exact API and guidance for that one system | Hand-built per system: most in-house systems will never get one |

**Implication.** Building "another MCP server that lists components" is a commodity, and the platforms will do it better and for free. The gap is upstream:

- an accurate, complete, reviewed contract per component;
- kept in step with Figma and code;
- published to all of these surfaces at once;
- with checks on what agents produce.

That is a compiler and verification problem, which is what ds-sync is.

---

## 4. Where ds-sync stands (0.4.0)

**Assets we already have.** Each is hard to build, and together they form the contract agents need:

| Asset | What it is | Evidence |
| --- | --- | --- |
| Figma reader | Full IR: properties, variants, layout, tokens, documentation frames. Read through the API or the plugin export, with no API limits or Enterprise plan needed | 3 systems: Design System AI, Blade, Carbon v11 (218 sets) |
| Generator | React (TypeScript, CSS Modules) and Lit Web Components, WAI-ARIA behaviour for 14 patterns, tokens (CSS, DTCG, TS), fonts, foundations pages | Carbon 218/218, Blade 131/131, Design System AI 26/27 components complete |
| Code mode | Reads a team's real component types (TypeScript checker). Maps Figma to props by name; reviewed decisions settle the rest, including values built from two properties, props on the parent, and confirmed gaps | Carbon `@carbon/react`: 47/54 complete, 348/353 properties, 209/209 story tests (with drafted decisions previewed) |
| Component Doc Spec | One JSON per component: properties, values, variants, stories, sections, accessibility contract, gaps | `docspec/*.json`, `DOCS-COVERAGE.md` |
| Decisions with provenance | Names, descriptions, internal roles, separate components, usage guidance (every sentence cites evidence), code maps. Proposed by AI, accepted by a person, with an audit trail | `ds-sync.decisions.json`, schemas, PR review |
| Verification | Story tests with axe in every Figma mode, pixel comparison with Figma, per-measure scorecards, docs lint, the docs gate in CI, known issues scoped to a story and rule | 534/534 React and 339/339 Web Components tests on Design System AI |
| Keeping in sync | GitHub workflow: checks Figma daily, regenerates, opens a PR with before/after renders | Template shipped; real PRs (#4, #7) |
| AI operations | Claude Code plugin: interpret, write-usage, map-code, review, diagnose. Headless runs, schema-checked answers, never auto-accepted | 6 skills, one hook validating decisions after each edit |
| Enhance mode | Adds what an existing Storybook is missing next to the team's files, never editing them | Piloted on Carbon's own Button stories |
| Engineering base | About 17,800 lines of TypeScript, 199 engine tests, versioned JSON schemas, MIT licence, on npm | `@shivanshu.mathur/ds-sync` (0.3.0; 0.4.0 being released) |

**Gaps that matter for "any design system" and "sellable":**

- **One source:** Figma only. No Penpot, no Tokens Studio or DTCG-only systems, and no code-first systems without Figma.
- **Two generator targets** (React, Lit), and **one code reader** (React + TypeScript). No Vue, Angular, Svelte, native mobile, or Web Components code read through the Custom Elements Manifest.
- **No agent-ready output for consumers.** The skills help people run ds-sync. Nothing yet helps an app team's agent use the design system: no manifest export, no `AGENTS.md`, no Code Connect files, no lint of agent-written UI, no evals.
- **Reference specs** (24 component kinds) are checked in depth only for Button. Organisation overrides (DOCS-ENGINE decision 3) are not built.
- **Usage guidance** is accepted only for Design System AI. **Visual comparison** is not yet run for Carbon code mode.
- **Product:**
  - The package is under a personal npm scope, there is one maintainer, and no website or hosted docs.
  - Onboarding needs a Figma token or the plugin export, plus reading long docs.
  - There is no pricing or licence model beyond MIT, no support channel, no usage telemetry, and no security statement.

---

## 5. Score: 5.5 / 10 today

A product to sell is judged on more than its engine, so here is a weighted rubric. Weights reflect what a design-system team buys (decision 9: completeness and correctness over a fast first result).

| Dimension | Weight | Score | Why |
| --- | --- | --- | --- |
| Correctness and verification | 20% | 8.5 | Every claim is checked: story tests with axe in every mode, pixel comparison, per-measure scorecards, docs gate, provenance for every decision and sentence. Minus: visual check missing in code mode; reference specs mostly unchecked on a second system |
| Completeness on real systems | 15% | 7.5 | Near-complete coverage on three systems, including a 218-set Carbon file. Minus: code-mode decisions on Carbon are only proposals; most components have no Usage section |
| Breadth: any design system | 15% | 3.5 | Figma only; generate React or Lit; read React + TypeScript only; 24 built-in kinds with no organisation overrides |
| Agent readiness (for consumers) | 15% | 3.0 | The data exists (doc specs, code map, decisions), but no surface delivers it: no manifest, AGENTS.md, Code Connect, MCP tools, lint or evals |
| Workflow and governance | 10% | 7.5 | Runs in the customer's CI, reviews happen in pull requests, AI proposes and people accept, decisions have an audit trail, drift PRs open daily. Minus: no Slack or GitHub App experience; review is reading JSON in a diff |
| Onboarding and UX | 10% | 4.5 | `init` detects the stack, and the plugin guides setup. Minus: CLI and markdown reports only; long docs; Figma token setup; first run on a large file is slow and needs memory flags |
| Product and business readiness | 15% | 3.0 | Published on npm with releases and a changelog. Minus: personal scope, one maintainer, no site, pricing, support, security statement, telemetry or reference customers |
| **Weighted total** | | **5.5** | 1.70 + 1.13 + 0.53 + 0.45 + 0.75 + 0.45 + 0.45 |

**Why not lower:** the hardest thing in this space, a verified, complete, reviewable Figma-to-code-to-docs contract, works on real, large systems, with numbers to show it. Most tools in the market produce output nobody can check.

**Why not higher:** a buyer today gets a strong engine with a narrow entry point (Figma + React), no answer to "make our design system work with our agents", and a vendor that is one person with a personal npm scope.

**Path to 8.5:** see section 8. Roughly:

- **Agent readiness 3 → 8:** Phases A and B.
- **Breadth 3.5 → 7:** Phase C.
- **Product 3 → 7:** Phase D.
- **Onboarding 4.5 → 7:** Phases A and D.

---

## 6. Can ds-sync work for any design system? Yes, if the contract is the product

### 6.1 How design systems vary

| Axis | Values in the wild | ds-sync today | Future-ready approach |
| --- | --- | --- | --- |
| Design source | Figma; Penpot; Sketch; tokens only (Tokens Studio, DTCG, Style Dictionary); code-first with no design file (Astryx) | Figma (REST or plugin export) | **Source adapters** into one IR. Code-first: build the IR from the code and its stories; enhance mode already reads CSF |
| Tokens | Figma variables, styles, DTCG JSON, Style Dictionary, CSS variables, Tailwind config | Figma variables and styles → CSS, DTCG, TS | DTCG as the token model in and out; adapters for Style Dictionary and Tailwind |
| Component code | React (TS, JS), Vue, Angular, Svelte, Lit or Stencil, SwiftUI, Jetpack Compose, Flutter | React + TypeScript (code mode); generates React and Lit | **Code readers** per framework: TypeScript (done), Custom Elements Manifest (a standard; covers Lit, Stencil, FAST), `vue-component-meta`, Compodoc. Native later |
| Styling | CSS Modules, StyleX, Tailwind, CSS-in-JS, Sass | Generated: CSS Modules / Lit CSS. Code mode: whatever the team ships | Code mode is styling-agnostic already. In generate mode, keep the style emitter pluggable |
| Docs target | Storybook, Docusaurus, zeroheight, Supernova, a custom site | Storybook (React, Web Components) | The contract is the source; Storybook is one renderer. Add Markdown/MDX export for other sites |
| Agent surface | Storybook MCP, Figma Code Connect, AGENTS.md / rules, own MCP, lint | None for consumers | **Emitters** for each surface from the same contract (section 7.3) |
| Maturity | Figma only; code without docs; code with Storybook | All three: generate, react-code, enhance | Keep all three. They are the adoption path |
| Component kinds | Common (button, input…) and in-house (scorecard, timeline) | 24 reference specs plus a generic fallback | Organisation overrides and custom kinds in configuration, validated |

### 6.2 Why do it

- **The buyer's systems vary.** Each team that says "we use Vue", "we use Penpot" or "our source of truth is tokens" is a lost deal today.
- **Agents raise the stakes.** When agents write most of the UI, a wrong prop or an undocumented variant multiplies across every screen. Verified contracts move from nice-to-have to required.
- **The moat is the contract, not the renderer.** Renderers (Storybook, MCP servers, docs sites) are commoditising. A verified, reviewed, Figma-linked contract per component is not, and it gets more valuable with every surface that reads it.
- **Most of the core is already framework-neutral.** The IR, the doc spec, decisions, the code map and verification are already separate from the React and Lit templates. That separation was designed in (DOCS-ENGINE decision 7).

### 6.3 Why not, or why carefully

| Risk | Why it is real | Mitigation |
| --- | --- | --- |
| Spreading too thin | Each source × framework × surface adds maintenance; one maintainer | Adapters behind small, versioned interfaces; a corpus of real systems as regression tests (6.4); add a target only when a paying user or a corpus system needs it |
| Platform risk | Figma (Code Connect, MCP), Storybook (manifest, MCP) and design-system vendors keep adding agent features | Be the producer for their surfaces, not a rival: emit Code Connect files and Storybook-manifest-ready stories. When they improve, ds-sync output improves |
| Generated components lose value | Mature teams have code and do not want generated components | Lead with code mode and enhance mode; keep generate mode for teams without code and for reference |
| AI trust and cost | Enterprises fear invented docs and unpredictable spend | The deterministic core works with AI off; AI only proposes, with citations and schema checks; per-run budgets; the customer's own Claude login, API key, Bedrock or Vertex |
| "Any system" promises everything | Exotic Figma files (no variants, detached instances) defeat any tool | Publish a readiness check (`ds-sync doctor`) that scores a Figma file before a sale, with fixes for designers |
| Open source vs revenue | The MIT CLI is easy to adopt and hard to monetise | Open core (section 9): engine free; team features (agent guardrails at scale, hosted review, SSO, support) paid |

### 6.4 Non-goals (to stay focused)

- Not a component library: ds-sync does not compete with Astryx, Carbon or shadcn. It serves them.
- Not a design tool and not a hosted Figma replacement.
- No promise of pixel-identical output: differences beyond a threshold are measured and listed (decision 10).
- AI never accepts its own proposals.

---

## 7. Strategy: one verified contract, emitted everywhere

### 7.1 Positioning

> **ds-sync makes any design system agent-ready, and proves it.** It reads your Figma and your code, keeps one reviewed contract per component in step with both, and publishes it everywhere people and agents look: Storybook, Figma Code Connect, your agents' instructions, and a check on the UI they write.

Buyer: design-system teams (decision 9). The value in their words:

- "Our agents use our components correctly."
- "Docs never drift from Figma or code."
- "We can prove both."

### 7.2 Architecture

```mermaid
flowchart LR
  subgraph Sources
    F[Figma API / plugin export]
    P[Penpot]
    T[Tokens: DTCG, Tokens Studio, Style Dictionary]
    C[Code: TS, CEM, Vue, Angular]
    S[Existing Storybook CSF]
  end
  Sources --> IR[Normalised IR]
  IR --> K[Component Contract<br/>spec + code map + decisions + usage + a11y + tokens<br/>every field with its source and review status]
  D[Reviewed decisions<br/>AI proposes, people accept] --> K
  K --> R1[Storybook: stories, docs, manifest-ready]
  K --> R2[Figma Code Connect files]
  K --> R3[AGENTS.md, CLAUDE.md, editor rules, llms.txt]
  K --> R4[ds-sync MCP: verify, validate, explain]
  K --> R5[Lint: ESLint rules for app code]
  K --> R6[Generated components, when there is no code]
  R1 & R2 & R3 & R4 & R5 & R6 --> V[Verification<br/>story tests + axe, visual, docs gate, agent evals]
  V --> PR[Pull request with evidence]
```

Principles, all already true in the engine and kept as it grows:

1. **The contract is versioned and published.** A JSON schema (`component-contract`, growing out of the Component Doc Spec and decisions) is the stable API between adapters, emitters and other tools.
2. **Every field has a source and a status.** Figma, code, a decision (proposed or accepted) or the reference spec. Agents can be told to prefer accepted fields.
3. **Deterministic core, AI at the edges.** Adapters and emitters are code; AI only proposes, with evidence.
4. **Verification is part of every output.** No surface is shipped without a check that it matches the contract.

### 7.3 Agent-ready outputs, concretely

| Output | Contents | Why |
| --- | --- | --- |
| `design-system.contract.json` (manifest) | Per component: export and import path; props with types, values, defaults, required, and the Figma property each comes from; usage (when to use, when not, per variant) with citations; accessibility contract; tokens used; examples (from stories); status (accepted or proposed); known issues; version | The one file every other surface is built from; also readable by any agent directly |
| Storybook, manifest-ready | Descriptions and JSDoc-style metadata in the generated CSF and docs, so Storybook's own manifest and MCP pick up complete, verified data | The platform does the serving; ds-sync makes the content correct and complete |
| Figma Code Connect files | `.figma.tsx` per component, generated from the code map (prop and value mappings already exist) | Figma's MCP points agents at real code; teams write these by hand today |
| `ds-sync agents init` | Writes a short `AGENTS.md` / `CLAUDE.md` section, `.cursor/rules`, Copilot instructions: the system's rules, component index, and how to look up a component | What Astryx's `init` does, generated for any system |
| `ds-sync component <name> [--dense]` | Contract for one component in agent-sized text | CLI lookup that works in every agent |
| `ds-sync mcp` | Tools Storybook and Figma do not offer: `validate_snippet` (check JSX against the contract), `explain_prop`, `coverage`, `drift` (what changed in Figma since the code), `find_component` (by intent, using usage guidance) | Differentiated, not duplicated |
| `@ds-sync/eslint-plugin` | Rules generated from the contract: unknown prop, invalid value, required accessible label missing, raw colour instead of token, deprecated component, wrong parent | Catches what TypeScript cannot (a valid string that is not a designed variant), in the editor and in CI. Astryx's test shows the need |
| `llms.txt` and per-component Markdown | Plain-text docs export for any agent or docs site | Cheap, universal |

### 7.4 Proving it: agent evals

Agent-readiness claims are cheap. ds-sync should publish measurements:

- **Tasks:** about 20 standard UI tasks per system (a settings form, a data table page, an empty state, a confirmation dialog…), each with acceptance checks.
- **Conditions:** no context; the system's own docs; ds-sync outputs (`AGENTS.md` + contract + MCP + lint).
- **Metrics:**
  - invented props or values per screen;
  - TypeScript errors;
  - axe violations;
  - raw values instead of tokens;
  - wrong component for the job (judged against usage guidance);
  - visual match to a reference design;
  - tokens and time spent by the agent.
- **Systems:** the corpus in 7.5. Run on each release; publish the table in the README and on the website.

This is also the sales asset: "on your system, agents make N fewer mistakes with ds-sync", measured on a trial.

### 7.5 A corpus of real systems as the regression suite

"Works on any design system" must be shown, not claimed. Keep a corpus of public systems and run it in CI on every release, tracking coverage, tests, visual match and agent evals per system:

- **Already run:** Design System AI, Carbon, Blade.
- **Add over time,** each with a public Figma kit and/or code:
  - Material 3, Fluent 2, Primer, Polaris, Atlassian;
  - Astryx (code-first);
  - shadcn (code-first, registry);
  - a Vue system;
  - an Angular system;
  - a Penpot system.

Tie every new adapter to a corpus system.

---

## 8. Roadmap

Effort assumes one engineer working with Claude Code, as so far.

| Phase | Weeks | Deliverables | Done when |
| --- | --- | --- | --- |
| **A. Agent-ready output** | 0–6 | Contract JSON schema + `ds-sync contract` export; manifest-ready CSF/JSDoc in generated stories; Code Connect emitter from the code map; `ds-sync agents init`; `ds-sync component <name> --dense`; `llms.txt` | On Carbon code mode and Design System AI: Storybook's MCP returns every prop and usage note from ds-sync output; Figma's Code Connect validator accepts the generated files; an agent can build a form with only `AGENTS.md` + CLI |
| **B. Guardrails and evals** | 6–12 | `@ds-sync/eslint-plugin` generated per system; `ds-sync mcp` with validate / explain / coverage / drift; eval harness and the first published results on 3 systems; Carbon visual check in code mode | Evals show a measured drop in invented props and axe violations with ds-sync vs without; the lint catches every prop error in LogRocket-style tests |
| **C. Any design system** | 12–24 | Source adapters: DTCG/Tokens Studio, code-first (TS + CSF, no Figma), Penpot. Code readers: Custom Elements Manifest, Vue. Organisation overrides and custom kinds. Reference specs checked on two systems each. Corpus grown to 8 systems in CI | Each new adapter passes on its corpus system with published coverage; Astryx and shadcn run code-first with a complete contract |
| **D. Product** | in parallel from week 4 | Brand and organisation npm scope (`@ds-sync/cli` or similar); docs website with quick starts per maturity; `ds-sync doctor` (Figma readiness score); GitHub App instead of tokens; security and data-flow statement; pricing; support channel; opt-in telemetry; two design-partner teams | A new team gets a first verified Storybook in under 30 minutes on its own system; two design partners use it weekly |
| **E. Scale** | 6 months+ | Hosted review UI (decisions, usage, code map, as PR-linked pages); org dashboard across systems; Angular and native readers on demand; SSO and audit export | Paying teams; retention measured |

Score after each phase (rubric in section 5): A ≈ 6.3, B ≈ 7.0, C ≈ 7.8, D ≈ 8.5.

---

## 9. Business

- **Wedge:** "Make your design system agent-ready in a week, with proof." Today it is a pain every design-system team feels, with a measurable outcome (the evals).
- **Who pays:** design-system teams at companies with in-house systems, 20+ product engineers and AI coding agents in use. Champions: design-system leads and staff frontend engineers; budget from platform or developer-experience teams.
- **Open core:**
  - **Free (MIT):** the CLI, generation, code mode, the contract export, `AGENTS.md`, the Storybook output.
  - **Team (paid):**
    - the lint plugin and MCP validation at scale;
    - scheduled drift PRs with evals per PR;
    - the hosted review UI;
    - multiple design systems;
    - priority support.
  - **Enterprise:**
    - SSO and audit export;
    - on-premise or VPC runners (already the default model: it runs in the customer's CI);
    - Bedrock or Vertex for AI;
    - security review and an SLA.
- **Trust story for enterprise:** no ds-sync server. Figma data, code and AI calls stay in the customer's CI and accounts (decision 8). AI is optional and only proposes; every change arrives as a pull request.
- **Before charging anyone:**
  1. Move from the personal npm scope to an organisation scope.
  2. Add a second maintainer or a support arrangement.
  3. Write a security statement.
  4. Get two design partners using it weekly.
  5. Publish evals.

---

## 10. KPIs

| KPI | Now | 6-month target |
| --- | --- | --- |
| Design systems in the corpus, passing in CI | 3 | 8 |
| Sources / code readers / generator targets | 1 / 1 / 2 | 4 / 3 / 2 |
| Components complete, code mode, Carbon (accepted decisions) | 47/54 previewed | 52/54 accepted |
| Invented props per agent-built screen, with vs without ds-sync | not measured | published, at least 60% lower |
| Time to first verified Storybook for a new team | hours, with help | under 30 minutes, alone |
| Weekly active design-system teams | 0 external | 2 design partners, then 10 |

---

## 11. Decisions needed

1. **Positioning:** "the compiler that makes any design system agent-ready, and proves it" (recommended), or stay "Figma to Storybook"?
2. **Name and scope:** register an npm organisation and a product name before more people install `@shivanshu.mathur/ds-sync`?
3. **Order:** Phase A (agent output) before Phase C (more sources), as recommended because it builds on what exists and gives the sales story?
4. **Licence model:** open core as in section 9, or source-available?
5. **Design partners:** which two teams (EPAM clients, or teams using Carbon, Blade or Astryx) to approach first?
6. **Spend:** AI budget for usage drafting and evals on the corpus (about $0.27 per component per usage draft; evals need their own budget).

---

## Sources

- Astryx README: https://raw.githubusercontent.com/facebook/astryx/main/README.md
- Better Stack, "Astryx: Meta's Open-Source Agent-Ready Design System": https://betterstack.com/community/guides/ai/astryx-meta-design-system/
- LogRocket, "Astryx vs shadcn" (13 Aug 2026): https://blog.logrocket.com/astryx-vs-shadcn-meta-ai-react-claude/
- InfoQ, Meta Astryx design system (13 Sep 2026): https://infoq.com/news/2026/09/meta-astryx-design-system
- Storybook AI docs, manifests and MCP: https://storybook.js.org/docs/ai/manifests and https://storybook.js.org/docs/ai/mcp/overview
- Figma, "The benefits of Code Connect in MCP": https://figma.com/blog/the-benefits-of-code-connect-in-mcp
- Figma, "Design systems and AI: why MCP servers are the unlock": https://www.figma.com/blog/design-systems-ai-mcp/
- shadcn MCP docs: https://ui.shadcn.com/docs/mcp
- ds-sync's own evidence: [DOCS-ENGINE.md](DOCS-ENGINE.md), [pilots/carbon-button.md](pilots/carbon-button.md), [HYBRID.md](HYBRID.md), [STRATEGY.md](STRATEGY.md), `engine/CHANGELOG.md`
