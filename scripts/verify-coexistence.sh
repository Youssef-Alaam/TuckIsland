#!/usr/bin/env bash
set -euo pipefail
ulimit -c 0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="tuck-island@amir-azzam.github.io"
BLUR_UUID="blur-my-shell@aunetx"
BLUR_SOURCE="${ISLAND_BLUR_SOURCE:-$HOME/.local/share/gnome-shell/extensions/$BLUR_UUID}"
OUTPUT_DIR="${ISLAND_OUTPUT_DIR:-$ROOT/artifacts/screenshots}"
SHOT="13-blur-my-shell-coexistence"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/island-coexist.XXXXXX")"
SYSTEM_BUS_PID=""
SESSION_PID=""

cleanup() {
  if [[ -n "$SESSION_PID" ]]; then
    kill -KILL -- "-$SESSION_PID" 2>/dev/null || true
  fi
  if [[ -n "$SYSTEM_BUS_PID" ]]; then
    kill "$SYSTEM_BUS_PID" 2>/dev/null || true
  fi
  if [[ -n "${ISLAND_KEEP_WORK:-}" ]]; then
    echo "work directory kept at $WORK"
  else
    rm -rf "${WORK:?}" 2>/dev/null || true
  fi
}
trap cleanup EXIT

EXTENSIONS="$WORK/data/gnome-shell/extensions"
mkdir -p "$WORK/home" "$WORK/config" "$WORK/cache" "$WORK/assets" "$WORK/run" "$OUTPUT_DIR" "$EXTENSIONS/$UUID"
chmod 700 "$WORK/run"

cp -rL "$ROOT/extension/." "$EXTENSIONS/$UUID/"
glib-compile-schemas --strict "$EXTENSIONS/$UUID/schemas"

ENABLED="['$UUID']"
WITH_BLUR=""
if [[ -f "$BLUR_SOURCE/metadata.json" ]]; then
  cp -rL "$BLUR_SOURCE" "$EXTENSIONS/$BLUR_UUID"
  ENABLED="['$BLUR_UUID', '$UUID']"
  WITH_BLUR=1
  rm -f "${OUTPUT_DIR:?}/${SHOT:?}.png"
fi

SYSTEM_BUS="unix:path=$WORK/system-bus"
SYSTEM_BUS_PID="$(dbus-daemon --session --fork --nopidfile --address="$SYSTEM_BUS" --print-pid=1)"

RESULT="$WORK/result.json"
LOG="$WORK/shell.log"

SESSION='
set -euo pipefail
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell disabled-extensions "[]"
gsettings set org.gnome.shell enabled-extensions "$ISLAND_ENABLED"
gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
gsettings set org.gnome.desktop.interface enable-animations true
gsettings set org.gnome.desktop.interface enable-hot-corners false
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
exec gnome-shell --headless --no-x11 --wayland-display island-coexist \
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
  ISLAND_ENABLED="$ENABLED" \
  ISLAND_WITH_BLUR="$WITH_BLUR" \
  ISLAND_PROBE="$ROOT/scripts/coexistence-probe.js" \
  ISLAND_SHOT="$OUTPUT_DIR/$SHOT.png" \
  ISLAND_ASSET_DIR="$WORK/assets" \
  ISLAND_RESULT="$RESULT" \
  timeout --kill-after=10 120 dbus-run-session -- bash -c "$SESSION" >"$LOG" 2>&1 &
SESSION_PID=$!
wait "$SESSION_PID" || STATUS=$?

cp "$LOG" "$OUTPUT_DIR/coexistence.log"

fail() {
  echo "verify-coexistence: $1" >&2
  echo "verify-coexistence: full log at $OUTPUT_DIR/coexistence.log" >&2
  exit 1
}

grep 'island-coexist:' "$LOG" | sed 's/^.*island-coexist: //' || true

[[ $STATUS -eq 0 ]] || fail "gnome-shell exited with status $STATUS"
[[ -s "$RESULT" ]] || fail "probe wrote no result"
if ! grep -q '"failures": \[\]' "$RESULT"; then
  cat "$RESULT" >&2
  fail "probe assertions failed"
fi
if [[ -n "$WITH_BLUR" && ! -s "$OUTPUT_DIR/$SHOT.png" ]]; then
  fail "missing screenshot $SHOT.png"
fi

PROBLEMS='^\(gnome-shell:[0-9]+\): .*-(WARNING|CRITICAL|ERROR) |JS ERROR|JS WARNING|already disposed|already been disposed|detached|Tuck Island:|Dynamic Island:'
SANDBOX_NOISE='libmutter-WARNING .*There is no colord server available'
SANDBOX_NOISE+='|GNOME Shell-WARNING .*Failed to inhibit suspend: .*org\.freedesktop\.login1'
SANDBOX_NOISE+='|GNOME Shell-CRITICAL .*Could not get a proxy for user .*org\.freedesktop\.login1'
SANDBOX_NOISE+='|GNOME Shell-WARNING .*Failed to start state machine: .*this\._loginUser is null'
SANDBOX_NOISE+='|accountsservice-WARNING .*ActUserManager: user \(null\) has no username'
SANDBOX_NOISE+='|GnomeDesktop-WARNING .*Could not create transient scope .*org\.freedesktop\.systemd1'

UNEXPECTED="$(grep -E "$PROBLEMS" "$LOG" | grep -vE "$SANDBOX_NOISE" || true)"
if [[ -n "$UNEXPECTED" ]]; then
  printf '%s\n' "$UNEXPECTED" | head -30 >&2 || true
  fail "the shell log reports errors or warnings"
fi

if [[ -n "$WITH_BLUR" ]]; then
  echo "verify-coexistence: PASS with $BLUR_UUID, screenshot at $OUTPUT_DIR/$SHOT.png"
else
  echo "verify-coexistence: PASS without $BLUR_UUID, which is not installed, so coexistence was not checked"
fi
