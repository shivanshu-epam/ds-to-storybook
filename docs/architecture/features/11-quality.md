# 11. Quality gates and reports

**What:** one page that says whether the Storybook can be trusted. It is recounted from results already on disk; nothing is re-measured.

## The gates

The app shows them by plain names: **Coverage** (complete), **Story tests** (works), **Visual match** (looks), **Usage docs** (sourced) and **Layer match** (accurate). The ids in `quality.json` stay as they were. Each check line shows its trend since the last run with a different score.

```mermaid
flowchart LR
  DS[doc specs<br/>generate] --> G1[Complete<br/>every property, value,<br/>variant in Storybook]
  TR[test-results.json] --> G2[Works<br/>renders, interactions,<br/>axe, every mode]
  VS[visual summary] --> G3[Looks right<br/>matches Figma's render<br/>or a known cause]
  DEC[decisions] --> G4[Sourced<br/>every description from<br/>Figma, code or a person]
  ACC[check findings] --> G5[Matches Figma<br/>every layer fixed<br/>or explained]
  G1 & G2 & G3 & G4 & G5 --> Q[QUALITY.md, quality.json,<br/>Guides › Component status page]
```

## Reports

| Report | Command | For |
| --- | --- | --- |
| `QUALITY.md` + the Storybook page | `ds-sync quality --tests storybook/test-results.json` | Everyone |
| `ACCURACY.md` | `ds-sync check` | Engineers: finding by finding |
| `.ds-sync/visual/report.html` | `ds-sync visual` | Figma, Storybook and diff images side by side |
| `.ds-sync/audit.md` (scorecards) | `ds-sync audit --tests …` | Per component, per fidelity measure |
| `.ds-sync/docs-lint.md`, `docs-check.md` | `ds-sync docs lint`, `docs check` | The documentation standard; CI gate |
| `GENERATION-REPORT.md`, `DOCS-COVERAGE.md` | `ds-sync generate` | What was built and how |
| `.ds-sync/check/engine-report.json` | `ds-sync check` | Gaps to send to the ds-sync team (opt-in) |

## Code

`engine/src/quality/quality.ts`, `audit/audit.ts`, `docs/lint.ts`, `docspec/`, `check/report.ts`.
