import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = 'tuck-island@amir-azzam.github.io';
const OUTPUT = GLib.getenv('ISLAND_PREFS_PNG');
const RESULT_PATH = GLib.getenv('ISLAND_RESULT');
const POLL_MS = 200;
const TIMEOUT_MS = 20000;
const SETTLE_MS = 1500;
const MIN_COLORS = 16;
const CAPTURE_HEIGHT = 940;

function prefsWindow() {
    return global.get_window_actors()
        .map(actor => actor.meta_window)
        .find(window => window.title === 'Tuck Island (Dynamic Island)') ?? null;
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

async function shootWindow(path) {
    const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
    await new Shell.Screenshot().screenshot_window(true, false, stream);
    stream.close(null);
}

async function exercisePins(window, settings) {
    Main.overview.hide();
    await Scripting.sleep(600);
    const seat = global.stage.context.get_backend().get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), 320, 500);
    await Scripting.sleep(200);
    const frame = window.get_frame_rect();
    const click = async (x, y) => {
        pointer.notify_absolute_motion(GLib.get_monotonic_time(), frame.x + x, frame.y + y);
        await Scripting.sleep(100);
        for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
            pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
            await Scripting.sleep(100);
        }
        await Scripting.sleep(400);
    };
    const press = async symbol => {
        for (const state of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
            keyboard.notify_keyval(GLib.get_monotonic_time(), symbol, state);
        await Scripting.sleep(45);
    };
    const widget = () => settings.get_string('utility-widget');
    await click(425, 270);
    await press(Clutter.KEY_Down);
    await press(Clutter.KEY_Return);
    await waitFor(() => widget() === 'todo', 'the Utility slot to become To-Do list');
    await Scripting.sleep(400);
    await click(425, 270);
    await press(Clutter.KEY_Up);
    await press(Clutter.KEY_Return);
    await waitFor(() => widget() === 'timer', 'the Utility slot to return to Focus timer');
    await Scripting.sleep(400);
    const pins = () => settings.get_strv('pinned-apps');
    await click(422, 137);
    await waitFor(() => pins()[0] === 'org.gnome.Calculator.desktop', 'Move down');
    await click(380, 192);
    await waitFor(() => pins()[0] === 'org.gnome.Nautilus.desktop', 'Move up');
    await click(464, 192);
    await waitFor(() => pins().length === 1, 'Remove');
    await click(450, 87);
    for (const key of 'calculatorx')
        await press(key.codePointAt(0));
    await Scripting.sleep(600);
    await shootWindow(OUTPUT.replace(/\.png$/, '-no-apps.png'));
    await press(Clutter.KEY_BackSpace);
    await Scripting.sleep(600);
    await shootWindow(OUTPUT.replace(/\.png$/, '-chooser.png'));
    await click(245, 340);
    await waitFor(() => pins()[1] === 'org.gnome.Calculator.desktop', 'Add app');
    settings.set_strv('pinned-apps', [...pins(), 'org.gnome.Settings.desktop', 'missing.desktop']);
    await Scripting.sleep(800);
    await click(450, 87);
    await click(464, 300);
    await waitFor(() => pins().length === 3, 'live reload and missing app removal at capacity');
}

async function openFromIsland(island) {
    island.dispatch({ type: 'touch', at: island.now(), gesture: { tag: 'open', kind: 'settings' } });
    await Scripting.sleep(SETTLE_MS);
    const find = actor => actor.accessible_name === 'All settings' ? actor
        : actor.get_children().reduce((found, child) => found ?? find(child), null);
    const button = find(island.getHost().getRoot());
    const [x, y] = button.get_transformed_position();
    const seat = global.stage.context.get_backend().get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    pointer.notify_absolute_motion(GLib.get_monotonic_time(), x + button.width / 2, y + button.height / 2);
    for (const state of [Clutter.ButtonState.PRESSED, Clutter.ButtonState.RELEASED]) {
        await Scripting.sleep(100);
        pointer.notify_button(GLib.get_monotonic_time(), Clutter.BUTTON_PRIMARY, state);
    }
    await waitFor(() => island.getState().open === null, 'the island to close');
}

async function capture() {
    Main.overview.hide();
    const extension = await waitFor(() => Main.extensionManager.lookup(UUID), 'the extension');
    await Scripting.sleep(SETTLE_MS);
    const settings = extension.stateObj.getSettings();
    settings.set_strv('pinned-apps', ['org.gnome.Nautilus.desktop', 'org.gnome.Calculator.desktop']);
    Gio.Settings.sync();
    await openFromIsland(extension.stateObj.getController());

    const window = await waitFor(prefsWindow, 'the preferences window');
    Main.activateWindow(window);
    await waitFor(() => global.display.focus_window === window, 'window focus');
    await Scripting.sleep(SETTLE_MS);
    const frame = window.get_frame_rect();
    window.move_resize_frame(true, frame.x, 48, frame.width, CAPTURE_HEIGHT);
    await waitFor(() => window.get_frame_rect().height === CAPTURE_HEIGHT, 'the taller window');
    await Scripting.sleep(SETTLE_MS);
    await Scripting.waitLeisure();

    await shootWindow(OUTPUT);

    const image = countColors(OUTPUT);
    if (image.colors < MIN_COLORS)
        throw new Error(`screenshot looks blank (${image.colors} colors)`);
    await exercisePins(window, settings);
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
