<img src="assets/icon.svg" width="64" height="64" alt="">

# DynamicIsland v3

A permanent, pure black island for Fedora Linux 43 Workstation and GNOME Shell 49 on Wayland. It sits at the top center of the primary monitor and hides in fullscreen.

## Using the island

Hover the island for 200 ms to open it, then swipe sideways between seven pages. The dots along the bottom edge show where you are. Click one to jump to its page.

| 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- |
| Calendar | Apps | Home | Now Playing | Notifications | Utility slot | Settings |

- Hovering opens Home. While media is loaded it opens Now Playing, and while only a timer is active it opens the timer. On a split island, the left side opens media and the right side opens the timer.
- Swipe with two fingers on a touchpad, tilt a mouse wheel, or press Left and Right in a card you clicked. One flick turns one page. Swiping follows GNOME's scroll direction, so the touchpad's natural scrolling setting applies.
- Click the housing to keep a card open. Escape or a click outside closes it. Super+Alt+I toggles the card. Ctrl+Alt+Tab includes Dynamic Island.
- Scroll vertically for the Action Panel on Home, for the lists on Notifications and To-Do, and for the countdown on the timer page.
- Right-click the housing or press Super+V for the native calendar and notifications. The top-bar clock stays hidden until the extension is disabled.

**Calendar** shows one month. The arrows change it and **Today** returns to the current month.

**Home** has two floors, with dots on its right edge. The upper floor shows the time and date. Scroll down, press Down or click the lower dot for the Action Panel:

- battery level and an input language button that switches to the next configured language
- Screenshot, System settings, Lock, Sleep and Power off
- volume and brightness sliders
- Wi-Fi, Bluetooth, Power Mode, Night Light, Dark Style and Do Not Disturb

Controls your computer does not support are hidden or dimmed. Power off opens GNOME's usual confirmation.

**Now Playing** has a seek bar, previous, play and next, and buttons that jump 10 seconds back or forward when the player can seek. Below them, a volume row stays available even when nothing is playing, with mute, volume down, a slider and volume up.

**Notifications** lists up to 20 notifications, newest first. Click one to open it, or dismiss it on its right. Resting on the page marks them as read, so they do not appear again as banners.

**Apps** holds up to four shortcuts. Drag an app from the Dash or App Grid onto the highlighted island in Overview, or choose **Add apps**. Right-click a tile or press the Menu key to remove it.

**Links and text** can be dragged from any window onto the island. A link opens in Chrome, and other text becomes a Google search there. The island shows the site or the search words before you let go. Press Escape or move away to cancel. Without Chrome it uses Chromium or your default browser. Only `http` and `https` links open. Files, images and text marked secret by a password manager do nothing.

**Utility slot** shows one of three widgets. Choose it on the Settings page or in Preferences.

- **Timer** has 5, 25 and 50 minute presets. Scroll up or down on the timer page to change a running timer by a minute per step. Quick Settings also has a focus timer control. Completion posts a critical notification even in fullscreen. A running timer stays reachable from its own pill when another widget is chosen.
- **To-Do** saves up to 20 tasks in GSettings in a scrollable list. Click a task to check or uncheck it.
- **Clipboard** keeps the last five unique texts in memory. Click one to copy it back. The island watches the clipboard only while this widget is chosen, never writes entries to disk, skips entries marked secret by a password manager, and forgets everything when the extension stops or the screen locks.

## Minimal top bar

The top bar is transparent and shows only the workspace switcher on the left and the island. This also hides the panel blur of Blur my Shell. Super+S still opens Quick Settings. Turn off **Minimal top bar** in Preferences, or set `minimal-top-bar` to `false`, to get the full bar back.

The setting hides every other indicator, including GNOME's screen recording and sharing indicators.

## Activities

MPRIS players provide artwork, playback controls and seeking when supported. While media plays, three bars on the pill move with the bass, middle and treble of what your speakers play. The island listens to the speaker output only while the bars are visible. It never uses the microphone, does not trigger GNOME's microphone indicator and stores nothing. The bars follow all sound on the default output, not only the player.

The island shows volume, microphone and brightness levels, power changes and Bluetooth transitions. GNOME handles the native on-screen display while a card or panel menu is open and in fullscreen, except for a level whose slider the open card already shows.

## Icons and fonts

The island draws its controls with its own set of rounded monochrome icons in `extension/icons/`. They are original drawings released with this project and contain no Apple artwork. Pinned apps, media sources and notifications keep their real app icons.

Text uses the first installed font in this list: SF Pro Display, SF Pro Text, Inter, Adwaita Sans. Fedora ships Adwaita Sans, which is based on Inter, so nothing needs installing. For genuine SF Pro, download it from [Apple](https://developer.apple.com/fonts/), put the font files in `~/.local/share/fonts`, run `fc-cache -f`, then log out and back in. Dynamic Island picks it up automatically. Apple's license does not allow bundling the fonts here.

## Requirements

- Fedora Linux 43 Workstation
- GNOME Shell 49 on Wayland
- `glib-compile-schemas` for schema compilation
- `pulseaudio-utils` for the live wave. Without it the bars stay still
- `node` and `gjs` for verification and tests

## Installation

```bash
bash scripts/install-fedora.sh
```

The script compiles the GSettings schema, copies the extension into `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/dynamic-island@fedora.local`, and enables it.

On Wayland, log out and back in after installing or updating extension code so GNOME Shell loads the new version.

## Boot auto-start and resource use

GNOME Shell loads Dynamic Island automatically at login. The installer sets `org.gnome.shell disable-user-extensions` to `false` and adds `dynamic-island@fedora.local` to `org.gnome.shell enabled-extensions` without removing your other enabled extensions. The extension has no idle timer. Activity events and visible time changes drive updates. While media plays, the wave runs one small recorder process on the speaker output. It stops when you pause, open a card, go fullscreen, lock the screen or turn animations off.

## Uninstallation

```bash
bash scripts/uninstall-fedora.sh
```

This disables the extension, removes its installed files, and resets its settings with `dconf`.

## Preferences

```bash
gnome-extensions prefs dynamic-island@fedora.local
```

Use **Pinned apps** to search installed applications, reorder shortcuts or remove unavailable entries. **Utility slot** picks the timer, to-do list or clipboard history. The Activities switches control system integrations. You can also change the keyboard shortcut and clear a saved countdown.

## Packaging

```bash
bash scripts/package-fedora.sh
```

This compiles the GSettings schema, bundles `extension/` into `dist/dynamic-island@fedora.local.shell-extension.zip`, verifies the archive contents, and prints the bundle path, byte size, and SHA-256.

## Screenshots

[Browse all screenshots and motion samples](artifacts/screenshots/README.md).

| Home | Action Panel |
| --- | --- |
| ![Time and date](artifacts/screenshots/16-time-home.png) | ![Action Panel](artifacts/screenshots/21-home-actions.png) |

| Calendar | Notifications |
| --- | --- |
| ![Calendar](artifacts/screenshots/23-calendar.png) | ![Notifications](artifacts/screenshots/24b-notifications.png) |

| Apps | Now Playing |
| --- | --- |
| ![Four pinned apps](artifacts/screenshots/01h-shelf-four.png) | ![Now Playing](artifacts/screenshots/22-media-mixer.png) |

| Timer | To-Do |
| --- | --- |
| ![Focus timer](artifacts/screenshots/09-expanded-timer.png) | ![To-do list](artifacts/screenshots/17c-todo-list.png) |

| Clipboard | Settings |
| --- | --- |
| ![Clipboard history](artifacts/screenshots/18b-clipboard-history.png) | ![In-island settings](artifacts/screenshots/19-settings-timer.png) |

| Split pill | Volume HUD |
| --- | --- |
| ![Split media and timer](artifacts/screenshots/04-split-media-timer.png) | ![Volume HUD](artifacts/screenshots/05-osd-volume.png) |

| Libadwaita Preferences | Blur my Shell coexistence |
| --- | --- |
| ![Preferences](artifacts/screenshots/12-preferences.png) | ![Blur my Shell coexistence](artifacts/screenshots/13-blur-my-shell-coexistence.png) |

| 2560x1600 HiDPI (2× Shell theme scale) |
| --- |
| ![HiDPI 2560x1600](artifacts/screenshots/14-hidpi-2560x1600.png) |

## Verification

```bash
bash scripts/verify.sh
bash scripts/screenshot-prefs.sh
```

The verification run checks for forbidden comments, runs the unslop style gate, executes the test suites under both `node` and `gjs -m`, captures headless GNOME Shell screenshots and Blur my Shell coexistence checks, and validates Fedora extension packaging. Pass `--skip-screenshots` to skip the headless GNOME Shell screenshot and coexistence runs while still running the static, test, and packaging gates.

The graphical probes run in temporary homes with keyfile settings. `scripts/screenshot.sh` splits its work into independent sessions named `shelf`, `activity`, `media`, `pages`, `utility`, `actions`, `floors`, `system`, `exits`, `feed`, `drop`, `wave`, `monitors` and `hidpi`. Set `ISLAND_SUITE` to run one. They run in four parallel lanes, because six shells at once left some hung in the graphics driver. The `wave` suite also needs `pipewire`, `wireplumber`, `pipewire-pulse`, `pw-cat` and `pw-link`, and runs them on a private socket. The Preferences probe opens the real GTK window from the island and drives it with virtual input.

## D-Bus Control

These commands affect the current session. Pin edits persist. Move indexes start at zero. Drag previews end when you run `drag` without an ID. Reset clears activity fixtures and the timer while preserving pins. System actions and notification text are not reachable over D-Bus.

```bash
bash scripts/islandctl.sh state
bash scripts/islandctl.sh pin add org.gnome.Nautilus.desktop
bash scripts/islandctl.sh pin move org.gnome.Nautilus.desktop 0
bash scripts/islandctl.sh drag org.gnome.Nautilus.desktop
bash scripts/islandctl.sh drag
bash scripts/islandctl.sh hover enter
bash scripts/islandctl.sh hover leave
bash scripts/islandctl.sh open home
bash scripts/islandctl.sh floor actions
bash scripts/islandctl.sh go notifications
bash scripts/islandctl.sh skip -10
bash scripts/islandctl.sh swipe right
bash scripts/islandctl.sh pin remove org.gnome.Nautilus.desktop
bash scripts/islandctl.sh timer start 25
bash scripts/islandctl.sh timer stop
bash scripts/islandctl.sh signal '{"tag":"level","icon":"audio-volume-high-symbolic","label":"Volume","value":0.5,"maxLevel":1}'
bash scripts/islandctl.sh gesture '{"tag":"toggle"}'
bash scripts/islandctl.sh reset
```

Created in [T3 Code](https://t3.codes).
