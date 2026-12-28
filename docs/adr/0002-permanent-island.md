# ADR 0002. Permanent monitor-centered island and native app drops

Accepted for v2. This supersedes the clock anchoring and mirroring decisions in ADR 0001.

## Context

A permanent housing needs a reliable top-edge target, keyboard access to the calendar and no interference with fullscreen applications. Users also need to copy app shortcuts without changing Dash favorites or Grid order.

## Decision

Center the island on the primary monitor. Keep the native date button mapped for GNOME shortcuts, visually suppress it and remove it from picking and focus traversal. Use LayoutManager fullscreen tracking. Separate the stable hit region from the spring-driven visual actor. Store up to four desktop IDs in an independent GSettings key.

Use GNOME’s AppIcon drag protocol. On Shell 49.10, accepting the copy and returning false after pinning both changed the initially sparse Grid layout after a pause over a gap. AppDisplay invokes its page save even on cancellation. Accept the copy and replace only the pending island drop’s page save with a redisplay. The extension never writes Grid or Dash settings.

## Consequences

The native calendar, date button parent and shell keyboard binding survive. Fullscreen applications keep the display unobstructed. The Grid adapter depends on private Shell 49 methods. Recheck the drag lifecycle and saved settings before supporting another Shell release. The isolated probe compares the complete Grid variant and favorite IDs across real virtual pointer drops.
