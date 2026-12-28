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

AUTOSTART_SAVED=0
if command -v gsettings >/dev/null 2>&1 && command -v python3 >/dev/null 2>&1; then
  ENABLED_RAW="$(gsettings get org.gnome.shell enabled-extensions)"
  DISABLED_RAW="$(gsettings get org.gnome.shell disabled-extensions)"
  NEXT_ENABLED="$(python3 -c '
import sys
from gi.repository import GLib
variant = GLib.Variant.parse(GLib.VariantType.new("as"), sys.argv[1], None, None)
items = list(variant.unpack())
uuid = sys.argv[2]
if uuid not in items:
    items.append(uuid)
print(GLib.Variant("as", items).print_(True))
' "$ENABLED_RAW" "$UUID")"
  NEXT_DISABLED="$(python3 -c '
import sys
from gi.repository import GLib
variant = GLib.Variant.parse(GLib.VariantType.new("as"), sys.argv[1], None, None)
items = [item for item in variant.unpack() if item != sys.argv[2]]
print(GLib.Variant("as", items).print_(True))
' "$DISABLED_RAW" "$UUID")"
  gsettings set org.gnome.shell disable-user-extensions false
  gsettings set org.gnome.shell disabled-extensions "$NEXT_DISABLED"
  gsettings set org.gnome.shell enabled-extensions "$NEXT_ENABLED"
  AUTOSTART_SAVED=1
fi

LIVE_ENABLED=0
if command -v gnome-extensions >/dev/null 2>&1; then
  if gnome-extensions enable "$UUID"; then
    LIVE_ENABLED=1
    echo "Enabled $UUID"
  fi
fi

if [[ "$LIVE_ENABLED" -eq 0 && "$AUTOSTART_SAVED" -eq 0 ]]; then
  echo "Copied extension to $DEST, but failed to persist auto-start settings." >&2
  exit 1
fi

if [[ "$LIVE_ENABLED" -eq 0 ]]; then
  echo "Extension copied and configured for auto-start on next login; current Shell session was not reachable yet."
fi

echo "Installed Dynamic Island to $DEST"
echo "On Wayland, log out and log back in so GNOME Shell loads the updated extension code."
