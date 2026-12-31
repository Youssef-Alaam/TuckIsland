#!/usr/bin/env bash
set -euo pipefail

REPO="${TUCK_UPDATE_REPO:-amir-azzam/TuckIsland}"
API_URL="${TUCK_RELEASE_API_URL:-https://api.github.com/repos/$REPO/releases/latest}"
GNOME_UUID="tuck-island@amir-azzam.github.io"
GNOME_ASSET="$GNOME_UUID.shell-extension.zip"
PLASMA_ID="io.github.amir_azzam.tuckisland"
PLASMA_ASSET="$PLASMA_ID.plasmoid"
SUMS_ASSET="SHA256SUMS.txt"

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
STATE_HOME="${XDG_STATE_HOME:-$HOME/.local/state}"
CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"

GNOME_EXT_DIR="$DATA_HOME/gnome-shell/extensions"
GNOME_DEST="$GNOME_EXT_DIR/$GNOME_UUID"
PLASMA_DEST="$DATA_HOME/plasma/plasmoids/$PLASMA_ID"
STATE_DIR="$STATE_HOME/tuck-island"
VERSION_FILE="$STATE_DIR/version"
UNIT_DIR="$CONFIG_HOME/systemd/user"
INSTALLED_UPDATER="$DATA_HOME/tuck-island/update.sh"

MODE="auto"
CHECK_ONLY=0
FORCE=0
ACTION="update"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --gnome) MODE="gnome"; shift ;;
    --plasma) MODE="plasma"; shift ;;
    --all) MODE="all"; shift ;;
    --check) CHECK_ONLY=1; shift ;;
    --force) FORCE=1; shift ;;
    --enable-timer) ACTION="enable-timer"; shift ;;
    --disable-timer) ACTION="disable-timer"; shift ;;
    *)
      echo "usage: $0 [--gnome|--plasma|--all] [--check] [--force] [--enable-timer|--disable-timer]" >&2
      exit 2
      ;;
  esac
done

enable_timer() {
  mkdir -p "$UNIT_DIR"
  local exec_path="$INSTALLED_UPDATER"
  if [[ ! -x "$exec_path" ]]; then
    exec_path="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
  fi
  cat > "$UNIT_DIR/tuck-island-update.service" <<EOF
[Unit]
Description=Update Tuck Island from GitHub Releases
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
Nice=19
IOSchedulingClass=idle
ExecStart=/usr/bin/env bash "$exec_path"
EOF
  cat > "$UNIT_DIR/tuck-island-update.timer" <<EOF
[Unit]
Description=Daily automatic update check for Tuck Island

[Timer]
OnCalendar=daily
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
  if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    systemctl --user enable --now tuck-island-update.timer >/dev/null 2>&1 || true
    echo "Enabled daily automatic updates (tuck-island-update.timer)."
  else
    echo "Installed systemd user timer files in $UNIT_DIR."
  fi
}

disable_timer() {
  if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
    systemctl --user disable --now tuck-island-update.timer >/dev/null 2>&1 || true
  fi
  rm -f "$UNIT_DIR/tuck-island-update.timer" "$UNIT_DIR/tuck-island-update.service"
  if command -v systemctl >/dev/null 2>&1 && systemctl --user status >/dev/null 2>&1; then
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
}

if [[ "$ACTION" == "enable-timer" ]]; then
  enable_timer
  exit 0
fi

if [[ "$ACTION" == "disable-timer" ]]; then
  disable_timer
  exit 0
fi

WANT_GNOME=0
WANT_PLASMA=0
case "$MODE" in
  gnome) WANT_GNOME=1 ;;
  plasma) WANT_PLASMA=1 ;;
  all) WANT_GNOME=1; WANT_PLASMA=1 ;;
  auto)
    [[ -d "$GNOME_DEST" ]] && WANT_GNOME=1
    if [[ -d "$PLASMA_DEST" ]] || { command -v kpackagetool6 >/dev/null 2>&1 && kpackagetool6 -t Plasma/Applet --show "$PLASMA_ID" >/dev/null 2>&1; }; then
      WANT_PLASMA=1
    fi
    ;;
esac

if [[ "$WANT_GNOME" -eq 0 && "$WANT_PLASMA" -eq 0 ]]; then
  echo "No Tuck Island Linux installation found."
  exit 0
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "curl is required for automatic updates." >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf -- "$TMP"' EXIT

curl -fsSL \
  -H "Accept: application/vnd.github+json" \
  -H "User-Agent: TuckIsland-Updater" \
  "$API_URL" -o "$TMP/release.json"

CURRENT_VER="0.0.0"
if [[ -f "$VERSION_FILE" ]]; then
  CURRENT_VER="$(tr -d '[:space:]' < "$VERSION_FILE")"
fi

parse_release() {
  if command -v node >/dev/null 2>&1; then
    node -e '
const fs = require("node:fs");
const [jsonPath, cur, gnomeAsset, plasmaAsset, sumsAsset, force, allowLocal] = process.argv.slice(1);
const rel = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
if (!rel || rel.draft || rel.prerelease || typeof rel.tag_name !== "string") process.exit(3);
const tag = rel.tag_name.trim();
if (tag.includes("-")) process.exit(3);
const parse = v => {
  const m = v.trim().replace(/^[vV]/, "").split("+")[0].match(/^(\d+)\.(\d+)(?:\.(\d+))?$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
};
const a = parse(cur) || [0, 0, 0];
const b = parse(tag);
if (!b) process.exit(3);
const newer = b[0] > a[0] || (b[0] === a[0] && (b[1] > a[1] || (b[1] === a[1] && b[2] > a[2])));
if (!newer && force !== "1") process.exit(10);
const allowed = url => {
  if (allowLocal === "1" && url.startsWith("file://")) return true;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (
      u.hostname === "github.com" ||
      u.hostname === "api.github.com" ||
      u.hostname === "objects.githubusercontent.com" ||
      u.hostname === "release-assets.githubusercontent.com"
    );
  } catch (_e) { return false; }
};
const find = name => {
  const hit = (rel.assets || []).find(x => x && x.name === name);
  return hit && allowed(hit.browser_download_url) ? hit.browser_download_url : "";
};
console.log([tag, find(sumsAsset), find(gnomeAsset), find(plasmaAsset)].join("\t"));
' "$TMP/release.json" "$CURRENT_VER" "$GNOME_ASSET" "$PLASMA_ASSET" "$SUMS_ASSET" "$FORCE" "${TUCK_ALLOW_LOCAL_URLS:-0}"
  elif command -v python3 >/dev/null 2>&1; then
    python3 - "$TMP/release.json" "$CURRENT_VER" "$GNOME_ASSET" "$PLASMA_ASSET" "$SUMS_ASSET" "$FORCE" "${TUCK_ALLOW_LOCAL_URLS:-0}" <<'PY'
import json, re, sys, urllib.parse
json_path, cur, gnome_asset, plasma_asset, sums_asset, force, allow_local = sys.argv[1:8]
rel = json.load(open(json_path, encoding="utf-8"))
if not rel or rel.get("draft") or rel.get("prerelease") or not isinstance(rel.get("tag_name"), str):
    sys.exit(3)
tag = rel["tag_name"].strip()
if "-" in tag:
    sys.exit(3)
def parse(v):
    m = re.match(r"^[vV]?(\d+)\.(\d+)(?:\.(\d+))?$", v.strip().split("+")[0])
    return (int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)) if m else None
a = parse(cur) or (0, 0, 0)
b = parse(tag)
if not b:
    sys.exit(3)
if not (b > a) and force != "1":
    sys.exit(10)
def allowed(url):
    if allow_local == "1" and url.startswith("file://"):
        return True
    u = urllib.parse.urlparse(url)
    return u.scheme == "https" and u.hostname in (
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
    )
def find(name):
    for item in rel.get("assets") or []:
        if item.get("name") == name and allowed(item.get("browser_download_url", "")):
            return item["browser_download_url"]
    return ""
print("\t".join([tag, find(sums_asset), find(gnome_asset), find(plasma_asset)]))
PY
  else
    echo "Either node or python3 is required to parse release metadata." >&2
    exit 1
  fi
}

PARSED=""
RC=0
PARSED="$(parse_release)" || RC=$?
if [[ "$RC" -eq 10 ]]; then
  echo "Tuck Island is already up to date ($CURRENT_VER)."
  exit 0
elif [[ "$RC" -ne 0 || -z "$PARSED" ]]; then
  echo "No valid stable release found." >&2
  exit 1
fi

IFS=$'\t' read -r LATEST_TAG SUMS_URL GNOME_URL PLASMA_URL <<< "$PARSED"

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  echo "Update available: $CURRENT_VER -> $LATEST_TAG"
  exit 0
fi

if [[ -z "$SUMS_URL" ]]; then
  echo "Release $LATEST_TAG is missing $SUMS_ASSET." >&2
  exit 1
fi

curl -fsSL "$SUMS_URL" -o "$TMP/$SUMS_ASSET"

verify_asset() {
  local asset_name="$1"
  local line
  line="$(grep -E "^[0-9a-fA-F]{64}[[:space:]]+\*?(.*/)?${asset_name}$" "$TMP/$SUMS_ASSET" | head -n 1 || true)"
  if [[ -z "$line" ]]; then
    echo "Missing SHA-256 entry for $asset_name." >&2
    exit 1
  fi
  local expected
  expected="$(printf '%s\n' "$line" | awk '{print tolower($1)}')"
  local actual
  actual="$(sha256sum "$TMP/$asset_name" | awk '{print tolower($1)}')"
  if [[ "$expected" != "$actual" ]]; then
    echo "SHA-256 verification failed for $asset_name." >&2
    exit 1
  fi
}

if [[ "$WANT_GNOME" -eq 1 ]]; then
  if [[ -z "$GNOME_URL" ]]; then
    echo "Release $LATEST_TAG is missing $GNOME_ASSET." >&2
    exit 1
  fi
  curl -fsSL "$GNOME_URL" -o "$TMP/$GNOME_ASSET"
  verify_asset "$GNOME_ASSET"
  mkdir -p "$GNOME_EXT_DIR"
  STAGE="$(mktemp -d "$GNOME_EXT_DIR/.$GNOME_UUID.XXXXXXXX")"
  unzip -q "$TMP/$GNOME_ASSET" -d "$STAGE"
  chmod -R u+rwX "$STAGE"
  glib-compile-schemas --strict "$STAGE/schemas"
  if [[ -e "$GNOME_DEST" || -L "$GNOME_DEST" ]]; then
    if mv --exchange --no-copy -T -- "$STAGE" "$GNOME_DEST" 2>/dev/null; then
      rm -rf -- "$STAGE"
    else
      rm -rf -- "$GNOME_DEST"
      mv -T -- "$STAGE" "$GNOME_DEST"
    fi
  else
    mv -T -- "$STAGE" "$GNOME_DEST"
  fi
  echo "Updated GNOME extension to $LATEST_TAG (takes effect on next login)."
fi

if [[ "$WANT_PLASMA" -eq 1 ]]; then
  if [[ -z "$PLASMA_URL" ]]; then
    echo "Release $LATEST_TAG is missing $PLASMA_ASSET." >&2
    exit 1
  fi
  if ! command -v kpackagetool6 >/dev/null 2>&1; then
    echo "kpackagetool6 is required to update the KDE Plasma 6 widget." >&2
    exit 1
  fi
  curl -fsSL "$PLASMA_URL" -o "$TMP/$PLASMA_ASSET"
  verify_asset "$PLASMA_ASSET"
  if kpackagetool6 -t Plasma/Applet --show "$PLASMA_ID" >/dev/null 2>&1; then
    kpackagetool6 -t Plasma/Applet -u "$TMP/$PLASMA_ASSET"
  else
    kpackagetool6 -t Plasma/Applet -i "$TMP/$PLASMA_ASSET"
  fi
  echo "Updated KDE Plasma 6 widget to $LATEST_TAG."
fi

mkdir -p "$STATE_DIR"
printf '%s\n' "$LATEST_TAG" > "$VERSION_FILE"
