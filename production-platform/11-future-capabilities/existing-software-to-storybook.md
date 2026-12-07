# Future: existing software → Storybook

**Status:** future (Phase 8). Research: [reverse-engineering.md](../03-research/reverse-engineering.md). Journey: [existing-software-extraction.md](../05-user-journeys/existing-software-extraction.md).

## Diagram 13 — Extraction pipeline

```mermaid
flowchart TD
    R["Customer repository"] --> SD["[E] Stack detection (init)"]:::existing
    SD --> SC["[F] Scanner<br/>exports · JSX/Lit/SFC · imports graph"]:::future
    SC --> CL["[F] Classifier (deterministic)<br/>component · layout · page · util · business logic<br/>fan-in · location · side effects"]:::future
    CL --> PX["[E] code/analyze<br/>props · defaults · CSS vars · stories"]:::existing
    PX --> TK["[F] Token extractor<br/>CSS vars · Tailwind @theme · SCSS · literal clustering"]:::future
    PX --> DU["[F] Duplicate detector<br/>prop signature + render tree hash"]:::future
    CL --> AI["[E] AI proposals (optional)<br/>grouping · names · docs"]:::existing
    TK & DU & AI --> INV["[F] Inventory (decisions: proposed)"]:::future
    INV --> HUM{"DS owner review"}
    HUM -->|accept| CM["[E] Code mode + enhance mode<br/>stories · docs · contract"]:::existing
    CM --> REG["[N] Registry baseline"]:::new
    REG -.->|optional| FG["[F] Map to Figma<br/>identity decisions"]:::future
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

| Component | Responsibility | Deterministic? |
| --- | --- | --- |
| Scanner | Find component definitions and the import graph | Yes |
| Classifier | Separate reusable components from app-specific code, layouts, pages, utilities, business logic | Mostly; borderline → AI proposal |
| `code/analyze` | Props, defaults, CSS variables, existing stories (exists for React) | Yes |
| Token extractor | Candidate tokens from CSS variables, Tailwind theme, SCSS variables, clustered literals | Yes (naming via AI) |
| Duplicate detector | Near-identical components | Yes (confirm by person) |
| AI | Group, name, describe | No — proposals only |
| Inventory | Reviewable list (decisions file) | — |
| Code mode | Stories and docs for the accepted components (exists) | Yes |
| Registry | Baseline for future sync, Figma mapping later | Yes |

## Distinguishing component kinds (signals)

| Kind | Signals |
| --- | --- |
| Reusable component | In `components/`/`ui/`; imported by ≥ 3 modules; props-driven; no data fetching |
| App-specific | Imported once; imports stores/API clients |
| Layout | Mostly children/slots; grid/flex wrappers |
| Template/page | Route files; composes many components; data loading |
| Pattern | Repeated composition of the same components across pages (AST subtree similarity) |
| Utility | No JSX output |
| Business logic | Side effects, network, state machines |

## Order of support

React + TypeScript (CSS Modules, CSS vars, Tailwind) → Lit/WC (Custom Elements Manifest) → Vue → Angular.
