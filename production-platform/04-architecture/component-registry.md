# Component registry

The registry is a **join** across sources, not a new compiler model. It answers: "which Figma thing is which code thing, Storybook story and Drupal component, and what state is it in?"

## 1. Entity model

```mermaid
erDiagram
    PROJECT ||--o{ FIGMA_FILE : "connects"
    PROJECT ||--o{ REPOSITORY : "connects"
    PROJECT ||--o{ COMPONENT : "registers"
    FIGMA_FILE ||--o{ FIGMA_SET : "contains"
    COMPONENT ||--o{ FIGMA_SET : "sourced from (1, or several when merged)"
    COMPONENT ||--o{ PROPERTY : "has"
    COMPONENT ||--o{ VARIANT : "has"
    COMPONENT }o--o{ TOKEN : "uses"
    COMPONENT ||--o| CODE_EXPORT : "implemented by"
    COMPONENT ||--o{ STORY : "documented by"
    COMPONENT ||--o| DRUPAL_SDC : "rendered by (future)"
    COMPONENT ||--o{ SYNC_RECORD : "history"
    COMPONENT ||--o{ QUALITY_RESULT : "measured by"
    COMPONENT }o--o{ COMPONENT : "depends on"
```

| Entity | Key | Source of the data | Exists today as |
| --- | --- | --- | --- |
| Component | `dsc_<stable id>` (registry-assigned) | Registry | — (implicit: component name) |
| Figma set | `figma:<componentSetKey>`; fallback `figma:<fileId>:<nodeId>` | IR / export manifest | `IRComponentSet.nodeId`, manifest `componentSets[id].key` |
| Property / variant | Figma property name + generated prop name | IR + decisions | `IRProperty`, `contract.json` props |
| Token | DTCG path + Figma variable id | `tokens.json`, `token-map.json` | Yes |
| Code export | package + export name | `contract.json` (`import`), code mode `code/api.ts` | Yes |
| Story | Storybook id | `visual-manifest.json`, stories | Yes |
| Drupal SDC | `<provider>:<name>` | Drupal adapter (future) | — |
| Sync record | change set item + commit sha + PR | Change sets | — |
| Quality result | run id + gate | `quality.json`, `visual/summary.json` | Yes (latest only) |

## 2. Where it lives

| Part | Store | Why |
| --- | --- | --- |
| Identity map (`ds-sync.registry.json`): component id ↔ Figma keys ↔ code export ↔ Storybook title | **Git** | Reviewed like decisions; survives the DB |
| Derived facts (properties, variants, tokens, quality, history) | **DB index**, rebuilt from git + artifacts | Fast queries for the UI |

Identity changes (merge two components, rename, split) are **decisions** (`kind: identity`), proposed by people or AI, accepted by the DS owner.

## 3. Identity rules

| Situation | Rule |
| --- | --- |
| Set renamed in Figma | Same key → same component; name change is a change item (`api` if the component name is public) |
| Set moved between files (published library) | Same component key → same component; the file reference updates |
| Set duplicated (new key, same name) | New component, flagged "possible duplicate"; DS owner decides |
| Deleted in Figma | Component status `removed-in-figma` until a removal change is approved and merged |
| Code-only component (code mode) | Component with no Figma set; `figma: none` |

## 4. Implementation status values (per component)

`designed` (in Figma only) → `generated` → `in-pr` → `merged` → `deployed`; side states `ejected` (developer-owned, code mode), `drift` (code and Figma disagree), `removed-in-figma`.
