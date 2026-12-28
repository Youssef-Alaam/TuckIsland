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

## Boot auto-start and resource use

Once installed, GNOME Shell loads Dynamic Island automatically on every Fedora login: the installer sets `org.gnome.shell disable-user-extensions` to `false` and adds `dynamic-island@fedora.local` to `org.gnome.shell enabled-extensions` without removing your other enabled extensions. The extension is event-driven and keeps zero idle timers, so it wakes only for session events and active timers rather than polling.

## Uninstallation

```bash
bash scripts/uninstall-fedora.sh
```

This disables the extension, removes its installed files, and resets its settings with `dconf`.

## Preferences

```bash
gnome-extensions prefs dynamic-island@fedora.local
```

## Packaging

```bash
bash scripts/package-fedora.sh
```

This compiles the GSettings schema, bundles `extension/` into `dist/dynamic-island@fedora.local.shell-extension.zip`, verifies the archive contents, and prints the bundle path, byte size, and SHA-256.

## Screenshots

| Compact | Expanded media |
| --- | --- |
| ![Split media and timer](artifacts/screenshots/04-split-media-timer.png) | ![Expanded media](artifacts/screenshots/08-expanded-media.png) |

| Expanded timer | Volume HUD |
| --- | --- |
| ![Expanded timer](artifacts/screenshots/09-expanded-timer.png) | ![Volume HUD](artifacts/screenshots/05-osd-volume.png) |

| Libadwaita Preferences | Blur my Shell coexistence |
| --- | --- |
| ![Preferences](artifacts/screenshots/12-preferences.png) | ![Blur my Shell coexistence](artifacts/screenshots/13-blur-my-shell-coexistence.png) |

| 2560x1600 HiDPI (1.333x, 24h) |
| --- |
| ![HiDPI 2560x1600](artifacts/screenshots/14-hidpi-2560x1600.png) |

## Verification

```bash
bash scripts/verify.sh
```

The verification run checks for forbidden comments, runs the unslop style gate, executes the test suites under both `node` and `gjs -m`, captures headless GNOME Shell screenshots and Blur my Shell coexistence checks, and validates Fedora extension packaging. Pass `--skip-screenshots` to skip the headless GNOME Shell screenshot and coexistence runs while still running the static, test, and packaging gates.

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
