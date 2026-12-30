# Amir's version for Windows, patched

Based on [amir-azzam/TuckIsland](https://github.com/amir-azzam/TuckIsland), commit `3b3e72b` (30 December 2026). Design, features and Tuck himself are Amir's. Only `windows/` was changed, under the same license, GPL-3.0-or-later.

## Fixed

| Was | Now |
| --- | --- |
| The clock and the calendar's "today" used UTC | They use the PC's own time, and the open clock keeps moving |
| No Windows notification ever arrived | Real notifications pop up and are listed; dismissing removes them from Windows too |
| Wi-Fi, Bluetooth, Night Light and Power Mode showed fixed text | They show what Windows reports |
| Focus Assist always said "Off" | It says "Settings", which is what it opens |
| Brightness always started at 75% | It is read from the screen, and the slider hides when there is none |
| Log out, restart and shut down ran on one click | They ask first |
| Sleep could hibernate instead | It sleeps |
| Tasks could not be typed | A click or a scroll on the to-do page takes the keyboard, and closing gives it back |
| Arabic was drawn backwards and unjoined; other scripts were empty boxes | Windows draws the text its font has no plain letters for |
| Links and text could not be dropped, though the design has a face for it | They can, with the preview |
| Clicking the desktop hid the island | Only real full-screen windows hide it |
| The keyboard label showed the island's own language | It follows the window in front, and the button switches it |
| The song position stayed where it was when the page opened | It moves, also after a seek |
| A paused song came back right after it had expired | It stays away until it plays again |
| The wave froze while a timer shared the pill | It moves |
| Blurry on scaled displays | Sharp |
| Brightness opened a console window for a moment | It does not |
| A second start opened a second island | It ends by itself |

## Not changed

Memory, processor use and drawing speed are as they were. The volume and brightness sliders take clicks, not drags.
