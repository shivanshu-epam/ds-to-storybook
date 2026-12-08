# Component registry UI

## List

| Column | Example | Source |
| --- | --- | --- |
| Component | Button | Registry |
| Figma source | Core components › Button (`102:2`, key `a1b2…`) | IR / manifest |
| Properties | 4 (variant, size, state, label) | IR + contract |
| Variants | 60 | IR |
| Tokens | 12 | token-map |
| Storybook | Components/Button/Button | contract `title` |
| Implementation | generated · in-pr · merged · deployed · ejected · drift | Sync status |
| Last synced | Figma v2428… · 7 Dec | Baseline |
| Quality | ✓ Complete ✓ Works ✗ Looks right (2 open) ✓ Sourced | quality.json per component |

Filters: file, status, gate failing, has pending change, building block vs public. Search by name, prop, token.

## Component detail

| Tab | Content |
| --- | --- |
| Overview | Description, usage (with review status), import line, Storybook link, Figma link |
| API | Props table: name, type, default, Figma property, source (Figma / decision / code), status |
| Variants | Matrix with Figma vs Storybook thumbnails and visual result per variant |
| Tokens | Tokens used, per mode values |
| Lineage | Figma set → decisions → generated file(s) → stories → (Drupal SDC) with versions |
| History | Change set items, PRs, approvals, conflicts |
| Quality | Per gate, open items, links to the visual report |

Actions (role-dependent): propose names (AI), eject to code mode, open in Figma, open in Storybook, mark as excluded (decision).
