# Scope and non-goals

## In scope (this initiative)

| Area | MVP | Later |
| --- | --- | --- |
| Application | Projects, registry, sync dashboard, quality history, AI proposals, job history | Users/roles/SSO (self-hosted), SaaS |
| Figma plugin | Change detection, item approval, project binding, incremental export, optional upload | Apply code → Figma patches; multi-file review |
| Sync Figma → code | Approved change sets → generate → PR | Incremental per component |
| GitHub | App, branches, PRs, checks status, ownership protection | Deployments, rollback PRs |
| Code → Figma | — | Tokens, descriptions, property/variant API proposals |
| Multi-file | Data model ready | Several files per project |
| Drupal | — | SDC adapter over Web Components |
| Reverse engineering | — | Inventory → stories (after the platform is stable) |

## Non-goals (and why)

| Non-goal | Why |
| --- | --- |
| AI that writes or edits production components | Breaks determinism, cost and review (principle 2) |
| A second compiler or a rewrite of the engine | Principle 1; the engine is proven on 3 systems |
| Real-time co-editing between Figma and code | Figma has no event stream to plugins outside an open session; polling/webhooks are minutes, not seconds |
| Pixel-perfect "100%" guarantees | Figma and browsers rasterise differently; we measure "matched or explained" |
| Code → Figma for layout and visual structure | Not reliably representable; designers own visuals (see bidirectional research) |
| Hosting customers' Storybooks | They deploy to their own hosting; we report status |
| GitLab/Bitbucket in the MVP | GitHub first; adapter interface keeps the door open |
| Our own MCP server | Storybook's MCP and skills already serve components; we make the content correct |
| Microservices | One team, one deployable; modular monolith (ADR-001) |
| Native Vue/Angular output | Web Components cover them (Phase C decision) |

## Assumptions (to confirm, see open questions)

1. First customers are design-system teams on GitHub with React or framework-agnostic needs.
2. Customers prefer self-hosting for Figma/code data; SaaS is a later option.
3. Customers are on mixed Figma plans; features needing Organization/Enterprise (private plugins, Code Connect, webhooks at scale, variables REST) are optional enhancements, never requirements.
4. A designer (or DS owner) is the approver for Figma-originated changes; a developer approves PRs.
