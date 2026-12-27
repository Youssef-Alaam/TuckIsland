import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = 'dynamic-island@fedora.local';
const OUTPUT = GLib.getenv('ISLAND_PREFS_PNG');
const RESULT_PATH = GLib.getenv('ISLAND_RESULT');
const POLL_MS = 200;
const TIMEOUT_MS = 20000;
const SETTLE_MS = 1500;
const MIN_COLORS = 16;
const CAPTURE_HEIGHT = 610;

function prefsWindow() {
    return global.get_window_actors()
        .map(actor => actor.meta_window)
        .find(window => window.title === 'Dynamic Island for Fedora') ?? null;
}

async function waitFor(probe, what) {
    for (let waited = 0; waited < TIMEOUT_MS; waited += POLL_MS) {
        const value = probe();
        if (value)
            return value;
        await Scripting.sleep(POLL_MS);
    }
    throw new Error(`timed out waiting for ${what}`);
}

function countColors(path) {
    const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
    const pixels = pixbuf.get_pixels();
    const colors = new Set();
    for (let row = 0; row < pixbuf.get_height(); row++) {
        for (let column = 0; column < pixbuf.get_width(); column++) {
            const offset = row * pixbuf.get_rowstride() + column * pixbuf.get_n_channels();
            colors.add(`${pixels[offset]},${pixels[offset + 1]},${pixels[offset + 2]}`);
        }
    }
    return { width: pixbuf.get_width(), height: pixbuf.get_height(), colors: colors.size };
}

async function capture() {
    Main.overview.hide();
    const extension = await waitFor(() => Main.extensionManager.lookup(UUID), 'the extension');
    await Scripting.sleep(SETTLE_MS);
    Main.extensionManager.openExtensionPrefs(extension.uuid, '', {});

    const window = await waitFor(prefsWindow, 'the preferences window');
    Main.activateWindow(window);
    await waitFor(() => global.display.focus_window === window, 'window focus');
    await Scripting.sleep(SETTLE_MS);
    const frame = window.get_frame_rect();
    window.move_resize_frame(true, frame.x, 48, frame.width, CAPTURE_HEIGHT);
    await waitFor(() => window.get_frame_rect().height === CAPTURE_HEIGHT, 'the taller window');
    await Scripting.sleep(SETTLE_MS);
    await Scripting.waitLeisure();

    const stream = Gio.File.new_for_path(OUTPUT).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot_window(true, false, stream);
    stream.close(null);

    const image = countColors(OUTPUT);
    if (image.colors < MIN_COLORS)
        throw new Error(`screenshot looks blank (${image.colors} colors)`);
    return image;
}

export async function run() {
    await Scripting.disableHelperAutoExit();
    let result;
    try {
        result = { ok: true, ...await capture() };
    } catch (error) {
        result = { ok: false, error: `${error.message}\n${error.stack}` };
        console.error(error);
    }
    GLib.file_set_contents(RESULT_PATH, JSON.stringify(result));
}
