# 10. AI fixes

**What:** for findings the strategies could not close, Claude proposes a fix: one capped call per component. Every AI fix goes through the same judge as the other arms. **It is kept only if the next measurement closes the finding without breaking anything.**

## Flow

```mermaid
flowchart LR
  L[findings left<br/>after the strategies] --> B{budget left?}
  B -- no --> P[person]
  B -- yes --> E[evidence per component<br/>findings, Figma facts, CSS rule,<br/>pixel crop, past episodes]
  E --> C[claude -p<br/>fix-finding skill<br/>fix-proposal schema]
  C --> V{valid?<br/>allowed properties,<br/>no ; braces or !}
  V -- no --> P
  V -- style fix --> M[apply, regenerate, measure]
  V -- "this is the design" --> P
  M -->|closed, nothing broken| K[kept, by: ai:model]
  M -->|otherwise| R[removed, recorded]
```

## Sequence

```mermaid
sequenceDiagram
  participant CL as checkLoop
  participant AI as brain/ai.ts
  participant Claude as claude -p
  participant SB as Storybook
  CL->>AI: components with findings left
  loop while total budget remains
    AI->>Claude: evidence + up to 5 past episodes of the same kind
    Claude-->>AI: JSON proposal (cost reported)
    AI->>AI: schema and property checks
    AI-->>CL: style fixes (arm: ai)
  end
  CL->>SB: regenerate, measure
  CL->>CL: keep or remove each AI fix, record episodes
```

## Run it

```bash
ds-sync check --fix --ai --budget-total 1.8 --budget 0.25 --model sonnet
```

In the app: **Settings → Check & fix**, to turn AI on and set the budgets.

## Guarantees

- **Never generated code:** an AI fix is a decisions entry, like any other fix.
- **Never accepts a difference:** "design" answers go to a person.
- **Spend is bounded** per call and per run. It is listed per fix, and every fix can be reverted.

## Code

`engine/src/brain/ai.ts`, `engine/claude-plugin/skills/fix-finding/`, `engine/schemas/fix-proposal.schema.json`.

## Status

Tested with a scripted runner. **Not yet run on a real design system:** see [STATUS.md](../../STATUS.md).
