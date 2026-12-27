import Clutter from 'gi://Clutter';
import Graphene from 'gi://Graphene';

import { MOTION } from '../core/tokens.js';

function controlPoint(x, y) {
    return new Graphene.Point({ x, y });
}

function applyCurve(actor, names) {
    const [x1, y1, x2, y2] = MOTION.curve;
    for (const name of names) {
        actor.get_transition(name)?.set_cubic_bezier_progress(
            controlPoint(x1, y1),
            controlPoint(x2, y2));
    }
}

export function easeProps(actor, props, durationMs, onComplete) {
    if (!actor)
        return;
    const names = Object.keys(props).map(name => name.replaceAll('_', '-'));
    actor.ease({
        ...props,
        duration: Math.max(0, durationMs ?? 0),
        mode: Clutter.AnimationMode.EASE_OUT_QUINT,
        onComplete,
    });
    applyCurve(actor, names);
}

export function easeValue(adjustment, value, durationMs) {
    if (!adjustment)
        return;
    adjustment.ease(value, {
        duration: Math.max(0, durationMs ?? 0),
        mode: Clutter.AnimationMode.EASE_OUT_QUINT,
    });
    adjustment.get_transition('value')?.set_cubic_bezier_progress(
        controlPoint(MOTION.curve[0], MOTION.curve[1]),
        controlPoint(MOTION.curve[2], MOTION.curve[3]));
}
