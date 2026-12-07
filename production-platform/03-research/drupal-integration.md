# Research: Drupal integration

Research date: 7 Dec 2026. Storybook is a development/documentation environment, not a runtime: Drupal consumes **components**, not Storybook.

## 1. Drupal's component model (verified)

| Concept | Detail | Source |
| --- | --- | --- |
| **SDC** (Single Directory Components) | Folder per component: `NAME.component.yml`, `NAME.twig`, CSS/JS; props as **JSON Schema** (types null, boolean, object, array, number, string); **slots** for unstructured content (render arrays, nested components, markup). Validation of props is not enforced by default | [Props and slots](https://www.drupal.org/docs/develop/theming-drupal/using-single-directory-components/what-are-props-and-slots-in-drupal-sdc-theming), [FAQ](https://www.drupal.org/docs/develop/theming-drupal/using-single-directory-components/frequently-asked-questions) |
| Slot constraints | Slots can declare expected components and `minItems`/`maxItems` (recent core change) | [Change record](https://www.drupal.org/node/3582722) |
| **Drupal Canvas** (formerly Experience Builder) | Page builder using SDCs; treats slots as "place any component"; recommends props except where editors should place components | [SDDS conversion guide](https://www.drupal.org/community-initiatives/starshot-demo-design-system/sdds-sdc-conversion-guide), [Canvas SDC](https://project.pages.drupalcode.org/canvas/sdc-components/) |
| **Canvas code components** | JS components on **Preact with React compatibility**; props validated at render since Canvas 1.2.0; npm imports via import maps; a contrib module (1.0.0-alpha1, Aug 2026) exposes them as SDCs outside Canvas | [Code components](https://project.pages.drupalcode.org/canvas/code-components/), [code_component](https://www.drupal.org/project/code_component), [validation](https://www.drupal.org/node/3574121) |
| Storybook for Drupal | `storybook-addon-sdc` renders SDCs (Twig.js/Twing) from `component.yml` with JSON-Schema mocks; the Drupal `storybook` module writes stories in Twig (compiled with drush) | [storybook-addon-sdc](https://storybook.js.org/addons/storybook-addon-sdc), [drupal/storybook](https://www.drupal.org/project/storybook) |

## 2. The three approaches

| Criterion | A. React in Drupal | B. Native SDC/Twig | C. Web Components (+ SDC wrapper) |
| --- | --- | --- | --- |
| Architecture | Canvas code components (Preact compat) or islands mounted by JS | New Twig renderer from the model; CSS shared; behaviour re-implemented in Drupal JS behaviours | Existing Lit elements as the runtime; a generated SDC per component renders `<ds-x attr=…>` and maps props/slots |
| Reuse of ds-sync | React renderer; compat risk with Preact | CSS only; markup and behaviour are new | **Lit renderer + CSS + behaviour packs as they are** |
| Performance | JS runtime per island; hydration | Best (server HTML, little JS) | Small Lit runtime; Shadow DOM; SSR possible via Declarative Shadow DOM (needs PoC) |
| Accessibility | As tested in React | Must be re-tested (new markup) | **As tested in our WC story tests** (form-associated controls, focus delegation) |
| Editor experience | Canvas only (unless contrib module) | Full SDC/Canvas/Layout Builder | Full SDC/Canvas (wrapper is an SDC) |
| Props / variants | JSX props | JSON Schema props from the contract | JSON Schema props → element attributes; variants as enums |
| Slots | Props (no slots in React) | Twig blocks/slots | SDC slots → WC `<slot>`: **natural fit** |
| Tokens | CSS vars | CSS vars (`tokens.css` as a library) | Same `tokens.css` library; modes via `data-*` on `<html>` |
| Maintenance | Two runtimes (React vs Preact) | A third renderer to maintain | One runtime (Lit) for every non-React consumer |
| Complexity | Medium | High | **Low–medium** |
| SEO / no-JS | Needs SSR | Best | Content in light DOM slots is indexable; shadow content needs DSD (PoC) |

## 3. Recommendation (ADR-013)

**C now, B later for components that must work without JavaScript.**

- A new `drupal-sdc` target writes, per component:
  - `components/<name>/<name>.component.yml`: props from `contract.json`, using JSON Schema enums for variants and booleans; slots from the WC slots;
  - `<name>.twig`: renders the custom element with attributes and slot content;
  - a library entry that attaches the WC bundle and `tokens.css`.
- The Lit renderer stays unchanged; Drupal is an **adapter over the same model**, as the brief asks.
- Storybook for Drupal is optional: `storybook-addon-sdc` could show the SDC wrappers. The WC Storybook remains the reference.

## 4. Uncertainties and PoCs

| PoC | Question | Pass |
| --- | --- | --- |
| P-11 | Generate SDC wrappers for Button, Checkbox, Dialog; place them in Drupal 11 + Canvas | Editors can place and configure; axe passes on the rendered page |
| P-12 | Declarative Shadow DOM / Lit SSR for SEO-relevant components | Content visible without JS |
| P-13 | Form-associated WC inside Drupal Form API | Values submitted (likely needs a Twig form element mapping) |

## Sources (accessed 7 Dec 2026)

- https://www.drupal.org/docs/develop/theming-drupal/using-single-directory-components/what-are-props-and-slots-in-drupal-sdc-theming
- https://www.drupal.org/docs/develop/theming-drupal/using-single-directory-components/frequently-asked-questions
- https://www.drupal.org/node/3582722
- https://www.drupal.org/community-initiatives/starshot-demo-design-system/sdds-sdc-conversion-guide
- https://project.pages.drupalcode.org/canvas/code-components/
- https://project.pages.drupalcode.org/canvas/sdc-components/
- https://www.drupal.org/project/code_component
- https://www.drupal.org/node/3574121
- https://storybook.js.org/addons/storybook-addon-sdc
- https://www.drupal.org/project/storybook
