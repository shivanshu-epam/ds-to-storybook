# Journey 9 — Existing software → Storybook

**Release:** Phase 8 (future). Design: [existing-software-to-storybook.md](../11-future-capabilities/existing-software-to-storybook.md) (Diagram 13).

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Create project "from code" | Repo picker | — | Project | — | — |
| 2 | Connect repo | Stack detected (React/TS, CSS Modules, Tailwind…) | Stack detection (exists in `init`) | — | — | Unsupported stack → report only |
| 3 | Analyse | Inventory: candidates with confidence | AST scan, fan-in, props, styles | Inventory | — | Monorepo → choose packages |
| 4 | Review inventory | Accept / reject / merge duplicates / regroup | AI proposals for grouping/naming (optional) | Decisions | **DS owner** | Low confidence → "needs a person" |
| 5 | Tokens | Proposed tokens from CSS vars/Tailwind/repeated literals | Clustering | Proposed `tokens.json` | DS owner | — |
| 6 | Generate stories + docs | Storybook (code mode) | Code mode + enhance (exist) | Branch | Reviewer | Component needs providers → story decorators proposed |
| 7 | Registry | Registry from code | — | Registry | — | — |
| 8 | Map to Figma (optional) | Pair a Figma file; matching proposals | Code map in reverse | Identity decisions | DS owner + designer | — |
| 9 | Baseline | Future syncs from here | — | Baseline | — | — |
