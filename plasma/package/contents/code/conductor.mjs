import { createInitialState, step } from './island.mjs';
import { TIMINGS } from './tokens.mjs';

export function createConductor({
    desk,
    surface,
    clock,
    initialState,
    reportError = error => console.error(error),
}) {
    const mailbox = [];
    let state = initialState ?? createInitialState();
    let face = { tag: 'idle' };
    let cancelWake = null;
    let latestAt = -Infinity;
    let draining = false;
    let stopped = false;

    const attempt = action => {
        try {
            return action();
        } catch (error) {
            reportError(error);
            return null;
        }
    };

    const clearWake = () => {
        const cancel = cancelWake;
        cancelWake = null;
        if (cancel)
            attempt(cancel);
    };

    const scheduleWake = at => {
        clearWake();
        if (at === null || stopped)
            return;
        cancelWake = attempt(() => clock.wakeAt(at, () => {
            cancelWake = null;
            dispatch({ type: 'wake', at: clock.now() });
        }));
    };

    const process = event => {
        const at = Math.max(latestAt, Number.isFinite(event.at) ? event.at : clock.now());
        const next = step(state, Object.assign({}, event, { at }));
        latestAt = at;
        state = next.state;
        face = next.face;
        attempt(() => surface.render(face, state));
        for (const command of next.commands) {
            if (stopped)
                return;
            attempt(() => adapter?.perform(command));
        }
        if (!stopped)
            scheduleWake(next.wakeAt);
    };

    const drain = () => {
        if (draining)
            return;
        draining = true;
        while (!stopped && mailbox.length > 0) {
            const event = mailbox.shift();
            attempt(() => process(event));
        }
        draining = false;
    };

    const enqueue = event => {
        if (mailbox.length >= TIMINGS.maxMailboxSize) {
            reportError(new Error(`Dropped ${event.type} event because the mailbox is full`));
            return;
        }
        mailbox.push(event);
    };

    const dispatch = event => {
        if (stopped)
            return;
        enqueue(event);
        drain();
    };

    const stop = () => {
        if (stopped)
            return state;
        stopped = true;
        mailbox.length = 0;
        clearWake();
        attempt(() => {
            state = step(state, { type: 'part', at: Math.max(latestAt, clock.now()) }).state;
        });
        face = { tag: 'idle' };
        attempt(() => adapter?.detach());
        attempt(() => surface.unmount());
        return state;
    };

    draining = true;
    const adapter = attempt(() => desk(signal =>
        dispatch({ type: 'sense', at: clock.now(), signal })));
    draining = false;
    dispatch({ type: 'wake', at: clock.now() });

    return {
        dispatch,
        getState: () => state,
        hasWake: () => cancelWake !== null,
        getFace: () => face,
        stop,
    };
}
