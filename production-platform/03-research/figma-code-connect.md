# Research: Figma Code Connect

Research date: 7 Dec 2026.

## 1. What it is (verified)

| Aspect | Finding | Source |
| --- | --- | --- |
| Purpose | Links Figma components to code components so Dev Mode (and Figma's MCP server) show real code snippets instead of generated CSS | [Help: Code Connect](https://help.figma.com/hc/en-us/articles/23920389749655-Code-Connect) |
| Two ways | **CLI** (files in the repo, published to Figma) and **Code Connect UI** (mapping inside Figma). UI-connected components show only file and component name in Inspect, not snippets | Help article; [GitHub README](https://github.com/figma/code-connect) |
| File formats | `figma.connect()` files (`.figma.tsx`) with prop helpers `figma.string/boolean/enum/instance/slot/textContent/className`, variant restrictions; **template files** (`.figma.ts`) are now the only actively maintained format; framework parsers no longer receive updates | [React](https://developers.figma.com/docs/code-connect/react/), [Template files](https://developers.figma.com/docs/code-connect/template-files/), README |
| Frameworks | React/React Native, HTML (Web Components, Angular, Vue), SwiftUI, Jetpack Compose, custom parsers | README, [HTML](https://developers.figma.com/docs/code-connect/html/) |
| Storybook | `parameters.design` with `type: 'figma'`, `url`, `examples`, and prop mappings in stories | [Storybook integration](https://developers.figma.com/docs/code-connect/storybook/) |
| MCP | Figma's MCP server uses Code Connect mappings so agents get real components | [Code Connect integration (MCP)](https://developers.figma.com/docs/figma-mcp-server/code-connect-integration/) |
| Plans | **Sources disagree.** README: Organization and Enterprise, Full or Dev seat. Help Center: Professional, Education, Organization, Government, Enterprise. Forum support reply: custom mappings need Org/Enterprise. Code Connect UI not on Government | README, Help, forum |
| Direction | One-way: code → Figma Dev Mode display. It does **not** change Figma components, and it does not sync APIs | All sources |

## 2. Fit with ds-sync

| Need | Our engine today | Code Connect | Verdict |
| --- | --- | --- | --- |
| Map Figma properties/values → code props | ✓ `code/map.ts` + `map-code` decisions (Carbon: 348/353 props) | ✓ declarative, by hand or generated | We already have the data; CC is an **output** of it |
| Map identity across files | Registry (new) | `url` per component (node URL) | CC needs node URLs, which the registry has |
| Show snippets to designers/devs in Figma | ✗ | ✓ | **Gain** |
| Feed agents using Figma's MCP | ✗ | ✓ | **Gain** (measurable with the agent test) |
| Reverse sync (code → Figma components) | Planned via plugin | ✗ | No help |
| Multi-file | Planned | Per component URL; works across files | Compatible |
| Validation | Our checks against code types | `figma connect` validates against Figma | Complementary |
| Cost | $0 | Requires paid plan tier (see above) | Optional feature |

## 3. Options

| Approach | Pros | Cons | Cost / complexity |
| --- | --- | --- | --- |
| **A. Own mapping only** (today) | Works on every plan; already built; feeds generation | No snippets in Dev Mode; Figma MCP users don't benefit | $0, nothing new |
| **B. Code Connect as the mapping** | Native Figma experience | Plan-gated; one-way; can't drive generation; we'd lose value-level decisions and provenance | High lock-in, regressions |
| **C. Hybrid: our canonical map, Code Connect emitted** | Keeps one source of truth; adds Dev Mode snippets and Figma MCP context where the plan allows; per-framework template files reuse one `url` | One more emitter to maintain; format churn (parsers deprecated) | Low: generate template files from `contract.json` + code map |

## 4. Recommendation (ADR-011)

**C, emitter only, opt-in.** Generate `.figma.ts` template files from the registry and code map; `ds-sync codeconnect publish` runs Figma's CLI only when the customer has the plan and token.

**Measurable value gate before building beyond a PoC:**
- Agent test on Design System AI with Figma MCP + Code Connect vs without: ≥ 10 percentage points more screens "on-system".
- Designer/developer survey in the pilot: snippets used.

If neither shows value, stop at the PoC.

| Evidence item | Status |
| --- | --- |
| Existing capability | Code map with prop/value mappings; contract.json |
| Verified external capability | Template files, Storybook integration, MCP use (sources above) |
| Proposed implementation | Template emitter (one file per component per framework) |
| Uncertainty | Plan availability (sources disagree); template format stability |
| PoC | P-5: emit and publish for 5 Design System AI components; check Dev Mode and `get_design_context` |

## Sources (accessed 7 Dec 2026)

- https://help.figma.com/hc/en-us/articles/23920389749655-Code-Connect
- https://github.com/figma/code-connect
- https://developers.figma.com/docs/code-connect/react/
- https://developers.figma.com/docs/code-connect/html/
- https://developers.figma.com/docs/code-connect/template-files/
- https://developers.figma.com/docs/code-connect/storybook/
- https://developers.figma.com/docs/code-connect/api/config-file/
- https://developers.figma.com/docs/figma-mcp-server/code-connect-integration/
- https://help.figma.com/hc/en-us/articles/360040328273-Figma-plans-and-features
