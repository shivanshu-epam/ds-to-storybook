# Multi-file architecture

Recommendation: **per-file IRs (unchanged) + a project view + the registry** ([research](../03-research/multi-figma-support.md), option B).

## Diagram 9 — Multiple Figma files, one design system

```mermaid
flowchart LR
    subgraph FILES["Figma files (one project)"]
        A["File A · foundations<br/>variables · text styles"]
        B["File B · typography/colour"]
        C["File C · core components"]
        D["File D · complex components"]
        E["File E · patterns"]
    end
    A --> XA["[E] IR A @ vA"]:::existing
    B --> XB["[E] IR B @ vB"]:::existing
    C --> XC["[E] IR C @ vC"]:::existing
    D --> XD["[E] IR D @ vD"]:::existing
    E --> XE["[E] IR E @ vE"]:::existing
    XA & XB & XC & XD & XE --> PV["[N] Project view<br/>token precedence · duplicate resolution ·<br/>dependency order"]:::new
    REG["[N] Registry<br/>keys ↔ components"]:::new --> PV
    PV --> GEN["[E] Generator (one run, one Storybook)"]:::existing
    PV --> SNAP["[N] Project snapshot<br/>{A:vA, B:vB, C:vC, D:vD, E:vE}"]:::new
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef new fill:#e3f2fd,stroke:#1565c0
```

| Component | Responsibility |
| --- | --- |
| Per-file IR | Exactly today's `extractIR` per file, per version (export or API) |
| Project view | Presents several IRs to the generator as one: concatenated component sets after duplicate rules; variables merged by precedence; remote instances resolved by component key |
| Registry | Component identity across files; dependency graph (instances, variable bindings) |
| Project snapshot | The versions that produced a build; stored with the generated commit |

## Config (proposed)

```jsonc
"figma": {
  "files": [
    { "id": "fil_found", "role": "foundations", "fileKey": "…", "export": "exports/foundations.zip", "approvers": ["ds-owner"] },
    { "id": "fil_core",  "role": "components",  "fileKey": "…", "export": "exports/core.zip" },
    { "id": "fil_pat",   "role": "patterns",    "fileKey": "…", "include": ["Patterns/*"] }
  ],
  "tokenPrecedence": ["fil_found", "fil_core"],
  "duplicates": "error"            // error | prefer-first | namespace
}
```

## Rules

| Topic | Rule |
| --- | --- |
| Build order | foundations → components → patterns (roles), then registry dependencies |
| Token conflicts | Same path, different value → precedence list decides **and** a conflict item is shown until a person accepts it |
| Duplicate components | `error` by default: the DS owner resolves with an `identity` decision |
| Versions | Each file versioned separately; a build records the project snapshot |
| Incremental | A change in file D regenerates D's sets + registry dependants only |
| Permissions | Approvals scoped by file (`approvers` per file) |
| Approval UI | Plugin shows only its file's items; app shows all with file filters |
