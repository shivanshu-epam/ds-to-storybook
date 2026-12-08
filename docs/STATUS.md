# Status: what is done, and what is next

> Updated 9 Dec 2026, engine 0.4.0 plus the unreleased features in [engine/CHANGELOG.md](../engine/CHANGELOG.md). Measured results: [13-hard-test.md](../production-platform/13-hard-test.md).

**Legend:**
- ✅ **Done:** built, tested, and run on a real design system.
- 🟡 **Built:** tested with fixtures or a stand-in only; a real run is still to come.
- ⏸ **Waiting on you:** needs a login, an install or a choice.
- 🔜 **Next:** planned, not built.
- 💤 **Parked:** decided not now.

## Is it ready?

```mermaid
flowchart LR
  A[Generate + Storybook<br/>React, Web Components] -->|✅| R1[Ready to use]
  B[Tests, visual, layer check,<br/>fix loop, brain] -->|✅| R1
  C[App, change review,<br/>CI, agent lookups] -->|✅| R1
  D[AI fixes] -->|⏸ login| R2[Built, real run pending]
  E[Drupal] -->|⏸ Homebrew + PHP| R2
  F[Several Figma files] -->|⏸ two files| R2
  G[Hosting, sign-in,<br/>GitHub App] -->|💤| R3[Not built]
```

**In short:** ready to use **on one machine, by one team**, for React and Web Components, with proof of accuracy. Not yet: a hosted product, a real Drupal site, AI fixes measured on real data, and two real linked Figma files.

## Done

| Area | Feature | Status | Evidence |
| --- | --- | --- | --- |
| Input | Figma plugin export (no API limits), REST with a token | ✅ | Carbon, Ant, Blade, Design System AI |
| Input | Discovery of every component set, IR | ✅ | Blade: sets 6 levels deep |
| Generate | React + CSS Modules Storybook, docs per prop, tokens per mode | ✅ | 4 systems |
| Generate | Lit Web Components, `custom-elements.json` | ✅ | Carbon WC Storybook |
| Generate | Generator gaps: nested copies in Figma's order, negative spacing, sizes on copies | ✅ | Ant: structure 84 → 0 |
| Verify | Story tests in every Figma mode, axe, compact report | ✅ | Carbon: 5,998 tests in 18 min; mode runs 700 instead of 4,796 |
| Verify | Visual check against Figma renders | ✅ | Ant: 205 open of 1,957 (226 before); a clear stop when an export has no renders |
| Verify | Layer-by-layer check (size, position, spacing, radius, colour, text) | ✅ | Carbon, Ant |
| Verify | Strokes and shadows in the check | ✅ | Carbon: 160 false findings (transparent strokes) removed; the 6 real ones fixed |
| Fix | Check & fix loop: Figma-value fixes, kept only when measured | ✅ | Ant: layout 123 → 72, style 4 → 0. Carbon: 1,807 → 550 open, style 0 |
| Fix | **The brain:** strategies, rewards, memory, prior, promotion | ✅ | Carbon: 580 attempts with 204 wasted, then 372 with 5, then 369 with 0; prior shipped |
| Fix | AI fixes (`--ai`), capped, kept only when measured | 🟡 | Fake-runner tests; real run ⏸ |
| Quality | Four gates + Accuracy account (fixed or explained) | ✅ | Carbon, Ant |
| App | Projects, setup, Run everything (and Run one step), jobs, components, sync | ✅ | Carbon demo project |
| App | Opens without a terminal: Desktop launcher (`ds-sync.command`), a second start opens the running app | ✅ | Tests + a launcher written and run on macOS |
| App | Matches Figma as cards per variant: Figma, Storybook and difference, icon rows, compare, Accept all, Fix in Figma, Report | ✅ | Carbon copy: 13 findings accepted in one go |
| App | Quality: Accuracy and Brain sections; accept, revert; Save learning to share | ✅ | Carbon demo project |
| App | Drupal screen: add Web Components, build the theme, download the zip, compare | ✅ build, 🟡 compare | Carbon copy: `carbon_ds.zip`, 130 components; compare waits for a real Drupal |
| App | AI agents card: MCP command, AGENTS.md, Add to my app | ✅ | Carbon copy, a scratch app |
| App | Profile and settings: name, role, budgets, rounds, share learning | ✅ | Tests + app |
| Sync | Change review per component (app + Figma plugin pairing; the plugin finds the app on ports 4600–4609) | ✅ | Plugin harness + two apps on two ports |
| Sync | CI workflow, change summary, triage | ✅ | Workflow template, triage tests |
| Agents | AGENTS.md, contract.json with accuracy, Storybook MCP | ✅ | React + WC |
| Agents | Lookups: `component`, `components`, `tokens`, `agents init` | ✅ | Carbon |
| Drupal | SDC theme + showcase module + parity check | 🟡 | Stand-in page: 233/283 same, 0 differ; real Drupal ⏸ |
| Files | Several Figma files, one project view | 🟡 | Fixtures; real files ⏸ |
| Code | Code mode, enhance mode, eval | ✅ | All of Carbon (code mode) |
| Docs | Docs engine, lint, check, audit | ✅ | Carbon |

## Waiting on you

| # | Item | What you do | Then I do |
| --- | --- | --- | --- |
| 1 | ⏸ **AI fixes on Carbon** (≤ $2) | Run `claude`, then `/login` | `ds-sync check --fix --ai --budget-total 1.8 --budget 0.25 --model sonnet`; report findings closed per dollar |
| 2 | ⏸ **Real Drupal 11** | Install Homebrew (it asks for your Mac password) | `brew install php composer`, Drupal 11 on SQLite, theme + showcase, `ds-sync drupal check` |
| 3 | ⏸ **Two real Figma files** | Choose two files where one uses the other as a library | Run the project view end to end |
| 4 | ⏸ **Carbon export with renders** | Export again with "Include variant renders" on | The visual check on Carbon |
| 5 | ⏸ **Ant export with the plugin** | Export Ant with the updated plugin | Apply variable-bound `max-width` |
| 6 | ⏸ **npm release** | `npm login` (2FA) | Publish the next version |

## Next (planned)

| # | Item | Why | Status |
| --- | --- | --- | --- |
| 1 | `ds-sync check` in the CI workflow | CI runs tests and visual today, not the layer check | 🔜 |
| 2 | Carbon interaction tests (58): filterable multiselect `onOpenChange`, Dropdown `aria-expanded`, TextInput value | Generator behaviour gaps | 🔜 |
| 3 | Carbon colour contrast (501 axe findings) | Mostly Figma's own colours: accept per mode with a reason, or report to design | 🔜 |
| 4 | Ant Steps layout (61 findings), ImageWithFixedRatio (29), menus (12), Pagination (4) | Generator gaps | 🔜 |
| 5 | Carbon layout (550 open): Tag's free layers 6 px off (110), Link's inline text measured off-screen (54), Modal footer buttons that should fill (36), Mosaic grid (30) | Generator and check gaps | 🔜 |
| 6 | Measure overlays (Modal) after they settle | A false regression keeps 7 Modal fixes from being retried | 🔜 |
| 7 | Blame a regression across nesting | A Select fix changed 8 values in Pagination's table bar and was kept | 🔜 |
| 8 | Fonts in the check (IBM Plex Sans, Inter Variable) | Text findings are explained, not closed, until the fonts load | 🔜 |
| 9 | Drupal: Modal and overlay states | 12 states not compared | 🔜 |
| 10 | Build promoted strategies into the generator | The brain's promotion list | 🔜 each release |
| 11 | Protect developer work: markers, three-way merge, eject (ADR-010) | Teams editing generated code | 🔜 |
| 12 | Code → Figma through the plugin (ADR-009) | Two-way sync | 🔜 |
| 13 | Angular and Vue wrappers over the Web Components (ADR-015) | More stacks | 🔜 |
| 14 | Code Connect emitter (ADR-011) | Teams on Figma's Code Connect | 🔜 |
| 15 | GitHub App for branches and pull requests (ADR-014) | Hosted sync | 💤 with hosting |
| 16 | Hosting (self-hosted Docker, then SaaS) and sign-in | More than one machine, teams | 💤 parked (decision 8 Dec) |

## Known limits

- **Memory:** Carbon's story tests peak at about 3 GB; a check with Storybook running needs more. Close other Storybooks first.
- **Fonts:** a font not installed in the browser makes text sizes differ; such findings are explained, not counted as errors.
- **Renderer:** a pixel of offset or anti-aliasing is "close", never "same".
- **Learning:** the brain is a contextual bandit with memory, not a trained model. It learns which strategy works for which kind of finding, per project, plus a shipped prior.
