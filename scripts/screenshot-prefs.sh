#!/usr/bin/env bash
set -euo pipefail
ulimit -c 0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="tuck-island@amir-azzam.github.io"
OUTPUT="${ISLAND_PREFS_PNG:-$ROOT/artifacts/screenshots/12-preferences.png}"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/island-prefs.XXXXXX")"
SYSTEM_BUS_PID=""

cleanup() {
  if [[ -n "$SYSTEM_BUS_PID" ]]; then
    kill "$SYSTEM_BUS_PID" 2>/dev/null || true
  fi
  if [[ -n "${ISLAND_KEEP_WORK:-}" ]]; then
    echo "work directory kept at $WORK"
  else
    rm -rf "$WORK" 2>/dev/null || true
  fi
}
trap cleanup EXIT

mkdir -p "$WORK/home" "$WORK/config" "$WORK/cache" "$WORK/run" "$(dirname "$OUTPUT")"
chmod 700 "$WORK/run"
rm -f "$OUTPUT"
rm -f "${OUTPUT%.png}-chooser.png" "${OUTPUT%.png}-no-apps.png"

EXTENSION_DIR="$WORK/data/gnome-shell/extensions/$UUID"
mkdir -p "$EXTENSION_DIR"
cp -a "$ROOT/extension/." "$EXTENSION_DIR/"
glib-compile-schemas --strict "$EXTENSION_DIR/schemas"

SYSTEM_BUS="unix:path=$WORK/system-bus"
SYSTEM_BUS_PID="$(dbus-daemon --session --fork --nopidfile --address="$SYSTEM_BUS" --print-pid=1)"

RESULT="$WORK/result.json"
LOG="$WORK/shell.log"

SESSION='
set -euo pipefail
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell disabled-extensions "[]"
gsettings set org.gnome.shell enabled-extensions "[\"$ISLAND_UUID\"]"
gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.desktop.interface enable-hot-corners false
exec gnome-shell --headless --no-x11 --wayland-display "$WAYLAND_DISPLAY" \
  --virtual-monitor 1280x1024 --automation-script "$ISLAND_PROBE"
'

STATUS=0
env -i \
  PATH="$PATH" \
  LANG="${LANG:-en_US.UTF-8}" \
  HOME="$WORK/home" \
  XDG_CONFIG_HOME="$WORK/config" \
  XDG_DATA_HOME="$WORK/data" \
  XDG_CACHE_HOME="$WORK/cache" \
  XDG_RUNTIME_DIR="$WORK/run" \
  XDG_SESSION_TYPE=wayland \
  XDG_CURRENT_DESKTOP=GNOME \
  WAYLAND_DISPLAY=island-prefs \
  GDK_BACKEND=wayland \
  ADW_DEBUG_COLOR_SCHEME=prefer-dark \
  GSETTINGS_BACKEND=keyfile \
  NO_AT_BRIDGE=1 \
  DBUS_SYSTEM_BUS_ADDRESS="$SYSTEM_BUS" \
  ISLAND_UUID="$UUID" \
  ISLAND_PROBE="$ROOT/scripts/render-prefs.js" \
  ISLAND_PREFS_PNG="$OUTPUT" \
  ISLAND_RESULT="$RESULT" \
  timeout --kill-after=10 90 dbus-run-session -- bash -c "$SESSION" >"$LOG" 2>&1 || STATUS=$?

fail() {
  echo "screenshot-prefs: $1" >&2
  grep -E 'JS ERROR|JS WARNING|Tuck Island|Dynamic Island|tuck-island|prefs|CRITICAL' "$LOG" | head -60 >&2 || true
  exit 1
}

[[ $STATUS -eq 0 ]] || fail "gnome-shell exited with status $STATUS"
[[ -s "$RESULT" ]] || fail "probe wrote no result"
grep -q '"ok":true' "$RESULT" || fail "$(cat "$RESULT")"
[[ -s "$OUTPUT" ]] || fail "missing screenshot $OUTPUT"
[[ -s "${OUTPUT%.png}-chooser.png" ]] || fail "missing app chooser screenshot"
[[ -s "${OUTPUT%.png}-no-apps.png" ]] || fail "missing empty chooser screenshot"

ERRORS="$(grep -E -A6 'JS ERROR|Gjs-CRITICAL|Gtk-CRITICAL|Adw-CRITICAL|Failed to open preferences' "$LOG" | grep -E "$UUID|prefs\.js|tuck-island|Gtk-CRITICAL|Adw-CRITICAL" || true)"
if [[ -n "$ERRORS" ]]; then
  printf '%s\n' "$ERRORS" | head -20 >&2 || true
  fail "the session log reports preferences errors"
fi

cat "$RESULT"
echo
echo "screenshot-prefs: $OUTPUT"
