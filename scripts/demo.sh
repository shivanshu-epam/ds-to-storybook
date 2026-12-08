#!/usr/bin/env bash
# One command, Figma to a verified, agent-ready Storybook:
#   generate → story tests → Storybook (with its MCP server) → visual check → quality report.
#
#   scripts/demo.sh                    the design system in this repository (ds-sync.config.json at the root)
#   scripts/demo.sh examples/carbon    any folder with a ds-sync.config.json
#
# Options (environment): PORT (Storybook port, default 6006), SKIP_GENERATE=1, SKIP_TESTS=1, SKIP_VISUAL=1.
# Figma: the plugin export named in the config, or FIGMA_TOKEN (engine/.env is read when present).
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$(cd "${1:-$ROOT}" && pwd)"
PORT="${PORT:-6006}"
export NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}"
# A function, not a string: the paths may contain spaces.
ds() { "$ROOT/engine/node_modules/.bin/tsx" "$ROOT/engine/src/cli.ts" "$@"; }

step() { printf '\n\033[1m▶ %s\033[0m\n' "$1"; }
fail() { printf '\n\033[31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

[ -f "$PROJECT/ds-sync.config.json" ] || fail "No ds-sync.config.json in $PROJECT."
node -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' || fail "Node 22 or newer is needed (found $(node -v))."
[ -f "$ROOT/engine/.env" ] && { set -a; . "$ROOT/engine/.env"; set +a; }
if [ ! -x "$ROOT/engine/node_modules/.bin/tsx" ]; then
  step "Installing ds-sync's dependencies"
  (cd "$ROOT/engine" && npm ci --no-audit --no-fund) || fail "npm ci failed in engine/."
fi

# The Storybook to check: the code-mode one (the team's real components) when configured, else the generated React one.
STORYBOOK="$(node -e '
  const c = require(process.argv[1]).generate ?? {};
  const t = c.targets ?? [{ target: c.target ?? "react", outDir: c.outDir }];
  const pick = t.find((x) => x.target === "react-code") ?? t.find((x) => x.target === "react");
  console.log(pick ? pick.outDir : "");
' "$PROJECT/ds-sync.config.json")"
[ -n "$STORYBOOK" ] || fail "The config has no React target (react or react-code)."
SB="$PROJECT/$STORYBOOK"
cd "$PROJECT"

if [ -z "${SKIP_GENERATE:-}" ]; then
  step "1/5 Figma → Storybook (ds-sync generate)"
  ds generate || fail "Generation failed: see the messages above."
fi
[ -d "$SB" ] || fail "$STORYBOOK was not generated."

if [ ! -d "$SB/node_modules" ]; then
  step "Installing the Storybook's dependencies"
  (cd "$SB" && npm install --no-audit --no-fund) || fail "npm install failed in $STORYBOOK."
fi

if [ -z "${SKIP_TESTS:-}" ]; then
  step "2/5 Story tests: render, interactions and axe, in every Figma mode"
  # The project's own reporter when it has one (Vitest's JSON reporter fails on very large reports).
  R=json; [ -f "$SB/.storybook/test-report.ts" ] && R=./.storybook/test-report.ts
  (cd "$SB" && npx vitest run --reporter="$R" --outputFile.json=test-results.json >/dev/null 2>&1)
  node -e '
    const r = require(process.argv[1]); let p = 0, t = 0;
    for (const f of r.testResults) for (const a of f.assertionResults) { t++; if (a.status === "passed") p++; }
    console.log(`  ${p}/${t} story tests pass`);
  ' "$SB/test-results.json" || echo "  (no test results)"
fi

# A fresh Storybook every time: one that was already running has not seen the files just generated.
while curl -s -o /dev/null "http://127.0.0.1:$PORT/"; do PORT=$((PORT + 1)); done
step "3/5 Starting Storybook on port $PORT (with its MCP server for agents)"
mkdir -p "$PROJECT/.ds-sync"
(cd "$SB" && nohup npx storybook dev -p "$PORT" --no-open --ci > "$PROJECT/.ds-sync/storybook.log" 2>&1 &)
for _ in $(seq 1 90); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 2; done
curl -s -o /dev/null "http://127.0.0.1:$PORT/" || fail "Storybook did not start: see .ds-sync/storybook.log."
# The first request builds the preview: wait for the story index before checking anything.
for _ in $(seq 1 60); do curl -s "http://127.0.0.1:$PORT/index.json" | grep -q '"entries"' && break; sleep 2; done

if [ -z "${SKIP_VISUAL:-}" ] && [ -f "$SB/visual-manifest.json" ]; then
  step "4/5 Visual check: every Figma variant against its Storybook render"
  ds visual --dir "$STORYBOOK" --url "http://127.0.0.1:$PORT" | sed 's/^· /  /' || echo "  The visual check did not finish: see the messages above."
else
  step "4/5 Visual check: skipped (code mode has no Figma variant renders to compare yet, or SKIP_VISUAL is set)"
fi

step "5/5 Quality report"
ds quality --dir "$STORYBOOK" | sed 's/^· /  /'

cat <<EOF

$(printf '\033[1m')Ready.$(printf '\033[0m')
  Quality report  http://localhost:$PORT/?path=/docs/introduction-quality-report--docs
  Storybook       http://localhost:$PORT
  MCP for agents  http://localhost:$PORT/mcp   (claude mcp add --transport http ds-storybook http://localhost:$PORT/mcp)
  Agent guide     $STORYBOOK/AGENTS.md   Contract: $STORYBOOK/contract.json
  Visual report   .ds-sync/visual/report.html
Stop Storybook:   kill \$(lsof -ti tcp:$PORT)
EOF
