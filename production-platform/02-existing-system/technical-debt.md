# Technical debt and gaps that block a production platform

Ranked by how much each blocks the MVP.

| # | Debt | Where | Effect today | Effect on the platform | Fix (phase) |
| --- | --- | --- | --- | --- | --- |
| D1 | Generated folders deleted and rebuilt | `generate/index.ts:187, 724` | Hand edits lost | Blocks "never overwrite developer work" | Ownership markers + merge + eject (P4) |
| D2 | Studio state in memory, one project, one job | `studio/jobs.ts`, `server.ts` | Fine for one person | Blocks teams, history, audit | Persistence + queue (P2) |
| D3 | Change baseline only in git-ignored `.ds-sync/ir-history` | `cli.ts:149–162` | Changes skipped on a fresh clone | Blocks approvable change sets | Committed baseline snapshots (P1/P3) |
| D4 | Export version is a content hash | `figma/export.ts:83` | Fine for caching | No link to Figma's version history; two exports of the same Figma version can differ in `exportedAt` only | `@2` manifest records Figma version when known (REST) and a binding id (P3) |
| D5 | Plugin depends on a private API for `fileKey` | `plugin/manifest.json` | Works as a development plugin | Can't publish to Community and keep file identity | Project binding in shared plugin data (P3) |
| D6 | Large test runs never finish (Carbon) | story test step | Build hangs | "Build & verify" unusable on large systems | Sharding, per-component and per-changed-set runs, step timeouts (P2/P4) |
| D7 | Whole export read into memory, no zip64 | `figma/export.ts` `readZip` | 14 MB Carbon fine | Very large exports with renders (≥ 4 GB) fail | Streaming reader + zip64 (P3) |
| D8 | WC output lags React: no MCP addon, docs-engine features React-first | `storybook-web-components/package.json` | Documented (decision 7) | Drupal-via-WC and agent support weaker | Enable `componentsManifest` + MCP; port doc features (P6/P7) |
| D9 | Storybook 10.6.3 in outputs; 11 is current | outputs' `package.json` | Works | Misses official agent skills | Upgrade evaluation (P6) |
| D10 | Single config file, single Figma file | `config.ts` | — | Blocks multi-file | Project config with `figma.files[]` (P3) |
| D11 | PAT tokens only (Figma, GitHub via Actions token) | `figma/client.ts`, workflow | Fine for one developer | No per-user identity, no least privilege | Figma OAuth app; GitHub App (P2) |
| D12 | Studio UI is one 635-line HTML file | `engine/studio/index.html` | Fine for 6 sections | Registry, review, dashboards would exceed what is maintainable without components | Built SPA served by the same server (P2) |
| D13 | Behaviour limited to known archetypes | `engine/archetypes/` | Documented | Registry shows "behaviour not specified" for many components | Unchanged by this platform; continues in the engine roadmap |
| D14 | No cost ledger for AI | `ai/usage.ts` records usage per run | — | Customers need per-project AI spend | Persist usage per job (P2) |

## Not debt (deliberate, keep)

- No AI inside the engine's generation path.
- The CLI as the execution unit for the studio and CI.
- Generated components as the default (code mode as the alternative).
