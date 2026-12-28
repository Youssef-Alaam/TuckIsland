# DynamicIsland glossary

**Island** is the top-center surface on the primary monitor. It stays mounted through Overview. GNOME hides it in fullscreen.

**Housing** is the visible, rounded background and its content. Its spring animation runs inside a separate hit region that reaches the top edge of the monitor.

**Face** is the current presentation. The idle face is empty. Compact faces show media, a timer, or both in a split view. Expanded cards show one page of the carousel. The other faces show a drop target or passing feedback.

**Peek** is the small expansion on pointer entry. After 200 ms the preferred page opens without taking focus.

**Pinned card** is a card kept open by a click or keyboard command. It owns a Shell grab until dismissal. A hover card has no grab and closes 380 ms after pointer exit.

**Carousel** is the fixed row of seven pages: Calendar, Apps, Home, Now Playing, Notifications, the utility slot and Settings. Every page is 360 × 212 logical pixels, so a swipe between pages never moves the card edge. It stops at both ends.

**Home** is the third page and the only one with **floors**. The upper floor shows the time and date. The lower floor is the Action Panel. Vertical scrolling, Up and Down, or the dots on the right edge change floors. Entering Home always starts on the upper floor.

**Action Panel** is Home's lower floor, with system buttons, volume and brightness sliders and six quick toggles. It is 360 × 296 logical pixels, or 360 × 264 without an adjustable display backlight.

**Pager** is the row of dots along the bottom edge. The **rail** is the pair of dots on Home's right edge. Every dot is a button.

**Glyph** is one of the island's own monochrome icons, named by a short key such as `media-play`. GNOME's symbolic icon names map to glyphs. App icons never do.

**Mirror** is a control that reads and drives a GNOME Quick Settings item instead of talking to its service. A mirror whose item is missing is dimmed and reads Unavailable.

**Live source** follows changes in the system for a view. A view subscribes when it **wakes** and releases when it **sleeps**. A closed island has no live subscriptions, except one to the speaker sound while the pill shows the wave.

**Wave** is the three bars on the pill while media plays: bass, middle and treble of what the speakers play. It **rests** at fixed heights when nothing can be measured.

**Web drop** is a link or text dragged from another window onto the island. A link **opens** in the browser. Other text becomes a **search**. An app drop pins an app instead.

**Vacated band** is the strip under the card that the Action Panel covered before it shrank. A pointer resting there keeps the card open for 800 ms, although the strip no longer belongs to the island.

**Reading** is keeping the Notifications page open for 600 ms. Only then are the listed notifications marked as read. Swiping past the page reads nothing.

**Preferred page** is where hover, a click or the shortcut lands. Media wins, then an active timer, then Home.

**Utility slot** is the sixth page. Its **widget** is the timer, the to-do list or the clipboard history.

**Visit** is a timer opened from its own pill while another widget is chosen. Leaving the page ends the visit.

**App Shelf** holds up to four ordered application desktop IDs. Pinning an app saves a shortcut independently of whether a card is pinned.

**Standing activity** is media playback or a running or paused countdown. Both can continue behind other faces.

**Passing activity** is a level, status, notice or elapsed timer. The front item is visible for its dwell time. Hover pauses dwell for notices and elapsed timers. Up to three readable items wait in the queue.

**Gesture** carries user input or an interaction change to the reducer. A **command** asks a desktop adapter to perform an action such as seeking, saving a timer or toggling the calendar. System actions such as Lock are not commands. The Action Panel calls them directly.

**Wake** is the single next deadline chosen by the reducer. The conductor cancels the prior wake when a new event changes that deadline.
