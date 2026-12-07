# Canonical schema: what changes and what doesn't

**Decision (ADR-005): the IR (`engine/src/ir/types.ts`) is not redesigned.** New schemas wrap or reference it.

## 1. Schemas

| Schema | Status | Version | Purpose |
| --- | --- | --- | --- |
| `FigmaIR` (`ir/types.ts`) | **[E] unchanged** | — | Per-file, per-version model of component sets |
| `ds-sync.config.json` | **[M]** | adds `figma.files[]`, `sync.ownership`, `sync.approvals` | Project config; single-file form still valid |
| `ds-sync.decisions.json` | **[M]** | new kinds `identity`, `merge`, `figma-patch` | Every human/AI decision |
| `contract.json` | **[E]** `ds-sync.contract/1` | — | Code-side API per component |
| `figma-export` | **[E]** `@1`, **[N]** `@2` | see below | Plugin → engine |
| `ds-sync.registry.json` | **[N]** `ds-sync.registry/1` | — | Identity map |
| Baseline | **[N]** `ds-sync.baseline/1` | — | Per-file approved set hashes + set IR |
| Change set | **[N]** `ds-sync.changeset/1` | — | Approvable items |
| Figma patch | **[F]** `ds-sync.figma-patch/1` | — | Code → Figma operations |

## 2. `figma-export@2` (superset of `@1`)

```jsonc
{
  "format": "ds-sync/figma-export@2",
  "plugin": "0.5.0",
  "fileKey": "",                         // empty when the plugin can't read it (Community plugin)
  "binding": { "projectId": "prj_…", "fileId": "fil_…" },   // from shared plugin data
  "fileName": "…",
  "exportedAt": "…",
  "scope": "full" | "incremental",
  "baseline": { "id": "bl_…", "setHashes": { "<setKey>": "<hash>" } },
  "pages": [ … ],                        // incremental: only pages holding changed sets
  "components": { … }, "componentSets": { … }, "styles": { … }, "styleNodes": { … },
  "variables": { … },
  "renders": { "svg": [ … ], "png": { "scale": 2, "ids": [ … ] } },
  "changeSet": {
    "items": [
      { "set": "<setKey>", "kind": "styles", "fingerprint": "<plugin hash>",
        "status": "approved", "by": "designer@…", "at": "…", "note": "…" }
    ]
  },
  "warnings": [ … ]
}
```

| Compatibility rule | Detail |
| --- | --- |
| Reader | Accepts `@1` and `@2`; `@1` = `scope: full`, no change set |
| Engine | Ignores `binding`, `changeSet` (the platform reads them) |
| Plugin | "Export everything (@1-compatible)" stays as a button |
| Integrity | The app recomputes set hashes from the uploaded content; approvals for mismatching items are rejected |
| Signing | Not cryptographic in the plugin (no safe key storage). Authenticity = pairing token over HTTPS, or upload by an authenticated app user |

## 3. Change set item (`ds-sync.changeset/1`)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `chg_…` |
| `projectId`, `fileId` | string | |
| `component` | registry id | |
| `figmaSet` | key | |
| `kinds` | `diffIR` kinds | `added, removed, api, variants, styles, content, docs` + `tokens` |
| `before`, `after` | `{hash, version}` | `version` = Figma version id (API) or export id |
| `lines` | string[] | `diffIR` lines (human summary) |
| `impact` | `{ components: id[], breaking: ContractChange[] }` | From registry + `contractDiff` |
| `status` | enum | see synchronization-engine Diagram 8 |
| `approvals` | `{by, role, at, hash}`[] | Removals need two roles |
| `source` | `figma` \| `code` | Direction |

## 4. `ds-sync.figma-patch/1` (future)

| Op | Fields | Class |
| --- | --- | --- |
| `setVariableValue` | variable id/path, mode, value | 1 |
| `setDescription` | target (set/property), text | 1 |
| `addProperty` | set, type BOOLEAN/TEXT/INSTANCE_SWAP, name, default, bind-to layer path | 2 |
| `editProperty` | set, property, name?/default? | 2 |
| `addVariantValue` | set, axis, value, cloneFrom variant | 2 (designer must restyle) |
| `removeProperty` | set, property | 3 |
| `task` | text, link | 4/5 |
