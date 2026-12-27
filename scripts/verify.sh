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

TMP_PKG_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_PKG_DIR"' EXIT

echo "[1/5] check-no-comments"
node "$ROOT/scripts/check-no-comments.mjs"

echo "[2/5] check-unslop"
node "$ROOT/scripts/check-unslop.mjs"

echo "[3/5] run-tests"
node "$ROOT/scripts/run-tests.mjs"

if [[ "$SKIP_SCREENSHOTS" -eq 1 ]]; then
  echo "[4/5] screenshots skipped"
else
  if [[ -x "$ROOT/scripts/screenshot.sh" ]]; then
    echo "[4/5] screenshots"
    bash "$ROOT/scripts/screenshot.sh"
  else
    echo "[4/5] screenshot script not present, skipped"
  fi
  if [[ -x "$ROOT/scripts/verify-coexistence.sh" ]]; then
    echo "[4/5] coexistence"
    bash "$ROOT/scripts/verify-coexistence.sh"
  fi
fi

echo "[5/5] package"
bash "$ROOT/scripts/package-fedora.sh" --out-dir "$TMP_PKG_DIR"
