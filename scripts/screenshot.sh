#!/usr/bin/env bash
set -euo pipefail
ulimit -c 0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="dynamic-island@fedora.local"
OUTPUT_DIR="${ISLAND_OUTPUT_DIR:-$ROOT/artifacts/screenshots}"
EXPECTED=(
  01-idle
  02-compact-media
  03-compact-timer
  04-split-media-timer
  05-osd-volume
  06-status-power
  07-status-bluetooth
  08-expanded-media
  09-expanded-timer
  09b-timer-presets
  10-timer-elapsed
  11-notice
)

WORK="$(mktemp -d "${TMPDIR:-/tmp}/island-shot.XXXXXX")"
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

mkdir -p "$WORK/home" "$WORK/config" "$WORK/cache" "$WORK/assets" "$WORK/run" "$OUTPUT_DIR"
chmod 700 "$WORK/run"
for name in "${EXPECTED[@]}"; do
  rm -f "$OUTPUT_DIR/$name.png"
done

EXTENSION_DIR="$WORK/data/gnome-shell/extensions/$UUID"
mkdir -p "$EXTENSION_DIR/schemas"
for entry in "$ROOT/extension"/*; do
  if [[ "$(basename "$entry")" != "schemas" ]]; then
    ln -s "$entry" "$EXTENSION_DIR/$(basename "$entry")"
  fi
done
cp "$ROOT/extension/schemas/"*.gschema.xml "$EXTENSION_DIR/schemas/"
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
gsettings set org.gnome.desktop.interface enable-animations true
gsettings set org.gnome.desktop.interface enable-hot-corners false
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.desktop.background picture-options none
gsettings set org.gnome.desktop.background primary-color "#3D4652"
exec gnome-shell --headless --no-x11 --wayland-display island-shot \
  --virtual-monitor 1920x1080 --automation-script "$ISLAND_PROBE"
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
  GSETTINGS_BACKEND=keyfile \
  NO_AT_BRIDGE=1 \
  DBUS_SYSTEM_BUS_ADDRESS="$SYSTEM_BUS" \
  ISLAND_UUID="$UUID" \
  ISLAND_PROBE="$ROOT/scripts/headless-probe.js" \
  ISLAND_OUTPUT_DIR="$OUTPUT_DIR" \
  ISLAND_ASSET_DIR="$WORK/assets" \
  ISLAND_RESULT="$RESULT" \
  timeout --kill-after=10 180 dbus-run-session -- bash -c "$SESSION" >"$LOG" 2>&1 || STATUS=$?

cp "$LOG" "$OUTPUT_DIR/shell.log"

fail() {
  echo "screenshot: $1" >&2
  grep -E 'island-probe|JS ERROR|JS WARNING|Dynamic Island|St-WARNING|CRITICAL' "$LOG" | head -60 >&2 || true
  echo "screenshot: full log at $OUTPUT_DIR/shell.log" >&2
  exit 1
}

[[ $STATUS -eq 0 ]] || fail "gnome-shell exited with status $STATUS"
[[ -s "$RESULT" ]] || fail "probe wrote no result"
cp "$RESULT" "$OUTPUT_DIR/result.json"

if ! grep -q '"failures": \[\]' "$RESULT"; then
  cat "$RESULT" >&2
  fail "probe assertions failed"
fi

for name in "${EXPECTED[@]}"; do
  [[ -s "$OUTPUT_DIR/$name.png" ]] || fail "missing screenshot $name.png"
done

ERRORS="$(grep -E -A4 'JS ERROR|Dynamic Island:|St-WARNING' "$LOG" | grep -E "$UUID|Dynamic Island|dynamic-island|stylesheet\.css" || true)"
if [[ -n "$ERRORS" ]]; then
  printf '%s\n' "$ERRORS" | head -20 >&2 || true
  fail "the shell log reports errors from the extension"
fi

STALE="$(grep -E 'already disposed|detached' "$LOG" || true)"
if [[ -n "$STALE" ]]; then
  printf '%s\n' "$STALE" | head -20 >&2 || true
  fail "the shell log reports disposed or detached actors"
fi

echo "screenshot: ${#EXPECTED[@]} PNGs in $OUTPUT_DIR"
