# Risk register

Likelihood (L) and impact (I): H / M / L.

| # | Risk | L | I | Mitigation | Owner | Trigger to act |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Plugin can't identify files without `fileKey` on lower plans | M | H | Binding in shared plugin data; P-1 | Eng | P-1 fails |
| R2 | Plugin fingerprints disagree with `diffIR` → designers see wrong lists | M | M | Engine authoritative; P-3 thresholds; "confirm in app" step | Eng | > 5% disagreement |
| R3 | Carbon-size test runs still don't finish | M | H | Sharding, mode reduction, incremental; P-14 before P2 | Eng | P-14 fails |
| R4 | Three-way merge produces wrong code silently | M | H | Conservative merge (conflict on any overlap); safety tests; draft PRs | Eng | Any lost line in tests |
| R5 | Scope creep (10 objectives at once) | H | H | Phased roadmap; MVP = P0–P4 only | You | New features before MVP pilot |
| R6 | Figma API/plan changes (rate limits, plugin rules, MCP pricing) | M | M | Plugin-first; no dependency on paid tiers for core features | Eng | Figma changelog |
| R7 | Code → Figma expectations too high | H | M | Explicit 5-class model; designers apply; tasks for the rest | You | Pilot feedback |
| R8 | Self-hosting too hard for customers | M | H | One image, compose file, GitHub App manifest flow; local mode as fallback | Eng | Pilot setup > 1 day |
| R9 | Storybook 11 upgrade breaks outputs | L | M | P-6 before adopting | Eng | Test/visual regressions |
| R10 | Code Connect plan confusion | M | L | Optional; detect availability at runtime | Eng | — |
| R11 | Drupal Shadow DOM/SEO concerns block adoption | M | M | P-12 (Declarative Shadow DOM); native Twig fallback | Eng | Drupal client requirement |
| R12 | Security incident in hosted mode | L | H | Security checklist gate; pen test before SaaS | Eng | — |
| R13 | AI cost surprises | L | M | Caps per job/month; customer keys | Eng | 80% budget alerts |
| R14 | Single maintainer / bus factor (personal npm scope) | H | H | Org scope, second maintainer, documented release | You | Before first paying customer |
| R15 | Node version constraints (`node:sqlite` RC on 24.15+) | M | L | Server requires Node 24+, or `better-sqlite3` | Eng | Customer on Node 22 only |
| R16 | Unapproved change reaches a PR (trust-breaking) | L | H | Property-based safety tests; alert "sync safety breach" | Eng | Any occurrence |
