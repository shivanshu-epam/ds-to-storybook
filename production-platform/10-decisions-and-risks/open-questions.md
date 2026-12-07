# Open questions

Each question says what it changes. Assumed answers (used in this blueprint) are marked **Assumed**; nothing is blocked waiting for them.

## Product and business

| # | Question | Changes | Assumed |
| --- | --- | --- | --- |
| Q1 | Who is the first pilot customer, and what Figma plan are they on? | Plugin distribution (private vs development), Code Connect, webhooks | Mixed plans; plugin works on all |
| Q2 | Self-hosted, SaaS, or both for the first sale? | ADR-002 order, auth, cost | Self-hosted first |
| Q3 | Who approves Figma changes in their team: designers, DS owner, or both? | Approval roles | Designer per file; DS owner for breaking |
| Q4 | Licensing/pricing model (per seat, per design system, open core)? | Packaging, telemetry, licence checks | Not decided; nothing built for it |
| Q5 | Move the npm package to an organisation scope before selling? | Release, trust (R14) | Yes, before first paying customer |

## Technical

| # | Question | Changes | Assumed |
| --- | --- | --- | --- |
| Q6 | Is GitHub the only SCM for the first 12 months? | `ScmProvider` priority | Yes |
| Q7 | Where do customers deploy Storybook (GitHub Pages, internal hosting, Chromatic)? | Deployment status integration | GitHub deployments/status events if present |
| Q8 | Can the server require Node ≥ 24 (for `node:sqlite`)? | ADR-004 driver | Yes for the server; CLI stays ≥ 22 |
| Q9 | Should generated code be editable at all, or must teams eject first? | Merge complexity (ADR-010) | Editable with merge; eject recommended |
| Q10 | Do pilots use published Figma libraries across files today? | Multi-file priority | Some do; P3b after MVP |
| Q11 | Do you want the agent test run (≤ $8) before or during P6? | Evidence for agent claims | During P6 |
| Q12 | Upgrade generated outputs to Storybook 11 in the MVP or after? | Risk vs agent features | After (P6) |

## Drupal (for the future client)

| # | Question | Changes |
| --- | --- | --- |
| Q13 | Drupal version, and do they use Canvas (Experience Builder) or Layout Builder? | SDC wrapper details |
| Q14 | Are JavaScript-dependent components acceptable (Web Components), or is no-JS rendering required? | Approach C vs B |
| Q15 | Is SEO for component content important (Shadow DOM)? | P-12 priority |
| Q16 | Do they need Drupal form elements built from our controls? | P-13 |

## Code → Figma

| # | Question | Changes |
| --- | --- | --- |
| Q17 | Which code changes matter most to designers: tokens, API, or new components? | Phase 5 order |
| Q18 | Should rejected code → Figma items block anything, or just show drift? | Policy |
