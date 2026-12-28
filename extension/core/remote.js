const SIGNALS = new Set(['media', 'countdown', 'level', 'status', 'notice', 'retract']);
const GESTURES = new Set([
    'press', 'open', 'go', 'swipe', 'floor', 'toggle', 'close', 'dismiss',
    'enter', 'leave', 'media', 'seek', 'skip', 'timer', 'wind',
]);

export const acceptsSignal = signal => SIGNALS.has(signal?.tag);
export const acceptsGesture = gesture => GESTURES.has(gesture?.tag);
