# MVP scope

**Goal:** a real design team runs **Figma change → designer approval → PR → merge** weekly, without the terminal, with no developer work lost. **Phases:** P0–P4 (~16–20 weeks with 2 engineers).

## In

| Area | MVP feature | Reuses |
| --- | --- | --- |
| Deployment | Local (`npx … studio`) and single-team Docker image; SQLite by default | Studio server, JobRunner |
| Login | Local session token; self-hosted: "Sign in with GitHub" via the GitHub App's user authorisation; two roles (admin, member) | Studio auth |
| Projects | Many projects; **one Figma file per project** (multi-file data model in place) | `buildConfig` |
| Figma | Plugin v2: pairing, Changes tab, approve/reject per component set, online send or offline `@2` zip; `@1` export kept | Plugin export code |
| Registry | Read-only list and detail (Figma source, props, variants, tokens, Storybook, status, last synced, quality) | IR, contract, quality |
| Change sets | Item-level, hash-bound approvals; apply approved only; baselines committed | `diffIR`, triage |
| Generation | Approved sets → generate (incremental where possible) → tests (sharded, per changed component) → visual → quality | Engine |
| Developer safety | Generated-file markers; three-way merge; eject to code mode; draft PR on conflict | Code mode, enhance mode |
| GitHub | App install, branch, single commit, PR with summary/triage/quality, status (webhook or polling), revert sync | Triage, change summary |
| Dashboards | Global dashboard, project overview, sync dashboard, quality history, jobs | Quality, jobs |
| AI | Existing proposals in the app with caps and approvals | interpret, usage, map |

## Out (and when)

| Feature | When |
| --- | --- |
| OIDC, 5 roles, audit UI, Postgres, multi-replica | P2b |
| Code → Figma | P5 |
| Storybook 11 / skills / WC MCP / Code Connect | P6 |
| Multiple Figma files per project | P3b |
| Drupal | P7 |
| Reverse engineering | P8 |
| SaaS | After P2b, if customers ask |

## MVP success criteria

| Criterion | Measure |
| --- | --- |
| Terminal-free | Pilot team completes journeys 1–3 and 7 without the CLI |
| Safety | 0 unapproved items in PRs; 0 developer-owned lines overwritten (automated checks) |
| Scale | Carbon full build ≤ 60 min; incremental ≤ 10 min |
| Quality | Gates shown per run; no regression in Design System AI's gates |
| Adoption | Pilot syncs weekly for 4 weeks |
