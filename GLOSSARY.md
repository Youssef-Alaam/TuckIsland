# DynamicIsland glossary

**Island** is the top-center surface on the primary monitor. It stays mounted through Overview. GNOME hides it in fullscreen.

**Housing** is the visible, rounded background and its content. Its spring animation runs inside a separate hit region that reaches the top edge of the monitor.

**Face** is the current presentation. The idle face is empty. Compact faces show media, a timer, or both in a split view. Expanded cards show one page of the carousel. The other faces show a drop target or passing feedback.

**Peek** is the small expansion on pointer entry. After 200 ms the preferred page opens without taking focus.

**Pinned card** is a card kept open by a click or keyboard command. It owns a Shell grab until dismissal. A hover card has no grab and closes 380 ms after pointer exit.

**Carousel** is the fixed row of five pages: Apps, Time & Date, Now Playing, the utility slot and Settings. Every page is 360 × 184 logical pixels, so a swipe never moves the card edge. It stops at both ends.

**Preferred page** is where hover, a click or the shortcut lands. Media wins, then an active timer, then Time & Date.

**Utility slot** is the fourth page. Its **widget** is the timer, the to-do list or the clipboard history.

**Visit** is a timer opened from its own pill while another widget is chosen. Leaving the page ends the visit.

**App Shelf** holds up to four ordered application desktop IDs. Pinning an app saves a shortcut independently of whether a card is pinned.

**Standing activity** is media playback or a running or paused countdown. Both can continue behind other faces.

**Passing activity** is a level, status, notice or elapsed timer. The front item is visible for its dwell time. Hover pauses dwell for notices and elapsed timers. Up to three readable items wait in the queue.

**Gesture** carries user input or an interaction change to the reducer. A **command** asks a desktop adapter to perform an action such as seeking, saving a timer or toggling the calendar.

**Wake** is the single next deadline chosen by the reducer. The conductor cancels the prior wake when a new event changes that deadline.
