# DynamicIsland Architecture (Fedora 43 / GNOME Shell 49)

Synthesized by Gemini Neon from the three-model council debate across Claude Opus 5.6, Claude Sonnet 5.6, and DeepSeek V4.1 Flash.

## Platform Decision

Native GNOME Shell 49 ESM extension targeting Fedora Linux 43 Workstation on Wayland (`shell-version: ["49"]`, `session-modes: ["user"]`). Pure ESM with zero transpilation; the only install step is `glib-compile-schemas` for GSettings.

## Unslop Visual Direction

- **Product:** A Fedora top-bar instrument that grows outward from the GNOME clock when media, audio, power, Bluetooth, or a focus countdown is active, then closes back into the stock clock.
- **Character:** Calm, exact, instrument-like.
- **World:** Matte graphite Fedora workstation hardware with crisp Adwaita typography and Fedora blue focus accents.
- **Moments:** Real album artwork in the expanded media card and large tabular countdown figures in the expanded timer card.
- **Signature:** The clock never moves. Every compact state opens outward from the fixed clock axis.

## Frozen Module Map and Seams

```
extension/
  metadata.json
  extension.js             Composition root (enable / disable)
  stylesheet.css           Unslop dark graphite St styles
  schemas/
    org.gnome.shell.extensions.dynamic-island.gschema.xml
  core/                    Pure ESM, zero gi:// imports (runs in Node 22 and GJS 1.86)
    tokens.js              Visual palette, 4px spacing scale, radii, motion timings
    island.js              Pure state machine: rest, step(state, event) -> Step
    conductor.js           Reentrancy-safe mailbox + single Clock wake scheduler
    geometry.js            Pure layout math: computeLayout(face, metrics) -> Layout
    format.js              Pure formatting: duration, track labels, percentages
  shell/                   GNOME Shell 49 / Clutter / St Adapters
    scope.js               Reverse-order resource disposal container
    host.js                Sole Adapter for private Main/panelBox/dateMenu/messageTray APIs
    motion.js              Single easing curve helper (cubic-bezier(0.22, 1, 0.36, 1))
    pill.js                Compact, Level, Status, Notice, Elapsed Clutter/St surface
    cards.js               Expanded MediaCard (with scrub) and CountdownCard views
  sources/                 Fedora System Adapters (Desk Seam)
    mpris.js               Dedicated Gio MPRIS2 D-Bus adapter (seek, extrapolate, art)
    osd.js                 GNOME OSD override (volume, mic, brightness) with fullscreen passthrough
    power.js               UPowerGlib DisplayDevice plug/unplug and low-battery edges
    bluetooth.js           GnomeBluetooth connect/disconnect + battery edges
    timer.js               GSettings persisted wall-clock endsAt + Quick Settings + shortcut
    control.js             Local D-Bus control seam (org.dynamicisland.Control) for CLI and tests
tests/
  core.test.js             Dual-runtime (Node 22 + GJS 1.86) behavioral suite at Core seams
scripts/
  check-no-comments.mjs    Zero-comment lexer gate for JS, CSS, XML, and shell
  check-unslop.mjs         Unslop and deslop-ui token and style gate
  run-tests.mjs            Runs Node 22 and GJS 1.86 test suites
  screenshot.sh            Isolated headless GNOME Shell 49 PNG capture across all faces
  install-fedora.sh        Idempotent Fedora user extension installer + schema compile
  uninstall-fedora.sh      Clean disable, removal, and schema cleanup
  islandctl.sh             D-Bus control CLI for live inspection and triggering
  verify.sh                Master verification lever
```

## Frozen Contracts

### 1. Core Island Interface (`extension/core/island.js`)

Exports `createInitialState()` and `step(state, event)`.

```
Event:
  { type: 'sense', at, signal }
  { type: 'touch', at, gesture }
  { type: 'wake', at }
  { type: 'part', at }

Signal:
  { tag: 'media', media: { id, title, artist, artUrl, playing, canNext, canPrev, canSeek, lengthUs, positionUs, rate, sampledAt } | null }
  { tag: 'countdown', countdown: { tag: 'running', endsAt } | { tag: 'paused', remainingMs } | null }
  { tag: 'level', icon, label, value, maxLevel }
  { tag: 'status', id, icon, label, figure, tone }
  { tag: 'notice', id, icon, title, body, tone, dwellMs }
  { tag: 'retract', id }

Gesture:
  { tag: 'press', target: 'lead' | 'trail' | 'clock' | 'backdrop' }
  { tag: 'open', kind: 'media' | 'countdown' }
  { tag: 'toggle' }
  { tag: 'close' }
  { tag: 'dismiss' }
  { tag: 'enter' }
  { tag: 'leave' }
  { tag: 'media', action: 'toggle' | 'next' | 'previous' | 'raise' }
  { tag: 'seek', positionUs }
  { tag: 'timer', action: 'start' | 'pause' | 'resume' | 'add' | 'stop', minutes }
  { tag: 'wind', minutes }

Step:
  { state, face, wakeAt, commands }

Face:
  { tag: 'rest' }
  { tag: 'compact', lead, trail, unread }
  { tag: 'level', icon, label, value, maxLevel, percent }
  { tag: 'status', id, icon, label, figure, tone }
  { tag: 'elapsed', title, detail }
  { tag: 'notice', id, icon, title, body, tone }
  { tag: 'media', media, countdown, positionUs, lengthUs }
  { tag: 'countdown', remainingMs, running, media }

Command:
  { to: 'media', action: 'toggle' | 'next' | 'previous' | 'raise' | 'seek', positionUs }
  { to: 'timer', action: 'persist', countdown }
  { to: 'timer', action: 'complete' }
  { to: 'calendar', action: 'toggle' }
```

### 2. Conductor Interface (`extension/core/conductor.js`)

Exports `createConductor({ desk, surface, clock, initialState })` returning `{ dispatch(event), getState(), getFace(), stop() }`.
- Reentrancy-safe FIFO mailbox capped at 256 events.
- Single scheduled wake via `clock.wakeAt(at, fn)`.
- On each step: renders `face` to `surface.render(face, state)`, performs `commands` via `desk.perform(command)`, schedules next wake.
- `stop()` dispatches `{ type: 'part', at: clock.now() }`, cancels wake, detaches `desk`, unmounts `surface`, and returns the surviving `state`.

### 3. Geometry Interface (`extension/core/geometry.js`)

Exports `computeLayout(face, metrics)`.
- `metrics`: `{ monitorX, monitorY, monitorWidth, panelHeight, clockX, clockWidth, leftEdge, rightEdge, scaleFactor }`.
- Returns `{ visible, mode, x, y, width, height, radius, leadWidth, trailWidth, clockOffsetX }`.
- Invariant: `x + clockOffsetX === clockX` on every compact and transient face, with compact wings sized to their active side and clamped cleanly inside `[leftEdge + 8, rightEdge - 8]`.

### 4. Host and Surface Adapters

- `host.js` owns `Main.layoutManager.addChrome(root, { trackFullscreen: true, affectsStruts: false })`, raises `root` right above `Main.layoutManager.panelBox`, manages `dateMenu.container.opacity` + unread dot mirroring, manages `Main.messageTray.bannerBlocked` only while expanded (restoring `dateMenu.menu.isOpen`), and exposes fullscreen detection for OSD passthrough.
- `pill.js` and `cards.js` render strictly from `face` + `layout` and emit `Gesture` objects via callback.

## Pre-Agreed Test Seams

1. **Core Island Seam (`step`)**: tested in both Node 22 and GJS 1.86 for priority preemption, dwell expiry, hover hold, media pause timeout, countdown tick/expiry, wind guard (only active timer), split wing assignment, and invariant fuzzing.
2. **Conductor Seam (`createConductor`)**: tested with fake Desk, Surface, and ManualClock for reentrant commands, single active wake timer, error isolation, and clean `stop()`.
3. **Geometry Seam (`computeLayout`)**: tested for exact clock center invariance across all faces, 4px grid alignment, and clamping on narrow monitors.
4. **Static Gates (`check-no-comments.mjs`, `check-unslop.mjs`)**: verify zero comments in all source code and zero slop tokens/patterns.
5. **Headless GNOME Shell 49 Seam (`scripts/screenshot.sh`)**: boots real GNOME Shell 49 in an isolated session, drives the extension over `org.dynamicisland.Control`, captures PNG screenshots for every face, and verifies non-blank output plus enable/disable teardown.
