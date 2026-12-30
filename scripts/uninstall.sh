#!/usr/bin/env bash
set -euo pipefail

UUID="tuck-island@amir-azzam.github.io"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

PARTIAL=0
if ! command -v gnome-extensions >/dev/null 2>&1; then
  echo "gnome-extensions is missing. Could not disable $UUID in this session." >&2
  PARTIAL=1
elif ! gnome-extensions disable "$UUID"; then
  echo "Could not disable $UUID in this session." >&2
  PARTIAL=1
fi

if ! rm -rf -- "$DEST" || [[ -e "$DEST" || -L "$DEST" ]]; then
  echo "Could not remove $DEST. Settings were left in place." >&2
  exit 1
fi

if ! command -v dconf >/dev/null 2>&1; then
  echo "dconf is missing. Settings were left in place." >&2
  PARTIAL=1
elif ! dconf reset -f /org/gnome/shell/extensions/tuck-island/; then
  echo "Could not reset settings for $UUID." >&2
  PARTIAL=1
fi

if [[ "$PARTIAL" -ne 0 ]]; then
  echo "Removed $DEST. Cleanup was incomplete." >&2
  exit 1
fi
echo "Removed $UUID and reset its settings."
