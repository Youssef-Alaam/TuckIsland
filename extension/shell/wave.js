import Clutter from 'gi://Clutter';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import { WAVE } from '../core/tokens.js';
import { Scope } from './scope.js';

function quantize(level) {
    const stepped = WAVE.low + Math.round((level - WAVE.low) / WAVE.step) * WAVE.step;
    return Math.max(WAVE.low, Math.min(WAVE.high, stepped));
}

export function createWave(audio) {
    const actor = new St.BoxLayout({ style_class: 'di-bars', y_align: Clutter.ActorAlign.CENTER });
    const settings = St.Settings.get();
    const scope = new Scope();
    const shown = [...WAVE.rest];
    const bars = shown.map(scale => {
        const bar = new St.Widget({ style_class: 'di-bar', scale_y: scale });
        bar.set_pivot_point(0.5, 0.5);
        actor.add_child(bar);
        return bar;
    });
    let playing = false;
    let release = null;

    const paint = levels => levels.forEach((level, index) => {
        if (level === shown[index])
            return;
        shown[index] = level;
        bars[index].scale_y = level;
    });
    const sync = () => {
        const listening = playing && actor.mapped && settings.enable_animations && !Main.sessionMode.isLocked;
        if (listening === (release !== null))
            return;
        if (listening) {
            release = audio.subscribe(() => paint(audio.read().map(quantize)));
        } else {
            release();
            release = null;
            paint(WAVE.rest);
        }
    };
    actor.connect('notify::mapped', sync);
    scope.connect(settings, 'notify::enable-animations', sync);
    scope.connect(Main.sessionMode, 'updated', sync);
    scope.defer(() => {
        release?.();
        release = null;
        playing = false;
    });
    actor.connect('destroy', () => scope.dispose());

    const update = isPlaying => {
        playing = isPlaying;
        actor.visible = playing;
        sync();
    };
    return { actor, update };
}
