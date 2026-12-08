# Research: design systems spread over several Figma files

Research date: 7 Dec 2026.

## 1. How multi-file design systems work in Figma

| Mechanism | Behaviour | Relevance |
| --- | --- | --- |
| Published libraries | A file publishes components, styles and variables; other files enable it and use **remote** instances/aliases | Cross-file references |
| Component `key` | Stable identifier of a published component across files (node ids are file-local) | **Cross-file identity** |
| Remote variables | Variables from a library appear in consuming files as aliases to the library's variables | Token inheritance |
| `LIBRARY_PUBLISH` webhook | One event per asset type per publish; large publishes split | Trigger for re-sync (Professional+) |
| Branches | Branch key can be used for some endpoints (versions) but not dev resources | Out of MVP |

**Existing ds-sync evidence:**
- The export manifest already records `components[id] = { key, name, componentSetId }` and `componentSets[id] = { key, name }` (`engine/src/figma/export.ts`).
- The IR treats instances of components it doesn't generate as fixed-size placements (PR #14).
- So the engine already works with "a component from somewhere else"; it just doesn't resolve which file that is.

## 2. Problems to solve

| Problem | Example | Proposed rule |
| --- | --- | --- |
| Identity | `Button` in File C, instance used in File D | Registry id = `figma:<componentSetKey>` (fallback `figma:<fileId>:<nodeId>` for unpublished) |
| Dependency order | File C components use File A tokens | Build files in dependency order: foundations → components → patterns; tokens resolved project-wide |
| Duplicates | `Button` defined in both C and E | Same key = same component (no conflict). Different keys, same name = **conflict item** for the DS owner: pick one, rename one, or keep both with namespaces |
| Conflicting variables | `color/primary` in A and B with different values | Project config declares **token precedence** by file role; conflicts listed; generator never picks silently |
| Version tracking | Files change at different times | A **project snapshot** = map of fileId → version (REST version id or export content hash) |
| Incremental sync | Only File D changed | Regenerate D's sets and dependants (registry dependency graph) |
| Permissions | Designer can edit C, not A | Approvals scoped per file; the app shows "owned by file A's approvers" |
| Approvals per file | Foundations need a different approver | Approver role per file role (config) |

## 3. Options for the model

| Option | Description | Pros | Cons |
| --- | --- | --- | --- |
| **A. One merged IR** | Merge all files into one `FigmaIR` | Generator unchanged | Loses per-file versions; node-id clashes; hard to diff per file |
| **B. Per-file IRs + project registry (recommended)** | Keep one IR per file (today's code, unchanged); a registry joins them by keys and records dependencies | No schema change to the IR; per-file versions and diffs work as today; small new layer | Generator needs a "project view" that presents several IRs as one input |
| C. New canonical project schema replacing the IR | Redesign | Clean | Violates "don't replace the IR without evidence"; large risk |

**Recommendation: B.** The generator gets a `ProjectIR` view: `components = concat(files.map(f => f.ir.components))` after duplicate resolution, `variables = merge by precedence`. The IR types stay as they are. See [multi-figma-architecture.md](../04-architecture/multi-figma-architecture.md).

## 4. Uncertainties and PoCs

| PoC | Question | Pass |
| --- | --- | --- |
| P-9 | Split Design System AI into 2 files (foundations + components) as a published library: does the export/REST give enough to resolve remote variable aliases and component keys? | Generated output identical to the single-file output |
| P-10 | Plugin export of a consuming file: are remote variables' values readable without the library file open? | Values resolved or clearly listed as "from library X" |

## Sources (accessed 7 Dec 2026)

- Webhooks events (LIBRARY_PUBLISH): https://developers.figma.com/docs/rest-api/webhooks-events/
- Components and styles (keys): https://developers.figma.com/docs/rest-api/component-types/
- Variables (published vs local): https://developers.figma.com/docs/rest-api/variables/
- Version history (branch keys): https://developers.figma.com/docs/rest-api/version-history-endpoints/
