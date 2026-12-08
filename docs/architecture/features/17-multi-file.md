# 17. Several Figma files

**What:** a design system spread over files, such as foundations (variables), components, icons, and patterns that use components from a library file, becomes one Storybook. Each file is read exactly as a single file is. A **project view** merges them.

## Flow

```mermaid
flowchart LR
  F1[foundations file] --> R1[read + IR]
  F2[components file] --> R2[read + IR]
  F3[icons file] --> R3[read + IR]
  R1 & R2 & R3 --> PV[project view]
  PV --> O[sets ordered by role]
  PV --> V[variables merged by precedence<br/>conflict = finding]
  PV --> K[library instances resolved<br/>by component key]
  PV --> DUP{same component<br/>in two files?}
  DUP -->|duplicates: error| ERR[stop]
  DUP -->|prefer-first| KEEP[keep the first]
  O & V & K --> GEN[generate as one]
  PV --> SNAP[(.ds-sync/project.json<br/>version per file)]
```

## Config

```json
{
  "figma": {
    "files": [
      { "id": "foundations", "role": "foundations", "export": "foundations.zip" },
      { "id": "components", "role": "components", "fileKey": "ABC123" }
    ],
    "tokenPrecedence": ["foundations", "components"],
    "duplicates": "error"
  },
  "generate": { "mode": "auto" }
}
```

A reader routes each Figma call (nodes, renders, variables) to the file that owns the node. `ds-sync status` says which files changed.

## Code

`engine/src/ir/project.ts`; `engine/src/config.ts` (`figmaFiles`).

## Status

- **Tested with fixtures:** the merge, precedence conflicts, duplicates, and a library instance found by key.
- **Not yet run on two real files:** see [STATUS.md](../../STATUS.md).
