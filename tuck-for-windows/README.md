# Tuck for Windows

A small black island at the top of your screen. It shows what is playing, lets notifications out, keeps your timers and
opens into pages: music and mixer, notifications, control centre, calendar and reminders, weather, timers, to-do, notes,
clipboard, shelf, apps, and Claude Code requests. English and Arabic.

Native Rust, no web view, no graphics card: its own small canvas. At rest it draws nothing.

## Use it
| Do this | What happens |
|---|---|
| Rest the mouse on it, or click | opens; leave and it folds |
| Wheel, or the dots | next page |
| Drag it | parks on any edge of any screen |
| Drop a link or text | opens in the browser |
| Drop files | kept on the shelf |
| Right click, or the tray icon | menu |
| Ctrl+Alt+Space | command bar |
| Ctrl+Alt+I | open or fold |

## What leaves your PC
Nothing, unless you turn it on: lyrics send the song's title to lrclib.net, weather sends the city's position to
Open-Meteo, a calendar link is read from the address you gave, Google Calendar is read (never written) after you sign in. Clipboard history is off by default and never saved.

## Install
There is no ready-made download yet: build it as below, then run `dist\Tuck-Setup.exe`. It installs for your user only, no
administrator needed, and adds an uninstaller. It is not signed, so Windows may warn about an unknown publisher.
Made and tested on Windows 11, 64-bit.

## Build
You need [Rust](https://rustup.rs) (1.100 is what it was built with) and the Visual Studio C++ build tools. Then, in this folder:

`powershell -ExecutionPolicy Bypass -File scripts\release.ps1` makes `dist\Tuck-Setup.exe`. `cargo test --lib` runs the tests.
`cargo run --example photo -- control en out.png` draws a page without opening a window.

Signing in to Google Calendar needs a client of your own: make a "Desktop app" OAuth client in Google's console with the Calendar
API on, and save its file here as `google-client.json` before building. Git ignores that file. Without it everything else
works, calendar links too.

## Tuck himself
Tuck was drawn and brought to life by amir-azzam for [Tuck Island](https://github.com/amir-azzam/TuckIsland), the GNOME
Shell extension. Here: what he does in [src/core/tuck.rs](src/core/tuck.rs), how he looks in [src/ui/tuck](src/ui/tuck/art.rs).
His moods come from real events: [src/core/mood.rs](src/core/mood.rs). `cargo run --example photo_tuck -- photos` draws them all.

[GPL-3.0-or-later](LICENSE), because Tuck is. Other parts are translated from Atoll (MIT): see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
