# 01. Figma input

**What:** reads the design system from Figma in one of two ways, behind the same interface:
- **the plugin export** (`figma-export.zip`): no token, no API limits, any Figma plan;
- **the REST API**, with `FIGMA_TOKEN`.

## Flow

```mermaid
flowchart LR
  subgraph In Figma
    P[ds-sync plugin<br/>Export tab] -->|pages, components,<br/>variables, styles,<br/>SVG + PNG renders| Z[(figma-export.zip)]
  end
  Z --> R1[ExportReader]
  T[FIGMA_TOKEN] --> R2[REST client<br/>cached, rate-limited]
  R1 --> I{{FigmaReader interface<br/>nodes, images, variables}}
  R2 --> I
  I --> D[discover / extract]
```

## Sequence: export with the plugin, then generate

```mermaid
sequenceDiagram
  actor Designer
  participant Plugin as Figma plugin
  participant Engine as ds-sync generate
  participant Reader as ExportReader
  Designer->>Plugin: Export (pages, "Include variant renders")
  Plugin->>Plugin: walk pages, collect components and variables
  Plugin->>Plugin: exportAsync SVG (icons), PNG @2x (variants)
  Plugin-->>Designer: figma-export.zip
  Designer->>Engine: put the zip next to ds-sync.config.json
  Engine->>Reader: open(zip)
  Reader-->>Engine: export.json (REST shapes), renders index
  Engine->>Reader: nodes(ids), images(ids), variables()
```

## Inputs and outputs

| In | Out |
| --- | --- |
| `figma.export` or `figma.fileKey` (+ `FIGMA_TOKEN`) in `ds-sync.config.json` | Figma nodes in REST shapes, renders, variables (with modes) |

## Code

- `plugin/code.js`, `plugin/ui.html`: the export, in pages, with progress and cancel.
- `engine/src/figma/export.ts`: `ExportReader`.
- `engine/src/figma/client.ts`: the REST client.

## Limits

- **Without variant renders** (the export option off), the visual check cannot run. It now says so and stops.
- **Large files:** the first export can be made without renders. Export again with them on for the visual check.
