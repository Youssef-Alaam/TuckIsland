import { countdownRemaining } from './island.mjs';

const SIGNALS = new Set(['media', 'countdown', 'level', 'status', 'notice', 'retract']);
const GESTURES = new Set([
    'press', 'open', 'go', 'swipe', 'floor', 'toggle', 'close', 'dismiss',
    'enter', 'leave', 'media', 'seek', 'skip', 'timer', 'wind',
]);

export const acceptsSignal = signal => SIGNALS.has(signal?.tag);
export const acceptsGesture = gesture => GESTURES.has(gesture?.tag);

export function publicState(state, face, at) {
    const { open, floor, pinned, hovered, fullscreen, overview, menuOpen, media, countdown, utility } = state;
    return {
        face: face.tag, open, floor, pinned, hovered, fullscreen, overview, menuOpen,
        media: media ? { playing: media.playing } : null,
        countdown: countdown ? {
            tag: countdown.tag === 'running' ? 'running' : 'paused',
            remainingMs: countdownRemaining(countdown, at),
        } : null,
        pinnedCount: state.pinnedApps.length,
        todoCount: state.todos.length,
        clipCount: state.clips.length,
        utility,
        queueLength: state.queue.length,
        action: face.kind === 'web' ? face.action : undefined,
    };
}
