import Clutter from 'gi://Clutter';
import St from 'gi://St';

import { sampleSpring } from '../core/spring.js';
import { PRESS_SCALE, SPRINGS } from '../core/tokens.js';

const dimensions = ['width', 'height', 'radius', 'floor'];

export function createMotion(actor, paint, scope) {
    const settings = St.Settings.get();
    let frame = null;
    let timeline = null;
    let target = null;
    let velocity = {};
    let origin = null;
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
    const springFor = (from, next, pressed, turning) => {
        if (pressed)
            return SPRINGS.press;
        if (turning)
            return SPRINGS.turn;
        return next.width * next.height >= from.width * from.height ? SPRINGS.expand : SPRINGS.collapse;
    };
    const land = floor => {
        if (!frame)
            return;
        frame = { ...frame, floor };
        target = { ...target, floor };
        velocity = { ...velocity, floor: 0 };
        if (origin)
            origin = { start: { ...origin.start, floor }, initial: { ...origin.initial, floor: 0 } };
    };
    const move = (layout, { pressed = false, turning = false, animate = true, floor } = {}) => {
        const next = {
            width: layout.width * (pressed ? PRESS_SCALE : 1),
            height: layout.height * (pressed ? PRESS_SCALE : 1),
            radius: layout.radius,
            floor: floor ?? target?.floor ?? 0,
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
        origin = { start: frame, initial: velocity };
        const spring = springFor(frame, next, pressed, turning);
        timeline = Clutter.Timeline.new_for_actor(actor, Math.max(1, Math.round(spring.duration * factor)));
        timeline.connect('new-frame', (_timeline, ms) => {
            const { start, initial } = origin;
            frame = {};
            velocity = {};
            for (const key of dimensions) {
                const sample = sampleSpring(start[key], target[key], initial[key] ?? 0, ms / factor, spring);
                frame[key] = sample.value;
                velocity[key] = sample.velocity;
            }
            paint(frame);
        });
        timeline.connect('completed', settle);
        timeline.start();
        paint(frame);
    };
    return { move, land, settle, running: () => Boolean(timeline) };
}
