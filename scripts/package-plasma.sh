#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN_ID="io.github.amir_azzam.tuckisland"
PKG_DIR="$ROOT/plasma/package"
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

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"

node "$ROOT/scripts/sync-plasma-core.mjs" --check

ARCHIVE="$OUT_DIR/$PLUGIN_ID.plasmoid"
rm -f "$ARCHIVE"

(
  cd "$PKG_DIR"
  zip -q -r "$ARCHIVE" metadata.json contents
)

LISTING="$(unzip -Z1 "$ARCHIVE")"

REQUIRED=(
  metadata.json
  contents/config/main.xml
  contents/config/config.qml
  contents/ui/main.qml
  contents/ui/CompactPill.qml
  contents/ui/ExpandedCard.qml
  contents/ui/PlasmaSources.qml
  contents/ui/TuckStage.qml
  contents/ui/GlyphIcon.qml
  contents/ui/IslandButton.qml
  contents/ui/IslandSlider.qml
  contents/ui/WaveBars.qml
  contents/ui/cards/HomeCard.qml
  contents/ui/cards/MediaCard.qml
  contents/ui/cards/MonthCard.qml
  contents/ui/cards/AppsCard.qml
  contents/ui/cards/NotificationsCard.qml
  contents/ui/cards/UtilityCard.qml
  contents/ui/cards/SettingsCard.qml
  contents/ui/config/ConfigGeneral.qml
  contents/code/island.mjs
  contents/code/conductor.mjs
  contents/code/tuck.mjs
  contents/code/tuckCanvas.mjs
  contents/code/plasmaHelpers.mjs
  contents/code/tokens.mjs
)

for icon in "$ROOT/extension/icons"/*.svg; do
  REQUIRED+=("contents/icons/$(basename "$icon")")
done

for entry in "${REQUIRED[@]}"; do
  if ! printf '%s\n' "$LISTING" | grep -Fxq "$entry"; then
    echo "missing required plasmoid entry: $entry" >&2
    exit 1
  fi
done

SIZE="$(stat -c%s "$ARCHIVE")"
echo "Plasmoid: $ARCHIVE"
echo "Size: $SIZE bytes"
sha256sum "$ARCHIVE"
