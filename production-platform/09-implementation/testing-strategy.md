# Testing strategy

| Level | What | Tooling | Exists today |
| --- | --- | --- | --- |
| Engine unit/integration | Compiler behaviour on recorded fixtures | Vitest (245 tests) | ✓ |
| Studio/server | Auth, Host/Origin, upload, jobs with fake CLI | Vitest (14 tests) | ✓ |
| Change sets | `diffIR` → items; approval hash binding; apply = baseline + approved | Vitest with paired fixtures (before/after IRs) | N |
| **Safety properties** | For random approve/reject patterns over N changed sets, generated diff ⊆ effects of approved sets; unapproved sets' outputs byte-identical to baseline | Property-based tests (fast-check or a small generator) | N |
| Ownership/merge | Table of edit scenarios (no edit, disjoint, overlapping, rename, delete, eject) | Vitest + temp git repos | N |
| Plugin | Fingerprints, pairing, @2 writer | Plugin logic in plain JS modules tested under Node with a fake `figma` global; manual run in Figma for UI | Partly (plugin test exists) |
| GitHub | App flows against a mock server; one live sandbox repo in CI nightly | Vitest + recorded responses; nightly live test | N |
| End-to-end | Journeys 1, 2, 3, 5, 7 | Playwright against the SPA + mock GitHub + recorded exports | N |
| Generated Storybooks | Story tests per mode, visual, quality | Existing | ✓ |
| Scale | Carbon build (sharded) | Nightly job on a 4-worker setup | N |
| Security | Token scopes, CORS on `/plugin/*` only, webhook signatures, path traversal | Vitest + a ZAP baseline scan before hosted releases | Partly |
| Accessibility of the app | axe on every SPA screen | Same axe setup as generated Storybooks | N |

## Fixtures

| Fixture | Use |
| --- | --- |
| Design System AI exports at 3 versions (`ir-history` has 3 versions today) | Change sets, baselines |
| Carbon export | Scale, multi-mode |
| Synthetic "designer edit" set (20 edits: padding, colour, add variant, rename property, delete set, token change, …) | P-3 and regression |
| Temp git repos with developer edits | Ownership |

## Gates for merging platform code

1. Existing 245 + 14 tests pass.
2. Safety property tests pass.
3. No new runtime dependency without an ADR note.
4. Generated output for Design System AI unchanged unless the PR says why (snapshot of `contract.json`, `quality.json`).
