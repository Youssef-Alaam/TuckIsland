# Contributing to Tuck Island

Use GNOME Shell 46–49 on Wayland (Red Hat or Debian family). Run commands from the repository root.

## Set up a development system

```bash
sudo dnf install nodejs gjs glib2 gnome-shell pulseaudio-utils zip unzip
```

The tests use `node` and `gjs`. Packaging needs `glib-compile-schemas` from `glib2`, `gnome-extensions` from `gnome-shell`, `zip`, and `unzip`. The live wave uses `parec` from `pulseaudio-utils`.

For the graphical wave test, install `pipewire`, `wireplumber`, `pipewire-pulseaudio`, and `pipewire-utils`. They provide `pipewire`, `wireplumber`, `pipewire-pulse`, `pw-cat`, and `pw-link`. The test uses a private audio socket.

## Find the right code

Start with the [architecture guide](docs/ARCHITECTURE.md), [glossary](GLOSSARY.md), and [architecture decisions](docs/adr/).

- [Core](extension/core/) contains the reducer, timing rules, and layout calculations. Keep this code independent of GNOME imports.
- [Shell](extension/shell/) draws the island and handles input. [Sources](extension/sources/) connect it to desktop services.
- [Preferences](extension/prefs.js) runs in a separate GTK process and shares GSettings with the extension.

## Project rules

- Write no comments in JavaScript, CSS, XML, SVG, shell scripts, or YAML. [check-no-comments.mjs](scripts/check-no-comments.mjs) scans code under `extension/`, `tests/`, and `scripts/`. Document design decisions in Markdown.
- Follow the visual and motion rules in [check-unslop.mjs](scripts/check-unslop.mjs). Use the 4 px spacing grid, existing radii, and monochrome icons. Avoid gradients, shadows, shader effects, and looping animations. Respect reduced motion.
- Cover behavior changes in [tests/core.test.js](tests/core.test.js) where possible. The same tests must pass under Node and GJS.
- Keep idle CPU work at zero. Use events and schedule only the next required update. Leave no polling, timers, or subprocesses running while idle. Disconnect signals and release resources on disable.

## Verify a change

Run the fast checks during development. They cover comments, visual rules, syntax, both test runtimes, and the contents of a temporary extension package.

```bash
bash scripts/verify.sh --skip-screenshots
```

For Shell changes, run the full checks. For Preferences changes, also run the separate GTK probe.

```bash
bash scripts/verify.sh
bash scripts/screenshot-prefs.sh
```

The graphical probes use temporary homes, keyfile settings, and virtual Wayland monitors. They update files in [artifacts/screenshots/](artifacts/screenshots/README.md). Review the diff before including any captures. The coexistence probe uses your local Blur my Shell installation if available. Set `ISLAND_BLUR_SOURCE` to its extension directory if installed elsewhere.

To repeat one suite, set `ISLAND_SUITE` on the screenshot command.

```bash
ISLAND_SUITE=media bash scripts/screenshot.sh
```

The suites are `shelf`, `activity`, `media`, `pages`, `utility`, `actions`, `floors`, `system`, `exits`, `feed`, `drop`, `wave`, `tuck`, `monitors`, and `hidpi`. The full run uses four parallel groups because six concurrent Shell sessions have stalled in the graphics driver.

To try the change in your own session, follow the [installation instructions](README.md#install-on-linux-gnome-4649). Run `bash scripts/install.sh` again after edits, then log out and back in on Wayland.

## Open an issue

Search existing issues first. Choose **Bug report** for a reproducible problem or **Feature request** for a proposed change.

For bugs, include the shortest steps to reproduce, the expected and actual results, distribution and GNOME Shell versions, session type, display scaling, and relevant extensions. Mention Blur my Shell and **Minimal top bar**. To check recent Shell messages, run this after reproducing the problem.

```bash
journalctl --user -b _COMM=gnome-shell --since "5 minutes ago" --no-pager
```

Share only relevant lines or the failed verification step. Remove personal paths, names, notification text, and clipboard contents from logs and screenshots.

## Open a pull request

1. Create a branch from `main` in your fork. Keep the change focused on one behavior.
2. Add a regression test for a bug fix. For a visual change, include before and after captures with sample data.
3. Open a pull request against `main`. Link the issue, explain what changes for users, and list the commands you ran, their results, and anything you couldn't check.
