#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="dynamic-island@fedora.local"
DEST="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/$UUID"

updated_extensions() {
  gjs -c '
const { GLib } = imports.gi;
const [raw, uuid, action] = ARGV;
const items = GLib.Variant.parse(new GLib.VariantType("as"), raw, null, null).deepUnpack();
if (action === "enable" && !items.includes(uuid))
    items.push(uuid);
const next = action === "unblock" ? items.filter(item => item !== uuid) : items;
print(new GLib.Variant("as", next).print(true));
' "$1" "$UUID" "$2"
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

ENABLED_RAW="$(gsettings get org.gnome.shell enabled-extensions)"
DISABLED_RAW="$(gsettings get org.gnome.shell disabled-extensions)"
NEXT_ENABLED="$(updated_extensions "$ENABLED_RAW" enable)"
NEXT_DISABLED="$(updated_extensions "$DISABLED_RAW" unblock)"

mkdir -p "$(dirname "$DEST")"
STAGE="$(mktemp -d "$(dirname "$DEST")/.$UUID.XXXXXXXX")"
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

if ! command -v parec >/dev/null 2>&1; then
  echo "Warning: parec is missing, so the media wave stays still. Install it with: sudo dnf install pulseaudio-utils" >&2
fi

echo "Installed Dynamic Island to $DEST"
echo "On Wayland, log out and log back in so GNOME Shell loads the updated extension code."
