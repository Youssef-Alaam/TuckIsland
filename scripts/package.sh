#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UUID="tuck-island@amir-azzam.github.io"
OUT_DIR="$ROOT/dist"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --out-dir)
      if [[ $# -lt 2 ]]; then
        echo "usage: $0 [--out-dir <dir>]" >&2
        exit 2
      fi
      OUT_DIR="$2"
      shift 2
      ;;
    --out-dir=*)
      OUT_DIR="${1#--out-dir=}"
      shift
      ;;
    *)
      echo "unknown option: $1" >&2
      echo "usage: $0 [--out-dir <dir>]" >&2
      exit 2
      ;;
  esac
done

if [[ -z "$OUT_DIR" ]]; then
  echo "out dir must not be empty" >&2
  exit 2
fi

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

if [[ ! -f "$ROOT/extension/metadata.json" ]]; then
  echo "missing extension/metadata.json" >&2
  exit 1
fi

glib-compile-schemas "$ROOT/extension/schemas"

gnome-extensions pack "$ROOT/extension" \
  --force \
  --out-dir "$OUT_DIR" \
  --schema="schemas/org.gnome.shell.extensions.tuck-island.gschema.xml" \
  --extra-source=core \
  --extra-source=icons \
  --extra-source=shell \
  --extra-source=sources

ZIP="$OUT_DIR/$UUID.shell-extension.zip"

if [[ ! -f "$ZIP" ]]; then
  echo "expected bundle not found: $ZIP" >&2
  exit 1
fi

zip -q -d "$ZIP" schemas/gschemas.compiled >/dev/null 2>&1 || true

LISTING="$(unzip -Z1 "$ZIP")"

REQUIRED=(
  metadata.json
  extension.js
  stylesheet.css
  schemas/org.gnome.shell.extensions.tuck-island.gschema.xml
  core/island.js
  core/pins.js
  core/spring.js
  core/calendar.js
  core/controls.js
  core/glyphs.js
  core/feed.js
  core/remote.js
  core/scrollAxis.js
  core/spectrum.js
  core/clips.js
  core/todos.js
  core/tuck.js
  core/urlDrop.js
  shell/dropTarget.js
  shell/shelf.js
  shell/lists.js
  shell/scroll.js
  shell/home.js
  shell/icons.js
  shell/month.js
  shell/notifications.js
  shell/pager.js
  shell/slider.js
  sources/apps.js
  sources/audio.js
  sources/clipboard.js
  sources/utility.js
  sources/layouts.js
  sources/live.js
  sources/notifications.js
  sources/session.js
  sources/sliders.js
  sources/toggles.js
  shell/surface.js
  shell/topBar.js
  shell/tuck.js
  shell/tuckArt.js
  shell/wave.js
  shell/webDrop.js
  sources/desk.js
  sources/web.js
  icons/di-globe-symbolic.svg
  icons/di-search-symbolic.svg
)

if [[ -f "$ROOT/extension/prefs.js" ]]; then
  REQUIRED+=("prefs.js")
fi

for icon in "$ROOT/extension/icons"/*.svg; do
  REQUIRED+=("icons/$(basename "$icon")")
done

for entry in "${REQUIRED[@]}"; do
  if ! printf '%s\n' "$LISTING" | grep -Fxq "$entry"; then
    echo "missing required bundle entry: $entry" >&2
    exit 1
  fi
done

if printf '%s\n' "$LISTING" | grep -Eq '^(tests|scripts|artifacts)/'; then
  echo "bundle contains forbidden paths" >&2
  printf '%s\n' "$LISTING" | grep -E '^(tests|scripts|artifacts)/' >&2
  exit 1
fi

SIZE="$(stat -c%s "$ZIP")"

echo "Bundle: $ZIP"
echo "Size: $SIZE bytes"
sha256sum "$ZIP"
