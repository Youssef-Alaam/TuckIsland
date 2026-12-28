import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import Cairo from 'cairo';

import { ExtensionState } from 'resource:///org/gnome/shell/misc/extensionUtils.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = 'dynamic-island@fedora.local';
const BLUR_UUID = 'blur-my-shell@aunetx';
const WITH_BLUR = GLib.getenv('ISLAND_WITH_BLUR') === '1';
const SHOT_PATH = GLib.getenv('ISLAND_SHOT');
const ASSET_DIR = GLib.getenv('ISLAND_ASSET_DIR');
const RESULT_PATH = GLib.getenv('ISLAND_RESULT');
const SETTLE_MS = 600;
const POLL_MS = 10;
const STRESS_CYCLES = 5;
const MID_ANIMATION_MS = 60;
const CLIENT_TITLE = 'island-fullscreen-client';
const CLIENT_SOURCE = `
imports.gi.versions.Gtk = '4.0';
const { GLib, Gtk } = imports.gi;
Gtk.init();
const loop = new GLib.MainLoop(null, false);
const window = new Gtk.Window({ title: '${CLIENT_TITLE}' });
window.connect('close-request', () => loop.quit());
window.fullscreen();
window.present();
loop.run();
`;

const failures = [];

function note(message) {
    console.log(`island-coexist: ${message}`);
}

function check(condition, message) {
    if (condition)
        return;
    failures.push(message);
    note(`FAIL ${message}`);
}

const controller = () => Main.extensionManager.lookup(UUID)?.stateObj?.getController() ?? null;
const dateMenu = () => Main.panel.statusArea.dateMenu;
const faceTag = () => controller().getFace().tag;
const islandRoot = () => controller().getHost().getRoot();
const inFullscreen = () => Main.layoutManager.primaryMonitor.inFullscreen;
const bannersBlocked = () => Boolean(Main.messageTray._bannerBlocked);

function sense(signal) {
    const island = controller();
    island.dispatch({ type: 'sense', at: island.now(), signal });
}

function touch(gesture) {
    const island = controller();
    island.dispatch({ type: 'touch', at: island.now(), gesture });
}

async function settle(ms = SETTLE_MS) {
    await Scripting.sleep(ms);
    await Scripting.waitLeisure();
}

async function waitFor(predicate, message, timeoutMs = 10000) {
    const deadline = GLib.get_monotonic_time() + timeoutMs * 1000;
    while (!predicate()) {
        if (GLib.get_monotonic_time() > deadline)
            throw new Error(`timed out waiting until ${message}`);
        await Scripting.sleep(POLL_MS);
    }
}

function descendants(actor) {
    return actor.get_children().flatMap(child => [child, ...descendants(child)]);
}

function byStyleClass(actor, name) {
    return descendants(actor).find(child =>
        child instanceof St.Widget && child.has_style_class_name(name)) ?? null;
}

function box(actor) {
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    return { x, y, width, height };
}

function drawImage(name, width, height, paint) {
    const path = GLib.build_filenamev([ASSET_DIR, name]);
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, width, height);
    const cr = new Cairo.Context(surface);
    paint(cr);
    cr.$dispose();
    surface.writeToPNG(path);
    return GLib.filename_to_uri(path, null);
}

function drawWallpaper() {
    const colors = [[0.16, 0.42, 0.55], [0.86, 0.45, 0.24], [0.93, 0.78, 0.45], [0.2, 0.28, 0.42]];
    return drawImage('wallpaper.png', 1920, 1080, cr => {
        for (let column = 0; column < 12; column++) {
            cr.setSourceRGB(...colors[column % colors.length]);
            cr.rectangle(column * 160, 0, 160, 1080);
            cr.fill();
        }
    });
}

function drawCover() {
    return drawImage('cover.png', 256, 256, cr => {
        cr.setSourceRGB(0.91, 0.86, 0.77);
        cr.paint();
        cr.setSourceRGB(0.78, 0.33, 0.24);
        cr.arc(166, 94, 46, 0, 2 * Math.PI);
        cr.fill();
        cr.setSourceRGB(0.18, 0.27, 0.31);
        cr.rectangle(0, 176, 256, 80);
        cr.fill();
    });
}

function fillIsland(artUrl) {
    sense({
        tag: 'media',
        media: {
            id: 'fixture-track',
            desktopId: 'org.gnome.Decibels.desktop',
            title: 'Northern Line',
            artist: 'Hollow Coast',
            artUrl,
            playing: true,
            canNext: true,
            canPrev: true,
            canSeek: true,
            lengthUs: 254000000,
            positionUs: 96000000,
            rate: 1,
            sampledAt: controller().now(),
        },
    });
    touch({ tag: 'timer', action: 'start', minutes: 25 });
}

function createKeyboard() {
    const seat = global.stage.context.get_backend().get_default_seat();
    const device = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const send = async (symbol, state) => {
        device.notify_keyval(GLib.get_monotonic_time(), symbol, state);
        await Scripting.sleep(20);
    };
    return async (...symbols) => {
        for (const symbol of symbols)
            await send(symbol, Clutter.KeyState.PRESSED);
        for (const symbol of symbols.toReversed())
            await send(symbol, Clutter.KeyState.RELEASED);
    };
}

function checkIsland(name, tag) {
    const island = controller();
    const stage = island.getHost().getStageContainer();
    const card = tag === 'media';
    check(faceTag() === tag, `${name}: face is ${faceTag()}, expected ${tag}`);
    check(stage.mapped && stage.opacity === 255, `${name}: island is not shown`);
    check(dateMenu().container.opacity === 0, `${name}: stock clock shows through the island`);
    check(Main.modalCount === (card ? 1 : 0), `${name}: modal count is ${Main.modalCount}`);
    check(bannersBlocked() === card, `${name}: banner blocking should be ${card}`);

    const bounds = box(stage);
    const layout = island.getLayout();
    for (const key of ['x', 'y', 'width', 'height']) {
        check(Math.abs(bounds[key] - layout[key]) <= 1,
            `${name}: ${key} is ${bounds[key]}, layout wants ${layout[key]}`);
    }

    const monitor = Main.layoutManager.primaryMonitor;
    const drift = bounds.x + bounds.width / 2 - monitor.x - monitor.width / 2;
    check(Math.abs(drift) <= 1 && bounds.y === monitor.y + 2, `${name}: incorrect center or inset`);
    check(!dateMenu().can_focus, `${name}: invisible date button has focus`);
    note(`${name}: center offset ${drift.toFixed(2)}px`);
}

function checkBlurActive(name) {
    if (!WITH_BLUR)
        return;
    const state = Main.extensionManager.lookup(BLUR_UUID)?.state;
    check(state === ExtensionState.ACTIVE, `${name}: ${BLUR_UUID} state is ${state}`);
    const surface = descendants(Main.layoutManager.panelBox)
        .find(actor => actor.name === 'bms-panel-blurred-widget');
    check(surface?.mapped, `${name}: the panel blur is not mapped`);
}

function countPanelColors(path) {
    const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
    const pixels = pixbuf.get_pixels();
    const colors = new Set();
    for (let column = 0; column < pixbuf.get_width(); column++) {
        const offset = 2 * pixbuf.get_rowstride() + column * pixbuf.get_n_channels();
        colors.add(pixels.slice(offset, offset + 3).join(','));
    }
    return colors.size;
}

async function captureCard() {
    const { y, height } = controller().getLayout();
    const stream = Gio.File.new_for_path(SHOT_PATH)
        .replace(null, false, Gio.FileCreateFlags.NONE, null);
    const { width } = Main.layoutManager.primaryMonitor;
    await new Shell.Screenshot().screenshot_area(0, 0, width, y + height + 40, stream);
    stream.close(null);
    const colors = countPanelColors(SHOT_PATH);
    check(colors > 32, `screenshot: panel shows ${colors} colors, so no blurred wallpaper is behind it`);
    note(`screenshot: panel row has ${colors} colors`);
}

async function checkRendering() {
    await settle();
    checkBlurActive('split pill');
    checkIsland('split pill', 'split');
    for (const name of ['di-bars', 'di-figure'])
        check(byStyleClass(islandRoot(), name)?.mapped, `split pill: ${name} is missing`);

    touch({ tag: 'open', kind: 'media' });
    await settle();
    checkBlurActive('media card');
    checkIsland('media card', 'media');
    if (WITH_BLUR)
        await captureCard();
    touch({ tag: 'close' });
    await settle();
    checkIsland('closed card', 'split');
}

const findClient = () => global.get_window_actors()
    .map(actor => actor.meta_window)
    .find(window => window.title === CLIENT_TITLE);

function launchClient() {
    const launcher = new Gio.SubprocessLauncher({ flags: Gio.SubprocessFlags.NONE });
    launcher.setenv('GDK_BACKEND', 'wayland', true);
    launcher.setenv('GSK_RENDERER', 'cairo', true);
    const log = GLib.build_filenamev([ASSET_DIR, 'client.log']);
    launcher.set_stdout_file_path(log);
    launcher.set_stderr_file_path(log);
    return launcher.spawnv(['gjs', '-c', CLIENT_SOURCE]);
}

function checkCovered(name) {
    check(inFullscreen(), `${name}: monitor is not fullscreen`);
    check(!islandRoot().mapped, `${name}: island is drawn over the fullscreen window`);
    check(controller().getState().open === null, `${name}: card is still open`);
    check(Main.modalCount === 0, `${name}: modal count is ${Main.modalCount}`);
    check(!bannersBlocked(), `${name}: banners are still blocked`);
}

async function checkFullscreen(press) {
    const shortcut = () => press(Clutter.KEY_Super_L, Clutter.KEY_Alt_L, Clutter.KEY_i);
    await shortcut();
    await settle();
    checkIsland('shortcut open', 'media');

    const client = launchClient();
    try {
        await waitFor(() => findClient() && inFullscreen(), 'the client is fullscreen');
        await settle();
        checkCovered('fullscreen over a card');

        for (const attempt of [1, 2]) {
            const name = `fullscreen shortcut ${attempt}`;
            await shortcut();
            Main.osdWindowManager.showAll(Gio.ThemedIcon.new('audio-volume-high-symbolic'), null, 0.5, 1);
            check(faceTag() === 'split' && controller().getState().fullscreen, `${name}: OSD interception`);
            await settle();
            checkCovered(name);
        }

        const source = MessageTray.getSystemSource();
        let critical = 0;
        const watch = source.connect('notification-added', (_source, notification) => {
            if (notification.urgency === MessageTray.Urgency.CRITICAL && notification.title === 'Time is up')
                critical++;
        });
        sense({ tag: 'countdown', countdown: { tag: 'running', endsAt: controller().now() + 2400 } });
        const sleeping = controller().getFace();
        await Scripting.sleep(1600);
        check(sleeping === controller().getFace(), 'fullscreen countdown repainted before deadline');
        await settle(1200);
        check(critical === 1 && !controller().getState().countdown, 'fullscreen timer completion');
        source.disconnect(watch);
        source.destroy();
        touch({ tag: 'timer', action: 'start', minutes: 25 });
        checkCovered('after fullscreen timer');
        note(`fullscreen critical notifications: ${critical}`);

        Main.overview.show();
        await settle(1000);
        check(inFullscreen() && islandRoot().mapped && !controller().getState().fullscreen,
            'overview over fullscreen: island is hidden or asleep');
        const shown = controller().getFace().countdown?.remainingMs;
        await Scripting.sleep(1300);
        check(controller().getFace().countdown?.remainingMs < shown, 'overview over fullscreen: timer is frozen');
        Main.overview.hide();
        await settle(1000);
        checkCovered('fullscreen after overview');

        findClient().unmake_fullscreen();
        await waitFor(() => !inFullscreen(), 'the client leaves fullscreen');
        await settle();
        checkIsland('left fullscreen', 'split');
        await shortcut();
        await settle();
        checkIsland('card after fullscreen', 'media');
        await shortcut();
        await settle();
        checkIsland('card closed after fullscreen', 'split');

        findClient().make_fullscreen();
        await waitFor(inFullscreen, 'the client is fullscreen again');
        await shortcut();
        findClient().delete(global.display.get_current_time_roundtrip());
        await waitFor(() => !findClient() && !inFullscreen(), 'the client is gone');
        await settle();
        checkIsland('fullscreen client closed', 'split');
    } finally {
        client.force_exit();
    }
}

async function checkCalendar(press) {
    const openers = {
        'calendar shortcut': () => press(Clutter.KEY_Super_L, Clutter.KEY_v),
    };
    for (const [name, open] of Object.entries(openers)) {
        touch({ tag: 'open', kind: 'media' });
        await settle();
        checkIsland(`${name}, card`, 'media');
        await open();
        await settle();
        check(dateMenu().menu.isOpen, `${name}: calendar did not open`);
        check(controller().getState().open === null, `${name}: card is still open`);
        check(islandRoot().mapped && bannersBlocked(), `${name}: calendar lost banner ownership`);
        check(dateMenu().container.opacity === 0,
            `${name}: stock clock opacity is ${dateMenu().container.opacity}`);
        check(Main.modalCount === 1, `${name}: modal count is ${Main.modalCount} with the calendar open`);
        dateMenu().menu.close();
        await settle();
        checkIsland(`${name}, closed`, 'split');
    }
}

function countActors() {
    const everything = descendants(Main.layoutManager.uiGroup);
    return {
        chrome: Main.layoutManager.uiGroup.get_n_children(),
        panel: descendants(Main.layoutManager.panelBox).length,
        quickSettings: descendants(Main.panel.statusArea.quickSettings.menu.actor).length,
        islands: everything.filter(actor => actor.name === 'dynamicIslandRoot').length,
    };
}

function checkRemoved(name) {
    check(!Main.ctrlAltTabManager._items.some(item => item.name === 'Dynamic Island'), `${name}: focus group leaked`);
    check(dateMenu().can_focus, `${name}: date focus not restored`);
    check(countActors().islands === 0, `${name}: island actor survived disable`);
    check(dateMenu().container.opacity === 255, `${name}: stock clock was not restored`);
    check(Main.modalCount === 0, `${name}: modal count is ${Main.modalCount}`);
    check(!bannersBlocked(), `${name}: banners are still blocked`);
}

async function disableIsland() {
    Main.extensionManager.disableExtension(UUID);
    await waitFor(() => controller() === null, 'the island is disabled');
}

async function enableIsland() {
    Main.extensionManager.enableExtension(UUID);
    await waitFor(() => controller() !== null, 'the island is enabled');
}

async function checkStress(artUrl) {
    await disableIsland();
    await settle();
    const disabledBefore = JSON.stringify(countActors());

    for (let cycle = 1; cycle <= STRESS_CYCLES; cycle++) {
        const name = `stress cycle ${cycle}`;
        await enableIsland();
        check(countActors().islands === 1, `${name}: ${countActors().islands} islands after enable`);
        fillIsland(artUrl);
        touch({ tag: 'open', kind: cycle % 2 ? 'media' : 'utility' });
        await Scripting.sleep(MID_ANIMATION_MS);
        if (cycle % 2 === 0) {
            touch({ tag: 'close' });
            await Scripting.sleep(MID_ANIMATION_MS);
        }
        check(controller().running(), `${name}: no animation was running at disable`);
        await disableIsland();
        checkRemoved(name);
    }

    await settle();
    const disabledAfter = JSON.stringify(countActors());
    check(disabledAfter === disabledBefore, `stress: actors went from ${disabledBefore} to ${disabledAfter}`);
    note(`stress: ${STRESS_CYCLES} cycles, actors ${disabledBefore} before and ${disabledAfter} after`);

    await enableIsland();
    fillIsland(artUrl);
    await settle();
    checkIsland('after stress', 'split');
    checkBlurActive('after stress');
}

async function scenario() {
    const background = new Gio.Settings({ schema_id: 'org.gnome.desktop.background' });
    const wallpaper = drawWallpaper();
    background.set_string('picture-uri', wallpaper);
    background.set_string('picture-uri-dark', wallpaper);
    const artUrl = drawCover();
    Main.overview.hide();
    await settle(2000);
    if (controller() === null)
        throw new Error(`the island is not running: ${Main.extensionManager.lookup(UUID)?.error}`);

    const press = createKeyboard();
    fillIsland(artUrl);
    await checkRendering();
    await checkFullscreen(press);
    await checkCalendar(press);
    await checkStress(artUrl);
}

export async function run() {
    await Scripting.disableHelperAutoExit();
    try {
        await scenario();
    } catch (error) {
        check(false, `probe crashed: ${error.message}\n${error.stack}`);
    }
    GLib.file_set_contents(RESULT_PATH, JSON.stringify({ failures }, null, 2));
}
