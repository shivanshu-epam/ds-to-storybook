# 02. Discover and IR

**What:** discovery finds every component set in the file and decides how each is built. Extraction then turns the Figma nodes into the **IR**: a normalized, deterministic snapshot. Every later step reads the IR, never Figma directly.

## Flow

```mermaid
flowchart LR
  F[Figma nodes] --> D[discover<br/>sets, frames, icons]
  D --> C{classify}
  C -->|component set| K[plan: name + template]
  C -->|documentation frame| DOC[docs blocks]
  C -->|example screen| EX[agent-test screens]
  C -->|low confidence| Q[listed for a person<br/>discovery.md]
  K --> X[extract IR<br/>properties, variants, layers,<br/>styles, bound variables]
  DOC --> X
  X --> IR[(figma-ir.auto.json<br/>+ ir-history/)]
```

## How a template is chosen

| Template | When |
| --- | --- |
| Behaviour templates: button, link, checkbox, switch, disclosure (accordion), combobox | The set's name and shape match, or a decision sets the archetype |
| Generic | Everything else: built from the layer tree. Shapes it recognises (radio, text input, dialog) get their behaviour pack |

A decision (`archetype` in `ds-sync.decisions.json`) always wins over discovery.

## Sequence

```mermaid
sequenceDiagram
  participant CLI as ds-sync generate
  participant Disc as discover.ts
  participant Ext as extract.ts
  participant Dec as decisions.ts
  CLI->>Disc: discover(file)
  Disc-->>CLI: plan (component → sets, template), questions
  CLI->>Dec: archetypes from accepted decisions
  Dec-->>CLI: template overrides
  CLI->>Ext: extractIR(plan)
  Ext->>Ext: build sets: properties, variants, styles, variables
  Ext-->>CLI: FigmaIR (cached by Figma version)
```

## Outputs

- `.ds-sync/discovery.md`: what was found and how each component is built.
- `.ds-sync/figma-ir.auto.json`: the IR.
- `.ds-sync/ir-history/`: earlier IRs, for change summaries.

## Code

`engine/src/discover/discover.ts`, `engine/src/ir/extract.ts`, `build.ts`, `types.ts`.

## Limits

- Library components from another file are skipped in a single-file project. Several files: see [17](17-multi-file.md).
