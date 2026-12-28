# ADR 0003. Control center mirrors and views that sleep

Accepted for v3.

## Context

The Action Panel needs Wi-Fi, Bluetooth, Power Mode, Night Light, Dark Style, Do Not Disturb and battery state. GNOME Shell already owns clients, permission checks and translated subtitles for each. Second clients for NetworkManager, BlueZ, UPower and power profiles would duplicate that work and could disagree with Quick Settings. Shell 49 exports no public API for its own items.

The panel, the volume mixer and the notification list also need live updates while visible. The v2 island does nothing while idle, and v3 must keep that.

## Decision

Mirror the Quick Settings items. `sources/toggles.js` is the only file that reads the private fields, such as `_network._wirelessToggle` or `quickSettingsItems[0]`.

- Look every item up again on each read and each wake. Keep no reference between them.
- Treat a missing, hidden, unreactive or destroyed item as unavailable. Its tile is dimmed, takes no input and reads Unavailable.
- Catch every failure inside the source. A Shell change may cost a tile, never the card.
- Change state through the item. Power Mode cycles the profiles its proxy offers.

Use Shell's exported objects where they exist: the mixer control, brightness manager, input source manager, system actions and message tray.

Give each source a `subscribe()` that returns its release. Signals connect with the first subscriber and disconnect with the last. A view calls it in `wake()` and releases in `sleep()`. Both may run repeatedly. The surface calls `sleep()` on every path that hides a view, including a failed render and disable.

Keep system actions and notification text out of the reducer, faces and D-Bus. The Action Panel calls `sources/session.js` in the Shell process.

## Consequences

The island and Quick Settings always agree, and Shell keeps enforcing its own lockdown and permission rules. A closed island holds no subscriptions. The mirrors depend on private Shell 49 fields, so check `toggles.js` first for every new Shell release. A renamed field appears as an Unavailable tile and a debug message, without an error dialog.

Power Mode is the weakest mirror. It writes `ActiveProfile` on the toggle's private proxy, because the item itself can only switch between two profiles.

Reading notifications sets GNOME's own `acknowledged` flag. They stay in the native list until they are dismissed.
