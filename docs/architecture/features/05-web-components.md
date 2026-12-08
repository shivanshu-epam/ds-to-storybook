# 05. Web Components

**What:** the same component models, rendered as **Lit custom elements** (`<ds-button>`), in their own Storybook. They work in any framework or none, and they are what Drupal uses.

## Flow

```mermaid
flowchart LR
  M[component model<br/>from the React template] --> L[Lit element<br/>shadow DOM, same CSS]
  L --> S[stories<br/>web-components-vite]
  L --> CEM[custom-elements.json<br/>Custom Elements Manifest]
  L --> AG[AGENTS.md, contract.json]
  L --> LIB[npm run build:lib<br/>dist/components.js, tokens.css, styles.css]
  LIB --> DR[Drupal theme, 16]
```

## How it differs from React

| | React | Web Components |
| --- | --- | --- |
| Element | `<Button styleVariant="primary">` | `<ds-button style-variant="primary">` |
| Styles | CSS Modules | the same CSS, inside the shadow root |
| Nested components | Props passed down | Properties set on nested elements |
| Optional props in stories | Not passed | Left off the element (`?? nothing`), so the element's default applies |
| Library build | — | `build:lib`: one ES module with every element |

## Config

```json
{ "generate": { "targets": [
  { "target": "react", "outDir": "storybook" },
  { "target": "web-components", "outDir": "storybook-web-components", "packageName": "@acme/wc" }
] } }
```

## Code

`engine/src/generate/wc/components.ts`, `project.ts`, and the packs `dialog.ts`, `input.ts`, `radio.ts`.

## Limits

- The layer check measures the React Storybook. The Web Components share its model and CSS, and Drupal parity compares them with Storybook ([16](16-drupal.md)).
