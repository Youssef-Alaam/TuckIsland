import Clutter from 'gi://Clutter';

import { createSwipe } from '../core/swipe.js';

const { LEFT, RIGHT, UP, DOWN, SMOOTH } = Clutter.ScrollDirection;

export function createScroll({ turn, wind }) {
    const swipe = createSwipe();
    let wound = 0;
    const turnBy = step => {
        if (step) {
            wound = 0;
            turn(step);
        }
    };
    const glide = event => {
        const [dx, dy] = event.get_scroll_delta();
        const ended = dx === 0 && dy === 0 ||
            event.get_scroll_finish_flags() !== Clutter.ScrollFinishFlags.NONE;
        const step = swipe.glide(dx, dy, event.get_time(), ended);
        if (step !== null) {
            turnBy(step);
            return;
        }
        wound -= dy;
        const minutes = Math.trunc(wound);
        wound -= minutes;
        if (minutes)
            wind(minutes);
    };
    return event => {
        const direction = event.get_scroll_direction();
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return Clutter.EVENT_STOP;
        if (direction === SMOOTH)
            glide(event);
        else if (direction === LEFT || direction === RIGHT)
            turnBy(swipe.tick(direction === RIGHT ? 1 : -1, event.get_time()));
        else if (direction === UP || direction === DOWN)
            wind(direction === UP ? 1 : -1);
        return Clutter.EVENT_STOP;
    };
}
