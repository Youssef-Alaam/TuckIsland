import { TIMINGS } from './tokens.mjs';

const LOCK_TRAVEL = 0.3;
const PAGE_TRAVEL = 2;
const HORIZONTAL_BIAS = 1.2;
const STILL = Object.freeze({ axis: null, step: 0, delta: 0 });

export function verticalOwner(face) {
    if (face.tag === 'notifications' || face.tag === 'utility' && face.widget === 'todo')
        return 'list';
    if (face.tag === 'home')
        return 'floor';
    return face.tag === 'utility' && face.widget === 'timer' ? 'timer' : null;
}

export function createScrollAxis() {
    const firedAt = { x: -Infinity, y: -Infinity };
    let axis = null;
    let travel = { x: 0, y: 0 };
    let spent = false;
    let movedAt = -Infinity;

    const release = () => {
        axis = null;
        travel = { x: 0, y: 0 };
        spent = false;
    };

    const tick = (along, step, at) => {
        if (at - firedAt[along] < TIMINGS.swipeCooldownMs)
            return 0;
        firedAt[along] = at;
        return step;
    };

    const glide = (dx, dy, at) => {
        if (dx === 0 && dy === 0) {
            release();
            return STILL;
        }
        if (at - movedAt >= TIMINGS.swipeCooldownMs)
            release();
        movedAt = at;
        travel = { x: travel.x + dx, y: travel.y + dy };
        let delta = axis === 'x' ? dx : dy;
        if (axis === null) {
            const [across, along] = [Math.abs(travel.x), Math.abs(travel.y)];
            if (Math.max(across, along) < LOCK_TRAVEL)
                return STILL;
            axis = across > HORIZONTAL_BIAS * along ? 'x' : 'y';
            delta = travel[axis];
        }
        let step = 0;
        if (!spent && Math.abs(travel[axis]) >= PAGE_TRAVEL) {
            step = tick(axis, Math.sign(travel[axis]), at);
            spent = step !== 0;
        }
        return { axis, step, delta };
    };

    return { tick, glide };
}
