# 08. Check & fix

**What:** `ds-sync check` measures every layer of every Figma variant in the generated Storybook against Figma. It covers:
- structure (the layer is there, shown or hidden);
- layout (size and position);
- style (spacing, radius, opacity, fills, text, strokes, shadows).

With `--fix`, it writes **style fixes** that restate Figma's values, regenerates, and measures again. The [brain](09-brain.md) chooses how each fix is written.

## Flow

```mermaid
flowchart LR
  CM[(check manifest<br/>expected per layer)] --> MS[measure<br/>Figma Variants story,<br/>every data-layer]
  MS --> CMP[compare<br/>tolerances per property]
  CMP --> FN[findings]
  FN --> CL{class}
  CL -->|generator| FX[fixable: a style fix<br/>with Figma's value]
  CL -->|renderer| EX[explained<br/>anti-aliasing, sub-pixel text]
  CL -->|setup| SU[open: not measured yet<br/>a font the browser lacks<br/>a system font no Storybook may ship:<br/>unmeasured, counted neither way]
  CL -->|design| EX2[explained<br/>Figma breaks a rule, e.g. contrast]
  CL -->|needs-decision| PER[a person accepts or fixes]
  FX --> LOOP[fix loop, 09]
  FN --> ACC[(ACCURACY.md,<br/>.ds-sync/check/)]
```

## Sequence: one round

```mermaid
sequenceDiagram
  participant CL as checkLoop
  participant Brain
  participant Dec as decisions file
  participant Gen as generate (incremental)
  participant SB as Storybook (started by check)
  CL->>SB: measure all components
  SB-->>CL: findings (open: N)
  CL->>Brain: an arm for each finding group
  Brain-->>CL: restate / exact / grow / stretch / important / ask (pin: no longer offered)
  CL->>Dec: write style fixes (by: brain, arm)
  CL->>Gen: regenerate
  CL->>SB: measure again
  CL->>CL: reward each fix: closed, no change, regression
  CL->>Dec: remove the fixes that lost
  CL->>Brain: record episodes
```

## Statuses

| Status | Meaning |
| --- | --- |
| fixed | A style fix closed it |
| explained | The renderer or the design causes it; the reason is written |
| accepted | A person accepted the difference (app: **Accept all** on a variant's card, with a reason) |
| open | Still to fix or decide. **Accurate = nothing open** |

## Run it

```bash
ds-sync check            # measure only
ds-sync check --fix      # measure, fix, regenerate, measure again (3 rounds by default)
```

In the app, **⋯ → Rebuild & check** on a project's Home runs `check --fix` with the rest of the checks.
- **Quality → To decide** shows what is left, one card per variant: Figma, Storybook and the difference, with one row per finding.
- Every fix ds-sync made can be reverted under *Fixes ds-sync made*.
- *What the fixer learned* shows the brain's counts.

## Code

`engine/src/check/manifest.ts`, `style.ts`, `compare.ts`, `findings.ts`, `fixes.ts`, `loop.ts`, `report.ts`.

## Limits

- The check measures the React Storybook.
- Icons and images are covered by the visual check only.
