#!/usr/bin/env bash
set -euo pipefail

PLUGIN_ID="io.github.amir_azzam.tuckisland"

if ! command -v kpackagetool6 >/dev/null 2>&1; then
  echo "kpackagetool6 is required to remove the Plasma 6 widget." >&2
  exit 1
fi

if kpackagetool6 -t Plasma/Applet --show "$PLUGIN_ID" >/dev/null 2>&1; then
  kpackagetool6 -t Plasma/Applet -r "$PLUGIN_ID"
  echo "Removed $PLUGIN_ID"
else
  echo "$PLUGIN_ID is not installed."
fi
