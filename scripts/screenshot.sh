#!/usr/bin/env bash
set -euo pipefail
ulimit -c 0

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="tuck-island@amir-azzam.github.io"
OUTPUT_DIR="${ISLAND_OUTPUT_DIR:-$ROOT/artifacts/screenshots}"

if [[ -z "${ISLAND_SUITE:-}" ]]; then
  lane() {
    local status=0
    for suite in "$@"; do
      ISLAND_SUITE="$suite" bash "$0" || status=1
    done
    return "$status"
  }
  PIDS=()
  lane hidpi feed drop &
  PIDS+=("$!")
  lane shelf actions floors tuck &
  PIDS+=("$!")
  lane system exits pages wave &
  PIDS+=("$!")
  lane activity media utility monitors &
  PIDS+=("$!")
  STATUS=0
  for pid in "${PIDS[@]}"; do
    wait "$pid" || STATUS=1
  done
  exit "$STATUS"
fi

SUITE="$ISLAND_SUITE"
MONITORS="1920x1080"
LIMIT=120
case "$SUITE" in
  shelf)
    EXPECTED=(
      01-idle 01b-peek 01c-empty-shelf 01d-dash-drop 01e-grid-drop 01f-duplicate
      01g-shelf-two 01h-shelf-four 01i-full 01j-remove
    )
    ;;
  activity)
    EXPECTED=(
      02b-paused 02c-source-icon 03-compact-timer 04-split-media-timer
      05-osd-volume 05b-microphone 05c-brightness
      06-status-power 07-status-bluetooth
      09b-timer-presets 10-timer-elapsed 11-notice
    )
    ;;
  media)
    EXPECTED=(
      08-expanded-media 08b-scrub 08c-calendar 09-expanded-timer
      15-motion-{000,080,170,260,420}
    )
    ;;
  pages)
    EXPECTED=(
      08d-nothing-playing
      16-time-home 16b-time-24h
      20-swipe-050
    )
    ;;
  utility)
    EXPECTED=(
      17-todo-empty 17b-todo-typing 17c-todo-list
      18-clipboard-empty 18b-clipboard-history
      19-settings-timer 19b-settings-todo 19c-settings-clipboard
    )
    ;;
  actions)
    EXPECTED=(
      21-home-actions 21b-home-actions-minimal 21c-home-actions-arabic 21d-home-actions-toggled
    )
    ;;
  floors)
    EXPECTED=(21e-floor-turn)
    ;;
  system)
    EXPECTED=(22-media-mixer 22b-media-muted-live)
    ;;
  exits)
    EXPECTED=()
    ;;
  drop)
    LIMIT=240
    EXPECTED=(25-drop-url 25b-drop-search)
    ;;
  wave)
    EXPECTED=(02-compact-media 02d-wave-frame)
    ;;
  tuck)
    EXPECTED=(
      26-tuck-{sleep,listen,read,dance,smile,wink,knock,sneak,popper,sparkler,firework}
      26b-tuck-reduced-motion 26c-tuck-music 26d-tuck-video 26e-tuck-paused
    )
    ;;
  feed)
    EXPECTED=(
      23-calendar 23b-calendar-other-month
      24-notifications-empty 24b-notifications 24c-notifications-scrolled
      17d-todo-scrolled
    )
    ;;
  monitors)
    MONITORS="1920x1080 1600x900"
    EXPECTED=()
    ;;
  hidpi)
    MONITORS="2560x1600"
    EXPECTED=(14-hidpi-2560x1600 14b-hidpi-home-actions 14c-hidpi-tuck)
    ;;
  *)
    echo "screenshot: unknown suite $SUITE" >&2
    exit 2
    ;;
esac
PREFIX="$SUITE-"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/island-shot.XXXXXX")"
SYSTEM_BUS_PID=""
SESSION_PID=""
AUDIO_PID=""

cleanup() {
  if [[ -n "$AUDIO_PID" ]]; then
    kill -KILL -- "-$AUDIO_PID" 2>/dev/null || true
  fi
  if [[ -n "$SESSION_PID" ]]; then
    kill -KILL -- "-$SESSION_PID" 2>/dev/null || true
  fi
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

mkdir -p "$WORK/data/applications"
printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Island Probe' 'Icon=application-x-executable' \
  "Exec=/usr/bin/touch \"$WORK/assets/activated\"" > "$WORK/data/applications/org.example.IslandProbe.desktop"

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

if [[ "$SUITE" == "drop" ]]; then
  printf '%s\n' '#!/usr/bin/env bash' "{ printf '%s|' \"\$#\" \"\$@\"; echo; } >> \"$WORK/assets/opened\"" > "$WORK/assets/chrome"
  chmod 700 "$WORK/assets/chrome"
  printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=Google Chrome' 'Icon=web-browser' \
    "Exec=\"$WORK/assets/chrome\" %U" 'MimeType=x-scheme-handler/http;x-scheme-handler/https;' \
    > "$WORK/data/applications/google-chrome.desktop"
fi

AUDIO_ENV=()
if [[ "$SUITE" == "wave" ]]; then
  AUDIO="$WORK/audio"
  mkdir -p "$AUDIO"/{run,home,state} "$AUDIO"/config/{pipewire/pipewire.conf.d,wireplumber/wireplumber.conf.d}
  chmod 700 "$AUDIO/run"
  printf '%s\n' 'wireplumber.profiles = { main = {' \
    'hardware.audio = disabled' 'hardware.bluetooth = disabled' 'hardware.video-capture = disabled' \
    'support.reserve-device = disabled' 'support.logind = disabled' 'support.portal-permissionstore = disabled' \
    '} }' > "$AUDIO/config/wireplumber/wireplumber.conf.d/50-off.conf"
  printf '%s\n' 'context.objects = [' \
    '{ factory = adapter args = { factory.name = support.null-audio-sink node.name = speakers media.class = Audio/Sink' \
    'audio.position = [ FL FR ] priority.session = 1000 object.linger = true } }' \
    '{ factory = adapter args = { factory.name = support.null-audio-sink node.name = fakemic media.class = Audio/Source/Virtual' \
    'audio.position = [ MONO ] priority.session = 1000 object.linger = true } }' \
    ']' > "$AUDIO/config/pipewire/pipewire.conf.d/50-sinks.conf"
  env -i PATH="$PATH" HOME="$AUDIO/home" XDG_CONFIG_HOME="$AUDIO/config" XDG_STATE_HOME="$AUDIO/state" \
    XDG_RUNTIME_DIR="$AUDIO/run" DBUS_SYSTEM_BUS_ADDRESS="$SYSTEM_BUS" GVFS_DISABLE_FUSE=1 \
    timeout --kill-after=5 180 dbus-run-session -- bash -c \
    'pipewire & sleep 0.5; wireplumber & sleep 1; pipewire-pulse & wait' >"$WORK/audio.log" 2>&1 &
  AUDIO_PID=$!
  for _ in {1..100}; do
    if env -i PATH="$PATH" HOME="$AUDIO/home" XDG_RUNTIME_DIR="$AUDIO/run" \
      pactl get-default-sink 2>/dev/null | grep -Fxq speakers; then
      break
    fi
    sleep 0.1
  done
  AUDIO_ENV=(PIPEWIRE_RUNTIME_DIR="$AUDIO/run" PULSE_SERVER="unix:$AUDIO/run/pulse/native")
fi

RESULT="$WORK/result.json"
LOG="$WORK/shell.log"

SESSION='
set -euo pipefail
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell disabled-extensions "[]"
gsettings set org.gnome.shell enabled-extensions "[\"$ISLAND_UUID\"]"
gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
gsettings set org.gnome.shell favorite-apps "[\"org.gnome.Nautilus.desktop\"]"
gsettings set org.gnome.desktop.interface enable-animations true
gsettings set org.gnome.desktop.interface enable-hot-corners false
gsettings set org.gnome.desktop.interface color-scheme prefer-dark
gsettings set org.gnome.desktop.background picture-options none
gsettings set org.gnome.desktop.background primary-color "#3D4652"
MONITOR_ARGS=()
for monitor in $ISLAND_MONITORS; do
  MONITOR_ARGS+=(--virtual-monitor "$monitor")
done
exec gnome-shell --headless --no-x11 --wayland-display island-shot \
  "${MONITOR_ARGS[@]}" --automation-script "$ISLAND_PROBE"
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
  ISLAND_CLI="$ROOT/scripts/islandctl.sh" \
  ISLAND_UUID="$UUID" \
  ISLAND_MONITORS="$MONITORS" \
  ISLAND_SUITE="$SUITE" \
  ISLAND_PROBE="$ROOT/scripts/headless-probe.js" \
  ISLAND_OUTPUT_DIR="$OUTPUT_DIR" \
  ISLAND_ASSET_DIR="$WORK/assets" \
  ISLAND_RESULT="$RESULT" \
  "${AUDIO_ENV[@]}" \
  timeout --kill-after=10 "$LIMIT" dbus-run-session -- bash -c "$SESSION" >"$LOG" 2>&1 &
SESSION_PID=$!
wait "$SESSION_PID" || STATUS=$?

cp "$LOG" "$OUTPUT_DIR/${PREFIX}shell.log"

fail() {
  echo "screenshot: $1" >&2
  grep -E 'island-probe|JS ERROR|JS WARNING|Dynamic Island|St-WARNING|CRITICAL' "$LOG" | head -60 >&2 || true
  echo "screenshot: full log at $OUTPUT_DIR/${PREFIX}shell.log" >&2
  exit 1
}

[[ $STATUS -eq 0 ]] || fail "gnome-shell exited with status $STATUS"
[[ -s "$RESULT" ]] || fail "probe wrote no result"
cp "$RESULT" "$OUTPUT_DIR/${PREFIX}result.json"

if ! grep -q '"failures": \[\]' "$RESULT"; then
  cat "$RESULT" >&2
  fail "probe assertions failed"
fi

for name in "${EXPECTED[@]}"; do
  [[ -s "$OUTPUT_DIR/$name.png" ]] || fail "missing screenshot $name.png"
done

ERRORS="$(grep -E -A4 'JS ERROR|Tuck Island:|Dynamic Island:|St-WARNING' "$LOG" | grep -E "$UUID|Tuck Island|Dynamic Island|tuck-island|stylesheet\.css" || true)"
if [[ -n "$ERRORS" ]]; then
  printf '%s\n' "$ERRORS" | head -20 >&2 || true
  fail "the shell log reports errors from the extension"
fi

UPSTREAM_ESCAPE_DROP='ui/dnd\\.js:454'
STALE="$(awk -v RS= -v upstream="$UPSTREAM_ESCAPE_DROP" '/already disposed|detached/ && $0 !~ upstream' "$LOG" || true)"
if [[ -n "$STALE" ]]; then
  printf '%s\n' "$STALE" | head -20 >&2 || true
  fail "the shell log reports disposed or detached actors"
fi

echo "screenshot: $SUITE passed, ${#EXPECTED[@]} PNGs in $OUTPUT_DIR"
