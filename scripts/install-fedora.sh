#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="dynamic-island@fedora.local"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

glib-compile-schemas "$ROOT/extension/schemas"

mkdir -p "$(dirname "$DEST")"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -a "$ROOT/extension/." "$DEST/"

if command -v gnome-extensions >/dev/null 2>&1; then
  if gnome-extensions enable "$UUID"; then
    echo "Enabled $UUID"
  else
    echo "Extension copied; enable it after logging into GNOME Shell with: gnome-extensions enable $UUID"
  fi
else
  echo "gnome-extensions not found; copied extension to $DEST"
fi

echo "Installed Dynamic Island to $DEST"
echo "On Wayland, log out and log back in so GNOME Shell loads the updated extension code."
