import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { createTuck, TUCK_ANIMS, TUCK_STAGE, tuckCue } from '../core/tuck.js';
import { paintTuck } from './tuckArt.js';

const FRAME_MS = 33;
const CALM_FRAME_MS = 66;
const US_PER_SECOND = 1_000_000;
const HOSTS = ['idle', 'compact-media'];
const ENTER_DELAY_MS = 120;
const ENTER_MS = 180;

export function createTuckView({ scope, settings, root }) {
    const preferences = St.Settings.get();
    const tuck = createTuck();
    const area = new St.DrawingArea({ name: 'tuckStage', reactive: false, visible: false });
    root.add_child(area);
    let alive = true;
    let scene = null;
    let override = null;
    let still = null;
    let timer = 0;
    let steppedAt = 0;

    const enabled = () => settings.get_boolean('enable-tuck');
    const shown = () => Boolean(scene) && enabled() && HOSTS.includes(scene.face.tag) && !scene.state.fullscreen;
    const awake = () => root.mapped && preferences.enable_animations && !Main.sessionMode.isLocked &&
        !scene.state.overview && !scene.state.menuOpen;

    const stop = () => {
        if (timer !== 0)
            GLib.source_remove(timer);
        timer = 0;
    };
    const arm = () => {
        timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, tuck.isCalm() ? CALM_FRAME_MS : FRAME_MS, () => {
            timer = 0;
            const now = GLib.get_monotonic_time();
            tuck.advance((now - steppedAt) / US_PER_SECOND);
            steppedAt = now;
            area.queue_repaint();
            arm();
            return GLib.SOURCE_REMOVE;
        });
    };
    const enter = () => {
        area.show();
        if (!preferences.enable_animations || !root.mapped)
            return;
        area.opacity = 0;
        area.ease({
            opacity: 255,
            delay: ENTER_DELAY_MS,
            duration: ENTER_MS,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    };
    const leave = () => {
        area.remove_all_transitions();
        area.opacity = 255;
        area.hide();
    };
    const pose = () => {
        if (still === tuck.cue)
            return;
        still = tuck.cue;
        tuck.snap();
        area.queue_repaint();
    };
    const sync = () => {
        if (!alive)
            return;
        if (!shown()) {
            stop();
            if (area.visible)
                leave();
            return;
        }
        if (!area.visible)
            enter();
        tuck.follow(override ?? tuckCue(scene.face), { held: override === null });
        if (preferences.enable_animations) {
            still = null;
        } else {
            area.remove_all_transitions();
            area.opacity = 255;
            pose();
        }
        if (!awake()) {
            stop();
        } else if (timer === 0) {
            steppedAt = GLib.get_monotonic_time();
            arm();
        }
    };

    area.connect('repaint', () => {
        const cr = area.get_context();
        try {
            cr.scale(scene.scale, scene.scale);
            paintTuck(cr, tuck, scene.layout.width / scene.scale);
        } finally {
            cr.$dispose();
        }
    });
    scope.connect(root, 'notify::mapped', sync);
    scope.connect(preferences, 'notify::enable-animations', sync);
    scope.connect(Main.sessionMode, 'updated', sync);

    const dispose = () => {
        if (!alive)
            return;
        alive = false;
        stop();
    };
    scope.own(area);
    scope.defer(dispose);

    return {
        update(next) {
            scene = next;
            area.set_size(next.layout.width, (TUCK_STAGE.height + TUCK_STAGE.drop) * next.scale);
            sync();
        },
        place: (x, y) => area.set_position(x, y),
        besideMedia: face => enabled() && (face.base ?? face.tag) === 'compact-media' && !face.countdown,
        setOverride(animation) {
            const wanted = animation === 'auto' ? null : animation ?? null;
            if (wanted !== null && !TUCK_ANIMS.includes(wanted))
                return false;
            override = wanted;
            still = null;
            tuck.follow(wanted, { restart: true });
            sync();
            return true;
        },
        isMoving: () => timer !== 0,
        dispose,
    };
}
