import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import St from 'gi://St';

import { WAVE } from '../core/tokens.js';
import { Scope } from './scope.js';

const TRANSITION = 'wave';

function oscillate(phaseMs) {
    const interval = new Clutter.Interval({ value_type: GObject.TYPE_DOUBLE });
    interval.set_initial(WAVE.low);
    interval.set_final(WAVE.high);
    const transition = new Clutter.PropertyTransition({
        property_name: 'scale-y',
        interval,
        duration: WAVE.halfPeriodMs,
        progress_mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
        auto_reverse: true,
        repeat_count: -1,
    });
    transition.advance(phaseMs);
    return transition;
}

export function createWave() {
    const actor = new St.BoxLayout({ style_class: 'di-bars', y_align: Clutter.ActorAlign.CENTER });
    const settings = St.Settings.get();
    const scope = new Scope();
    const bars = WAVE.rest.map(scale => {
        const bar = new St.Widget({ style_class: 'di-bar', scale_y: scale });
        bar.set_pivot_point(0.5, 0.5);
        actor.add_child(bar);
        return bar;
    });
    let playing = false;
    let moving = false;

    const sync = () => {
        const next = playing && actor.mapped && settings.enable_animations;
        if (next === moving)
            return;
        moving = next;
        bars.forEach((bar, index) => {
            if (moving) {
                bar.add_transition(TRANSITION, oscillate(index * WAVE.phaseMs));
            } else {
                bar.remove_transition(TRANSITION);
                bar.scale_y = WAVE.rest[index];
            }
        });
    };
    actor.connect('notify::mapped', sync);
    scope.connect(settings, 'notify::enable-animations', sync);
    actor.connect('destroy', () => scope.dispose());

    const update = isPlaying => {
        playing = isPlaying;
        actor.visible = playing;
        sync();
    };
    return { actor, update };
}
