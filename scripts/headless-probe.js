import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import Cairo from 'cairo';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const UUID = 'dynamic-island@fedora.local';
const OUTPUT_DIR = GLib.getenv('ISLAND_OUTPUT_DIR');
const ASSET_DIR = GLib.getenv('ISLAND_ASSET_DIR');
const RESULT_PATH = GLib.getenv('ISLAND_RESULT');
const SETTLE_MS = 700;
const PILL_CROP = { width: 640, height: 36 };
const HOUSING_RGB = [24, 25, 28];

const failures = [];
const captured = [];

function check(condition, message) {
    if (condition)
        return;
    failures.push(message);
    console.error(`island-probe: FAIL ${message}`);
}

function note(message) {
    console.log(`island-probe: ${message}`);
}

function extensionObject() {
    return Main.extensionManager.lookup(UUID);
}

function controller() {
    return extensionObject()?.stateObj?.getController() ?? null;
}

function dateMenu() {
    return Main.panel.statusArea.dateMenu;
}

function bannersBlocked() {
    return Boolean(Main.messageTray._bannerBlocked);
}

function sense(signal) {
    const island = controller();
    island.dispatch({ type: 'sense', at: island.now(), signal });
}

function touch(gesture) {
    const island = controller();
    island.dispatch({ type: 'touch', at: island.now(), gesture });
}

function mediaFixture(artPath, overrides = {}) {
    const island = controller();
    return {
        id: 'fixture-track',
        title: 'Northern Line',
        artist: 'Hollow Coast',
        artUrl: GLib.filename_to_uri(artPath, null),
        playing: true,
        canNext: true,
        canPrev: true,
        canSeek: true,
        lengthUs: 254000000,
        positionUs: 96000000,
        rate: 1,
        sampledAt: island.now(),
        ...overrides,
    };
}

function drawArt(path) {
    const size = 256;
    const surface = new Cairo.ImageSurface(Cairo.Format.ARGB32, size, size);
    const cr = new Cairo.Context(surface);
    const fill = hex => {
        const value = parseInt(hex.slice(1), 16);
        cr.setSourceRGB((value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255);
    };
    const polygon = (hex, points) => {
        fill(hex);
        cr.moveTo(...points[0]);
        for (const point of points.slice(1))
            cr.lineTo(...point);
        cr.closePath();
        cr.fill();
    };
    fill('#E8DCC4');
    cr.rectangle(0, 0, size, size);
    cr.fill();
    fill('#C8553D');
    cr.arc(166, 94, 46, 0, 2 * Math.PI);
    cr.fill();
    polygon('#5B7B82', [[0, 170], [70, 112], [128, 160], [184, 124], [256, 176], [256, 256], [0, 256]]);
    polygon('#2F4550', [[0, 204], [96, 148], [176, 214], [222, 188], [256, 204], [256, 256], [0, 256]]);
    polygon('#1F2D33', [[0, 232], [256, 218], [256, 256], [0, 256]]);
    cr.$dispose();
    surface.writeToPNG(path);
}

function findAll(actor, predicate, found = []) {
    if (predicate(actor))
        found.push(actor);
    for (const child of actor.get_children())
        findAll(child, predicate, found);
    return found;
}

function hasClass(actor, name) {
    return actor instanceof St.Widget && actor.has_style_class_name(name);
}

function islandRoot() {
    return controller().getHost().getRoot();
}

function box(actor) {
    const [x, y] = actor.get_transformed_position();
    const [width, height] = actor.get_transformed_size();
    return { x, y, width, height };
}

async function settle(ms = SETTLE_MS) {
    await Scripting.sleep(ms);
    await Scripting.waitLeisure();
}

function assertRest(name) {
    const stage = controller().getHost().getStageContainer();
    check(controller().getFace().tag === 'rest', `${name}: face is ${controller().getFace().tag}, expected rest`);
    check(!stage.visible, `${name}: island is still visible at rest`);
    check(dateMenu().container.opacity === 255, `${name}: stock clock not restored`);
    check(Main.modalCount === 0, `${name}: modal grab left behind`);
}

function assertActive(name, tag) {
    const island = controller();
    const host = island.getHost();
    const stage = host.getStageContainer();
    const root = host.getRoot();
    const layout = island.getLayout();
    const metrics = island.getMetrics();
    const card = tag === 'media' || tag === 'countdown';

    check(island.getFace().tag === tag, `${name}: face is ${island.getFace().tag}, expected ${tag}`);
    check(stage.visible && stage.mapped, `${name}: island is not mapped`);
    check(dateMenu().container.opacity === 0, `${name}: stock clock is not hidden behind the island`);
    check(bannersBlocked() === card, `${name}: banner blocking should be ${card}`);
    check(Main.modalCount === (card ? 1 : 0), `${name}: modal count is ${Main.modalCount}`);

    const rootBox = box(root);
    check(rootBox.width > 0 && rootBox.height > 0, `${name}: island has no allocation`);
    for (const key of ['x', 'y', 'width', 'height']) {
        check(Math.abs(rootBox[key] - layout[key]) <= 1,
            `${name}: ${key} is ${rootBox[key]}, layout wants ${layout[key]}`);
    }

    const [clock] = findAll(root, actor => hasClass(actor, 'di-clock'));
    const clockBox = box(clock);
    const stockBox = box(dateMenu()._clockDisplay);
    const drift = clockBox.x + clockBox.width / 2 - (stockBox.x + stockBox.width / 2);
    check(Math.abs(drift) <= 1, `${name}: clock center drifted ${drift}px`);
    const vertical = clockBox.y + clockBox.height / 2 - metrics.panelHeight / 2;
    check(Math.abs(vertical) <= 1, `${name}: clock moved ${vertical}px vertically`);

    const [trailContent] = findAll(stage, actor =>
        hasClass(actor, 'di-wing-content-tight') && actor.mapped && hasClass(actor.get_parent(), 'di-wing-trail'));
    if (trailContent) {
        const content = box(trailContent);
        const wing = box(trailContent.get_parent());
        const outer = wing.x + wing.width - (content.x + content.width);
        const inner = content.x - wing.x;
        check(outer <= 8 || Math.abs(outer - inner) <= 2,
            `${name}: trail content is neither on the outer edge nor centered`);
    }

    const controls = findAll(stage, actor => actor instanceof St.Button && actor.mapped);
    for (const control of controls) {
        const inner = box(control);
        check(inner.width > 0 && inner.height > 0, `${name}: a control has no allocation`);
        check(inner.x >= rootBox.x - 1 && inner.y >= rootBox.y - 1 &&
            inner.x + inner.width <= rootBox.x + rootBox.width + 1 &&
            inner.y + inner.height <= rootBox.y + rootBox.height + 1,
        `${name}: control "${control.accessible_name || control.label}" overflows the island ` +
            `(${JSON.stringify(inner)} in ${JSON.stringify(rootBox)})`);
    }

    const figures = findAll(stage, actor => actor instanceof St.Label && actor.mapped &&
        ['di-figure', 'di-hero', 'di-time', 'di-clock-label', 'di-wing-label'].some(value => hasClass(actor, value)));
    for (const figure of figures) {
        check(!figure.clutter_text.get_layout().is_ellipsized(),
            `${name}: text "${figure.text}" is truncated ` +
                `(${figure.width}px of ${figure.clutter_text.get_preferred_width(-1)[1]}px)`);
    }
}

async function capture(name, size) {
    const metrics = controller().getMetrics();
    const center = metrics.clockX + metrics.clockWidth / 2;
    const x = Math.round(center - size.width / 2);
    const path = GLib.build_filenamev([OUTPUT_DIR, `${name}.png`]);
    const stream = Gio.File.new_for_path(path).replace(null, false, Gio.FileCreateFlags.NONE, null);
    const shooter = new Shell.Screenshot();
    await shooter.screenshot_area(x, metrics.monitorY, size.width, size.height, stream);
    stream.close(null);

    const pixbuf = GdkPixbuf.Pixbuf.new_from_file(path);
    const pixels = pixbuf.get_pixels();
    const channels = pixbuf.get_n_channels();
    const stride = pixbuf.get_rowstride();
    const colors = new Set();
    let housing = 0;
    for (let row = 0; row < pixbuf.get_height(); row++) {
        for (let column = 0; column < pixbuf.get_width(); column++) {
            const offset = row * stride + column * channels;
            const rgb = [pixels[offset], pixels[offset + 1], pixels[offset + 2]];
            colors.add(rgb.join(','));
            if (rgb.every((value, index) => Math.abs(value - HOUSING_RGB[index]) <= 1))
                housing++;
        }
    }
    check(colors.size > 8, `${name}: screenshot looks blank (${colors.size} colors)`);
    if (controller().getFace().tag !== 'rest')
        check(housing > 400, `${name}: island surface is not painted (${housing} pixels)`);
    captured.push(name);
    note(`captured ${name} ${pixbuf.get_width()}x${pixbuf.get_height()} colors=${colors.size}`);
}

async function shoot(name, tag, size = PILL_CROP) {
    await settle();
    assertActive(name, tag);
    await capture(name, size);
}

function cardCrop() {
    const layout = controller().getLayout();
    return { width: layout.width + 80, height: layout.y + layout.height + 16 };
}

function clearMessages() {
    for (const source of Main.messageTray.getSources())
        source.destroy();
}

async function reset() {
    touch({ tag: 'close' });
    touch({ tag: 'dismiss' });
    touch({ tag: 'timer', action: 'stop' });
    sense({ tag: 'media', media: null });
    clearMessages();
    await settle();
}

async function checkUnread() {
    const source = MessageTray.getSystemSource();
    source.addNotification(new MessageTray.Notification({
        source,
        title: 'Probe',
        body: 'Unread indicator check',
        urgency: MessageTray.Urgency.LOW,
    }));
    await settle(1200);
    const [dot] = findAll(islandRoot(), actor => hasClass(actor, 'di-unread'));
    const stock = dateMenu()._indicator;
    check(stock.visible, 'unread: stock indicator did not appear');
    check(dot.visible && dot.mapped, 'unread: mirrored dot is missing');
    if (dot.mapped) {
        const mine = box(dot);
        const theirs = box(stock);
        check(Math.abs(mine.x - theirs.x) <= 1 && Math.abs(mine.y - theirs.y) <= 1,
            `unread: dot at ${mine.x},${mine.y}, stock at ${theirs.x},${theirs.y}`);
    }
    clearMessages();
    await settle();
    check(!dot.visible, 'unread: mirrored dot did not clear');
}

async function checkInteractions() {
    touch({ tag: 'press', target: 'lead' });
    await settle();
    check(controller().getFace().tag === 'media', 'interaction: lead did not open the media card');
    const [close] = findAll(islandRoot(), actor => actor instanceof St.Button &&
        actor.accessible_name === 'Close' && actor.mapped);
    close.emit('clicked', Clutter.BUTTON_PRIMARY);
    await settle();
    check(controller().getFace().tag === 'compact', 'interaction: close button did not close the card');
    check(Main.modalCount === 0, 'interaction: modal not released after close');
    check(!bannersBlocked(), 'interaction: banners still blocked after close');

    touch({ tag: 'press', target: 'lead' });
    await settle();
    touch({ tag: 'press', target: 'clock' });
    await settle();
    check(dateMenu().menu.isOpen, 'interaction: clock did not open the calendar');
    check(dateMenu().container.opacity === 255, 'interaction: stock clock hidden while calendar is open');
    check(!controller().getHost().getStageContainer().visible, 'interaction: island covers the open calendar');
    dateMenu().menu.close();
    await settle();
    check(Main.modalCount === 0, 'interaction: modal left after calendar closed');
    check(!bannersBlocked(), 'interaction: banners still blocked after calendar');
    check(dateMenu().container.opacity === 0, 'interaction: island did not return after calendar');
}

function createInput() {
    const seat = global.stage.context.get_backend().get_default_seat();
    const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
    const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    const time = () => GLib.get_monotonic_time();
    const move = async (x, y) => {
        pointer.notify_absolute_motion(time(), x, y);
        await Scripting.sleep(80);
    };
    const button = async (code, pressed) => {
        pointer.notify_button(time(), code,
            pressed ? Clutter.ButtonState.PRESSED : Clutter.ButtonState.RELEASED);
        await Scripting.sleep(80);
    };
    const click = async (x, y, code = Clutter.BUTTON_PRIMARY) => {
        await move(x, y);
        await button(code, true);
        await button(code, false);
        await settle();
    };
    const key = async symbol => {
        keyboard.notify_keyval(time(), symbol, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(time(), symbol, Clutter.KeyState.RELEASED);
        await settle();
    };
    const scroll = async direction => {
        pointer.notify_discrete_scroll(time(), direction, Clutter.ScrollSource.WHEEL);
        await settle(300);
    };
    return { move, button, click, key, scroll };
}

function centerOf(actor) {
    const bounds = box(actor);
    return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
}

function mappedByClass(name) {
    return findAll(islandRoot(), actor => hasClass(actor, name) && actor.mapped)[0] ?? null;
}

function mappedByName(name) {
    return findAll(islandRoot(), actor => actor instanceof St.Widget &&
        actor.accessible_name === name && actor.mapped)[0] ?? null;
}

async function checkMotion() {
    if (!St.Settings.get().enable_animations) {
        note('animations are disabled, curve check skipped');
        return;
    }
    touch({ tag: 'open', kind: 'media' });
    const transition = islandRoot().get_transition('width');
    check(transition?.progress_mode === Clutter.AnimationMode.CUBIC_BEZIER,
        `motion: width transition uses mode ${transition?.progress_mode}`);
    await settle();
    touch({ tag: 'close' });
    await settle();
}

async function checkPointer(artPath) {
    const input = createInput();
    const away = [200, 700];
    const state = () => controller().getState();
    const faceTag = () => controller().getFace().tag;

    sense({ tag: 'media', media: mediaFixture(artPath) });
    await settle();
    await checkMotion();
    await input.move(...away);
    await settle();
    check(!Main.overview.visible && Main.modalCount === 0,
        `pointer: shell is not idle before input checks (modal ${Main.modalCount})`);

    await input.click(...centerOf(mappedByClass('di-wing-lead')));
    check(faceTag() === 'media', `pointer: lead click gave ${faceTag()}`);
    await input.key(Clutter.KEY_Escape);
    check(faceTag() === 'compact', `keyboard: Escape left ${faceTag()}`);

    await input.click(...centerOf(mappedByClass('di-wing-lead')));
    await input.key(Clutter.KEY_Tab);
    const focus = global.stage.get_key_focus();
    check(focus && focus !== islandRoot() && islandRoot().contains(focus),
        'keyboard: Tab did not move focus to a control in the card');
    await input.click(...away);
    check(faceTag() === 'compact', `pointer: outside click left ${faceTag()}`);
    check(Main.modalCount === 0, 'pointer: modal left after outside click');

    await input.click(...centerOf(mappedByClass('di-wing-lead')));
    const scrub = box(mappedByClass('di-scrub'));
    const scrubY = scrub.y + scrub.height / 2;
    await input.move(scrub.x + scrub.width * 0.25, scrubY);
    await input.button(Clutter.BUTTON_PRIMARY, true);
    await input.move(scrub.x + scrub.width * 0.75, scrubY);
    await input.button(Clutter.BUTTON_PRIMARY, false);
    await settle();
    const fraction = state().media.positionUs / state().media.lengthUs;
    check(Math.abs(fraction - 0.75) < 0.02, `pointer: scrub drag ended at ${fraction}`);
    check(faceTag() === 'media', `pointer: scrubbing closed the card (${faceTag()})`);
    await input.click(...centerOf(mappedByName('Close')));
    check(faceTag() === 'compact', `pointer: close button left ${faceTag()}`);

    touch({ tag: 'timer', action: 'start', minutes: 25 });
    await settle();
    await input.move(...centerOf(mappedByClass('di-wing-trail')));
    const before = state().countdown.endsAt;
    await input.scroll(Clutter.ScrollDirection.UP);
    const wound = state().countdown.endsAt - before;
    check(Math.abs(wound - 60000) < 1500, `pointer: scroll up wound ${wound}ms`);
    await input.scroll(Clutter.ScrollDirection.DOWN);
    check(Math.abs(state().countdown.endsAt - before) < 1500, 'pointer: scroll down did not unwind');

    await input.click(...centerOf(mappedByClass('di-wing-trail')));
    check(faceTag() === 'countdown', `pointer: trail click gave ${faceTag()}`);
    await input.click(...centerOf(mappedByName('Pause')));
    check(state().countdown?.tag === 'paused', 'pointer: Pause did not pause');
    await input.click(...centerOf(mappedByName('Resume')));
    check(state().countdown?.tag === 'running', 'pointer: Resume did not resume');

    await input.click(...centerOf(mappedByClass('di-clock')));
    check(dateMenu().menu.isOpen, 'pointer: mirrored clock did not open the calendar');
    check(Main.modalCount === 1, `pointer: modal count ${Main.modalCount} with calendar open`);
    dateMenu().menu.close();
    await settle();

    await reset();
    sense({ tag: 'notice', id: 'hover', title: 'Hover', body: 'Held open', tone: 'neutral', dwellMs: 1200 });
    await settle();
    await input.move(...centerOf(mappedByClass('di-notice-text')));
    await settle(1800);
    check(faceTag() === 'notice', 'pointer: hovering did not hold the notice');
    await input.move(...away);
    await settle(1800);
    check(faceTag() === 'rest', `pointer: notice stayed after leave (${faceTag()})`);
    await reset();
}

function uiChildren() {
    return Main.layoutManager.uiGroup.get_n_children();
}

function islandCount() {
    return Main.layoutManager.uiGroup.get_children()
        .filter(child => child.name === 'dynamicIslandRoot').length;
}

async function toggleExtension(enabled) {
    if (enabled)
        Main.extensionManager.enableExtension(UUID);
    else
        Main.extensionManager.disableExtension(UUID);
    await settle(1200);
}

async function checkTeardown(artPath) {
    sense({ tag: 'media', media: mediaFixture(artPath) });
    touch({ tag: 'open', kind: 'media' });
    await settle();
    check(Main.modalCount === 1, 'teardown: card was not open before disable');
    const enabledChildren = uiChildren();

    await toggleExtension(false);
    const disabledChildren = uiChildren();
    check(islandCount() === 0, 'teardown: island actor left after disable');
    check(disabledChildren === enabledChildren - 1,
        `teardown: uiGroup has ${disabledChildren} children, expected ${enabledChildren - 1}`);
    check(dateMenu().container.opacity === 255, 'teardown: stock clock opacity not restored');
    check(Main.modalCount === 0, 'teardown: modal grab survived disable');
    check(!bannersBlocked(), 'teardown: banners stayed blocked');

    await toggleExtension(true);
    check(controller() !== null, 'teardown: extension did not re-enable');
    check(islandCount() === 1, `teardown: ${islandCount()} island actors after re-enable`);
    check(uiChildren() === enabledChildren, 'teardown: uiGroup child count changed after re-enable');

    await toggleExtension(false);
    check(uiChildren() === disabledChildren, 'teardown: second disable leaked an actor');
    check(dateMenu().container.opacity === 255, 'teardown: stock clock opacity wrong after second disable');
}

async function scenario() {
    Main.overview.hide();
    await settle(2000);
    check(controller() !== null, `extension is not running: ${extensionObject()?.error}`);
    if (!controller())
        return;

    const artPath = GLib.build_filenamev([ASSET_DIR, 'cover.png']);
    drawArt(artPath);

    await reset();
    assertRest('01-idle');
    await capture('01-idle', PILL_CROP);

    sense({ tag: 'media', media: mediaFixture(artPath) });
    await shoot('02-compact-media', 'compact');
    await checkUnread();

    sense({ tag: 'media', media: null });
    touch({ tag: 'timer', action: 'start', minutes: 25 });
    await shoot('03-compact-timer', 'compact');

    sense({ tag: 'media', media: mediaFixture(artPath) });
    await shoot('04-split-media-timer', 'compact');

    Main.osdWindowManager.showAll(
        Gio.ThemedIcon.new('audio-volume-medium-symbolic'), null, 0.45, 1);
    await shoot('05-osd-volume', 'level');
    await settle(1600);

    sense({ tag: 'status', id: 'power', icon: 'ac-adapter-symbolic', label: 'Charging', figure: '64%', tone: 'positive' });
    await shoot('06-status-power', 'status');
    touch({ tag: 'dismiss' });

    sense({ tag: 'status', id: 'bluetooth', icon: 'bluetooth-active-symbolic', label: 'WH-1000XM5', figure: '80%', tone: 'positive' });
    await shoot('07-status-bluetooth', 'status');
    touch({ tag: 'dismiss' });

    touch({ tag: 'open', kind: 'media' });
    await settle();
    await shoot('08-expanded-media', 'media', cardCrop());
    touch({ tag: 'close' });

    touch({ tag: 'open', kind: 'countdown' });
    await settle();
    await shoot('09-expanded-timer', 'countdown', cardCrop());
    touch({ tag: 'close' });
    await settle();

    await checkInteractions();

    await reset();
    assertRest('rest after cards');
    sense({ tag: 'countdown', countdown: { tag: 'running', endsAt: controller().now() + 900 } });
    await Scripting.sleep(900);
    await shoot('10-timer-elapsed', 'elapsed');

    await reset();
    touch({ tag: 'open', kind: 'countdown' });
    await settle();
    await shoot('09b-timer-presets', 'countdown', cardCrop());
    await reset();

    sense({
        tag: 'notice',
        id: 'fixture-notice',
        icon: 'dialog-information-symbolic',
        title: 'Backup complete',
        body: 'Documents copied to external drive',
        tone: 'neutral',
        dwellMs: 6000,
    });
    await settle();
    await shoot('11-notice', 'notice', cardCrop());

    await reset();
    assertRest('final rest');
    await checkPointer(artPath);
    assertRest('after pointer checks');
    await checkTeardown(artPath);
}

export async function run() {
    await Scripting.disableHelperAutoExit();
    try {
        await scenario();
    } catch (error) {
        failures.push(`probe crashed: ${error.message}\n${error.stack}`);
        console.error(error);
    }
    const result = JSON.stringify({ failures, captured }, null, 2);
    GLib.file_set_contents(RESULT_PATH, result);
}
