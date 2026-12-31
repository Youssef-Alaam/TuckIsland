import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

import { postNotifications } from './probe-fixtures.js';

const STAGE_CROP = { width: 320, height: 76 };
const MOMENTS = {
    sleep: 4200, listen: 3060, read: 6300, dance: 720, smile: 2250, wink: 1320, knock: 980, sneak: 4100,
    popper: 2420, sparkler: 2500, firework: 4720,
};
const UNDER_PILL = 44;

export function createTuckSuite(kit) {
    const {
        artPath, away, input, check, note, controller, state, tag, box, settle, capture, sense, touch, mediaFixture,
        findAll, islandRoot, mappedByClass, toggleExtension, runCli, assertActive, reset,
    } = kit;
    const settings = () => Main.extensionManager.lookup('tuck-island@amir-azzam.github.io').stateObj.getSettings();
    const area = () => findAll(islandRoot(), actor => actor.name === 'tuckStage')[0];
    const moving = () => controller().tuckMoving();
    const countPaints = async ms => {
        const stage = area();
        let paints = 0;
        const handler = stage.connect('repaint', () => paints++);
        await Scripting.sleep(ms);
        stage.disconnect(handler);
        return paints;
    };
    const checkLively = async name => {
        const paints = await countPaints(1000);
        check(moving() && area().mapped && paints >= 8 && paints <= 34, `${name}: ${paints} paints, moving ${moving()}`);
        return paints;
    };
    const checkStopped = async (name, visible) => {
        check(!moving(), `${name}: the repaint timer is still running`);
        check(area().visible === visible, `${name}: visible is ${area().visible}`);
        await Scripting.sleep(100);
        const paints = await countPaints(500);
        check(paints === 0 && !moving(), `${name}: ${paints} paints while stopped`);
    };

    async function captureAll() {
        for (const [name, moment] of Object.entries(MOMENTS)) {
            check((await runCli('tuck', name)).includes('true'), `${name}: the CLI was refused`);
            await Scripting.sleep(moment);
            assertActive(name, 'idle');
            await capture(`26-tuck-${name}`, STAGE_CROP);
            if (name === 'sneak')
                checkHanging();
        }
        check(!controller().setTuck('juggle') && !controller().setTuck('constructor') && controller().setTuck('auto'),
            'an unknown animation was accepted');
    }

    function checkHanging() {
        const root = box(islandRoot());
        const housing = box(controller().getHost().getStageContainer());
        const stage = box(area());
        check(root.height === 30 && housing.width === 128 && housing.height === 28, 'sneaking resized the island');
        check(stage.y === housing.y && stage.x === housing.x && stage.height === 70, 'the stage is not on the pill');
        const picked = global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, stage.x + 101, stage.y + UNDER_PILL);
        check(!area().reactive && !islandRoot().contains(picked), 'the hanging gnome takes clicks');
    }

    async function checkHalts() {
        const interfaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
        const hide = value => {
            Object.defineProperty(Main.layoutManager.primaryMonitor, 'inFullscreen', { value, configurable: true });
            Main.layoutManager.emit('monitors-changed');
        };
        const lock = value => {
            Main.sessionMode.isLocked = value;
            Main.sessionMode.emit('updated');
        };
        const quickSettings = Main.panel.statusArea.quickSettings.menu;
        const halts = [
            ['setting', false, () => settings().set_boolean('enable-tuck', false), () => settings().reset('enable-tuck')],
            ['card', false, () => touch({ tag: 'open', kind: 'home' }), () => touch({ tag: 'close' })],
            ['peek', false, () => input.move(960, 10), () => input.move(...away)],
            ['timer', false, () => touch({ tag: 'timer', action: 'start', minutes: 5 }),
                () => touch({ tag: 'timer', action: 'stop' })],
            ['level', false, () => sense({ tag: 'level', level: { icon: 'volume-high', label: 'Volume', value: 0.5, maxLevel: 1 } }),
                () => touch({ tag: 'dismiss' })],
            ['drag', false, () => touch({ tag: 'drag', item: { id: 'org.gnome.Nautilus.desktop', action: 'add' } }),
                () => touch({ tag: 'drag', item: null, inside: false })],
            ['fullscreen', false, () => hide(true), () => hide(false)],
            ['overview', true, () => Main.overview.show(), () => Main.overview.hide()],
            ['menu', true, () => quickSettings.open(false), () => quickSettings.close(false)],
            ['lock', true, () => lock(true), () => lock(false)],
        ];
        for (const [name, visible, halt, resume] of halts) {
            await halt();
            await Scripting.sleep(name === 'overview' ? 400 : 40);
            await checkStopped(name, visible);
            await resume();
            await settle(1000);
            await checkLively(`after ${name}`);
        }
        const { source } = postNotifications([{ title: 'Design review' }]);
        await Scripting.sleep(40);
        check(tag() === 'notice', 'no notice');
        await checkStopped('notice', false);
        source.destroy();
        await reset();
        await checkLively('after notice');

        interfaceSettings.set_boolean('enable-animations', false);
        await Scripting.sleep(200);
        await checkStopped('reduced motion', true);
        const paints = countPaints(400);
        controller().setTuck('read');
        check(await paints === 1 && !moving(), `reduced motion: a new pose took ${await paints} paints`);
        await capture('26b-tuck-reduced-motion', STAGE_CROP);
        controller().setTuck('auto');
        interfaceSettings.set_boolean('enable-animations', true);
        await settle();
        await checkLively('after reduced motion');
    }

    async function checkMedia() {
        const gap = () => {
            const art = box(mappedByClass('di-art-compact'));
            const bars = box(mappedByClass('di-bars') ?? mappedByClass('di-icon'));
            return bars.x - art.x - art.width;
        };
        const play = async (overrides, moment) => {
            sense({ tag: 'media', media: mediaFixture(artPath, overrides) });
            await settle(moment);
            assertActive('media', 'compact-media');
            await checkLively(JSON.stringify(overrides));
        };
        await play({}, 3000);
        check(gap() === 8, `the wave is ${gap()}px from the album art`);
        await capture('26c-tuck-music', STAGE_CROP);
        await play({ id: 'film', desktopId: 'org.gnome.Totem.desktop' }, 6000);
        await capture('26d-tuck-video', STAGE_CROP);
        await play({ playing: false }, 3500);
        check(gap() === 8, `the pause icon is ${gap()}px from the album art`);
        await capture('26e-tuck-paused', STAGE_CROP);
        sense({ tag: 'media', media: mediaFixture(artPath) });
        settings().set_boolean('enable-tuck', false);
        await settle();
        check(gap() > 60, `without Tuck the wave is ${gap()}px from the album art`);
        settings().reset('enable-tuck');
        await settle();
        touch({ tag: 'timer', action: 'start', minutes: 5 });
        await settle();
        check(tag() === 'split' && !area().visible && !moving() && state().media.playing, 'Tuck stayed on the split pill');
        await reset();
    }

    async function tuck() {
        await input.move(...away);
        const paints = await checkLively('idle');
        note(`tuck paints ${paints} times a second`);
        await captureAll();
        await checkHalts();
        await checkMedia();
        const stage = area();
        let destroyed = 0;
        stage.connect('destroy', () => destroyed++);
        const { tuckMoving } = controller();
        await toggleExtension(false);
        check(destroyed === 1 && !tuckMoving(), `disable: destroyed ${destroyed}, moving ${tuckMoving()}`);
        await toggleExtension(true);
        await checkLively('after enable');
    }
    return { tuck };
}
