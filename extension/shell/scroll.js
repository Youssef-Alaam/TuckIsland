import Clutter from 'gi://Clutter';

import { createScrollAxis } from '../core/scrollAxis.js';

const { LEFT, RIGHT, UP, DOWN, SMOOTH } = Clutter.ScrollDirection;
const NOTCH = 2;

export function createScroll({ turn, owner, list, floor, wind }) {
    const axes = createScrollAxis();
    let wound = 0;

    const turnBy = step => {
        if (step) {
            wound = 0;
            turn(step);
        }
    };
    const windBy = delta => {
        wound -= delta;
        const minutes = Math.trunc(wound);
        wound -= minutes;
        if (minutes)
            wind(minutes);
    };
    const lift = (delta, step) => {
        const target = owner();
        if (target !== 'timer')
            wound = 0;
        if (target === 'list')
            list(delta);
        else if (target === 'floor' && step)
            floor(step);
        else if (target === 'timer')
            windBy(delta);
    };
    const glide = event => {
        const at = event.get_time();
        const { axis, step, delta } = axes.glide(...event.get_scroll_delta(), at);
        if (axis === 'x')
            turnBy(step);
        else if (axis === 'y')
            lift(delta, step);
        if (event.get_scroll_finish_flags() !== Clutter.ScrollFinishFlags.NONE)
            axes.glide(0, 0, at);
    };
    return event => {
        const direction = event.get_scroll_direction();
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return Clutter.EVENT_STOP;
        if (direction === SMOOTH) {
            glide(event);
        } else if (direction === LEFT || direction === RIGHT) {
            turnBy(axes.tick('x', direction === RIGHT ? 1 : -1, event.get_time()));
        } else if (direction === UP || direction === DOWN) {
            const sign = direction === DOWN ? 1 : -1;
            const target = owner();
            if (target === 'timer')
                wind(-sign);
            else
                lift(sign * NOTCH, target === 'floor' ? axes.tick('y', sign, event.get_time()) : 0);
        }
        return Clutter.EVENT_STOP;
    };
}
