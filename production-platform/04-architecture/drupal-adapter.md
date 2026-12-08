# Drupal adapter (future, Phase 7)

Decision: ADR-013 — SDC wrappers around the existing Lit Web Components. Research: [drupal-integration.md](../03-research/drupal-integration.md).

## Diagram 12 — Drupal integration

```mermaid
flowchart LR
    subgraph ENGINE["[E] ds-sync engine"]
        M["Template model + compiled CSS"]:::existing
        L["Lit renderer → ds-*.ts"]:::existing
        T["tokens.css / tokens.json"]:::existing
        C["contract.json"]:::existing
    end
    subgraph ADAPTER["[F] drupal-sdc target"]
        Y["component.yml<br/>props (JSON Schema) · slots"]:::future
        TW["<name>.twig<br/>renders &lt;ds-x&gt; with attributes + slots"]:::future
        LIB["<theme>.libraries.yml<br/>WC bundle + tokens.css"]:::future
    end
    subgraph DRUPAL["Customer Drupal 11 site"]
        SDC["SDC discovery"]
        CAN["Canvas / Layout Builder / Twig"]
        ED["Content editors"]
    end
    C --> Y
    L --> LIB
    T --> LIB
    M --> TW
    Y & TW & LIB --> SDC --> CAN --> ED
    classDef existing fill:#e8f5e9,stroke:#2e7d32
    classDef future fill:#f5f5f5,stroke:#9e9e9e,stroke-dasharray:4 3
```

| Component | Responsibility |
| --- | --- |
| `component.yml` | Props from `contract.json`: variant props → `enum`, booleans → `boolean`, text → `string`; slots from WC slots (default slot → `content`) |
| Twig template | `<ds-button variant="{{ variant }}" {% if disabled %}disabled{% endif %}>{{ content }}</ds-button>` — attributes only, no logic |
| Library | Attaches the compiled WC bundle (ES module) and `tokens.css`; Figma modes via `data-theme` on `<html>` (theme setting) |
| Editors | Configure props in Canvas/Layout Builder forms generated from JSON Schema |

## Mapping

| Model | SDC | WC |
| --- | --- | --- |
| Variant axis | `enum` prop | attribute |
| Boolean property | `boolean` prop | boolean attribute |
| Text property | `string` prop (or slot when rich) | attribute / slot |
| Nested component slot | slot | `<slot name>` |
| Tokens | library CSS | CSS custom properties (pierce shadow DOM) |
| Form controls | Twig form element mapping (PoC P-13) | form-associated element |

The engine's model doesn't learn about Drupal: the adapter reads `contract.json` and the Lit output, like any other consumer.
