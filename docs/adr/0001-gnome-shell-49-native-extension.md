# ADR 0001: Native GNOME Shell 49 ESM Extension on Fedora 43

## Status

Accepted by council (Gemini Neon, Claude Opus 5.6, Claude Sonnet 5.6, DeepSeek V4.1 Flash).

## Context

Fedora 43 Workstation runs GNOME Shell 49.10 on Wayland (Mutter). Mutter does not implement `wlr-layer-shell-unstable-v1`. A standalone GTK4 or Electron client cannot position itself at top center, cannot stay above regular windows without stealing focus or appearing in Alt+Tab, and cannot suppress GNOME's native volume/brightness OSD popup.

## Decision

Build DynamicIsland as a native GNOME Shell 49 ESM extension with a pure ESM core (`extension/core/`) that imports no GI modules so the same source runs unmodified in both Node 22 and GJS 1.86.

Anchor the island via `Main.layoutManager.addChrome(root, { trackFullscreen: true, affectsStruts: false })` stacked directly above `Main.layoutManager.panelBox` so native modal dialogs, screenshot UI, and system popups paint above the island. Keep the GNOME clock fixed in place by hiding `dateMenu` with opacity 0 while live and mirroring the clock text and unread indicator inside the island at the exact same horizontal coordinate.

Leave GNOME's native MessageTray banners intact rather than replacing private `_showNotification` internals, blocking banners only while an expanded island card is open and restoring `dateMenu.menu.isOpen` on close.

## Consequences

- Zero duplicate OSD popups and zero Wayland placement hacks.
- Pure core logic runs fast automated tests in both Node 22 and GJS 1.86.
- Real visual verification runs against headless `gnome-shell --headless --no-x11` using `Shell.Screenshot.screenshot_area`.
- Extension code changes in an active Wayland session require logging out and back in due to GJS ESM caching.
- Private GNOME Shell APIs are isolated behind `extension/shell/host.js` and `extension/sources/osd.js`, targeting `shell-version: ["49"]`.
