# Synchronization engine

New modules: `changesets/`, `ownership/`, `figmapatch/` (future). They sit **around** the engine: they choose inputs and outputs; generation stays in `generate/`.

## 1. Concepts

| Concept | Definition | Stored in |
| --- | --- | --- |
| **Baseline** | Last approved state per Figma file: per-set hash + the IR of each set (`.ds-sync-baseline/<fileId>/<setKey>.json`) + variables snapshot | Git (committed, compact JSON) |
| **Snapshot** | The current state read from an export or the API | Blob store |
| **Change set** | Items = (set or variable collection) × kind (added, removed, api, variants, styles, content, docs — `diffIR` kinds) with before/after hashes | DB (pending) → git (approved, as a decisions-style record) |
| **Approval** | Item status `pending / approved / rejected / superseded`, by whom, when, on which hashes | DB + audit; approved items committed |
| **Apply** | Build the next IR = baseline with approved sets replaced; generate; commit to a branch | Worker job |
| **Sync status** | Per component: Figma version vs generated version vs merged version vs deployed | DB, derived |

## Diagram 5 — Plugin ↔ application

```mermaid
sequenceDiagram
    participant D as Designer
    participant P as [M] Plugin v2
    participant A as [N] App /plugin API
    participant S as [N] Change sets
    D->>P: Open plugin in the design-system file
    P->>P: Read binding (shared plugin data on figma.root)
    alt not bound
        P->>D: Paste pairing code from the app
        P->>A: POST /plugin/pair {code}
        A-->>P: {projectId, fileId, pluginToken}
        P->>P: setSharedPluginData('dssync','binding',…)
    end
    P->>A: GET /plugin/baseline (pluginToken)
    A-->>P: per-set hashes + versions
    P->>P: Serialise sets, fingerprint, compare
    P-->>D: Changed / added / removed sets
    D->>P: Review, approve / reject per set
    P->>A: POST /plugin/changes (incremental export @2 + decisions)
    A->>S: Verify hashes, store change set (pending app-side checks)
    A-->>P: Change set id + link
    Note over P,A: Offline path: plugin writes figma-export@2.zip with the same content · upload in the app
```

## Diagram 6 — Figma → Storybook

```mermaid
flowchart TD
    A["[N] Approved change set"]:::new --> B["[N] Verify: item hashes = uploaded content"]:::new
    B --> C["[N] Next IR = baseline + approved sets<br/>(pending/rejected stay at baseline)"]:::new
    C --> D["[E] Registry dependants<br/>(sets using changed sets/tokens)"]:::existing
    D --> E["[M] generate --only affected"]:::modified
    E --> F["[N] Ownership: 3-way merge<br/>vs developer files"]:::new
    F -->|conflict| F2["[N] Draft PR + conflict list"]:::new
    F -->|clean| G["[E] Tests · visual · quality · triage"]:::existing
    G --> H["[N] GitHub App: branch + commit + PR"]:::new
    F2 --> H
    H --> I["[E] Customer CI on pull_request"]:::existing
    I --> J{"Reviewer merges?"}
    J -->|yes| K["[N] Baseline advanced (commit)<br/>sync status = merged"]:::new
    J -->|no / closed| L["[N] Items back to pending"]:::new
    K --> M["[E] Customer deploys Storybook"]:::existing
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef modified fill:#fff8e1,stroke:#f9a825
    classDef new fill:#e3f2fd,stroke:#1565c0
```

**Baseline advances only on merge**, in the same commit as the generated code (the PR contains `.ds-sync-baseline/` updates). This keeps git as the single record: a reverted PR reverts the baseline.

## Diagram 7 — Storybook / code → Figma (future, Phase 5)

```mermaid
flowchart TD
    A["Developer merges code change"] --> B["[F] Code snapshot<br/>[E] code/analyze · contract.json · tokens.json"]:::future
    B --> C["[F] Diff vs synced contract<br/>([E] contractDiff)"]:::future
    C --> D["[F] Classify 1–5<br/>exact · transform · designer · not representable · manual"]:::future
    D --> E["[F] figma-patch proposal<br/>(decision entry, schema-checked)"]:::future
    E --> F["[N] App: designer notified"]:::new
    F --> G["[F] Plugin: review patch items<br/>preview on a duplicate frame"]:::future
    G -->|approve| H["[F] Plugin applies via Plugin API<br/>variables · properties · variants"]:::future
    G -->|reject| I["Recorded; code keeps diverging<br/>(shown as drift)"]
    H --> J["[N] New baseline from post-apply export"]:::new
    D -->|class 4/5| K["Task for designer / docs note"]
    classDef new fill:#e3f2fd,stroke:#1565c0
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

## Diagram 8 — Change detection and approval states

```mermaid
stateDiagram-v2
    [*] --> detected: plugin fingerprint differs from baseline
    detected --> pending: change set item created (engine diffIR confirms)
    detected --> [*]: engine finds no semantic change (noise)
    pending --> approved: designer approves
    pending --> rejected: designer rejects
    pending --> superseded: newer edit of the same set
    approved --> applied: generated into a PR
    applied --> merged: PR merged (baseline advances)
    applied --> pending: PR closed without merge
    rejected --> pending: designer reopens
    merged --> [*]
```

| Rule | Why |
| --- | --- |
| The plugin's fingerprint is a **hint**; the engine's `diffIR` decides | Two implementations of normalisation can drift; the engine is the authority (PoC P-3 measures the gap) |
| Approval is per **component set** / **variable collection** | Generation can't use a half-edited set Figma never drew |
| An approval records the **hash** it approved | If the designer edits again, the approval no longer matches → `superseded` |
| Token changes list affected components | Variables affect many sets; reviewers must see impact |
| Removals need DS-owner approval as well as designer | Breaking API (triage marks them) |

## 2. Change detection: options compared

| Approach | Reliability | Cost | Verdict |
| --- | --- | --- | --- |
| **Snapshot comparison against a committed baseline** | High; works offline and on all plans | Low | **Selected** |
| Figma version history (REST) | Medium: versions are coarse (autosave), need a token | API calls | Complement for API users |
| Webhooks `FILE_UPDATE` / `LIBRARY_PUBLISH` | Trigger only (30-min delay); no content | Plan limits | Trigger polling, optional |
| Plugin `documentchange` events | Only while the plugin is open | — | UX nicety only |
| Shared plugin data "last synced hash" per set | Fast hints, survives file copies | ≤ 100 kB/entry | Cache of the baseline, not the authority |

## 3. Incremental generation

| Input | Output |
| --- | --- |
| Approved set keys + registry dependants | `generate --only <sets>`: regenerate those components' folders, shared files (tokens, contract, report) fully |
| Token collection change | All components bound to changed variables (from `token-map.json`) |
| Tests | Only stories of regenerated components, per affected mode (fixes debt D6 for incremental runs) |
