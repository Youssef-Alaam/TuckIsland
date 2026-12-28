import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { sampleSpring } from '../core/spring.js';
import { PRESS_SCALE, SPRINGS } from '../core/tokens.js';

const dimensions = ['width', 'height', 'radius'];

export function createMotion(actor, paint, scope) {
    const settings = St.Settings.get();
    let frame = null;
    let timeline = null;
    let target = null;
    let velocity = {};
    const stop = () => {
        timeline?.stop();
        timeline = null;
    };
    const settle = () => {
        stop();
        velocity = {};
        frame = target;
        if (frame)
            paint(frame);
    };
    scope.defer(stop);
    scope.connect(settings, 'notify::enable-animations', settle);
    const move = (layout, pressed, animate) => {
        const next = {
            width: layout.width * (pressed ? PRESS_SCALE : 1),
            height: layout.height * (pressed ? PRESS_SCALE : 1),
            radius: layout.radius,
        };
        const same = dimensions.every(key => next[key] === target?.[key]);
        if (frame && same) {
            paint(frame);
            return;
        }
        target = next;
        const factor = settings.slow_down_factor;
        if (!frame || !animate || !settings.enable_animations || factor <= 0) {
            settle();
            return;
        }
        stop();
        const start = frame;
        const initial = velocity;
        const spring = pressed ? SPRINGS.press :
            next.width * next.height >= start.width * start.height ? SPRINGS.expand : SPRINGS.collapse;
        timeline = Clutter.Timeline.new_for_actor(actor, Math.max(1, Math.round(spring.duration * factor)));
        timeline.connect('new-frame', (_timeline, ms) => {
            frame = {};
            velocity = {};
            for (const key of dimensions) {
                const sample = sampleSpring(start[key], next[key], initial[key] ?? 0, ms / factor, spring);
                frame[key] = sample.value;
                velocity[key] = sample.velocity;
            }
            paint(frame);
        });
        timeline.connect('completed', settle);
        timeline.start();
        paint(frame);
    };
    return { move, running: () => Boolean(timeline) };
}
