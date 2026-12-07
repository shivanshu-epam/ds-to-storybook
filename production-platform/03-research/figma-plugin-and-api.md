# Research: Figma Plugin API and REST API

Research date: 7 Dec 2026. Official sources listed at the end. Where Figma's own pages disagree, both are recorded.

## 1. Verified capabilities that matter

| Capability | Plugin API | REST API | Plan / seat limits | Source |
| --- | --- | --- | --- | --- |
| Read nodes, components, variants | ✓ (open file, `dynamic-page` loading) | ✓ `GET /v1/files/:key`, `/nodes` | Any | [Plugin API](https://developers.figma.com/docs/plugins/api/figma/) |
| Read variables | ✓ `figma.variables.*` | `GET …/variables/local` **Enterprise only** | REST: Enterprise, any org member | [Variables endpoints](https://developers.figma.com/docs/rest-api/variables-endpoints/) |
| **Write** variables | ✓ `createVariable`, `setValueForMode` | `POST …/variables` **Enterprise only**, full seat, edit access | REST: Enterprise | [createVariable](https://developers.figma.com/docs/plugins/api/properties/figma-variables-createvariable/), [Variables endpoints](https://developers.figma.com/docs/rest-api/variables-endpoints/) |
| **Write** component properties | ✓ `addComponentProperty`, `editComponentProperty` (BOOLEAN, TEXT, INSTANCE_SWAP, VARIANT, SLOT) | ✗ | Edit access | [Component properties](https://developers.figma.com/docs/plugins/working-with-component-properties/) |
| Create variant sets | ✓ `figma.combineAsVariants` (no empty sets) | ✗ | Edit access | [combineAsVariants](https://developers.figma.com/docs/plugins/api/properties/figma-combineasvariants/) |
| Create/edit nodes | ✓ | ✗ (REST is read-only for nodes) | Edit access | REST intro |
| File key | `figma.fileKey` **only for private plugins** (`enablePrivatePluginApi`) | in the URL | Private plugins: Organization/Enterprise | [figma global](https://developers.figma.com/docs/plugins/api/figma/), [plans](https://help.figma.com/hc/en-us/articles/360040328273-Figma-plans-and-features) |
| Data stored in the file | `setPluginData` (private) / `setSharedPluginData` (readable by any plugin; ≤ 100 kB per entry) | `GET file?plugin_data=shared` returns shared data (forum answer, to verify) | Any | [setSharedPluginData](https://developers.figma.com/docs/plugins/api/properties/nodes-setsharedplugindata/) |
| Network from the plugin | UI iframe `fetch`, domains in `networkAccess.allowedDomains`; **null origin** → server must return `Access-Control-Allow-Origin: *` | — | Any | [Network requests](https://developers.figma.com/docs/plugins/making-network-requests/), [Manifest](https://developers.figma.com/docs/plugins/manifest/) |
| Version history | ✗ | `GET /v1/files/:key/versions` (Tier 2, `file_versions:read`) | Any | [Version history](https://developers.figma.com/docs/rest-api/version-history-endpoints/) |
| Read at a version | ✗ (only the current document) | `?version=` on file/nodes/images | Any | File endpoints |
| Webhooks | ✗ | Webhooks V2: `FILE_UPDATE` (after **30 min** of edit inactivity), `FILE_VERSION_UPDATE`, `LIBRARY_PUBLISH` (split per asset type), limits: 3 per file, 5 per folder, 20 per team; plan totals Professional 150, Organization 300, Enterprise 600 | Professional+ | [Webhooks](https://developers.figma.com/docs/rest-api/webhooks/), [Events](https://developers.figma.com/docs/rest-api/webhooks-events/) |
| Dev resources (links on nodes) | — | `GET/POST /v1/files/:key/dev_resources` | Dev Mode | [Dev resources](https://developers.figma.com/docs/rest-api/dev-resources-endpoints/) |
| Rate limits | none (runs locally) | By **seat × plan × tier**: e.g. Tier 2 for Full/Dev seats 5/min Starter, 25 Professional, 50 Organization, 100 Enterprise; View/Collab seats 5/min | — | [Rate limits](https://developers.figma.com/docs/rest-api/rate-limits/) |

**Disagreement noted:** the Help Center and the developer rate-limit page list different Tier 1 limits for View/Collab seats (6/month vs 20/month). Design for the lower one.

## 2. Implications

| # | Implication | Decision it drives |
| --- | --- | --- |
| I1 | The plugin is the **only universal write path** into Figma (every plan). REST writes are Enterprise-only and only for variables | ADR-009: code → Figma via the plugin |
| I2 | A Community-published plugin can't read its file key. Identity must be written into the file: a **project binding** on `figma.root` via `setSharedPluginData('dssync', 'binding', {projectId, fileId})` | ADR-008 |
| I3 | No event stream for plugins outside an open session; `FILE_UPDATE` fires ~30 min after edits stop. Change detection must be **snapshot comparison**, run when the designer opens the plugin (or by polling/webhook on the server for API users) | ADR-006 |
| I4 | REST rate limits make whole-file reads of large systems slow (Blade: ~25 min uncached). The plugin export stays the primary path | Keep `figma-export` |
| I5 | The plugin can call the app directly if the app is on an allowed domain and answers CORS `*`. Cookies are unusable (null origin); use a **pairing token** | ADR-008 |
| I6 | Shared plugin data ≤ 100 kB per entry: enough for a binding and per-set baseline hashes (one entry per component set node), not for full snapshots | ADR-006 |
| I7 | Variant sets can't be created empty; adding a variant means cloning an existing variant component and renaming its variant values | Code → Figma "transformation" class |

## 3. Plugin distribution options

| Option | Who can use | `fileKey` | Review by Figma | Fit |
| --- | --- | --- | --- | --- |
| Development plugin (import `manifest.json`) | Anyone who imports it (desktop app) | ✓ today (private API flag; behaviour for non-private use to verify) | No | Today's path; fine for pilots |
| Private organization plugin | Org/Enterprise members, no admin approval needed | ✓ | No | Best for enterprise customers |
| Community plugin | Everyone | ✗ | Yes | Reach; needs binding-based identity |

**Uncertainty:** whether a development (non-published) plugin keeps `figma.fileKey` on Starter/Professional plans; the current plugin works in our tests but the docs say "private plugins". **PoC P-1** below.

## 4. Proofs of concept required

| PoC | Question | Pass criteria |
| --- | --- | --- |
| P-1 | Does `figma.fileKey` work for a development plugin on a Professional plan? Does binding-based identity work without it? | Binding round-trips; app matches file without `fileKey` |
| P-2 | Plugin → local app upload with `allowedDomains: ["http://localhost:4600"]` and a pairing token | 14 MB export uploads; CORS `*` only on the plugin endpoints |
| P-3 | Per-set fingerprint in the plugin equals "changed" in `diffIR` for 20 real edits | 0 false negatives; false positives ≤ 5% |
| P-4 | Apply a `figma-patch` (add BOOLEAN property, change default, add variant by clone, set variable value) | All four applied; undo restores; designer sees a summary |

## Sources (accessed 7 Dec 2026)

- Figma Plugin API, `figma` global: https://developers.figma.com/docs/plugins/api/figma/
- Making network requests: https://developers.figma.com/docs/plugins/making-network-requests/
- Plugin manifest: https://developers.figma.com/docs/plugins/manifest/
- setSharedPluginData: https://developers.figma.com/docs/plugins/api/properties/nodes-setsharedplugindata/
- Working with component properties: https://developers.figma.com/docs/plugins/working-with-component-properties/
- combineAsVariants: https://developers.figma.com/docs/plugins/api/properties/figma-combineasvariants/
- Working with variables / createVariable: https://developers.figma.com/docs/plugins/working-with-variables/
- REST variables endpoints: https://developers.figma.com/docs/rest-api/variables-endpoints/
- REST version history: https://developers.figma.com/docs/rest-api/version-history-endpoints/
- REST dev resources: https://developers.figma.com/docs/rest-api/dev-resources-endpoints/
- Webhooks V2 and events: https://developers.figma.com/docs/rest-api/webhooks/ , https://developers.figma.com/docs/rest-api/webhooks-events/
- Rate limits: https://developers.figma.com/docs/rest-api/rate-limits/ and https://help.figma.com/hc/en-us/articles/34963238552855-What-if-I-m-rate-limited
- Plans and features (private plugins): https://help.figma.com/hc/en-us/articles/360040328273-Figma-plans-and-features
- Manage plugins in an organization: https://help.figma.com/hc/en-us/articles/4404228724759-Manage-plugins-and-widgets-in-an-organization
