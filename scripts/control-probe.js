import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as SystemActions from 'resource:///org/gnome/shell/misc/systemActions.js';
import { getInputSourceManager } from 'resource:///org/gnome/shell/ui/status/keyboard.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import { nativeToggle, postNotifications, stubBrightness, stubSession, stubSink, stubToggles } from './probe-fixtures.js';

const { LEFT, RIGHT, UP, DOWN } = Clutter.ScrollDirection;
const PAGES = ['calendar', 'apps', 'home', 'media', 'notifications', 'utility', 'settings'];
const SYSTEM_BUTTONS = ['Lock', 'Sleep', 'Log out', 'Restart', 'Power off'];
const TILE_TITLES = ['Wi-Fi', 'Bluetooth', 'Power Mode', 'Night Light', 'Dark Style', 'Do Not Disturb'];
const NOTES = [
    { title: 'Ferry timetable changed', body: 'Boats leave every <b>40 minutes</b>\nfrom Monday', minutes: 180 },
    { title: 'Tide table updated', body: 'High water at 16:20', minutes: 95 },
    { title: 'Workshop moved', body: 'Now in the boathouse &amp; annex', minutes: 40 },
    { title: 'Sample 14 is ready', body: 'Collect it from the front desk', minutes: 12 },
    { title: 'New survey route', body: '<i>Three</i> stops added near the lighthouse', minutes: 0 },
];

export function createControlSuites(kit) {
    const {
        input, artPath, away, check, note, controller, state, tag, box, centerOf, settle, shoot, capture, cardCrop,
        hoverPage, reset, sense, touch, mediaFixture, findAll, hasClass, islandRoot, mappedByClass, mappedByName,
        checkAsleep, toggleExtension, runCli,
    } = kit;
    const live = () => controller().subscriptions();
    const allByClass = name => findAll(islandRoot(), actor => hasClass(actor, name) && actor.mapped);
    const height = () => controller().getLayout().height;
    const floor = () => state().floor;
    const tileOf = title => allByClass('di-tile').find(tile => tile.accessible_name.startsWith(title));
    const press = async name => input.click(...centerOf(mappedByName(name)));
    const home = async (target = 1) => {
        await hoverPage(input, 'home');
        if (target === 1)
            await input.scroll(DOWN);
        await settle(400);
        check(tag() === 'home' && floor() === target, `expected floor ${target}, saw ${tag()} ${floor()}`);
    };
    const leaveCard = async () => {
        await input.key(Clutter.KEY_Escape);
        await input.move(...away);
        checkAsleep('after Escape');
    };
    const clipped = () => findAll(islandRoot(), actor => actor instanceof St.Label && actor.mapped &&
        actor.clutter_text.get_layout().is_ellipsized()).map(actor => actor.text);
    const inBounds = name => {
        const card = box(controller().getHost().getStageContainer());
        const outside = findAll(islandRoot(), actor => actor instanceof St.Button && actor.mapped).filter(actor => {
            const bounds = box(actor);
            return bounds.x < card.x || bounds.x + bounds.width > card.x + card.width ||
                bounds.y < card.y || bounds.y + bounds.height > card.y + card.height;
        });
        check(!outside.length, `${name}: ${outside.map(actor => actor.accessible_name)} outside the card`);
    };

    const checkGlyphs = name => {
        const foreign = findAll(islandRoot(), actor => actor instanceof St.Icon && actor.mapped)
            .filter(icon => !(icon.gicon instanceof Gio.FileIcon &&
                /\/icons\/di-[a-z-]+-symbolic\.svg$/.test(icon.gicon.file.get_path())));
        check(!foreign.length, `${name}: ${foreign.map(icon => icon.gicon?.to_string())} is not an island glyph`);
    };
    const checkInk = (shot, title, active) => {
        const [icon] = findAll(tileOf(title), actor => actor instanceof St.Icon);
        const bounds = box(icon);
        const { monitorX, monitorWidth } = controller().getMetrics();
        const left = Math.round(monitorX + monitorWidth / 2 - cardCrop().width / 2);
        const picture = GdkPixbuf.Pixbuf.new_from_file(GLib.build_filenamev([GLib.getenv('ISLAND_OUTPUT_DIR'), `${shot}.png`]))
            .new_subpixbuf(Math.round(bounds.x) - left, Math.round(bounds.y), bounds.width, bounds.height);
        const pixels = picture.get_pixels();
        const channels = picture.get_n_channels();
        const reds = Array.from({ length: picture.width * picture.height }, (_, index) =>
            pixels[Math.floor(index / picture.width) * picture.rowstride + index % picture.width * channels]);
        const seen = [Math.min(...reds), Math.max(...reds)];
        check(active ? seen[0] <= 24 && seen[1] <= 120 : seen[0] <= 40 && seen[1] >= 230,
            `${shot}: ${title} icon spans red ${seen} while ${active ? 'on' : 'off'}`);
    };

    async function checkBarePanel() {
        await home();
        check(height() === 264, `panel without backlight is ${height()} tall`);
        await shoot('21b-home-actions-minimal', 'home', cardCrop());
        inBounds('minimal panel');
        check(!mappedByName('Brightness') && !mappedByClass('di-battery'), 'absent hardware is still shown');
        const actions = SystemActions.getDefault();
        check([
            ['Lock', actions.canLockScreen],
            ['Sleep', actions.canSuspend],
            ['Log out', actions.canLogout],
            ['Restart', actions.canRestart],
            ['Power off', actions.canPowerOff],
        ].every(([name, available]) => Boolean(mappedByName(name)) === available),
        'system action visibility disagreed with SystemActions');
        check(allByClass('di-text-button').length === 0, 'one input source shows the language chip');
        const wifi = tileOf('Wi-Fi');
        check(wifi.opacity < 255 && !wifi.reactive && !wifi.can_focus && wifi.accessible_name === 'Wi-Fi, Unavailable',
            `missing Wi-Fi tile is ${wifi.accessible_name}`);
        check(!mappedByName('Volume').reactive, 'volume without a sink is reactive');
        await leaveCard();
    }

    async function checkPanel(sound, screen, natives) {
        await home();
        check(height() === 296 && islandRoot().height === 298, `panel is ${height()} tall`);
        await shoot('21-home-actions', 'home', cardCrop());
        inBounds('panel');
        check(clipped().length === 0, `cut off labels: ${clipped()}`);
        const tiles = allByClass('di-tile');
        check(tiles.map(tile => tile.accessible_name.split(',')[0]).join() === TILE_TITLES.join(), 'tile order');
        const fill = tileOf('Wi-Fi').get_theme_node().get_background_color();
        const ink = tileOf('Wi-Fi').get_theme_node().get_foreground_color();
        check([fill.red, fill.green, fill.blue].join() === '81,162,218' && ink.red === 11,
            `active tile is ${fill.to_string()} with ${ink.to_string()}`);
        check(mappedByClass('di-battery').accessible_name === 'Battery 78%', 'battery chip');
        checkGlyphs('panel');
        checkInk('21-home-actions', 'Wi-Fi', true);
        checkInk('21-home-actions', 'Bluetooth', false);

        for (const [title, item, read] of [
            ['Wi-Fi', natives.wifi, () => natives.wifi.checked],
            ['Bluetooth', natives.bluetooth, () => natives.bluetooth.checked],
            ['Night Light', natives.night, () => natives.night.checked],
            ['Dark Style', nativeToggle('_darkMode'), () => nativeToggle('_darkMode').checked],
            ['Do Not Disturb', nativeToggle('_doNotDisturb'), () => nativeToggle('_doNotDisturb').checked],
        ]) {
            const before = read();
            await input.click(...centerOf(tileOf(title)));
            check(read() === !before && tileOf(title).checked === item.checked, `${title} did not toggle`);
        }
        await input.click(...centerOf(tileOf('Power Mode')));
        check(tileOf('Power Mode').accessible_name === 'Power Mode, Performance' && tileOf('Power Mode').checked,
            `power mode is ${tileOf('Power Mode').accessible_name}`);
        await shoot('21d-home-actions-toggled', 'home', cardCrop());
        for (const title of TILE_TITLES)
            checkInk('21d-home-actions-toggled', title, tileOf(title).checked);
        check(state().open === 'home' && !state().pinned && Main.modalCount === 0, 'a toggle took a grab');

        const chip = () => allByClass('di-text-button')[0];
        const label = chip().label;
        await input.click(...centerOf(chip()));
        check(chip().label !== label && box(chip()).width === 32, `language stayed on ${chip().label}`);
        await shoot('21c-home-actions-arabic', 'home', cardCrop());
        await input.click(...centerOf(chip()));
        check(chip().label === label && getInputSourceManager().currentSource.index === 0, 'language did not cycle back');

        for (const [name, level] of [['Volume', sound.level], ['Brightness', () => screen.scale.value]]) {
            const track = box(mappedByName(name));
            await input.click(track.x + track.width / 4, track.y + track.height / 2);
            check(Math.abs(level() - 0.25) < 0.02, `${name} click set ${level()}`);
            await input.move(track.x + track.width / 4, track.y + track.height / 2);
            await input.button(Clutter.BUTTON_PRIMARY, true);
            await input.move(track.x + track.width * 0.8, track.y + track.height / 2);
            check(Math.abs(level() - 0.8) < 0.02 && state().held, `${name} drag reached ${level()}`);
            await input.button(Clutter.BUTTON_PRIMARY, false);
            check(!state().held, `${name} kept holding the card`);
        }
        sound.sink.volume = Math.round(sound.sink.volume / 2);
        const fillOf = name => findAll(mappedByName(name), actor => hasClass(actor, 'di-scrub-fill'))[0].scale_x;
        check(Math.abs(fillOf('Volume') - 0.4) < 0.02, `volume fill ignored an outside change: ${fillOf('Volume')}`);
        for (const icon of ['audio-volume-high-symbolic', 'display-brightness-symbolic'])
            Main.osdWindowManager.showAll(Gio.ThemedIcon.new(icon), null, 0.5, 1);
        await Scripting.sleep(100);
        check(tag() === 'home' && !state().passing &&
            Main.osdWindowManager._osdWindows.every(window => !window.visible), 'a level OSD covered its own slider');
        const settings = Main.extensionManager.lookup('tuck-island@amir-azzam.github.io').stateObj.getSettings();
        settings.set_boolean('enable-osd', false);
        Main.osdWindowManager.showAll(Gio.ThemedIcon.new('audio-volume-high-symbolic'), null, 0.5, 1);
        await Scripting.sleep(150);
        check(Main.osdWindowManager._osdWindows[Main.layoutManager.primaryIndex].visible,
            'turning off island OSD suppressed the native slider feedback');
        settings.reset('enable-osd');
        await leaveCard();
    }

    async function checkFloors() {
        await hoverPage(input, 'home');
        await input.click(...centerOf(mappedByName('Action panel')));
        check(floor() === 1 && !state().pinned, 'the lower rail dot did not open the panel');
        const rail = findAll(mappedByClass('di-rail'), actor => hasClass(actor, 'di-dot-button'));
        check(rail.length === 2 && rail.every(dot => box(dot).width === 16 && box(dot).height === 12) && rail[1].checked,
            'rail targets are not 16 by 12');
        await input.click(...centerOf(mappedByName('Time and date')));
        check(floor() === 0 && height() === 212, 'the upper rail dot did not return to the time');
        await input.flick(0, 6, 40);
        check(floor() === 1, 'one long flick down did not stop on the panel');
        await input.flick(0, -6);
        check(floor() === 0, 'flick up did not return to the time');

        const housing = controller().getHost().getStageContainer();
        const samples = [];
        const handler = housing.connect('notify::height', () => samples.push(housing.height));
        touch({ tag: 'floor', floor: 1 });
        await Scripting.sleep(90);
        await capture('21e-floor-turn', { width: 440, height: 314 });
        const turned = samples.length;
        touch({ tag: 'floor', floor: 0 });
        await settle(500);
        housing.disconnect(handler);
        const jumps = samples.slice(1).map((value, index) => Math.abs(value - samples[index]));
        check(turned > 1 && samples.length > turned && Math.max(...jumps) < 40,
            `reversing the floor jumped by ${Math.max(...jumps)}px`);
        check(housing.height === 212 && !controller().running() && !mappedByClass('di-panel') && housing.y === 2,
            'the reversed floor did not settle on the time');
        note(`floor reversal: ${samples.length} frames, largest step ${Math.max(...jumps)}px`);

        await input.scroll(DOWN);
        await settle();
        await input.flick(6);
        check(tag() === 'media' && height() === 212 && floor() === 0, `leaving the panel opened ${tag()} at ${height()}`);
        await input.flick(-6);
        check(tag() === 'home' && floor() === 0, 'returning home did not start on the time');
        await input.click(960, 8);
        await input.key(Clutter.KEY_Down);
        check(floor() === 1 && state().pinned, 'Down did not open the panel');
        await input.key(Clutter.KEY_Tab);
        const focus = global.stage.get_key_focus();
        check(focus !== islandRoot() && mappedByClass('di-panel').contains(focus), 'Tab missed the panel controls');
        await input.key(Clutter.KEY_Escape);
        await input.move(...away);

        const desktop = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
        desktop.set_boolean('enable-animations', false);
        await settle(300);
        await hoverPage(input, 'home');
        touch({ tag: 'floor', floor: 1 });
        check(!controller().running() && housing.height === 296, 'reduced motion animated the floor');
        desktop.set_boolean('enable-animations', true);
        await settle(300);
        await leaveCard();
    }

    async function checkShrink() {
        const lower = async () => {
            await home();
            await input.move(1010, 270);
            await input.scroll(UP);
            check(islandRoot().height === 214 && height() === 212, `shrunk hit region is ${islandRoot().height}`);
            const under = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, 1010, 270);
            check(!islandRoot().contains(under), 'the vacated band still catches clicks');
        };
        await lower();
        await Scripting.sleep(250);
        check(tag() === 'home', 'the shrink closed the card under a resting pointer');
        await input.move(1010, 180);
        await settle(1000);
        check(tag() === 'home' && state().hovered, 're-entry did not keep the card open');
        await input.move(...away);
        await settle(600);
        await lower();
        await settle(700);
        check(tag() === 'idle', 'the shrink grace never ended');
        await input.move(...away);
        await lower();
        await input.move(1500, 270);
        await Scripting.sleep(400);
        check(tag() === 'idle', 'leaving the vacated band kept the long grace');
        await input.move(...away);
    }

    async function checkSystem(calls) {
        await home();
        const spots = Object.fromEntries(SYSTEM_BUTTONS.map(name => [name, centerOf(mappedByName(name))]));
        for (const name of SYSTEM_BUTTONS) {
            await hoverPage(input, 'home');
            await input.move(...spots[name]);
            touch({ tag: 'floor', floor: 1 });
            await Scripting.sleep(50);
            for (let presses = 0; presses < 2; presses++) {
                await input.button(Clutter.BUTTON_PRIMARY, true);
                await input.button(Clutter.BUTTON_PRIMARY, false);
            }
            check(floor() === 1, `${name} was pressed on floor ${floor()}`);
            await leaveCard();
        }
        check(calls.length === 0, `sliding panel fired ${JSON.stringify(calls)}`);
        for (const [name, call] of [
            ['Lock', 'lock'],
            ['Sleep', 'suspend'],
            ['Log out', 'logout'],
            ['Restart', 'restart'],
            ['Power off', 'powerOff'],
        ]) {
            await home();
            await press(name);
            check(calls.at(-1)?.call === call && calls.at(-1).modal === 0 && !state().open, `${name} did not run`);
            checkAsleep(name);
            await input.move(...away);
        }
        await home();
        await press('Take screenshot');
        await settle(900);
        check(Main.screenshotUI.visible && !state().open, 'the screenshot tool did not open');
        checkAsleep('screenshot');
        Main.screenshotUI.close(true);
        await settle();
        await input.move(...away);

        const before = calls.length;
        for (const gesture of ['powerOff', 'restart', 'logout', 'suspend', 'lock', 'screenshot', 'openSettings', 'hold', 'environment'])
            check((await send(gesture)) === false, `D-Bus accepted ${gesture}`);
        check(calls.length === before, 'D-Bus reached a system action');
        await runCli('open', 'home');
        await runCli('floor', 'actions');
        check(floor() === 1 && state().pinned, 'CLI floor');
        await runCli('go', 'calendar');
        check(tag() === 'calendar' && state().pinned, 'CLI go dropped the pin');
        await runCli('reset');
        await settle();
    }

    const send = tagName => new Promise((resolve, reject) => Gio.DBus.session.call('org.tuckisland.Control',
        '/org/tuckisland/Control', 'org.tuckisland.Control', 'SendGesture',
        new GLib.Variant('(s)', [JSON.stringify({ tag: tagName })]), null, Gio.DBusCallFlags.NONE, -1, null,
        (connection, result) => {
            try {
                resolve(connection.call_finish(result).deepUnpack()[0]);
            } catch (error) {
                reject(error);
            }
        }));

    async function checkMixer(sound) {
        const skips = [];
        sense({ tag: 'media', media: mediaFixture(artPath) });
        await hoverPage(input, 'media');
        const position = () => state().media.positionUs / 1e6;
        const from = position();
        await press('Forward 10 seconds');
        skips.push(position());
        await press('Forward 10 seconds');
        skips.push(position());
        check(skips[0] - from >= 10 && skips[1] - from >= 20 && skips[1] - from < 24, `+10 twice moved ${skips.map(at => at - from)}`);
        await press('Back 10 seconds');
        check(position() < skips[1], `-10 landed on ${position()}`);
        sound.sink.set({ volume: Math.round(0.5 * sound.sink.volume / sound.level()), 'is-muted': false });
        await press('Volume up');
        check(Math.abs(sound.level() - 0.55) < 0.001, `volume up reached ${sound.level()}`);
        await press('Volume down');
        await press('Volume down');
        check(Math.abs(sound.level() - 0.45) < 0.001, `volume down reached ${sound.level()}`);
        await shoot('22-media-mixer', 'media', cardCrop());
        checkGlyphs('media');
        inBounds('media');
        await press('Mute');
        check(sound.sink.is_muted && mappedByName('Unmute'), 'Mute failed');
        sense({ tag: 'media', media: mediaFixture(artPath, { canSeek: false }) });
        await shoot('22b-media-muted-live', 'media', cardCrop());
        check(!mappedByName('Back 10 seconds') && !mappedByName('Forward 10 seconds') && !mappedByName('Seek'),
            'a stream that cannot seek shows skip buttons');
        await press('Unmute');
        check(!sound.sink.is_muted && Math.abs(sound.level() - 0.45) < 0.001, 'Unmute changed the level');
        await leaveCard();
        await reset();
    }

    async function checkExits() {
        const counts = {};
        const count = async (page, target = 0) => {
            await hoverPage(input, page);
            if (target)
                await input.scroll(DOWN);
            counts[target ? 'actions' : page] = live();
        };
        for (const page of PAGES) {
            await count(page);
            await leaveCard();
        }
        await count('home', 1);
        await leaveCard();
        check(counts.home === 1 && counts.media === 1 && counts.notifications === 1 && counts.actions === 5 &&
            counts.apps + counts.calendar + counts.utility + counts.settings === 0,
        `live subscriptions per page: ${JSON.stringify(counts)}`);
        note(`live subscriptions per page: ${JSON.stringify(counts)}`);

        const hide = value => {
            Object.defineProperty(Main.layoutManager.primaryMonitor, 'inFullscreen', { value, configurable: true });
            Main.layoutManager.emit('monitors-changed');
        };
        await count('home', 1);
        hide(true);
        await settle();
        checkAsleep('fullscreen');
        hide(false);
        await settle();
        await input.move(...away);
        await count('home', 1);
        Main.overview.show();
        await settle();
        checkAsleep('overview');
        Main.overview.hide();
        await settle();
        await input.move(...away);

        touch({ tag: 'open', kind: 'home' });
        touch({ tag: 'floor', floor: 1 });
        const { subscriptions } = controller();
        check(subscriptions() === 5, `pinned panel holds ${subscriptions()}`);
        await toggleExtension(false);
        check(subscriptions() === 0, `disable left ${subscriptions()} subscriptions`);
        await toggleExtension(true);
        checkAsleep('enable');
    }

    async function actions() {
        await checkBarePanel();
        const sources = new Gio.Settings({ schema_id: 'org.gnome.desktop.input-sources' });
        sources.set_value('sources', new GLib.Variant('a(ss)', [['xkb', 'us'], ['xkb', 'ara']]));
        const natives = stubToggles();
        stubSession();
        await checkPanel(stubSink(0.6), stubBrightness(0.7), natives);
    }

    async function floors() {
        stubBrightness(0.7);
        stubSink(0.6);
        await checkFloors();
        await checkShrink();
    }

    async function system() {
        const sound = stubSink(0.5);
        stubBrightness(0.7);
        await checkSystem(stubSession());
        await checkMixer(sound);
    }

    async function exits() {
        stubSink(0.5);
        stubBrightness(0.7);
        await checkExits();
    }

    async function checkCalendar() {
        await hoverPage(input, 'calendar');
        await shoot('23-calendar', 'calendar', cardCrop());
        checkGlyphs('calendar');
        const today = new Date();
        const heading = () => mappedByClass('di-month').text;
        const days = allByClass('di-day');
        const current = heading();
        const marked = days.filter(day => hasClass(day, 'di-today'));
        check(days.length === 42 && marked.length === 1 && marked[0].text === String(today.getDate()),
            `calendar marks ${marked.map(day => day.text)}`);
        const week = box(mappedByClass('di-week'));
        check(week.width === 322 && box(days[0]).height === 20 && !mappedByName('Show current month'), 'calendar geometry');
        const [first, second] = days.map(day => centerOf(day)[0]);
        check(second - first === 46, `day columns are ${second - first}px apart`);
        await press('Next month');
        await press('Next month');
        await shoot('23b-calendar-other-month', 'calendar', cardCrop());
        check(heading() !== current && !allByClass('di-today').length && mappedByName('Show current month'), 'next month');
        inBounds('calendar');
        await press('Show current month');
        check(heading() === current && allByClass('di-today').length === 1, 'Today did not return');
        await press('Previous month');
        await leaveCard();
        await hoverPage(input, 'calendar');
        check(heading() === current, 'the calendar kept another month after closing');
        await leaveCard();
    }

    async function checkNotifications() {
        await hoverPage(input, 'notifications');
        await shoot('24-notifications-empty', 'notifications', cardCrop());
        await leaveCard();
        await hoverPage(input, 'media');
        const { notifications, activated } = postNotifications(NOTES);
        postNotifications([{ title: 'Fleeting', body: 'Not kept', isTransient: true }]);
        const unread = () => notifications.filter(notification => !notification.acknowledged).length;
        const waiting = unread();
        touch({ tag: 'swipe', step: 1 });
        await Scripting.sleep(250);
        touch({ tag: 'swipe', step: 1 });
        await settle(900);
        check(tag() === 'utility' && waiting > 0 && unread() === waiting,
            `swiping through acknowledged ${waiting - unread()} of ${waiting}`);
        await input.scroll(LEFT);
        await settle(900);
        check(tag() === 'notifications' && unread() === 0, `${unread()} notifications stayed unread`);
        await shoot('24b-notifications', 'notifications', cardCrop());
        checkCardsFit();
        const titles = () => allByClass('di-note-title').map(label => label.text);
        check(titles().join() === NOTES.map(({ title }) => title).reverse().join(), `order: ${titles()}`);
        const bodies = allByClass('di-note').map(card => card.accessible_name).join();
        check(!/[<>]|&amp;|\n/u.test(bodies), `bodies kept markup: ${bodies}`);
        const reported = await runCli('state');
        check(!NOTES.some(({ title }) => reported.includes(title)), 'a notification reached the reported state');

        const list = mappedByClass('di-notes-list');
        const offset = () => list.vadjustment.value;
        await input.move(960, 120);
        await input.scroll(DOWN);
        const wheel = offset();
        check(wheel > 0 && tag() === 'notifications', 'the wheel did not scroll the list');
        await input.flick(0, 3);
        check(offset() > wheel, 'the touchpad did not scroll the list');
        await shoot('24c-notifications-scrolled', 'notifications', cardCrop());
        await input.flick(6, 1);
        check(tag() === 'utility', `a horizontal swipe over the list opened ${tag()}`);
        await input.flick(-6);
        check(tag() === 'notifications' && offset() === 0, 'the list did not return to its newest entry');
        const card = allByClass('di-note')[0];
        await press(`Dismiss ${NOTES[4].title}`);
        check(card.mapped && titles().length === 4 && !activated.length && tag() === 'notifications', 'Dismiss failed');
        await input.click(...centerOf(allByClass('di-note-title')[0]));
        check(activated.length === 1 && activated[0][0] === NOTES[3].title && activated[0][1] === 0 && !state().open,
            `opening a notification: ${JSON.stringify(activated)}`);
        checkAsleep('opened notification');
        await input.move(...away);
        await settle(1200);
        check(Main.messageTray.queueCount === 0 && !Main.messageTray._banner, 'read notifications came back as banners');

        await hoverPage(input, 'notifications');
        await settle(700);
        const late = postNotifications([{ title: 'Late arrival', body: 'Sent while the page is open' }]);
        await settle(300);
        check(titles()[0] === 'Late arrival' && late.notifications[0].acknowledged, 'an arriving notification was not listed');
        await press('Clear all');
        check(!titles().length && mappedByClass('di-notes') && Main.messageTray.getSources()
            .flatMap(source => source.notifications).every(notification => notification.isTransient), 'Clear all failed');
        await leaveCard();
        check(Main.messageTray.queueCount === 0 && !Main.messageTray._banner, 'a banner appeared on close');
    }

    const checkCardsFit = () => {
        const list = box(mappedByClass('di-notes-list'));
        const cards = allByClass('di-note').map(box);
        check(list.height === 144 && cards.every(card => card.height === 68) &&
            cards[1].y + cards[1].height === list.y + list.height, 'two whole cards do not fill the list');
    };

    async function checkTodoScroll() {
        const settings = Main.extensionManager.lookup('tuck-island@amir-azzam.github.io').stateObj.getSettings();
        settings.set_string('utility-widget', 'todo');
        settings.set_string('todo-items', JSON.stringify(Array.from({ length: 12 }, (_, index) =>
            ({ id: `task-${index}`, text: `Check buoy ${index + 1}`, done: false }))));
        await hoverPage(input, 'utility');
        await input.move(960, 60);
        const list = findAll(islandRoot(), actor => actor instanceof St.ScrollView && actor.mapped)[0];
        list.vadjustment.value = 0;
        await input.scroll(DOWN);
        check(list.vadjustment.value > 0 && tag() === 'utility', 'the wheel did not scroll the tasks');
        await shoot('17d-todo-scrolled', 'utility', cardCrop());
        await input.flick(-6, 1);
        check(tag() === 'notifications', `a horizontal swipe over the tasks opened ${tag()}`);
        await input.scroll(RIGHT);
        check(tag() === 'utility', 'the wheel tilt did not turn the page');
        settings.reset('todo-items');
        settings.reset('utility-widget');
        await leaveCard();
    }

    async function feed() {
        stubSink(0.6);
        await checkCalendar();
        await checkNotifications();
        await checkTodoScroll();
    }

    return { actions, floors, system, exits, feed };
}
