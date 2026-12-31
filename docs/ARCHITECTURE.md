# Tuck Island architecture

Tuck Island runs in GNOME Shell 46–49 on Wayland (Red Hat and Debian families, with a pure core shared toward a future Windows port). The extension composes a pure JavaScript reducer, native Shell actors and desktop adapters. Preferences runs in a separate GTK process. Both processes use the same pin rules and GSettings store.

## Event flow

1. Desktop adapters submit `sense` events. The Shell surface submits `touch` events. Each event carries a timestamp in milliseconds.
2. The conductor serializes events in a bounded mailbox. It passes each event to `step(state, event)` in [island.js](../extension/core/island.js).
3. The reducer settles deadlines, applies the event and returns the next state, face, commands and earliest wake. It stores plain data, including desktop IDs. Notification text stays in memory for the notice pill and face and never enters settings or D-Bus; system actions never enter the reducer. Actors and application objects stay in the Shell process.
4. The conductor renders before executing commands. This releases the card grab before a calendar command opens GNOME’s menu. Reentrant events wait in the mailbox.
5. The scheduler keeps at most one pending wake. Disabling the extension stops the conductor, detaches desktop sources and disposes the surface in reverse registration order. Locking carries the countdown across the session change.

## Interaction and time

The carousel order lives in [tokens.js](../extension/core/tokens.js). The reducer opens the preferred page and moves one step per `swipe` gesture, or straight to a page on `go`, keeping the pinned state. Home adds a `floor`, which only the `floor` gesture changes and which returns to 0 on every other page change. Entering a split face chooses the side under the pointer. A peek grows by 8 × 4 logical pixels. A click during peek pins immediately. The first 180 ms of a newly opened hover card catch a click before it can activate a control.

Leaving starts a 380 ms grace period. Reentry cancels it. Dragging any slider suspends closure until release. Escape, panel menus, Overview and drag completion suppress reopening while the pointer remains inside. A partial modal grab is popped immediately. Only pinned cards take a modal grab. Both kinds of card block notification banners while open.

Passing feedback has a finite dwell. Readable items pause on hover and can wait in a bounded queue. No passing item covers an open page. A completed timer closes any page first, including a pinned one, so the keyboard grab never returns by itself. It emits one completion command and one persistence update. The timer adapter posts a critical notification when the island is hidden or locked. A hidden countdown retains its absolute deadline. Only a visible running countdown or an expanded playing track needs a one-second refresh. Home's upper floor and Notifications wake once per minute while open, and Calendar wakes at midnight. Idle and paused media have no periodic work. Playing compact media holds only the wave's audio subscription described below.

## Shell integration

[host.js](../extension/shell/host.js) places the Chrome actor above the panel with fullscreen tracking and no strut. LayoutManager owns visibility and decides it from the allocated position, which is missing for a new actor and stale for a hidden one. The host therefore allocates the root on the primary monitor and refreshes visibility after mounting and after monitor changes. The reducer’s `fullscreen` flag follows whether the root is mapped, so the timer keeps ticking when Overview opens over a fullscreen window. The date button stays mapped and reactive for Super+V. Its container is transparent and excluded from picking, and its button leaves keyboard traversal. The host restores opacity, picking and focus on disposal. GNOME removes the Ctrl+Alt+Tab group when its root is destroyed.

[topBar.js](../extension/shell/topBar.js) applies `minimal-top-bar`, on by default. It makes the panel transparent and leaves only the workspace switcher and the island. The right side and other extensions' indicators become transparent, excluded from picking and removed from keyboard traversal. They stay mapped, because the Action Panel mirrors Quick Settings and Super+S still opens it. Blur my Shell draws its blur in a `bms-panel` group inside `panelBox`. The extension hides that group, and does so again whenever Blur my Shell adds a new one. Blur my Shell never changes that group's visibility, so the two do not compete. Turning the setting off or disabling the extension restores every actor.

[geometry.js](../extension/core/geometry.js) centers every face on the primary monitor and clamps width against the two panel allocations in physical order. The reactive root immediately covers the destination, including the monitor’s top edge. Its child housing starts two logical pixels below that edge. Radius styling belongs to a leaf background. A card growing out of a pill is clipped and centered during the transition. A card changing height stays anchored to its top edge while the pager follows the moving bottom edge.

Shrinking the Action Panel can leave the pointer below the card. The hit region shrinks at once, so the desktop underneath gets its clicks back. The surface remembers the old rectangle and the reducer grants 800 ms instead of 380 ms while the pointer rests there. A cursor listener exists only during that wait and ends it as soon as the pointer moves elsewhere.

[motion.js](../extension/shell/motion.js) samples an underdamped spring on a finite Clutter timeline. An unchanged target leaves a running spring alone. Retargeting carries the last position and velocity. Expansion settles at 420 ms, collapse at 320 ms, a height change between cards at 340 ms and press at 200 ms before Shell speed adjustment. The floor offset is a fourth spring dimension beside width, height and radius, so reversing a floor change continues from the current position. Pages slide for 180 ms by translation and opacity. Buttons press in to 0.97. Reduced motion snaps to every endpoint. The extension uses no shader effects, and the unslop gate also rejects the scroll view's built-in `vfade` style.

[wave.js](../extension/shell/wave.js) shows the sound the speakers play as three bars: bass, middle and treble. [audio.js](../extension/sources/audio.js) runs one `parec` process on the monitor of the default output, at 8 kHz mono, and [spectrum.js](../extension/core/spectrum.js) turns each 32 ms of samples into three levels with band filters and an envelope that adapts to quiet music. The wave writes `scale_y` in steps of 0.04 and only when a step changes, so steady sound paints nothing. There is no transition and no loop, and the unslop gate bans repeating ones in every file.

[tuck.js](../extension/core/tuck.js) holds Tuck's springs, hat physics and eleven animations without any GNOME import, so Node and GJS test the same code. It steps at 240 Hz inside each frame. An idle island cycles through six clips with a breathing pause between them. From December 29 to January 5, `tuckIdleCycle` mixes in the `popper`, `sparkler` and `firework` clips. Playing music brings out the headphones, a playing video brings out the chair, lamp and book, and paused media puts Tuck to sleep. While media holds the cue, the clip repeats its middle part so the props stay out. `isVideoMedia` guesses from the player, the title and the length, because MPRIS does not say what a track is.

[tuckArt.js](../extension/shell/tuckArt.js) draws one pose with flat Cairo fills. [tuck.js](../extension/shell/tuck.js) in the shell folder owns the drawing area and the frame timer. The area sits above the housing, takes no input and reaches 42 logical pixels below the pill, so Tuck can hang there without changing the hit region. The timer runs only on the `idle` and `compact-media` faces, and stops in fullscreen, the overview, an open panel menu and on the lock screen. Reduced motion draws one key pose and starts no timer. With Tuck on screen, the wave stands beside the album art. The `SetTuck` D-Bus method plays one animation until it receives `auto`.

The recorder runs only while media is playing, the bars are mapped, animations are enabled and the session is unlocked. Pausing, opening a card, fullscreen, reduced motion, locking and disabling stop the process at once and return the bars to fixed heights. The source never names an input device. Its stream carries the `Stream/Input/Audio/Internal` media class, so GNOME does not show the microphone indicator. Samples stay in memory for one step and are never stored. If `parec` exits, the source retries after 1, 2 and 4 seconds, then rests until the wave next wakes. Without `parec` the bars stay still.

[scroll.js](../extension/shell/scroll.js) is the only scroll handler. Every scroll view turns its own mouse scrolling off, and the unslop gate enforces it. [scrollAxis.js](../extension/core/scrollAxis.js) locks each flick to one axis. Horizontal scrolling always turns pages, also over a list. Vertical scrolling goes to the list on Notifications and To-Do, to the floor on Home, and to the countdown only on the timer page. One flick turns one page or one floor. It ends when the touchpad reports a finish or stays quiet for 220 ms.

For 340 ms after a floor change, the surface swallows presses on the Action Panel's top bar, so a button that slides under a resting pointer cannot lock or suspend the session.

While a card owns the grab, the surface returns lost keyboard focus to the root. When any other grab ends it rechecks the pointer, because no crossing event arrives for a pointer that left during that grab.

## Icons and type

[glyphs.js](../extension/core/glyphs.js) maps short keys and GNOME symbolic names to glyphs, and swaps directional ones in right-to-left sessions. [icons.js](../extension/shell/icons.js) loads each glyph once as a `Gio.FileIcon`. Anything it does not know, such as an app icon, passes through unchanged.

`St.Icon` recolors a `-symbolic.svg` file by forcing `fill` on its shapes. It ignores `stroke`, so a stroked icon would stay white on an active tile and its open paths would fill in. Every glyph is therefore drawn as filled outlines, and the style gate rejects strokes. The Action Panel probe samples the pixels of active and inactive tiles.

St parses a quoted font name only at the start of `font-family` and drops the whole declaration otherwise. The stacks in the stylesheet are unquoted for that reason, and the `pages` probe checks the resolved font.

## App Shelf

[apps.js](../extension/sources/apps.js) owns writes to `pinned-apps`. [pins.js](../extension/core/pins.js) normalizes IDs, preserves order and limits capacity to four. Shell resolves apps again on installation changes. Preferences uses GioUnix desktop entries and can remove unavailable apps.

[dropTarget.js](../extension/shell/dropTarget.js) accepts native AppIcon sources that resolve to the same installed Shell application. A temporary drag monitor tracks exits. Hover shows the app, duplicate warning or capacity warning. The drop delegate performs the sole edit. GNOME Shell 49 normally persists the grid on every drag end, even after a cancelled drop. For an island drop only, the delegate replaces that single save with a redisplay of the saved layout. It restores the original method before redisplay, returns an app without a saved position to the slot it had when the drag began, and also cleans up on cancellation, Overview exit or disable. See [ADR 0002](adr/0002-permanent-island.md).

## Links and text

`dropTarget.js` is the only owner of the root's drop delegate and highlight. It hands drags from other windows to [webDrop.js](../extension/shell/webDrop.js), and one kind of drag is ignored while the other is active. GNOME Shell reports a window's drag to its own actors but never delivers the drop, and the dragged data is gone by the time the drag ends. The session therefore reads the data once, when the pointer first reaches the island, and decides between drop and cancel from the event that ended the drag. Only a primary release or a lifted finger inside the island counts.

[urlDrop.js](../extension/core/urlDrop.js) picks one format and never falls back to another, because file managers also offer a file's path as text. Links must be explicit `http` or `https`. Plain text opens when it is a web address and becomes a Google search otherwise. Other schemes, local paths, addresses with credentials, markup and links over 2,048 characters do nothing. Drags marked by a password manager are not read at all.

[web.js](../extension/sources/web.js) reads at most 64 KiB, refuses anything larger and launches Chrome, then Chromium, then the default browser. The address and its preview stay in the Shell process, outside the reducer. The state and `GetState` carry only `web` and `open` or `search`. The preview of a link names its host and nothing else, and a long host is cut at the start so its real domain stays visible. A read that finishes after Escape, exit, a newer drag, a lock, a disable or three seconds launches nothing.

## Controls and notifications

[live.js](../extension/sources/live.js) gives every new source the same lifecycle. The first subscriber connects its signals and the last release disconnects them. Views subscribe in `wake()` and release in `sleep()`. The surface puts a view to sleep when another view replaces it, when the card closes for any reason, when rendering throws and when the root is destroyed. `countSubscriptions()` reports the total, which the probes require to be 0 whenever the island is closed, or 1 while the pill shows the playing wave.

| Source | Owner of the data | Notes |
| --- | --- | --- |
| [sliders.js](../extension/sources/sliders.js) | Shell's shared mixer control and brightness manager | Buttons change volume in 5% steps up to 100% |
| [toggles.js](../extension/sources/toggles.js) | Quick Settings items | Private fields, see [ADR 0003](adr/0003-control-center-mirrors.md) |
| [layouts.js](../extension/sources/layouts.js) | Shell's input source manager | Hidden with one source |
| [session.js](../extension/sources/session.js) | Shell's system actions | Unavailable actions are hidden |
| [notifications.js](../extension/sources/notifications.js) | Shell's message tray | Newest 20, transient ones skipped |

The Notifications page marks entries as read 600 ms after it opens, so GNOME does not show them again as banners when the card closes. Bodies are reduced to one plain line. Opening an entry closes the island first, then activates the notification.

When `enable-notifications` is on and the island is visible, unlocked, and collapsed, `attachNotifications` in [notifications.js](../extension/sources/notifications.js) intercepts `Main.messageTray._showNotification` for non-critical desktop notifications so the island expands into the `notice` pill (`344 × 72`) without a duplicate GNOME banner underneath, pauses dwell while hovered, activates the source app on click, and shrinks back smoothly on dismiss or expiry. Critical notifications, fullscreen, lock screen, and open cards fall through to GNOME’s stock tray.

[remote.js](../extension/core/remote.js) lists the signals and gestures that D-Bus callers may send. Lock, Sleep, Power off, Screenshot and System settings have no gesture. Only [home.js](../extension/shell/home.js) calls them, and the unslop gate rejects other callers. `GetState` returns an explicit non-sensitive allowlist so saved tasks, clipboard text, media titles, artwork paths, and notification bodies are never exposed on the session bus.

While `enable-osd` is on and an open card shows a volume or brightness slider, [osd.js](../extension/sources/osd.js) drops the matching on-screen level on the primary monitor.

## Utility slot

[utility.js](../extension/sources/utility.js) owns `utility-widget` and `todo-items`. [todos.js](../extension/core/todos.js) parses the JSON array defensively, and edits it immutably. Settings changes return to the reducer as signals, so the island and Preferences stay in step.

[clipboard.js](../extension/sources/clipboard.js) listens to subsequent `owner-changed` signals while the clipboard widget is chosen without recapturing pre-existing clipboard text on attach or unlock. Texts stay inside that adapter. The reducer, its faces and the D-Bus state carry only numeric entry IDs, and the card asks the adapter for a shortened preview.

## Verification

Run `bash scripts/verify.sh` for the static gates, dual-runtime suite, isolated Shell probes and package inspection. Run `bash scripts/screenshot-prefs.sh` for the separate Libadwaita process. Each graphical run has a temporary home, keyfile settings backend, private buses and a virtual Wayland monitor. The coexistence probe copies an installed Blur my Shell extension into that temporary environment when available. It compares every top-bar pixel away from the workspace switcher and the island with the wallpaper, then checks that turning the setting off and disabling the extension restore the blurred bar.

The probes drive real virtual input for hover, dismissal, page and floor changes, sliders, toggles, notifications, Grid and Dash drags, shortcuts, scrubbing and Preferences. Fixtures supply media metadata, power and Bluetooth events. [probe-fixtures.js](../scripts/probe-fixtures.js) also stands in for hardware a headless session lacks: the audio sink, display backlight, battery, Wi-Fi, Bluetooth, power profiles, Night Light and the right to lock, suspend or power off. Dark Style, Do Not Disturb, input sources, the screenshot tool and the message tray are the real ones. The `drop` suite drags links, text, files, images, a password and 50 MB of text out of a real GTK window with a virtual pointer and finger, against a stand-in browser that logs its arguments. The `wave` suite starts a private PipeWire server with a silent output and a decoy microphone, plays a beat and compares the bars with it. The `tuck` suite captures every animation and checks that the frame timer stops in each halted state. A GTK fullscreen client exercises hiding, OSD routing and countdown completion. The HiDPI run checks idle work over 60 seconds before applying a 2× Shell theme scale. Another session makes the second of two virtual monitors primary and checks fullscreen on each. These probes measure extension behavior. They do not measure hardware scanout, GPU power or physical device events.
