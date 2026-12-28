import { TIMINGS } from './tokens.js';

const THRESHOLD = 2;

export function createSwipe() {
    let travel = 0;
    let firedAt = -Infinity;
    let movedAt = -Infinity;
    let gliding = false;

    const cooling = at => at - firedAt < TIMINGS.swipeCooldownMs;
    const fire = (step, at) => {
        travel = 0;
        firedAt = at;
        return step;
    };

    const tick = (step, at) => cooling(at) ? 0 : fire(step, at);

    const glide = (dx, dy, at, ended = false) => {
        if (at - movedAt >= TIMINGS.swipeCooldownMs) {
            travel = 0;
            gliding = false;
        }
        if (ended) {
            travel = 0;
            gliding = false;
            return 0;
        }
        if (!gliding && travel === 0 && Math.abs(dy) >= Math.abs(dx))
            return null;
        movedAt = at;
        if (gliding || cooling(at))
            return 0;
        travel += dx;
        if (Math.abs(travel) < THRESHOLD)
            return 0;
        gliding = true;
        return fire(Math.sign(travel), at);
    };

    return { tick, glide };
}
