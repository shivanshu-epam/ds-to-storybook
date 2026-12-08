# 03. Decisions and AI interpretation

**What:** Figma data leaves some calls open:
- what a property is called in code;
- what it means;
- whether it is part of the API or a construction helper;
- how to describe usage.

These calls are written down in `ds-sync.decisions.json`, each with evidence, who made it and its status. The generator applies them and never guesses them. AI may **propose**; only a person **accepts**.

## Flow

```mermaid
flowchart LR
  G[generate] --> R[review<br/>one evidence file per component]
  R --> A{AI on?}
  A -->|yes| I[interpret<br/>claude -p, skill + schema, capped]
  A -->|no| P[person edits]
  I --> PR[proposals<br/>status: proposed]
  P --> PR
  PR --> V[decisions validate]
  V --> ACC[person: accept / reject<br/>app or CLI]
  ACC --> DF[(ds-sync.decisions.json)]
  DF --> G
  ACC -->|edits to AI proposals| L[lessons<br/>fed to the next AI call]
```

## Sequence: AI proposes, a person accepts

```mermaid
sequenceDiagram
  actor Engineer
  participant CLI as ds-sync
  participant Claude as claude -p (interpret-component)
  participant File as ds-sync.decisions.json
  Engineer->>CLI: review
  CLI-->>Engineer: .ds-sync/review/<Component>.json
  Engineer->>CLI: interpret --budget 0.3
  loop each open component (in parallel)
    CLI->>Claude: evidence + schema + lessons
    Claude-->>CLI: JSON proposal (names, description, evidence, confidence)
    CLI->>CLI: schema check, validate names
  end
  CLI->>File: merge as "proposed"
  Engineer->>CLI: decisions accept --only Button --by Sam
  CLI->>File: status accepted, by, date
  Engineer->>CLI: generate
```

## What a decision can say

| Field | Effect |
| --- | --- |
| `name`, `values` | Code names for a property and its values |
| `role: internal` | Kept at the Figma default, left out of the API |
| `archetype` | Which template builds the component |
| `usage` | Usage guidance, every sentence citing its source |
| `fixes` | Style fixes and accepted findings (from Check & fix, [08](08-check-and-fix.md)) |

## Code

- `engine/src/decisions/decisions.ts` and `engine/src/review/review.ts`;
- `engine/src/ai/interpret.ts` and `usage.ts`;
- skills `interpret-component`, `write-usage` and `review-decisions`.

## Limits

- AI steps need Claude Code (a login or `ANTHROPIC_API_KEY`). Without them, everything else still works.
