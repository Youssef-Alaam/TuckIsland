# Domain Glossary

Canonical terms for DynamicIsland on Fedora Linux.

## Island

The single top-center surface anchored to the desktop clock that expands only when something is happening and disappears back into the stock clock at rest.

## Standing Activity

An ongoing activity that persists until it ends or expires after inactivity. In v1 there are two standing activities: Media and Countdown.

## Passing Activity

A momentary event that takes the front for a bounded dwell and then clears automatically. In v1 passing activities are Level, Status, Elapsed, and Notice.

## Front

The single activity that holds the island's full focus at a given instant, either a passing activity or an expanded standing card.

## Queue

Passing activities waiting for the front when a higher-priority or currently held item occupies it.

## Dwell

The time window a passing activity holds the front before expiring, pausing while the pointer holds a readable item open.

## Wing

The symmetric space flanking the stationary clock. Media owns the lead wing on the left and Countdown owns the trail wing on the right so items never jump sides.

## Face

The pure visual state the island presents at a moment in time: Rest, Compact, Level, Status, Elapsed, Notice, MediaCard, or CountdownCard.

## Gesture

An input performed by the person on the island: pressing a wing, pressing the clock, opening or closing a card, toggling playback, seeking, winding an active countdown, or dismissing a passing item.

## Command

An outward action the island requests from the desktop: media playback control, seeking, opening the calendar, updating persisted timer state, playing a completion chime, or posting a critical completion alert.
