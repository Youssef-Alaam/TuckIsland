#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

SKIP_SCREENSHOTS=0
for arg in "$@"; do
  if [[ "$arg" == "--skip-screenshots" ]]; then
    SKIP_SCREENSHOTS=1
  fi
done

echo "[1/4] check-no-comments"
node "$ROOT/scripts/check-no-comments.mjs"

echo "[2/4] check-unslop"
node "$ROOT/scripts/check-unslop.mjs"

echo "[3/4] run-tests"
node "$ROOT/scripts/run-tests.mjs"

if [[ "$SKIP_SCREENSHOTS" -eq 1 ]]; then
  echo "[4/4] screenshots skipped"
elif [[ -x "$ROOT/scripts/screenshot.sh" ]]; then
  echo "[4/4] screenshots"
  bash "$ROOT/scripts/screenshot.sh"
else
  echo "[4/4] screenshot script not present, skipped"
fi
