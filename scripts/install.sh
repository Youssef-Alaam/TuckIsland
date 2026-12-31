#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="tuck-island@amir-azzam.github.io"
LEGACY_UUID="dynamic-island@fedora.local"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
EXT_BASE="$DATA_HOME/gnome-shell/extensions"
DEST="$EXT_BASE/$UUID"
LEGACY_DEST="$EXT_BASE/$LEGACY_UUID"
AUTOUPDATE=1

for arg in "$@"; do
  if [[ "$arg" == "--no-autoupdate" ]]; then
    AUTOUPDATE=0
  else
    echo "usage: $0 [--no-autoupdate]" >&2
    exit 2
  fi
done

updated_extensions() {
  gjs -c '
const { GLib } = imports.gi;
const [raw, uuid, legacy, action] = ARGV;
let items = GLib.Variant.parse(new GLib.VariantType("as"), raw, null, null).deepUnpack();
items = items.filter(item => item !== legacy);
if (action === "enable" && !items.includes(uuid))
    items.push(uuid);
const next = action === "unblock" ? items.filter(item => item !== uuid) : items;
print(new GLib.Variant("as", next).print(true));
' "$1" "$UUID" "$LEGACY_UUID" "$2"
}

save_setting() {
  local saved
  gsettings set org.gnome.shell "$1" "$2"
  saved="$(gsettings get org.gnome.shell "$1")"
  if [[ "$saved" == "[]" ]]; then
    saved="@as []"
  fi
  if [[ "$saved" != "$2" ]]; then
    echo "Could not persist org.gnome.shell $1." >&2
    exit 1
  fi
}

if command -v gnome-extensions >/dev/null 2>&1; then
  gnome-extensions disable "$LEGACY_UUID" >/dev/null 2>&1 || true
fi
if [[ -e "$LEGACY_DEST" || -L "$LEGACY_DEST" ]]; then
  rm -rf -- "$LEGACY_DEST"
fi

ENABLED_RAW="$(gsettings get org.gnome.shell enabled-extensions)"
DISABLED_RAW="$(gsettings get org.gnome.shell disabled-extensions)"
NEXT_ENABLED="$(updated_extensions "$ENABLED_RAW" enable)"
NEXT_DISABLED="$(updated_extensions "$DISABLED_RAW" unblock)"

mkdir -p "$EXT_BASE"
STAGE="$(mktemp -d "$EXT_BASE/.$UUID.XXXXXXXX")"
trap 'rm -rf -- "$STAGE"' EXIT
cp -a "$ROOT/extension/." "$STAGE/"
chmod -R u+rwX "$STAGE"
glib-compile-schemas --strict "$STAGE/schemas"

if [[ -e "$DEST" || -L "$DEST" ]]; then
  mv --exchange --no-copy -T -- "$STAGE" "$DEST"
else
  mv --no-copy -T -- "$STAGE" "$DEST"
fi

save_setting disable-user-extensions false
save_setting disabled-extensions "$NEXT_DISABLED"
save_setting enabled-extensions "$NEXT_ENABLED"

if command -v gnome-extensions >/dev/null 2>&1 && gnome-extensions enable "$UUID"; then
  echo "Enabled $UUID"
else
  echo "Configured $UUID for auto-start on next login."
fi

if [[ "$AUTOUPDATE" -eq 1 && -f "$ROOT/scripts/update.sh" ]]; then
  mkdir -p "$DATA_HOME/tuck-island"
  cp "$ROOT/scripts/update.sh" "$DATA_HOME/tuck-island/update.sh"
  chmod 755 "$DATA_HOME/tuck-island/update.sh"
  bash "$DATA_HOME/tuck-island/update.sh" --enable-timer
fi

if ! command -v parec >/dev/null 2>&1; then
  if command -v dnf >/dev/null 2>&1; then
    echo "Warning: parec is missing, so the media wave stays still. Install it with: sudo dnf install pulseaudio-utils" >&2
  elif command -v apt >/dev/null 2>&1; then
    echo "Warning: parec is missing, so the media wave stays still. Install it with: sudo apt install pulseaudio-utils" >&2
  else
    echo "Warning: parec is missing, so the media wave stays still. Install pulseaudio-utils from your package manager." >&2
  fi
fi

echo "Installed Tuck Island to $DEST"
echo "On Wayland, log out and log back in so GNOME Shell loads the updated extension code."
