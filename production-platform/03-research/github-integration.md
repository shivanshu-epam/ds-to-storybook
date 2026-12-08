# Research: GitHub integration

Research date: 7 Dec 2026.

## 1. Today (existing, checked)

| Piece | Detail |
| --- | --- |
| Workflow | `.github/workflows/ds-sync.yml`: weekday cron + manual; `permissions: contents: write, pull-requests: write` |
| Auth | Actions `GITHUB_TOKEN`; Figma `FIGMA_TOKEN` secret; optional `ANTHROPIC_API_KEY` |
| PRs | `peter-evans/create-pull-request@v8`, branch `ds-sync/figma-update`, labels by change kind |
| Checks | Typecheck, story tests per mode, visual, quality, triage in the same job |
| Limit | Trigger is time-based; the application can't start it, read its state, or tie it to an approval |

## 2. Options (verified)

| Option | Identity | Token life | Rate limit | Webhooks | Fit |
| --- | --- | --- | --- | --- | --- |
| **GitHub App** | Acts as the app on installed repos; fine-grained permissions | Installation token **1 hour** (Octokit refreshes) | **≥ 5,000/h** per installation, +50/h per repo above 20, max 12,500; 15,000 on Enterprise Cloud | ✓ app webhooks | **Recommended** |
| OAuth App | Acts as a user; broad scopes | Long-lived | 5,000/h per user | Repo webhooks need admin | Worse: user-bound, coarse |
| PAT / Actions token | User or workflow | Varies | — | — | Keep for the Actions-only path |

Notes: from 27 Apr 2026 installation tokens roll out in a new stateless format (`ghs_APPID_JWT`), so don't assume a 40-char length. ([installation auth](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation), [rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), [best practices](https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app))

## 3. Recommended split (ADR-014)

| Responsibility | Where it runs | Why |
| --- | --- | --- |
| Generate the change (engine) | Platform worker (or the customer's Action) | Same engine either way |
| Create branch, commit tree, open/update PR | **GitHub App** via REST (Git Data API: blobs, tree, commit, ref) | No checkout needed; atomic commit |
| Tests, visual, quality, triage | **Customer's GitHub Actions** on `pull_request` | Their runners, their minutes, their secrets; results visible in the PR |
| Status back to the app | App webhooks: `check_suite`, `workflow_run`, `pull_request` (closed/merged) | Updates sync status |
| Merge | A person (branch protection); optional auto-merge only via existing triage rules | Principle 6 |
| Deploy Storybook | Customer's workflow on `push` to main (Pages, their hosting) | Out of scope to host |

### Minimal App permissions

| Permission | Level | Why |
| --- | --- | --- |
| Contents | Read & write | Read config/baselines, write the generated commit |
| Pull requests | Read & write | Open/update PRs, labels, body |
| Checks | Read | Show CI results |
| Actions | Read | Workflow run status |
| Metadata | Read | Required |
| Workflows | **None by default** | Writing `.github/workflows` needs it; installing our workflow becomes a PR the user merges with their own rights, or a one-time elevated grant |

## 4. Protecting developer work

See [bidirectional-sync.md](bidirectional-sync.md) §4 and ADR-010: three-way merge against the last generated commit (`base`), the developer's current file (`ours`) and the new generation (`theirs`); conflicts open the PR as draft with conflict markers listed, never resolved silently.

## 5. GitLab / others

Not in the MVP. The integration sits behind a `ScmProvider` interface (branches, commits, PRs, statuses, webhooks) so GitLab can be added.

## Sources (accessed 7 Dec 2026)

- https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation
- https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app
- https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/differences-between-github-apps-and-oauth-apps
- https://docs.github.com/en/apps/creating-github-apps/about-creating-github-apps/best-practices-for-creating-a-github-app
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
