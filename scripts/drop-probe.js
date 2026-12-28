import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';

import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const ASSET_DIR = GLib.getenv('ISLAND_ASSET_DIR');
const CLIENT = GLib.build_filenamev([GLib.path_get_dirname(GLib.getenv('ISLAND_PROBE')), 'drag-client.js']);
const OPENED = GLib.build_filenamev([ASSET_DIR, 'opened']);
const LINK = '1|https://example.com/private/path?token=abc#part|';
const SEARCH = '1|https://www.google.com/search?q=tide%20times%20Harwich%20%26%20Dover|';
const START = [960, 620];
const TARGET = [960, 20];
const CROP = { width: 640, height: 120 };
const STEP_MS = 16;

export function createDropSuite(kit) {
    const {
        input, artPath, away, check, note, controller, state, tag, settle, capture, mappedByClass, sense, touch,
        islandRoot, runCli, toggleExtension,
    } = kit;
    const seat = global.stage.context.get_backend().get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const finger = seat.create_virtual_device(Clutter.InputDeviceType.TOUCHSCREEN_DEVICE);
    const now = () => GLib.get_monotonic_time();
    const { PRESSED, RELEASED } = Clutter.ButtonState;
    const press = (pressed, code = Clutter.BUTTON_PRIMARY) => pointer.notify_button(now(), code, pressed ? PRESSED : RELEASED);
    const escape = pressed => keyboard.notify_keyval(now(), Clutter.KEY_Escape,
        pressed ? Clutter.KeyState.PRESSED : Clutter.KeyState.RELEASED);
    let at = START;

    const glide = async ([x, y], steps = 8) => {
        const [fromX, fromY] = at;
        for (let step = 1; step <= steps; step++) {
            pointer.notify_absolute_motion(now(), fromX + (x - fromX) * step / steps, fromY + (y - fromY) * step / steps);
            await Scripting.sleep(STEP_MS);
        }
        at = [x, y];
    };
    const launch = async (mode, freeze) => {
        const launcher = new Gio.SubprocessLauncher({ flags: Gio.SubprocessFlags.NONE });
        launcher.setenv('GDK_BACKEND', 'wayland', true);
        launcher.setenv('GSK_RENDERER', 'cairo', true);
        launcher.set_stdout_file_path(GLib.build_filenamev([ASSET_DIR, 'client.log']));
        launcher.set_stderr_file_path(GLib.build_filenamev([ASSET_DIR, 'client-errors.log']));
        const process = launcher.spawnv(['gjs', CLIENT, mode, artPath, String(freeze)]);
        const find = () => global.get_window_actors().map(actor => actor.meta_window)
            .find(window => window.title === 'dragclient');
        for (let waited = 0; waited < 10000 && !find(); waited += 100)
            await Scripting.sleep(100);
        const window = find();
        if (!window)
            throw new Error(`${mode}: the drag client did not open`);
        await Scripting.sleep(400);
        window.move_frame(true, 660, 400);
        await Scripting.sleep(200);
        const close = async () => {
            process.force_exit();
            for (let waited = 0; waited < 3000 && find(); waited += 50)
                await Scripting.sleep(50);
        };
        return { close };
    };
    const lift = async () => {
        at = START;
        pointer.notify_absolute_motion(now(), 950, 610);
        await Scripting.sleep(60);
        pointer.notify_absolute_motion(now(), ...START);
        await Scripting.sleep(80);
        press(true);
        await Scripting.sleep(60);
        await glide([960, 540], 6);
        await Scripting.sleep(80);
    };
    const carry = async (target = TARGET) => {
        await lift();
        await glide(target);
        await Scripting.sleep(500);
    };
    const opened = () => GLib.file_test(OPENED, GLib.FileTest.EXISTS)
        ? new TextDecoder().decode(GLib.file_get_contents(OPENED)[1]).trim().split('\n') : [];
    const monitors = DND.dragMonitors.length;
    const idleFace = () => JSON.stringify(controller().getFace());

    const attempt = async (name, { mode, act, expected = null, freeze = 0 }) => {
        const before = opened().length;
        const rest = idleFace();
        const client = await launch(mode, freeze);
        await act(client);
        await settle(900);
        const calls = opened().slice(before);
        check(JSON.stringify(calls) === JSON.stringify(expected ? [expected] : []),
            `${name}: the browser saw ${JSON.stringify(calls)}`);
        check(!state().drag && !mappedByClass('di-target') && DND.dragMonitors.length === monitors,
            `${name}: drag state, highlight or monitor survived`);
        check(idleFace() === rest, `${name}: the island shows ${idleFace()}`);
        await client.close();
        await input.move(...away);
        await settle(300);
        note(`${name}: opened ${calls.length}`);
    };
    const labels = () => {
        const row = mappedByClass('di-drop');
        return row ? [mappedByClass('di-title')?.text, mappedByClass('di-secondary')?.text, row.accessible_name] : null;
    };
    const checkFace = async (name, action, wanted, shot) => {
        check(JSON.stringify(controller().getFace()) === JSON.stringify({ kind: 'web', action, tag: 'drop' }),
            `${name}: face ${JSON.stringify(controller().getFace())}`);
        check(JSON.stringify(labels()) === JSON.stringify(wanted), `${name}: labels ${JSON.stringify(labels())}`);
        await glide([1070, 56]);
        await settle(200);
        const mode = mappedByClass('di-title').clutter_text.ellipsize;
        check(mode === (action === 'open' ? Pango.EllipsizeMode.START : Pango.EllipsizeMode.END),
            `${name}: title ellipsizes at ${mode}`);
        check(mappedByClass('di-target') && mappedByClass('di-drop-icon')?.width === 28, `${name}: highlight or icon`);
        const reply = await runCli('state');
        const text = JSON.stringify(reply);
        check(text.includes('"action') && !/example\.com|token|tide|Harwich/.test(text),
            `${name}: the bus sees ${text}`);
        await capture(shot, CROP);
    };

    async function checkDrops() {
        await attempt('link', {
            mode: 'url', expected: LINK,
            async act() {
                await carry();
                await checkFace('link', 'open', ['example.com', 'Open in Chrome', 'example.com, Open in Chrome'], '25-drop-url');
                press(false);
            },
        });
        await attempt('text', {
            mode: 'text', expected: SEARCH,
            async act() {
                await carry();
                const query = 'tide times Harwich & Dover';
                await checkFace('text', 'search', [query, 'Search in Chrome', `${query}, Search in Chrome`], '25b-drop-search');
                press(false);
            },
        });
        await attempt('Firefox link', {
            mode: 'moz', expected: LINK,
            async act() {
                await carry();
                press(false);
            },
        });
        await attempt('return to the island', {
            mode: 'url', expected: LINK,
            async act() {
                await carry();
                await glide([960, 500]);
                check(tag() !== 'drop', `leaving kept ${tag()}`);
                await glide(TARGET);
                await Scripting.sleep(150);
                check(tag() === 'drop' && labels()?.[0] === 'example.com', `returning shows ${tag()}`);
                press(false);
            },
        });
        await attempt('Overview', {
            mode: 'url', expected: LINK,
            async act() {
                await lift();
                await glide([960, 500], 4);
                Main.overview.show();
                await Scripting.sleep(600);
                await glide(TARGET);
                await Scripting.sleep(500);
                Main.overview.hide();
                await settle(600);
                check(tag() === 'drop' && mappedByClass('di-target'), `leaving Overview mid-drag shows ${tag()}`);
                press(false);
            },
        });
        await attempt('touch', {
            mode: 'url', expected: LINK,
            async act() {
                finger.notify_touch_down(now(), 0, ...START);
                await Scripting.sleep(1000);
                for (let y = START[1]; y >= TARGET[1]; y -= 12) {
                    finger.notify_touch_motion(now(), 0, 960, y);
                    await Scripting.sleep(STEP_MS);
                }
                await Scripting.sleep(500);
                check(tag() === 'drop', `touch shows ${tag()}`);
                finger.notify_touch_up(now(), 0);
            },
        });
        await attempt('flick', {
            mode: 'url', expected: LINK,
            async act() {
                await lift();
                pointer.notify_absolute_motion(now(), 960, 12);
                press(false);
            },
        });
    }

    async function checkRefusals() {
        await attempt('outside', {
            mode: 'url',
            async act() {
                await carry();
                await glide([960, 500]);
                await Scripting.sleep(200);
                press(false);
            },
        });
        await attempt('Escape', {
            mode: 'url',
            async act() {
                await carry();
                escape(true);
                escape(false);
                await Scripting.sleep(300);
                press(false);
            },
        });
        await attempt('Escape with the release', {
            mode: 'url',
            async act() {
                await carry();
                escape(true);
                press(false);
                escape(false);
            },
        });
        await attempt('right button', {
            mode: 'url',
            async act() {
                await carry();
                press(true, Clutter.BUTTON_SECONDARY);
                press(false, Clutter.BUTTON_SECONDARY);
                await Scripting.sleep(200);
                await glide([960, 500]);
                press(false);
            },
        });
        await attempt('source exit', {
            mode: 'url',
            async act(client) {
                await carry();
                await client.close();
                await Scripting.sleep(200);
                press(false);
            },
        });
        for (const mode of ['file', 'image', 'script', 'password', 'huge']) {
            await attempt(mode, {
                mode,
                async act() {
                    await carry();
                    await Scripting.sleep(mode === 'huge' ? 1000 : 0);
                    check(tag() !== 'drop' && !labels(), `${mode}: the island offers ${JSON.stringify(labels())}`);
                    press(false);
                },
            });
        }
    }

    async function checkSlowSources() {
        const pending = name => check(tag() !== 'drop', `${name}: the data was not late`);
        await attempt('slow source', {
            mode: 'url', freeze: 2000, expected: LINK,
            async act() {
                await carry();
                pending('slow source');
                press(false);
                await settle(1500);
            },
        });
        await attempt('slow source after Escape', {
            mode: 'url', freeze: 2000,
            async act() {
                await carry();
                pending('slow source after Escape');
                escape(true);
                escape(false);
                press(false);
                await settle(1500);
            },
        });
        await attempt('stuck source', {
            mode: 'url', freeze: 5000,
            async act() {
                await carry();
                pending('stuck source');
                press(false);
                await settle(4500);
            },
        });
    }

    async function checkInterruptions() {
        await attempt('lock', {
            mode: 'url',
            async act() {
                await carry();
                const locked = Object.getOwnPropertyDescriptor(Main.sessionMode, 'isLocked');
                Main.sessionMode.isLocked = true;
                Main.sessionMode.emit('updated');
                check(tag() !== 'drop', `lock left ${tag()}`);
                press(false);
                await Scripting.sleep(300);
                Object.defineProperty(Main.sessionMode, 'isLocked', locked);
                Main.sessionMode.emit('updated');
            },
        });
        await attempt('disable', {
            mode: 'url',
            async act() {
                await carry();
                await toggleExtension(false);
                press(false);
                await Scripting.sleep(300);
                await toggleExtension(true);
            },
        });
        const browser = GLib.build_filenamev([ASSET_DIR, 'chrome']);
        const calls = [];
        GLib.chmod(browser, 0o600);
        const errorTray = Main.messageTray.getSources().length;
        await attempt('broken browser', {
            mode: 'url',
            async act() {
                await carry();
                press(false);
                await settle(900);
                const notices = Main.messageTray.getSources().slice(errorTray).flatMap(source => source.notifications);
                calls.push(...notices.map(notice => [notice.title, notice.body]));
                for (const source of Main.messageTray.getSources())
                    source.destroy();
                touch({ tag: 'dismiss' });
            },
        });
        GLib.chmod(browser, 0o700);
        check(calls.length === 1 && calls[0][0] === 'Could not open the browser' &&
            !JSON.stringify(calls).includes('example'), `broken browser: notified ${JSON.stringify(calls)}`);
    }

    async function drop() {
        sense({ tag: 'media', media: null });
        check(islandRoot().mapped, 'the island is hidden');
        await checkDrops();
        await checkRefusals();
        await checkSlowSources();
        await checkInterruptions();
    }
    return { drop };
}
