# Research: bidirectional synchronization

Research date: 7 Dec 2026.

## 1. Direction A: Figma → code (mostly existing)

| Step (brief) | Today | Gap |
| --- | --- | --- |
| Designer updates a component | — | — |
| Plugin detects the change | ✗ | **N**: per-set fingerprint vs baseline |
| Structured change set, review, approve | ✗ (`diffIR` makes a report) | **N**: item-level change set + approval |
| Export approved changes | Full export only | **N**: `figma-export@2` incremental |
| Import, update IR | ✓ (full) | **M**: apply only approved sets onto the baseline IR |
| Affected components | ✓ (hash per set) | **M**: dependants via registry |
| Deterministic generation | ✓ | **M**: `--only` |
| Tests, visual | ✓ | **M**: per affected component |
| Branch + PR | ✓ (Actions) | **N**: GitHub App |
| Review, merge, deploy, status | Partly (PR) | **N**: status in the app |

**Key design point — approving a subset.** Figma has one current document. If a designer approves change X and rejects change Y in the same file, the export still contains Y. The application therefore builds the **next IR = baseline IR with the approved component sets replaced by their new versions**, and keeps rejected/pending sets at their baseline version. The granularity of approval is the **component set** (and each variable collection), because the IR, hashes, generator and tests all work per set. Finer approval (one property of a set) is possible in the UI, but applying it means generating from a partially edited set, which Figma never drew: **not recommended**; show it as "approve the set, or ask the designer to revert Y".

## 2. Direction B: code → Figma

### 2.1 What can be detected (deterministic)

| Source | Extractor | Exists? |
| --- | --- | --- |
| React props, types, defaults, JSDoc | TypeScript compiler API (`code/analyze.ts`) | ✓ React |
| CSS custom properties used / raw values | `analyzeCss` | ✓ |
| Stories, args, argTypes | `analyzeStories` (CSF) | ✓ basic |
| Token values | `tokens.json` (DTCG) diff | **N** |
| Lit properties | Custom Elements Manifest (CEM) | **N** (future) |
| Generated contract | `contract.json` diff (`contractDiff` exists in triage) | ✓ |

### 2.2 Classification (the five classes from the brief)

| Code change | Class | Figma action (Plugin API) | Approver |
| --- | --- | --- | --- |
| Token value changed (`tokens.json`) | **1. Exactly synchronizable** | `variable.setValueForMode` | Designer |
| Component description / prop description changed | 1 | `node.description`; property descriptions only for SLOT props (API limit) → else docs frame | Designer |
| New boolean prop that toggles an existing layer | **2. With transformation** | `addComponentProperty('BOOLEAN')` + bind `componentPropertyReferences.visible` | Designer |
| New enum value (e.g. `size: 'xl'`) | 2 | Clone the nearest variant, rename its variant value; visuals then need design | Designer (**must** edit visuals) |
| Default value changed | 2 | `editComponentProperty` default / default variant | Designer |
| Prop renamed | 2 | `editComponentProperty` name (id changes; update references) | Designer |
| New text prop | 2 | Add TEXT property bound to a text layer (choose layer) | Designer |
| Prop removed | **3. Designer approval** | Remove property (instances in other files may break) | Designer + DS owner |
| Style change in CSS (padding, colour literal) | 3 | Propose variable binding or value; never auto-apply | Designer |
| New component | 3 | Placeholder component set with properties; design needed | Designer |
| Event handlers, ARIA, controlled state, refs | **4. Not representable** | Document only (description/docs frame) | — |
| Structural/layout refactor (DOM structure) | **5. Manual** | Task for the designer, with a link to the story | Designer |

### 2.3 How Figma gets changed

| Path | Plans | Headless? | Verdict |
| --- | --- | --- | --- |
| **Plugin applies a `figma-patch`** | All | No (designer runs it) | **Recommended**: approval and application in one place |
| REST API | Variables only, Enterprise | Yes | Optional for Enterprise token-only patches |
| Figma MCP `use_figma` (remote server) | Professional+; Full seat for non-draft files; **beta, free now, usage-based later**; needs an MCP client | No | Not a backend path; agents could help designers, outside our guarantees |

Sources: [Plugin component properties](https://developers.figma.com/docs/plugins/working-with-component-properties/), [variables endpoints](https://developers.figma.com/docs/rest-api/variables-endpoints/), [Figma MCP plans](https://developers.figma.com/docs/figma-mcp-server/plans-access-and-permissions/), [Figma MCP FAQ](https://help.figma.com/hc/en-us/articles/39252411778583-Figma-MCP-server-FAQs).

## 3. Source of truth and ownership

Today (decision 2, 24 Nov): **code wins for API and behaviour, Figma wins for visuals and tokens.** Recommendation: keep it as the default and make it **configurable per project and per component**, by aspect:

| Aspect | Default owner | Configurable? |
| --- | --- | --- |
| Visual styles (fills, spacing, radius, typography) | Figma | No (Figma is the visual source; code changes become proposals) |
| Token values | Figma | Yes (`tokens: code` for teams whose tokens live in code) |
| Component API (props, names, defaults) | Code in code mode; **decisions** in generate mode | Yes |
| Variants (which exist) | Figma | Yes |
| Behaviour, ARIA | Code / archetypes | No |
| Docs, usage | Accepted decisions | No |

## 4. Conflicts (both sides changed the same component)

| Element | Definition |
| --- | --- |
| Base | The last **synced** state: Figma baseline hash + generated commit sha + contract version |
| Figma side | Approved Figma change set items since base |
| Code side | Code API/token/style diff since base |
| Conflict | Same component and same **aspect** changed on both sides with different results |
| Detection | Registry compares both diffs by (component, aspect, field) |
| Resolution | Ownership rule proposes a winner; a person accepts, overrides, or edits; the result is a `merge` decision (audited) |
| Rollback | Revert PR (code) or reverse patch (Figma, by plugin) from the stored previous values |
| History | Every resolution stored with base/left/right values |

Three-way merge for files: `base` = file as last generated (from the generated commit), `ours` = file in the repo now, `theirs` = new generation. Clean merge → commit; conflict → PR as draft, conflicts listed. Components that developers rewrite substantially should be **ejected to code mode** (they become the team's code; ds-sync then documents them and adds `.figma.stories` alongside, as enhance mode does today).

## 5. Feasibility verdict

| Direction | Verdict | Confidence |
| --- | --- | --- |
| Figma → code with item approval | Feasible; mostly reuse | High |
| Code → Figma for tokens, descriptions, simple API | Feasible via plugin | Medium (PoC P-4) |
| Code → Figma for visuals/structure | Not reliably; proposals and tasks only | High (that it isn't) |
| Automatic conflict resolution | Not recommended | — |
