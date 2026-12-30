import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';
import Cairo from 'cairo';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as AppDisplay from 'resource:///org/gnome/shell/ui/appDisplay.js';
import * as DND from 'resource:///org/gnome/shell/ui/dnd.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import { createControlSuites } from './control-probe.js';
import { createDropSuite } from './drop-probe.js';
import { postNotifications, stubBrightness, stubSink } from './probe-fixtures.js';
import { createTuckSuite } from './tuck-probe.js';
import { createWaveSuite } from './wave-probe.js';

const UUID = 'tuck-island@amir-azzam.github.io';
const OUTPUT_DIR = GLib.getenv('ISLAND_OUTPUT_DIR');
const ASSET_DIR = GLib.getenv('ISLAND_ASSET_DIR');
const RESULT_PATH = GLib.getenv('ISLAND_RESULT');
const SETTLE_MS = 700;
const PILL_CROP = { width: 640, height: 36 };
const PAGES = ['calendar', 'apps', 'home', 'media', 'notifications', 'utility', 'settings'];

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
        desktopId: 'org.gnome.Decibels.desktop',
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

function assertActive(name, tag) {
    const current = controller();
    const layout = current.getLayout();
    const root = islandRoot();
    const visual = box(current.getHost().getStageContainer());
    const monitor = Main.layoutManager.primaryMonitor;
    check(current.getFace().tag === tag, `${name}: expected ${tag}, saw ${current.getFace().tag}`);
    check(root.mapped && root.y === 0 && root.height === layout.height + layout.y,
        `${name}: hit region misses top edge`);
    check(visual.width === layout.width && visual.height === layout.height && visual.y === layout.y,
        `${name}: unexpected geometry ${JSON.stringify(visual)}`);
    check(Math.abs(visual.x + visual.width / 2 - monitor.x - monitor.width / 2) <= 1, `${name}: off center`);
    check(!current.running(), `${name}: timeline still running`);
    check(dateMenu().container.opacity === 0 && !dateMenu().can_focus, `${name}: date visible or focusable`);
    check(bannersBlocked() === PAGES.includes(tag), `${name}: banner ownership`);
}

async function capture(name, size, settled = false) {
    const metrics = controller().getMetrics();
    const center = metrics.monitorX + metrics.monitorWidth / 2;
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
            if (rgb.every(value => value === 0))
                housing++;
        }
    }
    if (settled && PAGES.includes(tag())) {
        const { y, height } = controller().getLayout();
        const sample = row => {
            const offset = row * stride + Math.round(pixbuf.get_width() / 2) * channels;
            return [...pixels.slice(offset, offset + 3)];
        };
        const fill = sample(y + height - 4);
        const edge = sample(y + height - 1);
        check(fill.every(value => value === 0), `${name}: housing is ${fill}, expected pure black`);
        check(edge.every(value => Math.abs(value - 36) <= 2), `${name}: hairline is ${edge}`);
        const pager = mappedByClass('di-dots');
        const targets = findAll(pager, actor => hasClass(actor, 'di-dot-button'));
        const dots = findAll(pager, actor => hasClass(actor, 'di-dot'));
        check(targets.length === PAGES.length && targets.findIndex(target => target.checked) === PAGES.indexOf(tag()),
            `${name}: wrong page dot`);
        check(targets.every(target => box(target).width === 12 && box(target).height === 20 && target.accessible_name),
            `${name}: dot targets are not 12 by 20 with a name`);
        check(dots.every(dot => box(dot).width === 4 && box(dot).height === 4), `${name}: dots are not 4px`);
    }
    check(colors.size > 8, `${name}: screenshot looks blank (${colors.size} colors)`);
    check(housing > 400, `${name}: island surface is not painted (${housing} pixels)`);
    captured.push(name);
    note(`captured ${name} ${pixbuf.get_width()}x${pixbuf.get_height()} colors=${colors.size}`);
}

async function shoot(name, tag, size = PILL_CROP) {
    await settle();
    assertActive(name, tag);
    await capture(name, size, true);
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
    checkAsleep('reset');
}

function checkAsleep(name) {
    const face = controller().getFace();
    const compact = ['compact-media', 'split'].includes(face.base ?? face.tag);
    const listening = compact && state().media?.playing && islandRoot().mapped && St.Settings.get().enable_animations;
    const live = controller().subscriptions();
    check(live === (listening ? 1 : 0), `${name}: ${live} live subscriptions on ${face.tag}`);
    const animated = findAll(islandRoot(), actor => hasClass(actor, 'di-bar') &&
        (actor.get_transition('wave') || actor.get_transition('scale-y')));
    check(animated.length === 0, `${name}: ${animated.length} bars run a transition`);
}

async function checkSilentServer() {
    const bars = findAll(islandRoot(), actor => hasClass(actor, 'di-bar'));
    const stands = () => bars.map(bar => bar.scale_y.toFixed(2)).join() === '0.49,1.00,0.77' ||
        bars.map(bar => bar.scale_y).join() === '0.5,1,0.75';
    for (let waited = 0; waited < 9000; waited += 500) {
        check(stands(), `no sound server: bars at ${bars.map(bar => bar.scale_y)}`);
        await Scripting.sleep(500);
    }
    const pid = GLib.file_read_link('/proc/self');
    const [, children] = GLib.file_get_contents(`/proc/${pid}/task/${pid}/children`);
    const names = new TextDecoder().decode(children).trim().split(' ').filter(Boolean)
        .map(child => new TextDecoder().decode(GLib.file_get_contents(`/proc/${child}/comm`)[1]).trim());
    check(!names.includes('parec'), `no sound server: still retrying with ${names}`);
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
    const key = async (symbol, wait = SETTLE_MS) => {
        keyboard.notify_keyval(time(), symbol, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(time(), symbol, Clutter.KeyState.RELEASED);
        await Scripting.sleep(wait);
    };
    const type = async text => {
        for (const letter of text) {
            for (const pressed of [Clutter.KeyState.PRESSED, Clutter.KeyState.RELEASED])
                keyboard.notify_keyval(time(), Clutter.unicode_to_keysym(letter.codePointAt(0)), pressed);
            await Scripting.sleep(20);
        }
        await settle(200);
    };
    const flick = async (dx, dy = 0, events = 12) => {
        for (let index = 0; index < events; index++) {
            pointer.notify_scroll_continuous(time(), dx, dy, Clutter.ScrollSource.FINGER, Clutter.ScrollFinishFlags.NONE);
            await Scripting.sleep(8);
        }
        pointer.notify_scroll_continuous(time(), 0, 0, Clutter.ScrollSource.FINGER,
            Clutter.ScrollFinishFlags.HORIZONTAL | Clutter.ScrollFinishFlags.VERTICAL);
        await settle(350);
    };
    const scroll = async direction => {
        pointer.notify_discrete_scroll(time(), direction, Clutter.ScrollSource.WHEEL);
        await settle(300);
    };
    return { move, button, click, key, scroll, type, flick };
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

const state = () => controller().getState();
const tag = () => controller().getFace().tag;
const away = [200, 700];

const { LEFT, RIGHT, UP, DOWN } = Clutter.ScrollDirection;

function gridOrder() {
    const { _grid: grid } = Main.overview._overview.controls.appDisplay;
    return JSON.stringify(Array.from({ length: grid.nPages }, (_, page) =>
        grid.getItemsAtPage(page).filter(item => item.visible).map(item => item.id)));
}

async function checkDrag(input, dash, name, expected) {
    if (dash)
        Main.overview.show();
    else
        Main.overview.showApps();
    await settle(1000);
    const settings = new Gio.Settings({ schema_id: 'org.gnome.shell' });
    const read = key => settings.get_value(key).print(true);
    const favorites = read('favorite-apps');
    const layout = read('app-picker-layout');
    const original = [...state().pinnedApps];
    const area = dash ? Main.overview.dash : Main.overview._overview.controls.appDisplay;
    const icons = findAll(area, actor => actor instanceof AppDisplay.AppIcon && actor.mapped &&
        actor.get_paint_opacity() > 0).filter(actor => {
        const [x, y] = centerOf(actor);
        return x > 0 && x < 1920 && y > 0 && y < 1080 &&
            actor.contains(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y));
    });
    const savePages = Main.overview._overview.controls.appDisplay._savePages;
    const source = icons.find(icon => original.includes(icon.app.get_id()) === (expected === 'duplicate'));
    if (!source)
        throw new Error(`${name}: no draggable icon`);
    const order = gridOrder();
    const id = source.app.get_id();
    const monitors = DND.dragMonitors.length;
    const [x, y] = centerOf(source);
    await input.move(x, y);
    await input.button(Clutter.BUTTON_PRIMARY, true);
    await Scripting.sleep(200);
    await input.move(x + 45, y);
    if (expected === 'cancel') {
        await input.move(960, 16);
        await input.key(Clutter.KEY_Escape, 30);
        await input.button(Clutter.BUTTON_PRIMARY, false);
        await settle(600);
        check(JSON.stringify(original) === JSON.stringify(state().pinnedApps), `${name}: Escape still pinned the app`);
        check(!state().drag && !mappedByClass('di-target'), `${name}: highlight survived Escape`);
        await input.move(...away);
        Main.overview.hide();
        await settle();
        return;
    }
    check(mappedByClass('di-target'), `${name}: no drag highlight`);
    if (!dash) {
        const neighbor = icons.map(centerOf).find(([a, b]) => a > x + 90 && Math.abs(y - b) < 20);
        if (!neighbor)
            throw new Error('No adjacent grid gap');
        await input.move(neighbor[0] + 84, y);
        await Scripting.sleep(450);
        check(order !== gridOrder(), `${name}: the pause did not move a grid icon`);
    }
    for (let i = 1; i <= 8; i++)
        await input.move(x + (960 - x) * i / 8, y + (16 - y) * i / 8);
    await input.move(964, 15);
    await Scripting.sleep(500);
    check(state().drag?.action === expected, `${name}: expected ${expected}, got ${JSON.stringify(state().drag)}`);
    await input.move(1050, 54);
    await capture(name, { width: 640, height: 160 });
    await input.button(Clutter.BUTTON_PRIMARY, false);
    await settle(1000);
    const wanted = expected === 'add' ? [...original, id] : original;
    check(JSON.stringify(wanted) === JSON.stringify(state().pinnedApps), `${name}: unexpected shelf order`);
    check(favorites === read('favorite-apps'), `${name}: favorites changed`);
    check(Main.overview._overview.controls.appDisplay._savePages === savePages, `${name}: grid method not restored`);
    check(layout === read('app-picker-layout'), `${name}: app-picker-layout changed`);
    check(order === gridOrder(), `${name}: grid order went from ${order} to ${gridOrder()}`);
    check(DND.dragMonitors.length === monitors && !state().drag && !mappedByClass('di-target'),
        `${name}: drag monitor or highlight survived`);
    await input.move(...away);
    Main.overview.hide();
    await settle();
}

function slidingCards() {
    return findAll(islandRoot(), actor => (hasClass(actor, 'di-card') || hasClass(actor, 'di-home')) &&
        actor.mapped && actor.translation_x !== 0);
}

async function hoverPage(input, page) {
    await input.move(...away);
    await settle(850);
    await input.move(960, 0);
    await settle(500);
    while (PAGES.indexOf(tag()) !== PAGES.indexOf(page)) {
        const before = tag();
        await input.scroll(PAGES.indexOf(tag()) < PAGES.indexOf(page) ? RIGHT : LEFT);
        if (tag() === before)
            throw new Error(`cannot swipe from ${before} to ${page}`);
    }
    await settle();
}

async function checkShelf(input) {
    await input.move(960, 0);
    await capture('01b-peek', { width: 640, height: 48 });
    await hoverPage(input, 'apps');
    await shoot('01c-empty-shelf', 'apps', cardCrop());
    check(Main.modalCount === 0 && mappedByName('Add apps'), 'empty shelf state');
    await input.key(Clutter.KEY_Escape);
    check(tag() === 'idle' && state().suppressed, 'Escape reopened the island');
    await input.move(...away);
    await checkDrag(input, false, 'cancelled drag', 'cancel');
    await checkDrag(input, true, '01d-dash-drop', 'add');
    const shell = new Gio.Settings({ schema_id: 'org.gnome.shell' });
    const layout = shell.get_value('app-picker-layout');
    shell.set_value('app-picker-layout', new GLib.Variant('aa{sv}', []));
    await settle();
    await checkDrag(input, false, '01e-grid-drop', 'add');
    shell.set_value('app-picker-layout', layout);
    await checkDrag(input, true, '01f-duplicate', 'duplicate');
    await hoverPage(input, 'apps');
    await shoot('01g-shelf-two', 'apps', cardCrop());
    check(Main.modalCount === 0, 'hover shelf took a grab');
    const tile = mappedByClass('di-app');
    await input.click(...centerOf(tile), Clutter.BUTTON_SECONDARY);
    check(!dateMenu().menu.isOpen && Main.modalCount === 1 && mappedByName('Remove'), 'remove menu ownership');
    const remove = mappedByName('Remove');
    const color = remove.get_theme_node().get_background_color();
    check(global.stage.get_key_focus() === remove && color.red === 0x1d && color.green === 0x1f && color.blue === 0x23,
        `focused Remove background is ${color.to_string()}`);
    await input.move(960, 120);
    await capture('01j-remove', cardCrop());
    await input.key(Clutter.KEY_Escape);
    check(tag() === 'apps' && !mappedByName('Remove') && Main.modalCount === 1,
        'Escape dismissed the card with its Remove menu');
    check(global.stage.get_key_focus() === islandRoot(), 'hiding Remove lost keyboard focus');
    await input.click(...centerOf(mappedByClass('di-app')), Clutter.BUTTON_SECONDARY);
    await input.click(...centerOf(mappedByName('Remove')));
    check(state().pinnedApps.length === 1 && tag() === 'apps', 'remove did not keep card open');
    await input.key(Clutter.KEY_Escape);
    await input.move(...away);
    const settings = extensionObject().stateObj.getSettings();
    settings.set_strv('pinned-apps', ['org.gnome.Nautilus.desktop', 'org.gnome.Calculator.desktop',
        'org.gnome.TextEditor.desktop', 'org.mozilla.firefox.desktop']);
    await hoverPage(input, 'apps');
    await shoot('01h-shelf-four', 'apps', cardCrop());
    await input.move(...away);
    await settle(850);
    await checkDrag(input, false, '01i-full', 'full');
    settings.set_strv('pinned-apps', ['missing.desktop']);
    await hoverPage(input, 'apps');
    await input.click(960, 0);
    const missing = mappedByClass('di-app');
    check(missing?.opacity < 255, 'missing app is not dimmed');
    await input.key(Clutter.KEY_Tab);
    await input.key(Clutter.KEY_Menu);
    check(Boolean(mappedByName('Remove')), 'keyboard removal unavailable');
    await input.key(Clutter.KEY_Return);
    check(!state().pinnedApps.length && tag() === 'apps', 'keyboard did not remove missing app');
    await input.key(Clutter.KEY_Escape);
    await input.move(...away);
    settings.set_strv('pinned-apps', ['org.example.IslandProbe.desktop']);
    await hoverPage(input, 'apps');
    await input.click(...centerOf(mappedByName('Island Probe')));
    check(GLib.file_test(GLib.build_filenamev([ASSET_DIR, 'activated']), GLib.FileTest.EXISTS),
        'pinned desktop application did not launch');
    check(!state().open && Main.modalCount === 0, 'app launch left a grab');
    await input.move(...away);
    settings.set_strv('pinned-apps', []);
}

async function checkMotion(input) {
    const stage = controller().getHost().getStageContainer();
    const samples = [];
    const handler = stage.connect('notify::width', () => {
        if (tag() === 'media')
            samples.push([stage.width, islandRoot().width, stage.y]);
    });
    const size = { width: 440, height: 230 };
    const entered = GLib.get_monotonic_time();
    await input.move(940, 0);
    await Scripting.sleep(Math.max(1, 170 - Math.floor((GLib.get_monotonic_time() - entered) / 1000)));
    await capture('15-motion-000', size);
    while (tag() !== 'media')
        await Scripting.sleep(4);
    const opened = state().guardUntil - 180;
    for (const ms of [80, 170, 260, 420]) {
        await Scripting.sleep(Math.max(1, opened + ms - controller().now()));
        if (ms === 80) {
            const visible = mappedByClass('di-art-card')?.get_paint_opacity() ?? 0;
            check(visible > 60, `card content opacity is ${visible} after 80 ms`);
            note(`card content opacity ${visible} at ${controller().now() - opened} ms`);
        }
        await capture(`15-motion-${String(ms).padStart(3, '0')}`, size);
    }
    await settle(180);
    stage.disconnect(handler);
    const peak = Math.max(...samples.map(sample => sample[0]));
    check(peak > 360 && peak < 386 && stage.width === 360, `spring peak ${peak}, settled ${stage.width}`);
    check(samples.every(([, width, y]) => width === 360 && y === 2), 'spring moved hit area or top edge');
    note(`spring peak ${peak}px in ${samples.length} allocations`);
    await input.move(...away);
    await settle(850);
    const indicator = new St.Widget({ width: 24, height: 16 });
    await input.move(940, 0);
    await Scripting.sleep(180);
    check(controller().running() && tag() === 'media', 'no spring to interrupt');
    Main.panel._rightBox.add_child(indicator);
    indicator.get_allocation_box();
    check(controller().running(), 'a panel resize stopped the running spring');
    await Scripting.sleep(40);
    check(controller().running(), 'the spring died after a panel resize');
    await settle();
    indicator.destroy();
    check(stage.width === 360, 'the spring did not settle after a panel resize');
    await input.move(...away);
    await Scripting.sleep(380);
    await input.move(940, 0);
    await settle();
    check(tag() === 'media' && stage.width === 360 && !controller().running(), 'interrupted collapse did not settle');
}

async function checkReducedMotion(input) {
    const settings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    settings.set_boolean('enable-animations', false);
    await settle(300);
    await input.move(960, 0);
    check(!controller().running() && controller().getHost().getStageContainer().width === 136,
        'reduced motion started a timeline');
    await settle(400);
    await input.scroll(RIGHT);
    const offset = slidingCards().length;
    check(tag() === 'media' && !mappedByClass('di-clock') && offset === 0,
        `reduced motion: ${tag()} with ${offset} sliding pages`);
    await input.move(...away);
    settings.set_boolean('enable-animations', true);
    await settle(300);
}

async function checkPointer(input, artPath) {
    sense({ tag: 'media', media: mediaFixture(artPath) });
    await settle();
    await checkMotion(input);
    await shoot('08-expanded-media', 'media', cardCrop());
    check(!state().pinned && Main.modalCount === 0, 'hover media stole focus');
    Main.osdWindowManager.showAll(Gio.ThemedIcon.new('audio-volume-high-symbolic'), null, 0.7, 1);
    check(tag() === 'media' && !state().passing, 'OSD interrupted hover');
    const scrub = box(mappedByClass('di-scrub'));
    const y = scrub.y + scrub.height / 2;
    await input.move(scrub.x + scrub.width / 4, y);
    await input.button(Clutter.BUTTON_PRIMARY, true);
    await input.move(scrub.x + scrub.width * 0.75, y);
    await capture('08b-scrub', cardCrop());
    await input.button(Clutter.BUTTON_PRIMARY, false);
    const fraction = state().media.positionUs / state().media.lengthUs;
    check(Math.abs(fraction - 0.75) < 0.02 && !state().held, `scrub ended at ${fraction}`);
    await input.move(scrub.x + scrub.width / 2, y);
    await input.button(Clutter.BUTTON_PRIMARY, true);
    await input.move(...away);
    await Scripting.sleep(450);
    check(tag() === 'media' && state().held, 'outside scrub was cancelled too soon');
    await input.button(Clutter.BUTTON_PRIMARY, false);
    check(!state().held && state().closeAt !== null, 'outside scrub lost leave grace');
    await Scripting.sleep(90);
    await input.move(960, 0);
    check(tag() === 'media', 'reentry lost hover');
    await input.key(Clutter.KEY_Escape);
    check(tag() === 'compact-media', 'hover Escape failed');
    await input.move(...away);
    await input.move(960, 0);
    await Scripting.sleep(155);
    const beforeGuard = state().media.positionUs;
    await input.move(scrub.x + scrub.width / 2, y);
    await input.button(Clutter.BUTTON_PRIMARY, true);
    await input.button(Clutter.BUTTON_PRIMARY, false);
    await settle();
    check(state().pinned && Main.modalCount === 1 && state().media.positionUs === beforeGuard,
        'click-through guard did not pin media');
    await input.key(Clutter.KEY_Tab);
    const focus = global.stage.get_key_focus();
    check(focus && focus !== islandRoot() && islandRoot().contains(focus), 'Tab missed controls');
    await input.click(...away);
    check(tag() === 'compact-media' && Main.modalCount === 0, 'outside click did not release modal');
    touch({ tag: 'timer', action: 'start', minutes: 25 });
    await settle();
    await input.move(1020, 0);
    await settle();
    await shoot('09-expanded-timer', 'utility', cardCrop());
    const before = state().countdown.endsAt;
    await input.scroll(UP);
    check(state().countdown.endsAt === before + 60000, 'wheel up did not add a minute');
    await input.scroll(DOWN);
    check(state().countdown.endsAt === before, 'wheel down did not remove a minute');
    await input.click(...centerOf(mappedByName('Pause')));
    check(state().countdown?.tag === 'paused', 'Pause failed');
    await input.click(...centerOf(mappedByName('Resume')));
    check(state().countdown?.tag === 'running', 'Resume failed');
    const running = state().countdown.endsAt;
    await input.flick(-6);
    check(tag() === 'notifications' && !state().pinned, `flick left opened ${tag()}`);
    await input.scroll(UP);
    check(state().countdown.endsAt === running, 'wheel on notifications changed the timer');
    await input.flick(-6);
    await input.scroll(UP);
    check(tag() === 'media' && state().countdown.endsAt === running, 'wheel on media changed the timer');
    await input.click(960, 0);
    await input.click(960, 0, Clutter.BUTTON_SECONDARY);
    check(dateMenu().menu.isOpen && Main.modalCount === 1 && !state().open, 'calendar grab transfer');
    await capture('08c-calendar', { width: 960, height: 540 });
    await input.key(Clutter.KEY_Escape);
    await input.move(...away);
    await reset();
}

async function checkForeignModal(input) {
    await hoverPage(input, 'home');
    const foreign = new St.Widget({ reactive: true, width: 200, height: 100, x: 100, y: 600 });
    Main.layoutManager.uiGroup.add_child(foreign);
    const modal = Main.pushModal(foreign);
    await input.move(300, 650);
    Main.popModal(modal);
    foreign.destroy();
    await settle(900);
    check(tag() === 'idle' && !state().hovered, `card stuck on ${tag()} after a foreign modal`);
}

async function checkCarousel(input) {
    const desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
    desktop.set_string('clock-format', '12h');
    await input.move(960, 0);
    await settle(500);
    await shoot('16-time-home', 'home', cardCrop());
    const text = name => mappedByClass(name)?.text;
    check(/^\d{1,2}.\d{2}$/u.test(text('di-clock')) && /\S/u.test(text('di-clock-period')),
        `12-hour time is ${text('di-clock')} ${text('di-clock-period')}`);
    check(/^\w+, \w+ \d{1,2}$/u.test(text('di-date')), `date is ${text('di-date')}`);
    for (const [name, families, tracking] of [
        ['di-clock', 'SF Pro Display,Inter,Adwaita Sans,sans-serif', -0.02],
        ['di-date', 'SF Pro Display,SF Pro Text,Inter,Adwaita Sans,sans-serif', 0],
    ]) {
        const theme = mappedByClass(name).get_theme_node();
        const font = theme.get_font();
        const size = font.get_size() / Pango.SCALE;
        const drawn = mappedByClass(name).get_pango_context().load_font(font).describe().get_family();
        check(font.get_family().replace(/, /g, ',') === families, `${name}: font stack is ${font.get_family()}`);
        check(Math.abs(theme.get_letter_spacing() - tracking * size) < 0.5,
            `${name}: ${theme.get_letter_spacing()}px tracking at ${size}px`);
        note(`${name} is drawn with ${drawn} at ${size} with ${theme.get_letter_spacing()}px tracking`);
    }
    desktop.set_string('clock-format', '24h');
    await shoot('16b-time-24h', 'home', cardCrop());
    check(/^\d{2}.\d{2}$/u.test(text('di-clock')) && !mappedByClass('di-clock-period'), '24-hour time');

    const visited = [];
    const bounds = JSON.stringify(controller().getLayout());
    for (const dx of [-6, -6, -6, 6, 6, 6, 6, 6, 6, 6]) {
        await input.flick(dx);
        visited.push(tag());
        check(JSON.stringify(controller().getLayout()) === bounds, `${tag()} moved the card`);
    }
    check(visited.join() === ['apps', 'calendar', ...PAGES, 'settings'].join(), `flicks visited ${visited}`);
    check(!state().pinned && Main.modalCount === 0, 'swiping took a grab');
    await input.flick(-6, 0, 60);
    check(tag() === 'utility', `one long flick landed on ${tag()}`);
    await input.scroll(LEFT);
    await input.scroll(LEFT);
    await shoot('08d-nothing-playing', 'media', cardCrop());

    await settle(300);
    input.move(960, 60);
    touch({ tag: 'swipe', step: -1 });
    await Scripting.sleep(50);
    const moving = slidingCards();
    check(moving.length === 2 && moving.some(actor => actor.translation_x < 0) &&
        moving.some(actor => actor.translation_x > 0), `slide moved ${moving.length} pages`);
    await capture('20-swipe-050', cardCrop());
    await settle();
    check(findAll(islandRoot(), actor => hasClass(actor, 'di-card') && actor.mapped).length === 1,
        'the outgoing page stayed visible');

    await input.click(960, 8);
    check(state().pinned && tag() === 'home', 'click did not pin Time & Date');
    for (let count = 0; count < 3; count++)
        await input.key(Clutter.KEY_Right);
    check(tag() === 'utility' && state().pinned, `arrow keys landed on ${tag()}`);
    await input.key(Clutter.KEY_Tab);
    await input.key(Clutter.KEY_Return);
    check(state().countdown?.tag === 'running', 'keyboard did not start the first preset');
    check(global.stage.get_key_focus() === islandRoot(), 'hidden preset kept keyboard focus');
    await input.key(Clutter.KEY_Tab);
    const focus = global.stage.get_key_focus();
    check(focus?.accessible_name === 'Pause', `Tab reached ${focus?.accessible_name} after focus was lost`);
    touch({ tag: 'timer', action: 'stop' });
    await input.key(Clutter.KEY_Escape);
    await input.move(...away);
    await reset();
}

async function checkUtility(input) {
    const settings = extensionObject().stateObj.getSettings();
    await hoverPage(input, 'settings');
    await shoot('19-settings-timer', 'settings', cardCrop());
    await input.click(...centerOf(mappedByName('To-Do')));
    check(settings.get_string('utility-widget') === 'todo', 'To-Do was not persisted');
    await input.move(960, 60);
    await shoot('19b-settings-todo', 'settings', cardCrop());

    await input.scroll(LEFT);
    await shoot('17-todo-empty', 'utility', cardCrop());
    await input.click(...centerOf(mappedByName('Add task')));
    check(state().pinned && Main.modalCount === 1, 'the task entry did not pin the card');
    const entry = mappedByClass('di-entry');
    check(global.stage.get_key_focus() === entry.clutter_text, 'the task entry has no keyboard focus');
    for (const task of ['Buy oat milk', 'Reply to the landlord', 'Book train tickets']) {
        await input.type(task);
        await input.key(Clutter.KEY_Return);
    }
    await input.type('Water the plants');
    await input.key(Clutter.KEY_Left);
    check(tag() === 'utility' && entry.text === 'Water the plants', 'arrow key left the task entry');
    await shoot('17b-todo-typing', 'utility', cardCrop());
    await input.key(Clutter.KEY_Return);
    check(state().todos.length === 4 && entry.text === '', `tasks: ${JSON.stringify(state().todos)}`);
    await input.click(...centerOf(mappedByName('Buy oat milk')));
    check(state().todos[0].done && JSON.parse(settings.get_string('todo-items'))[0].done, 'toggle was not persisted');
    await input.move(960, 8);
    await shoot('17c-todo-list', 'utility', cardCrop());
    const rows = findAll(islandRoot(), actor => hasClass(actor, 'di-list-row') && actor.mapped).map(box);
    const footer = box(entry);
    check(rows.length === 4 && rows.every((row, index) => row.y + row.height <= (rows[index + 1] ?? footer).y),
        'to-do rows overlap');
    await input.click(...centerOf(mappedByName('Clear done')));
    check(state().todos.length === 3 && !mappedByName('Clear done'), 'Clear done failed');
    await input.key(Clutter.KEY_Escape);
    settings.reset('todo-items');

    await hoverPage(input, 'settings');
    await input.click(...centerOf(mappedByName('Clipboard')));
    await input.move(960, 60);
    await shoot('19c-settings-clipboard', 'settings', cardCrop());
    await input.scroll(LEFT);
    await shoot('18-clipboard-empty', 'utility', cardCrop());
    const clipboard = St.Clipboard.get_default();
    const copy = async text => {
        clipboard.set_text(St.ClipboardType.CLIPBOARD, text);
        await settle(120);
    };
    const texts = ['first', 'https://extensions.gnome.org', 'sudo dnf upgrade --refresh',
        'Meeting moved to Thursday\nat 14:30', '#51A2DA', `A long paragraph ${'that keeps going '.repeat(40)}`];
    for (const text of texts)
        await copy(text);
    check(state().clips.length === 5, `clipboard kept ${state().clips.length} entries`);
    const exposed = await runCli('state');
    check(exposed.includes('"clipCount":5') && !exposed.includes('Thursday'), 'clipboard summary leaked or missing');
    await shoot('18b-clipboard-history', 'utility', cardCrop());
    const names = () => findAll(islandRoot(), actor => hasClass(actor, 'di-list-row') && actor.mapped)
        .map(actor => actor.accessible_name);
    check(names().length === 5 && !names().includes('Copy first'), `clipboard rows: ${names()}`);
    await input.click(...centerOf(mappedByName('Copy sudo dnf upgrade --refresh')));
    const pasted = await new Promise(resolve =>
        clipboard.get_text(St.ClipboardType.CLIPBOARD, (_clipboard, text) => resolve(text)));
    check(pasted === texts[2] && names()[0] === `Copy ${texts[2]}` && names().length === 5, 'copy back failed');
    clipboard.get_mimetypes = () => ['text/plain', 'x-kde-passwordManagerHint'];
    await copy('hunter2');
    delete clipboard.get_mimetypes;
    check(!names().includes('Copy hunter2'), 'a password manager secret was recorded');
    await input.click(...centerOf(mappedByName('Clear')));
    check(state().clips.length === 0 && !names().length, 'Clear kept entries');
    await input.scroll(RIGHT);
    await input.click(...centerOf(mappedByName('Timer')));
    check(settings.get_string('utility-widget') === 'timer', 'Timer was not restored');
    await copy('not recorded');
    check(state().clips.length === 0, 'the clipboard was watched while its page was off');
    await input.move(...away);
    await reset();
    settings.set_string('utility-widget', 'clipboard');
    await settle(300);
    check(!state().clips.length, 'selecting clipboard captured pre-existing text');
    await toggleExtension(false);
    await copy('copied while disabled');
    await toggleExtension(true);
    check(!state().clips.length, 're-enable recaptured the clipboard');
    await copy('copied after enable');
    check(state().clips.length === 1, 'clipboard did not resume on the next copy');
    settings.reset('utility-widget');
}

async function checkElapsedOverPinned() {
    touch({ tag: 'open', kind: 'media' });
    await settle();
    check(Main.modalCount === 1, 'pinned media has no grab');
    sense({ tag: 'countdown', countdown: { tag: 'running', endsAt: controller().now() + 300 } });
    await Scripting.sleep(500);
    check(tag() === 'elapsed' && Main.modalCount === 0 && !state().open, 'elapsed left the pinned page underneath');
    touch({ tag: 'dismiss' });
    clearMessages();
    await settle();
    check(Main.modalCount === 0 && !state().open, 'dismissing elapsed took the keyboard back');
}

async function checkSecondPrimary() {
    const call = (method, parameters) => new Promise((resolve, reject) => Gio.DBus.session.call(
        'org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig', 'org.gnome.Mutter.DisplayConfig',
        method, parameters, null, Gio.DBusCallFlags.NONE, -1, null, (connection, result) => {
            try {
                resolve(connection.call_finish(result));
            } catch (error) {
                reject(error);
            }
        }));
    const [serial, monitors] = (await call('GetCurrentState', null)).recursiveUnpack();
    const [[[first], [[firstMode]]], [[second], [[secondMode]]]] = monitors;
    const width = Main.layoutManager.monitors[0].width;
    await call('ApplyMonitorsConfig', new GLib.Variant('(uua(iiduba(ssa{sv}))a{sv})', [serial, 1, [
        [0, 0, 1, 0, false, [[first, firstMode, {}]]],
        [width, 0, 1, 0, true, [[second, secondMode, {}]]],
    ], {}]));
    await settle(1500);
    const primary = Main.layoutManager.primaryMonitor;
    check(primary.x === width, `primary monitor is at ${primary.x}`);
    const setFullscreen = (index, value) => Object.defineProperty(Main.layoutManager.monitors[index],
        'inFullscreen', { value, configurable: true });
    const centered = () => Math.abs(box(controller().getHost().getStageContainer()).x + 64 * controller().getMetrics().scaleFactor -
        primary.x - primary.width / 2) <= 1;
    setFullscreen(0, true);
    Main.layoutManager.emit('monitors-changed');
    await settle();
    check(islandRoot().mapped && centered(), 'fullscreen on the other monitor hid the island');
    await toggleExtension(false);
    await toggleExtension(true);
    check(islandRoot().mapped && centered() && !state().fullscreen,
        'enabling beside a fullscreen monitor left the island hidden');
    setFullscreen(0, false);
    setFullscreen(1, true);
    Main.layoutManager.emit('monitors-changed');
    await settle();
    check(!islandRoot().mapped && state().fullscreen, 'fullscreen on the primary monitor kept the island');
    setFullscreen(1, false);
    Main.layoutManager.emit('monitors-changed');
    await settle();
    check(islandRoot().mapped, 'the island did not return after primary fullscreen');
    note(`primary at ${primary.x} tracks its own fullscreen state`);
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
    check(dateMenu().container.opacity === 255 && dateMenu().can_focus, 'teardown: date not restored');
    const [x, y] = centerOf(dateMenu());
    check(dateMenu().contains(global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, x, y)),
        'teardown: date still hidden from picking');
    check(Main.modalCount === 0, 'teardown: modal grab survived disable');
    check(!bannersBlocked(), 'teardown: banners stayed blocked');
    check(!Object.hasOwn(Main.messageTray, '_showNotification'), 'teardown: tray override survived disable');

    await toggleExtension(true);
    check(controller() !== null, 'teardown: extension did not re-enable');
    check(islandCount() === 1, `teardown: ${islandCount()} island actors after re-enable`);
    check(uiChildren() === enabledChildren, 'teardown: uiGroup child count changed after re-enable');

    await toggleExtension(false);
    check(uiChildren() === disabledChildren, 'teardown: second disable leaked an actor');
    check(dateMenu().container.opacity === 255, 'teardown: stock clock opacity wrong after second disable');
}

async function checkIdle() {
    const island = controller();
    const initial = island.getFace();
    const stage = island.getHost().getStageContainer();
    let allocations = 0;
    const handler = stage.connect('notify::allocation', () => allocations++);
    check(!island.hasWake() && !island.running(), 'idle work already pending');
    checkAsleep('idle');
    await Scripting.sleep(60000);
    stage.disconnect(handler);
    check(initial === island.getFace() && !island.hasWake() && !island.running(),
        'idle face rendered or scheduled work');
    check(allocations === 0, `idle allocations: ${allocations}`);
    note(`60s idle: ${allocations} housing allocations, unchanged face: ${initial === island.getFace()}`);
}

async function runCli(...args) {
    const command = Gio.Subprocess.new(['bash', GLib.getenv('ISLAND_CLI'), ...args],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
    const [, output, error] = await new Promise((resolve, reject) => {
        command.communicate_utf8_async(null, null, (process, result) => {
            try {
                resolve(process.communicate_utf8_finish(result));
            } catch (failure) {
                reject(failure);
            }
        });
    });
    check(command.get_successful() && !output.includes('(false,'), `CLI ${args}: ${output} ${error}`);
    return output;
}

async function checkControl() {
    const run = runCli;
    const id = 'org.gnome.Nautilus.desktop';
    await run('pin', 'add', id);
    const summary = await run('state');
    check(summary.includes('"pinnedCount":1') && !summary.includes(id) && state().pinnedApps.includes(id),
        'CLI should report only the number of pins');
    await run('drag', id);
    check(tag() === 'drop' && state().drag.action === 'duplicate', 'CLI drag preview');
    await run('drag');
    await run('hover', 'enter');
    await settle();
    check(tag() === 'home' && !state().pinned, 'CLI hover');
    await run('hover', 'leave');
    await run('open', 'utility');
    check(tag() === 'utility' && state().pinned, 'CLI open');
    await run('swipe', 'right');
    check(tag() === 'settings', 'CLI swipe');
    await run('pin', 'remove', id);
    await run('reset');
    await settle();
    check(tag() === 'idle' && !state().pinnedApps.length, 'CLI reset');
}

async function captureActivity(input, artPath) {
    sense({ tag: 'media', media: mediaFixture(artPath) });

    await settle();
    assertActive('compact media', 'compact-media');
    checkAsleep('compact media');
    await checkSilentServer();
    sense({ tag: 'media', media: mediaFixture(artPath, { playing: false }) });
    await shoot('02b-paused', 'compact-media');
    checkAsleep('paused');
    sense({ tag: 'media', media: mediaFixture(artPath, { artUrl: null }) });
    await shoot('02c-source-icon', 'compact-media');
    check(mappedByClass('di-art-fallback')?.gicon, 'no source icon fallback');

    sense({ tag: 'media', media: null });
    touch({ tag: 'timer', action: 'start', minutes: 25 });
    await shoot('03-compact-timer', 'compact-timer');

    sense({ tag: 'media', media: mediaFixture(artPath) });
    await shoot('04-split-media-timer', 'split');

    Main.osdWindowManager.showAll(
        Gio.ThemedIcon.new('audio-volume-medium-symbolic'), null, 0.45, 1);
    await shoot('05-osd-volume', 'level');
    for (const [name, icon] of [
        ['05b-microphone', 'microphone-sensitivity-high-symbolic'],
        ['05c-brightness', 'display-brightness-symbolic'],
    ]) {
        Main.osdWindowManager.showAll(Gio.ThemedIcon.new(icon), null, 0.72, 1);
        await shoot(name, 'level');
    }
    await settle(1600);

    sense({ tag: 'status', id: 'power', icon: 'ac-adapter-symbolic', label: 'Charging', figure: '64%', tone: 'positive' });
    await shoot('06-status-power', 'status');
    touch({ tag: 'dismiss' });

    sense({ tag: 'status', id: 'bluetooth', icon: 'bluetooth-active-symbolic', label: 'WH-1000XM5', figure: '80%', tone: 'positive' });
    await shoot('07-status-bluetooth', 'status');
    touch({ tag: 'dismiss' });

    await reset();
    sense({ tag: 'countdown', countdown: { tag: 'running', endsAt: controller().now() + 900 } });
    await Scripting.sleep(1150);
    check(!Main.messageTray._banner, 'focus timer showed a second banner over the elapsed face');
    clearMessages();
    await shoot('10-timer-elapsed', 'elapsed', { width: 640, height: 72 });

    await input.move(960, 0);
    check(state().held && !state().openAt, 'elapsed not held');
    await input.move(...away);
    await reset();
    touch({ tag: 'open', kind: 'utility' });
    await shoot('09b-timer-presets', 'utility', cardCrop());
    await reset();

    await checkPopups(input, artPath);
}

async function checkPopups(input, artPath) {
    const tray = Main.messageTray;
    const settings = extensionObject().stateObj.getSettings();
    const housing = controller().getHost().getStageContainer();
    const sizes = [];
    const handler = housing.connect('notify::width', () => sizes.push(housing.width));
    const ticket = { title: 'Design review', body: 'Starts in <b>10 minutes</b>' };
    const calendar = postNotifications([ticket], { title: 'Calendar', iconName: 'org.gnome.Calendar' });
    await shoot('11-notice', 'notice', cardCrop());
    check(tray._banner === null && tray._notification === null && !tray.queueCount, 'duplicate calendar banner');
    check(housing.width === 344 && housing.height === 72 && controller().getLayout().radius === 20 &&
        sizes.some(width => width > 128 && width < 344), 'idle island did not spring to 344 by 72');
    const icon = mappedByClass('di-notice-icon');
    check(icon?.width === 28 && icon.gicon.equal(calendar.source.icon) &&
        mappedByClass('di-title')?.text === ticket.title && mappedByClass('di-secondary')?.text === 'Starts in 10 minutes',
        'calendar icon, title or plain preview missing');
    await input.move(960, 36);
    await Scripting.sleep(4900);
    check(state().held && !controller().hasWake() && tag() === 'notice', 'hover did not pause the notice');
    sizes.length = 0;
    await input.click(960, 36);
    assertActive('activated notice', 'idle');
    check(calendar.activated.length === 1 && calendar.activated[0][0] === ticket.title && housing.width === 128 &&
        housing.height === 28 && sizes.some(width => width > 128 && width < 344), 'activation or collapse failed');
    await input.move(...away);

    const batch = postNotifications([{ title: 'One' }, { title: 'Two' }, { title: 'Three', isTransient: true }]);
    await settle();
    check(controller().getFace().title === 'One' && state().queue.length === 2 && !tray._banner &&
        !mappedByName('Dismiss'), 'burst overlapped or showed dismiss button');
    touch({ tag: 'dismiss' });
    await settle();
    check(!batch.activated.length && batch.source.notifications.includes(batch.notifications[0]) &&
        controller().getFace().title === 'Two', 'dismiss activated or removed a stored notification');
    batch.notifications[1].destroy();
    check(controller().getFace().title === 'Three', 'externally destroyed notice stayed visible');
    touch({ tag: 'dismiss' });
    await settle();
    check(tag() === 'idle' && batch.source.notifications.length === 1 && !tray._banner, 'transient notice survived');
    await input.move(...away);
    batch.source.destroy();

    settings.set_string('todo-items', JSON.stringify([{ id: '1', text: 'private task' }]));
    sense({ tag: 'media', media: mediaFixture(artPath, { title: 'private track' }) });
    await settle();
    assertActive('before message', 'compact-media');
    const message = postNotifications([{ title: 'private title', body: 'private body' }]);
    await settle();
    check(tag() === 'notice' && !tray._banner && housing.width === 344 && housing.height === 72 &&
        mappedByClass('di-title')?.text === 'private title' && mappedByClass('di-secondary')?.text === 'private body',
        'compact media missed the message');
    const reported = await runCli('state');
    check(state().todos[0]?.text === 'private task' && state().media.title === 'private track' &&
        reported.includes('"face":"notice"') && reported.includes('"todoCount":1') &&
        !/private|cover\.png|Hollow Coast/.test(reported), 'GetState exposed private content or omitted counts');
    message.notifications[0].set({ title: 'updated title', acknowledged: false });
    await settle();
    check(tag() === 'notice' && mappedByClass('di-title')?.text === 'updated title',
        'replaced notification stayed silent');
    sizes.length = 0;
    await input.move(960, 36);
    await input.move(...away);
    await settle(5200);
    assertActive('expired notice', 'compact-media');
    check(housing.width === 160 && housing.height === 28 && sizes.some(width => width > 160 && width < 344) &&
        message.source.notifications.includes(message.notifications[0]), 'dwell failed to restore media or preserve history');
    housing.disconnect(handler);
    settings.reset('todo-items');
    await reset();
    settings.set_boolean('enable-notifications', false);
    const stock = postNotifications([{ title: 'Native banner' }]);
    await settle();
    check(tag() === 'idle' && tray._banner?.mapped && tray._notification === stock.notifications[0],
        'disabled popups did not fall through to GNOME');
    settings.reset('enable-notifications');
    await reset();
    note('live popups: idle, hover, activation, queue, dismissal, destruction, transient, media dwell, privacy, native fallback');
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
    const input = createInput();
    const suite = GLib.getenv('ISLAND_SUITE');
    if (suite === 'hidpi') {
        await checkIdle();
        const context = St.ThemeContext.get_for_stage(global.stage);
        context.scale_factor = 2;
        await settle();
        sense({ tag: 'media', media: mediaFixture(artPath) });
        await input.move(1280, 0);
        await settle(900);
        check(tag() === 'media' && controller().getLayout().width === 720, 'HiDPI card sizing');
        await capture('14-hidpi-2560x1600', { width: 1024, height: 460 });
        await input.move(1280, 900);
        await settle(900);
        sense({ tag: 'media', media: null });
        stubBrightness(0.7);
        await input.move(1280, 0);
        await settle(600);
        await input.scroll(DOWN);
        await settle();
        check(state().floor === 1 && controller().getLayout().height === 592, 'HiDPI action panel sizing');
        await capture('14b-hidpi-home-actions', { width: 1024, height: 640 });
        await input.key(Clutter.KEY_Escape);
        await input.move(1280, 900);
        checkAsleep('hidpi');
        await settle();
        controller().setTuck('sneak');
        await Scripting.sleep(4100);
        assertActive('14c-hidpi-tuck', 'idle');
        await capture('14c-hidpi-tuck', { width: 640, height: 152 });
        return;
    }
    await input.move(...away);
    assertActive('01-idle', 'idle');
    check(!controller().hasWake(), 'idle wake');
    const kit = {
        input, artPath, away, check, note, controller, state, tag, box, centerOf, settle, shoot, capture, cardCrop,
        hoverPage, reset, sense, touch, mediaFixture, findAll, hasClass, islandRoot, mappedByClass, mappedByName,
        checkAsleep, toggleExtension, runCli, assertActive,
    };
    const suites = {
        async shelf() {
            check(Main.ctrlAltTabManager._items.some(item => item.root === islandRoot()), 'focus group missing');
            await capture('01-idle', PILL_CROP);
            await checkControl();
            await checkReducedMotion(input);
            await checkShelf(input);
        },
        async activity() {
            await captureActivity(input, artPath);
            await checkTeardown(artPath);
        },
        async media() {
            await checkPointer(input, artPath);
            sense({ tag: 'media', media: mediaFixture(artPath) });
            await checkElapsedOverPinned();
        },
        async pages() {
            await checkCarousel(input);
            await checkForeignModal(input);
        },
        utility: () => checkUtility(input),
        monitors: checkSecondPrimary,
        ...createControlSuites(kit),
        ...createDropSuite(kit),
        ...createTuckSuite(kit),
        ...createWaveSuite(kit),
    };
    if (['media', 'pages'].includes(suite))
        stubSink(0.6);
    await suites[suite]();
    if (controller()) {
        await reset();
        assertActive('final rest', 'idle');
        checkAsleep('final rest');
    }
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
