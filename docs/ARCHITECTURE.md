# DynamicIsland v2 architecture

DynamicIsland runs in GNOME Shell 49 on Fedora 43. The extension composes a pure JavaScript reducer, native Shell actors and desktop adapters. Preferences runs in a separate GTK process. Both processes use the same pin rules and GSettings store.

## Event flow

1. Desktop adapters submit `sense` events. The Shell surface submits `touch` events. Each event carries a timestamp in milliseconds.
2. The conductor serializes events in a bounded mailbox. It passes each event to `step(state, event)` in [island.js](../extension/core/island.js).
3. The reducer settles deadlines, applies the event and returns the next state, face, commands and earliest wake. It stores plain data, including desktop IDs. Actors and application objects stay in the Shell process.
4. The conductor renders before executing commands. This releases the card grab before a calendar command opens GNOME’s menu. Reentrant events wait in the mailbox.
5. The scheduler keeps at most one pending wake. Disabling the extension stops the conductor, detaches desktop sources and disposes the surface in reverse registration order. Locking carries the countdown across the session change.

## Interaction and time

The carousel order lives in [tokens.js](../extension/core/tokens.js). The reducer opens the preferred page and moves one step per `swipe` gesture, keeping the pinned state. Entering a split face chooses the side under the pointer. A peek grows by 8 × 4 logical pixels. A click during peek pins immediately. The first 180 ms of a newly opened hover card catch a click before it can activate a control.

Leaving starts a 380 ms grace period. Reentry cancels it. A seek grab suspends closure until release. Escape, panel menus, Overview and drag completion suppress reopening while the pointer remains inside. A partial modal grab is popped immediately. Only pinned cards take a modal grab. Both kinds of card block notification banners while open.

Passing feedback has a finite dwell. Readable items pause on hover and can wait in a bounded queue. No passing item covers an open page. A completed timer closes any page first, including a pinned one, so the keyboard grab never returns by itself. It emits one completion command and one persistence update. The timer adapter posts a critical notification. A hidden countdown retains its absolute deadline. Only a visible running countdown or an expanded playing track needs a one-second refresh. Time & Date wakes once per minute while open. Playing compact media and idle have no periodic work.

## Shell integration

[host.js](../extension/shell/host.js) places the Chrome actor above the panel with fullscreen tracking and no strut. LayoutManager owns visibility and decides it from the allocated position, which is missing for a new actor and stale for a hidden one. The host therefore allocates the root on the primary monitor and refreshes visibility after mounting and after monitor changes. The reducer’s `fullscreen` flag follows whether the root is mapped, so the timer keeps ticking when Overview opens over a fullscreen window. The date button stays mapped and reactive for Super+V. Its container is transparent and excluded from picking, and its button leaves keyboard traversal. The host restores opacity, picking and focus on disposal. GNOME removes the Ctrl+Alt+Tab group when its root is destroyed.

[geometry.js](../extension/core/geometry.js) centers every face on the primary monitor and clamps width against the two panel allocations in physical order. The reactive root immediately covers the destination, including the monitor’s top edge. Its child housing starts two logical pixels below that edge. Radius styling belongs to a leaf background. The view is clipped and centered during the transition.

[motion.js](../extension/shell/motion.js) samples an underdamped spring on a finite Clutter timeline. An unchanged target leaves a running spring alone. Retargeting carries the last position and velocity. Expansion settles at 420 ms, collapse at 320 ms and press at 200 ms before Shell speed adjustment. Pages slide for 180 ms by translation and opacity. Buttons press in to 0.97. Reduced motion snaps to every endpoint. The extension attaches no effects.

[scroll.js](../extension/shell/scroll.js) sends horizontal scrolling to the carousel and vertical scrolling to a visible timer. [swipe.js](../extension/core/swipe.js) turns one page per flick. A flick ends when the touchpad reports a finish or stays quiet for 220 ms.

While a card owns the grab, the surface returns lost keyboard focus to the root. When any other grab ends it rechecks the pointer, because no crossing event arrives for a pointer that left during that grab.

## App Shelf

[apps.js](../extension/sources/apps.js) owns writes to `pinned-apps`. [pins.js](../extension/core/pins.js) normalizes IDs, preserves order and limits capacity to four. Shell resolves apps again on installation changes. Preferences uses GioUnix desktop entries and can remove unavailable apps.

[dropTarget.js](../extension/shell/dropTarget.js) accepts native AppIcon sources that resolve to the same installed Shell application. A temporary drag monitor tracks exits. Hover shows the app, duplicate warning or capacity warning. The drop delegate performs the sole edit. GNOME Shell 49 normally persists the grid on every drag end, even after a cancelled drop. For an island drop only, the delegate replaces that single save with a redisplay of the saved layout. It restores the original method before redisplay, returns an app without a saved position to the slot it had when the drag began, and also cleans up on cancellation, Overview exit or disable. See [ADR 0002](adr/0002-permanent-island.md).

## Utility slot

[utility.js](../extension/sources/utility.js) owns `utility-widget` and `todo-items`. [todos.js](../extension/core/todos.js) parses the JSON array defensively, edits it immutably and picks the four visible rows. Settings changes return to the reducer as signals, so the island and Preferences stay in step.

[clipboard.js](../extension/sources/clipboard.js) listens to the selection’s `owner-changed` signal while the clipboard widget is chosen. Texts stay inside that adapter. The reducer, its faces and the D-Bus state carry only numeric entry IDs, and the card asks the adapter for a shortened preview.

## Verification

Run `bash scripts/verify.sh` for the static gates, dual-runtime suite, isolated Shell probes and package inspection. Run `bash scripts/screenshot-prefs.sh` for the separate Libadwaita process. Each graphical run has a temporary home, keyfile settings backend, private buses and a virtual Wayland monitor. The coexistence probe copies an installed Blur my Shell extension into that temporary environment when available.

The probes drive real virtual input for hover, dismissal, Grid and Dash drags, shortcuts, scrubbing and Preferences. Fixtures supply media metadata, power and Bluetooth events. A GTK fullscreen client exercises hiding, OSD routing and countdown completion. The HiDPI run checks idle work over 60 seconds before applying a 2× Shell theme scale. Another session makes the second of two virtual monitors primary and checks fullscreen on each. These probes measure extension behavior. They do not measure hardware scanout, GPU power or physical device events.
