# Journey 8 — Drupal integration

**Release:** Phase 7 (future). Architecture: [drupal-adapter.md](../04-architecture/drupal-adapter.md).

```mermaid
sequenceDiagram
    actor O as DS owner
    participant A as App
    participant W as Worker
    participant E as Engine
    participant G as GitHub (Drupal theme repo)
    actor Dr as Drupal developer
    O->>A: Add target "Drupal SDC" → repo acme/drupal-theme, path components/ds
    A->>W: generate drupal-sdc
    W->>E: Lit build + contract → SDC wrappers + library
    W->>G: PR to the theme repo
    Dr->>G: Review, merge
    Dr->>Dr: drush cr · components appear in Canvas / Layout Builder
    Note over A,G: Later Figma changes regenerate WC + SDC wrappers in the same change set (two PRs, linked)
```

| Step | User action | UI response | Backend | Data | Approval | Errors → recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Configure | Add Drupal target | Preview mapping table (props → schema) | — | Config | DS owner | Props not representable in JSON Schema (functions) → excluded, listed |
| Generate | — | Job | `drupal-sdc` target | Branch | — | Name clash with existing SDC → namespace prefix |
| PR | — | Link | GitHub App | PR | Drupal developer | — |
| Use | Place in Canvas | — | Drupal | — | — | Form control in Form API → PoC P-13 mapping |
| Update | (Figma change) | Linked PRs | Same change set | — | — | One PR merged, other not → sync status shows split |
