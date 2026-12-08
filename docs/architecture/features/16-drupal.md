# 16. Drupal

**What:** the generated Web Components become a Drupal theme of **Single-Directory Components** (SDC, Drupal 10.3+ and 11). Site builders place them like any Drupal component. A showcase module renders every component in every state, and `ds-sync drupal check` compares that page with Storybook.

## Flow

```mermaid
flowchart LR
  WC[storybook-web-components] -->|npm run build:lib| LIB[dist/components.js,<br/>tokens.css, styles.css]
  WC --> CON[contract.json,<br/>custom-elements.json, stories]
  LIB --> D[ds-sync drupal]
  CON --> D
  D --> TH[theme<br/>info.yml, libraries.yml,<br/>components/name/name.component.yml + .twig]
  D --> SM[ds_sync_showcase module<br/>route per component,<br/>cases.json: every state]
  TH & SM --> SITE[Drupal site]
  SITE --> PC[ds-sync drupal check]
  SB[WC Storybook] --> PC
  PC --> REP[DRUPAL-PARITY.md<br/>upgraded, axe, pixels]
```

## Mapping

| Web Component | Drupal SDC |
| --- | --- |
| Variant property (enum) | `props: enum` |
| Boolean | `props: boolean` |
| Text | `props: string` |
| Slot | `slots:` |
| Element | `<ds-button{{ attributes }} …>` in Twig: attributes only, no logic |
| Figma modes | `data-*` attributes from the tokens |

## Sequence: parity check

```mermaid
sequenceDiagram
  participant CLI as ds-sync drupal check
  participant D as Drupal /ds-sync/showcase/<component>
  participant SB as WC Storybook
  loop each component
    CLI->>D: open the page, run axe
    loop each state (cases.json)
      CLI->>D: element defined? shadow root?
      CLI->>SB: same story with the state's args
      CLI->>D: hide the other states, capture this one
      CLI->>CLI: compare pixels → same / close / differs
    end
  end
```

**Grading:**
- **same:** at most 2% of pixels differ, and the size matches;
- **close:** at most 10% differ, or only a pixel of offset or anti-aliasing;
- **differs:** anything else.

## Run it

**In the app:** the **Drupal** screen. *Add Web Components* (if the project makes React only), then *Build the Drupal theme*: one job that generates the Web Components if needed, installs, runs `build:lib`, writes the theme and the showcase module, and packs both into `.ds-sync/drupal/<theme>.zip` for download. With the site running, *Compare* takes its address and runs the parity check, starting the Web Components Storybook itself. Building blocks are not Drupal components of their own (on Carbon, 130 of 218 are); the screen says so.

**In the terminal:**

```bash
cd storybook-web-components && npm run build:lib && cd ..
ds-sync drupal --from storybook-web-components --dir drupal
# copy drupal/<theme> to web/themes/custom, drupal/ds_sync_showcase to web/modules/custom, enable both
ds-sync drupal check --url http://localhost:8888 --storybook http://localhost:6007
```

## Status

- **Tested against a stand-in for Drupal's page.** On Carbon, 28 components: 233 of 283 states the same, none differ.
- **Real Drupal 11 is not run yet:** it needs PHP on the test machine. See [STATUS.md](../../STATUS.md).

## Code

`engine/src/generate/drupal/index.ts`, `parity.ts`; the app's plans `drupal` and `drupal-check` in `engine/src/studio/project.ts`, and `engine/app/src/screens/drupal.tsx`.
