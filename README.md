# DynamicIsland v3

A GNOME Shell extension that puts playback controls, notifications, and a focus timer in a pure black pill at the top center of your primary monitor.

Fedora 43 Workstation with GNOME Shell 49 on Wayland. [GPL-3.0-or-later](LICENSE)

[![Watch Dynamic Island in GNOME Shell 49](artifacts/demo/poster.png)](artifacts/demo/dynamic-island-launch.mp4)

[Watch the demo (MP4)](artifacts/demo/dynamic-island-launch.mp4) or [browse screenshots](#screenshots).

## Install on Fedora 43

**Minimal top bar hides GNOME's screen recording and screen sharing indicators by default.** Turn it off in [Preferences](#preferences) to keep them visible.

Run the installer as your desktop user. It needs GJS and `glib-compile-schemas`. The optional `pulseaudio-utils` package provides `parec` for the live PipeWire wave. Without it, the bars stay still.

```bash
sudo dnf install git gjs glib2 pulseaudio-utils
git clone https://github.com/amir-azzam/dynamicisland.git && cd dynamicisland && bash scripts/install-fedora.sh
```

**Log out and back in** after installing or updating on Wayland. The island stays visible except in fullscreen. Hover over it for 200 ms to open a card.

<details>
<summary>What the installer changes and how to uninstall</summary>

The installer compiles the GSettings schema and replaces the installed copy at `${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/dynamic-island@fedora.local`.

GNOME Shell loads the extension at login. The installer sets `org.gnome.shell disable-user-extensions` to `false`, removes the island from `disabled-extensions`, and adds it to `enabled-extensions`. It preserves the other entries in both lists.

To disable the extension, remove its installed files, and reset its settings with `dconf`, run the uninstaller from the checkout.

```bash
bash scripts/uninstall-fedora.sh
```

</details>

## Using the island

The island opens **Home** by default, **Now Playing** when media is loaded, or **Timer** when only a timer is active. When both are active, hover over the left half for media or the right half for the timer.

![Split island with album art and a running focus timer](artifacts/screenshots/04-split-media-timer.png)

### Gestures and shortcuts

| Action | Gesture or key |
| --- | --- |
| Pin a card open | Click the black background of the island |
| Toggle the card | <kbd>Super</kbd> + <kbd>Alt</kbd> + <kbd>I</kbd> |
| Close the card | Press <kbd>Esc</kbd> or click outside |
| Change pages | Swipe sideways with two fingers, tilt the mouse wheel, or press <kbd>Left</kbd> or <kbd>Right</kbd> on a pinned card |
| Jump to a page | Click its dot along the bottom edge |
| Switch between the clock and Action Panel | On Home, scroll vertically, press <kbd>Up</kbd> or <kbd>Down</kbd>, or click a dot on the right |
| Scroll notifications or tasks | Scroll vertically on Notifications or To-Do |
| Adjust a running timer | Scroll up or down on Timer to add or subtract one minute per step |
| Open GNOME's calendar and notifications | Right-click the island or press <kbd>Super</kbd> + <kbd>V</kbd> |
| Open Quick Settings | <kbd>Super</kbd> + <kbd>S</kbd> |
| Focus the island | Press <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>Tab</kbd> and choose **Dynamic Island** |

One flick moves one page. Touchpad gestures follow GNOME's natural scrolling setting.

### Seven pages

1. **Calendar** shows one month. Use the arrows to change months or **Today** to return to the current month.
2. **Apps** holds up to four shortcuts. In Overview, drag an app from the Dash or App Grid onto the highlighted island. You can also choose **Add apps** on the empty page. Right-click a tile or press <kbd>Menu</kbd> on it, then choose **Remove**.
3. **Home** shows the time and date. Scroll down for the Action Panel.
4. **Now Playing** shows artwork and playback controls for MPRIS players. Switch tracks, play or pause, seek, or skip 10 seconds in either direction when supported. Mute, volume buttons, and the volume slider work even when nothing is playing.
5. **Notifications** lists up to 20 notifications, newest first. Click one to open it or dismiss it on the right. After 600 ms on the page, the island marks the entries as read so GNOME won't repeat their banners.
6. **Utility slot** shows the focus timer, a to-do list, or clipboard history.
7. **Settings** lets you switch widgets or open **All settings**.

### Action Panel

Check the battery, switch to the next input language, or adjust volume and brightness. The panel mirrors Wi-Fi, Bluetooth, Power Mode, Night Light, Dark Style, and Do Not Disturb in Quick Settings.

The top row includes **Screenshot**, **System settings**, **Lock**, **Sleep**, and **Power off**. GNOME asks for confirmation before powering off. Unsupported controls are hidden or dimmed.

### Utility widgets

- **Timer** offers presets of 5, 25, and 50 minutes and a Quick Settings control. A running timer stays accessible from its pill even if you choose another widget. When time runs out while the island is hidden or locked, GNOME posts a critical notification even in fullscreen.
- **To-Do** saves up to 20 tasks in GSettings. Click a task to check or uncheck it.
- **Clipboard** keeps the last five distinct text entries. Click one to copy it back.

### Drag links and text

Drag a link or text from another window to preview the site or search terms. Drop to open an HTTP or HTTPS link or send other text to Google Search. The island tries Chrome, then Chromium, then your default browser. Press <kbd>Esc</kbd> or move away to cancel.

## Screenshots

| Home | Now Playing |
| --- | --- |
| ![Clock and date with the two Home navigation dots](artifacts/screenshots/16-time-home.png) | ![Artwork, seek bar, playback controls, and volume](artifacts/screenshots/22-media-mixer.png) |
| **Pinned apps** | **Focus timer** |
| ![Four app shortcuts](artifacts/screenshots/01h-shelf-four.png) | ![Running timer with pause, add time, and stop controls](artifacts/screenshots/09-expanded-timer.png) |

[Action Panel](artifacts/screenshots/21-home-actions.png), [notifications](artifacts/screenshots/24b-notifications.png), [Preferences](artifacts/screenshots/12-preferences.png), [Blur my Shell](artifacts/screenshots/13-blur-my-shell-coexistence.png), and [HiDPI at 2×](artifacts/screenshots/14-hidpi-2560x1600.png) are in the [full gallery and motion samples](artifacts/screenshots/README.md).

## Preferences

Choose **Settings** and then **All settings** in the island, or open Preferences from a terminal.

```bash
gnome-extensions prefs dynamic-island@fedora.local
```

Use **Pinned apps** to find installed applications, reorder shortcuts, or remove unavailable entries. **Utility slot** selects a widget. You can also change the keyboard shortcut and clear a saved countdown.

Under **Activities**, turn media controls, volume and brightness feedback, power status, and Bluetooth alerts on or off. The island shows volume, microphone, and brightness levels, power changes, and Bluetooth connections and disconnections.

GNOME handles the on-screen display in fullscreen or while a card or panel menu is open. If the card already shows a slider for that level, the island suppresses the duplicate display.

### Minimal top bar and Blur my Shell

**Minimal top bar** makes the bar transparent and hides all indicators except the workspace switcher and island. It also hides the panel blur from Blur my Shell. Turn off **Minimal top bar** or set `minimal-top-bar` to `false` to restore the indicators and blur. The native clock stays hidden until you disable Dynamic Island.

### Icons and fonts

The [rounded monochrome controls](extension/icons/) are original drawings released with the project. They contain no Apple artwork. Pinned apps, media sources, and notifications keep their own icons.

The island tries SF Pro Display, SF Pro Text, Inter, then Adwaita Sans. Fedora includes Adwaita Sans, which is based on Inter. No font installation is required.

SF Pro is optional and isn't bundled. If your license permits, download it from [Apple](https://developer.apple.com/fonts/), put the files in `~/.local/share/fonts`, and run `fc-cache -f`. Log out and back in for the island to pick up the font.

## Privacy

- The live wave shows bass, midrange, and treble across **all sound on the default output**. It reads the PipeWire output monitor through `parec`. It never uses the microphone, triggers its indicator, or saves audio.
- The island watches the clipboard only while **Clipboard** is selected. History stays in memory and clears on screen lock or when the extension stops.
- Clipboard history and drag previews skip text marked secret by a password manager. The island ignores dropped files and images. Dropping ordinary search text sends it to Google through your browser.

## Performance

The idle island has no polling loop, periodic timer, or background process. Desktop events and visible time changes drive updates. One `parec` process runs while media plays and the wave is visible. It stops when you pause, open a card, enter fullscreen, lock the screen, disable animations, or disable the extension.

## D-Bus control

[islandctl.sh](scripts/islandctl.sh) controls the current session. Pin edits persist. The interface excludes system actions and notification text.

```bash
bash scripts/islandctl.sh state
bash scripts/islandctl.sh open home
bash scripts/islandctl.sh floor actions
```

<details>
<summary>More commands for apps, navigation, media, and timers</summary>

Move indexes start at zero. Run `drag` without an ID to end a drag preview. The `reset` command clears simulated activities and the timer, and preserves pins.

```bash
bash scripts/islandctl.sh pin add org.gnome.Nautilus.desktop
bash scripts/islandctl.sh pin move org.gnome.Nautilus.desktop 0
bash scripts/islandctl.sh drag org.gnome.Nautilus.desktop
bash scripts/islandctl.sh drag
bash scripts/islandctl.sh hover enter
bash scripts/islandctl.sh hover leave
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

</details>

## Packaging

```bash
bash scripts/package-fedora.sh
```

The script compiles the GSettings schema, packs `extension/` into `dist/dynamic-island@fedora.local.shell-extension.zip`, and checks the archive contents. It prints the path, size in bytes, and SHA-256 checksum.

## Verification

The fast check covers comments, visual rules, syntax, tests under both Node and GJS, and package contents.

```bash
bash scripts/verify.sh --skip-screenshots
```

The full run adds headless GNOME Shell screenshots and checks coexistence with Blur my Shell when installed. The separate Preferences probe opens the real GTK window from the island and drives it with virtual input.

```bash
bash scripts/verify.sh
bash scripts/screenshot-prefs.sh
```

See [how to run individual screenshot suites](CONTRIBUTING.md#verify-a-change).

## Contributing

[Report a bug, propose a feature, or prepare a pull request](CONTRIBUTING.md). The [architecture guide](docs/ARCHITECTURE.md) describes how the island handles events, rendering, and desktop integration.

## License

DynamicIsland is free software under the [GNU General Public License](LICENSE), version 3 or any later version.

Created in [T3 Code](https://t3.codes).
