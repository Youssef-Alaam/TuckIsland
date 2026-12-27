<img src="assets/icon.svg" width="64" height="64" alt="">

# DynamicIsland

A top-bar activity island for Fedora Linux 43 Workstation running GNOME Shell 49 on Wayland. It anchors to the GNOME clock and expands outward only while something is happening, then returns to the stock clock.

## Features

- **MPRIS2 media** — Shows the active player in a compact wing and an expanded card with artwork, transport controls, and a scrub bar.
- **Volume, microphone, and brightness HUD** — Routes GNOME OSD changes through the island, with fullscreen passthrough left intact.
- **Focus timer** — Start, pause, resume, add time, or stop a countdown from the expanded timer card. It is also available from Quick Settings, `<Super><Alt>i` toggles the island card, and scrolling over the housing adjusts an active countdown by one minute per step. Timer state persists across shell restarts and announces completion with a chime and notification.
- **Power and Bluetooth transitions** — Shows adapter plug/unplug, low-battery edges, and Bluetooth device connect/disconnect changes as passing status items.
- **D-Bus control** — The extension exports `org.dynamicisland.Control` on the session bus, with `scripts/islandctl.sh` as its CLI.

## Requirements

- Fedora Linux 43 Workstation
- GNOME Shell 49 on Wayland
- `glib-compile-schemas` for schema compilation
- `node` and `gjs` for verification and tests

## Installation

```bash
bash scripts/install-fedora.sh
```

The script compiles the GSettings schema, copies the extension into `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/dynamic-island@fedora.local`, and enables it.

On Wayland, log out and back in after installing or updating extension code so GNOME Shell loads the new version.

## Uninstallation

```bash
bash scripts/uninstall-fedora.sh
```

This disables the extension, removes its installed files, and resets its settings with `dconf`.

## Verification

```bash
bash scripts/verify.sh
```

The verification run checks for forbidden comments, runs the unslop style gate, executes the test suites under both `node` and `gjs -m`, and captures headless GNOME Shell screenshots. Pass `--skip-screenshots` to run only the static and test gates.

## D-Bus Control

```bash
bash scripts/islandctl.sh state
bash scripts/islandctl.sh timer start 25
bash scripts/islandctl.sh timer stop
bash scripts/islandctl.sh signal '{"tag":"level","icon":"audio-volume-high-symbolic","label":"Volume","value":50,"maxLevel":100}'
bash scripts/islandctl.sh gesture '{"tag":"toggle"}'
bash scripts/islandctl.sh reset
```

Created in [T3 Code](https://t3.codes).
