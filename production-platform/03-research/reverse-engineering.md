# Research: existing software → Storybook (reverse engineering)

Research date: 7 Dec 2026. Architecture is considered now; implementation waits until the platform is stable (Phase 8). Full design: [11-future-capabilities/existing-software-to-storybook.md](../11-future-capabilities/existing-software-to-storybook.md).

## 1. What already exists

| Capability | Module | Limit |
| --- | --- | --- |
| Props, types, defaults, JSDoc of named React exports | `code/analyze.ts` (`typescript` compiler API) | Needs the component list (`generate.code.components`) |
| Package exports | `code/api.ts` `moduleExports` | Package entry points only |
| CSS custom properties used, raw values | `analyzeCss` | CSS files, not CSS-in-JS |
| Existing stories and MDX | `analyzeStories`, `analyzeMdx`, `enhance/existing.ts` | CSF |
| Stories for real components | Code mode (`react-code` target) | Driven by Figma |

## 2. Deterministic vs AI

| Question | Deterministic signal | AI needed? |
| --- | --- | --- |
| Is this a component? | Exported function/class returning JSX; Lit `customElements.define`; Vue SFC; Angular `@Component` | No |
| Reusable vs app-specific | Import fan-in (used by ≥ N modules), location (`components/`, `ui/`), no data fetching, no router/store imports | Borderline cases |
| Layout vs pattern vs template | Children-only props, grid/flex wrappers, page-level imports | Yes, for naming/grouping |
| Variants/states | Union-typed props, boolean props, `className` switches, `data-*` attributes | Naming |
| Tokens | CSS variables, Tailwind config theme, SCSS variables, repeated literals (clustering) | Naming token groups |
| Duplicates | Similar prop signatures + similar render trees (AST hash) | Confirm merges |
| Business logic | Imports of API clients, stores, side effects | No |

## 3. Tools (candidates)

| Tool | Use | License | Note |
| --- | --- | --- | --- |
| TypeScript compiler API | React/TS props, exports, JSDoc | Apache-2.0 | Already a dependency |
| `react-docgen` / `react-docgen-typescript` | Alternative prop extraction | MIT | Storybook uses docgen; avoid a second path unless coverage improves |
| Custom Elements Manifest analyzer | Lit/WC | MIT | Standard for WC |
| Vue compiler-sfc, Angular compiler | Vue/Angular | MIT | Later |
| PostCSS | CSS/SCSS parsing | MIT | Needed for SCSS |
| Tailwind config loading | Theme → tokens | MIT | Tailwind v4 uses CSS-first config: parse `@theme` |

## 4. Verdict

Feasible for React/TS first. Inventory and token extraction are deterministic. AI proposes grouping, names and docs, approved like every other decision. Out of scope until Phases 0–4 are stable.
