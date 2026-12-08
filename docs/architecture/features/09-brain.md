# 09. The brain

**What:** the fix loop learns which **fix strategy** (arm) works for which **kind of finding** (signature), from what the next measurement shows. It is a contextual bandit, a one-step form of reinforcement learning. No model is trained: the policy is counts a person can read.

## The loop as reinforcement learning

```mermaid
flowchart LR
  S[State<br/>open findings] --> SIG[Context<br/>signature of each finding]
  SIG --> P[Policy<br/>UCB1 over counts<br/>+ exact memory]
  P --> A[Action<br/>an arm: restate, exact, important,<br/>grow, stretch, pin, ai, ask]
  A --> ENV[Environment<br/>regenerate + measure]
  ENV --> RW[Reward<br/>+closed share, −1 no change,<br/>−2 regression, −3 reverted]
  RW --> MEM[(Memory<br/>episodes.jsonl, policy.json)]
  MEM --> P
```

## A signature: the kind of finding, with no names or values

```text
layout/width | instance | fill | main | nested | first | flow
dimension/property, layer kind, sizing on the axis, parent layout,
nested or own, first or a copy, positioned by siblings or free
```

## The arms

| Arm | Writes |
| --- | --- |
| restate | Figma's value for the property |
| exact | Figma's size as size, minimum and maximum |
| important | Figma's value, winning over a state or a later rule |
| grow | `flex: 1 1 0` (Figma's Fill along the row) |
| stretch | `align-self: stretch` (Fill across the row) |
| pin | Figma's size for a hug layer, in the variants where it differs |
| ai | Claude proposes ([10](10-ai-fixes.md)) |
| ask | Leave it to a person |

## Choosing an arm

```mermaid
flowchart TB
  F[finding] --> W{won on these exact<br/>findings before?<br/>same engine + Figma}
  W -- yes --> WIN[that arm first]
  W -- no --> T[arms left = all − tried on it<br/>− failed on it before − reverted]
  T --> SK{ruled out?<br/>≥5 failures and <15% success,<br/>or the prior: ≥20 tries and <5%}
  SK -- all --> ASK[ask a person]
  SK -- some left --> U[UCB1: highest mean + exploration bonus]
```

## Where learning comes from

| Source | Weight |
| --- | --- |
| This project's episodes | 1.0 |
| A person reverted a fix | A −3 reward for that arm |
| A person accepted a finding | That kind is "design" for this project; no arm is rewarded |
| Shipped prior (`engine/brain/prior.json`) | 0.3 |
| Coarse kind (signature without its details), when the exact kind is new | 0.2 |

## Files and commands

```bash
ds-sync brain status      # per kind: best arm and its record
ds-sync brain share       # .ds-sync/brain/share.json: counts only, for you to send if you choose
ds-sync brain prior --from <projects>   # maintainers: build the shipped prior
ds-sync brain reset --yes
```

`.ds-sync/brain/promote.md` lists kinds where one arm wins reliably (≥10 tries, ≥90% kept). Those are candidates to build into the generator, so each release needs fewer fixes.

## Measured

| Run | Attempts | Wasted | Time |
| --- | --- | --- | --- |
| Ant, first run | 32 | 13 | 391 s |
| Ant, second run | 19 | 0 | 161 s |
| Carbon, first run | 580 | 204 | 1,379 s |
| Carbon, second run | 372 | 5 | 1,134 s |
| Carbon, third run (wins remembered) | 369 | 0 | 968 s |

The prior that ships (`engine/brain/prior.json`) is built from the Ant and Carbon runs: 40 kinds of finding, counts only.

## Code

`engine/src/brain/signature.ts`, `arms.ts`, `policy.ts`, `memory.ts`, `cli.ts`; `engine/src/check/loop.ts`.
