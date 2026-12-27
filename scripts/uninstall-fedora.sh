#!/usr/bin/env bash
set -euo pipefail

UUID="dynamic-island@fedora.local"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "$UUID" >/dev/null 2>&1 || true
fi

rm -rf "$DEST"

if command -v dconf >/dev/null 2>&1; then
  dconf reset -f /org/gnome/shell/extensions/dynamic-island/ >/dev/null 2>&1 || true
fi

echo "Removed $UUID and reset its settings."
