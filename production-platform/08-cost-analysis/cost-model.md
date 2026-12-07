# Cost model

Prices are **estimates to verify** (cloud and CI prices change). Measured numbers come from the project (Blade, Design System AI, Carbon). Monthly costs in USD.

## 1. Unit costs

| Item | Unit cost | Basis |
| --- | --- | --- |
| Deterministic engine (read, generate, test, visual, quality) | $0 | Runs on customer compute |
| Figma via plugin export | $0 | Every plan; uses existing seats |
| Figma REST | $0 within rate limits | Seat × plan tiers |
| AI `interpret` (names, descriptions) | ~$0.22 / component, one-off | Measured: Blade 28 components, $6.05 |
| AI `usage` (guidance) | ~$0.27 / component, one-off | Measured: Design System AI |
| AI `map` (code mode gaps) | ~$0.2–0.3 / component (estimate) | Carbon drafted in a session at $0 extra |
| Agent test | ≤ $0.50 / screen cap | Design System AI: 16 screens ≤ $8 |
| AI re-runs | Only for sets whose hash changed | Existing design |
| GitHub Actions (private repos) | Included minutes per plan (e.g. 2,000/month on Free, more on Team); then per Linux minute (verify current rate) | GitHub billing |
| VM (4 vCPU / 8 GB) | ~$30–80 | Typical cloud list prices |
| Managed PostgreSQL (small) | ~$0–50 | Free tiers exist; small paid instances |
| Object storage | ~$0.02 / GB-month | S3-class |
| Chromatic (optional) | Free 5,000 snapshots/month; paid above | Chromatic pricing (7 Dec 2026) |
| Code Connect (optional) | Requires Figma plan tier (sources disagree: Professional+ vs Org/Enterprise) | Customer's Figma plan |

## 2. Scenarios (customer's costs, self-hosted or local)

| Item | **Small** (1 system, ~30 components, 1 file, 3 users, local mode) | **Medium** (2 systems, ~120 components, 3 files, 15 users, self-hosted) | **Enterprise** (5 systems incl. Carbon-size, 20 files, 100 users, HA self-hosted) |
| --- | --- | --- | --- |
| Hosting (server + workers) | $0 (laptop) | $40–80 (1 VM: server + 1 worker) | $300–600 (2 servers + 4 workers) |
| Database | $0 (SQLite) | $0–30 (same VM or small managed) | $100–300 (managed HA) |
| Storage | $0 | $1–5 | $20–50 |
| Background jobs | $0 (in-process) | $0 (Postgres queue) | $0 (Postgres queue) |
| Figma API | $0 | $0 | $0 (plugin); REST within limits |
| GitHub API | $0 | $0 | $0 (App limits 5,000–15,000 req/h) |
| CI minutes | $0 (within free minutes: ~4 PRs × 10 min) | $0–20 (~20 PRs × 25 min) | $50–150 (~60 PRs × 60 sharded min, verify rates) |
| AI, one-off (onboarding) | ~$15 | ~$60 | ~$300–500 |
| AI, ongoing | ~$1–5 | ~$5–20 | ~$30–100 (+ agent tests $8–40 each, on demand) |
| Monitoring | $0 | $0 (self) | $0–200 |
| Third parties (optional) | — | Chromatic free tier | Chromatic paid, Code Connect plan |
| **Unavoidable total / month** | **$0** | **~$40–130** | **~$500–1,300** |
| **Optional** | AI | AI, Chromatic | AI, Chromatic, Code Connect plan, error tracking SaaS |

## 3. What runs without AI (everything except proposals)

| Feature | Without AI |
| --- | --- |
| Generation, tests, visual, quality, change sets, approvals, PRs, registry, ownership/merge, code → Figma detection and classification, Drupal adapter | ✓ |
| Names/descriptions for Figma-only systems | Figma names used as-is (today's behaviour) |
| Usage guidance | Not written (Sourced gate shows the gap) |
| Code map gaps | Name matching only; gaps listed for a person |
| Conflict explanation | Side-by-side values only |
| Agent test | Not available (needs an agent) |

## 4. Vendor costs (if we run SaaS later)

| Item | Driver | Mitigation |
| --- | --- | --- |
| Workers (Chromium) | Builds per month × duration | Incremental builds; sharding; customer CI runs checks |
| Storage | Exports with renders | Dedup by hash; retention |
| AI | Pass-through or customer key | Default: customer's own key (no margin risk) |

**Do not trade accuracy for cost:** visual and story tests stay on every applied change set (incrementally), never sampled.
