# Change review UI (plugin and app)

## Plugin: Changes tab (designer)

| Element | Behaviour |
| --- | --- |
| Header | File name, binding status, baseline date ("synced 3 days ago") |
| Scan button | Re-reads the file (page by page, cancellable — existing behaviour) |
| List (grouped by kind) | **Added**, **Modified**, **Removed**; each row: component, change kinds (API / variants / styles / content / docs / tokens), impact count, status chip |
| Row expand | Properties diff (old → new), variants added/removed, tokens changed, before/after thumbnails (new render vs baseline render when available) |
| Per-row actions | Approve · Reject (optional reason) · Select on canvas |
| Bulk | Approve all · Reject all · Approve selected |
| Footer | "Send N approved to ds-sync" (online) or "Export approved (.zip)" (offline) |

Fields shown per row (from the brief):

| Information | Shown as |
| --- | --- |
| Component | Name + page |
| Change type | Added / Modified / Deleted |
| Previous state | Baseline values (from baseline hashes + app details when online) |
| New state | Current values |
| Properties | Added/removed/renamed/default changed |
| Variants | Added/changed/removed counts with names |
| Tokens | Variables changed and their usages |
| Impact | Storybook components affected (from the app's registry when online; "unknown offline") |
| Status | Pending · Approved · Rejected · Synced |

**Offline limits:** without the app, impact and previous details are limited to what the baseline hashes in the file say ("changed since sync"); the full diff appears in the app after upload.

## App: change set detail

| Section | Content |
| --- | --- |
| Summary | Source (Figma/code), files, items by status, approvers |
| Items | Same rows as the plugin + `diffIR` lines + breaking API (triage) |
| Impact | Components to regenerate; stories and modes to test; estimated duration |
| Actions | Apply (opens PR) · Request changes from designer · Split |
| Audit | Every approval and change |

## Accessibility of the UIs

Keyboard operable lists, visible focus, status not by colour only (icons + text), live region for scan progress.
