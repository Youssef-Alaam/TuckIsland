export const MAX_PINNED_APPS = 4;
export const MAX_TODOS = 20;
export const MAX_CLIPS = 5;
export const PRESS_SCALE = 0.97;

export const PAGES = Object.freeze(['apps', 'clock', 'media', 'utility', 'settings']);
export const WIDGETS = Object.freeze(['timer', 'todo', 'clipboard']);

const CARD = Object.freeze([360, 184, 24]);

export const FACES = Object.freeze({
    idle: [128, 28, 14],
    'compact-media': [160, 28, 14],
    'compact-timer': [144, 28, 14],
    split: [224, 28, 14],
    ...Object.fromEntries(PAGES.map(page => [page, CARD])),
    drop: [264, 72, 20],
    level: [248, 32, 16],
    status: [264, 32, 16],
    elapsed: [264, 48, 20],
    notice: [344, 72, 20],
});

export const SPRINGS = Object.freeze({
    expand: { damping: 0.62, frequency: 24, duration: 420 },
    collapse: { damping: 0.78, frequency: 31, duration: 320 },
    press: { damping: 0.80, frequency: 44, duration: 200 },
});

export const TIMINGS = Object.freeze({
    levelDwellMs: 1600,
    statusDwellMs: 2400,
    noticeDwellMs: 4800,
    elapsedDwellMs: 8000,
    mediaPauseExpiryMs: 45000,
    hoverOpenMs: 200,
    hoverCloseGraceMs: 380,
    clickGuardMs: 180,
    revealDelayMs: 40,
    pageSlideMs: 180,
    swipeCooldownMs: 220,
    maxQueueLength: 3,
    maxMailboxSize: 256,
});
