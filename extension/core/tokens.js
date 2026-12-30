export const MAX_PINNED_APPS = 4;
export const MAX_TODOS = 20;
export const MAX_CLIPS = 5;
export const MAX_NOTIFICATIONS = 20;
export const VOLUME_STEP = 0.05;
export const SKIP_SECONDS = 10;
export const PRESS_SCALE = 0.97;

export const PAGES = Object.freeze([
    'calendar', 'apps', 'home', 'media', 'notifications', 'utility', 'settings',
]);
export const FLOORS = Object.freeze(['time', 'actions']);
export const WIDGETS = Object.freeze(['timer', 'todo', 'clipboard']);

const CARD = Object.freeze([360, 212, 24]);

export const FACES = Object.freeze(Object.assign(
    {
        idle: [128, 28, 14],
        'compact-media': [160, 28, 14],
        'compact-timer': [144, 28, 14],
        split: [224, 28, 14],
    },
    PAGES.reduce((map, page) => {
        map[page] = CARD;
        return map;
    }, {}),
    {
        actions: [360, 296, 24],
        'actions-compact': [360, 264, 24],
        drop: [264, 72, 20],
        level: [248, 32, 16],
        status: [264, 32, 16],
        elapsed: [264, 48, 20],
        notice: [344, 72, 20],
    }
));

export const SPRINGS = Object.freeze({
    expand: { damping: 0.62, frequency: 24, duration: 420 },
    collapse: { damping: 0.78, frequency: 31, duration: 320 },
    turn: { damping: 0.86, frequency: 26, duration: 340 },
    press: { damping: 0.80, frequency: 44, duration: 200 },
});

export const WAVE = Object.freeze({
    rest: Object.freeze([0.5, 1, 0.75]),
    low: 0.25,
    high: 1,
    step: 0.04,
});

export const TIMINGS = Object.freeze({
    levelDwellMs: 1600,
    statusDwellMs: 2400,
    noticeDwellMs: 4800,
    elapsedDwellMs: 8000,
    mediaPauseExpiryMs: 45000,
    hoverOpenMs: 200,
    hoverCloseGraceMs: 380,
    shrinkGraceMs: 800,
    clickGuardMs: 180,
    floorGuardMs: 340,
    readSettleMs: 600,
    revealDelayMs: 40,
    pageSlideMs: 180,
    swipeCooldownMs: 220,
    maxQueueLength: 3,
    maxMailboxSize: 256,
});
