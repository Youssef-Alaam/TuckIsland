export const COLORS = Object.freeze({
    surface: '#18191C',
    raised: '#222428',
    hover: '#2B2E33',
    pressed: '#34383E',
    track: '#34383E',
    hairline: 'rgba(242, 243, 244, 0.10)',
    text: '#F2F3F4',
    secondary: '#A9AEB4',
    muted: '#7C828A',
    accent: '#51A2DA',
    accentInk: '#0B0C0D',
    positive: '#57B87A',
    warning: '#D9A35B',
    critical: '#E0645C',
});

export const SPACING = Object.freeze({
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
});

export const RADII = Object.freeze({
    artCompact: 6,
    control: 8,
    artCard: 8,
    pill: 14,
    card: 20,
});

export const SIZES = Object.freeze({
    pillHeight: 28,
    pillInsetY: 2,
    cardWidth: 360,
    mediaCardHeight: 176,
    countdownCardHeight: 136,
    noticeWidth: 344,
    noticeHeight: 64,
    levelWingWidth: 88,
    statusWingWidth: 112,
    elapsedWingWidth: 104,
    compactMediaWingWidth: 128,
    compactPlaybackWingWidth: 40,
    compactAlarmWingWidth: 36,
    compactCountdownWingWidth: 64,
    compactSplitCountdownWingWidth: 84,
    iconSize: 16,
    controlSize: 32,
    artCompactSize: 20,
    artCardSize: 64,
});

export const MOTION = Object.freeze({
    curve: [0.22, 1.0, 0.36, 1.0],
    curveCss: 'cubic-bezier(0.22, 1, 0.36, 1)',
    feedbackMs: 120,
    contentMs: 180,
    expandMs: 320,
    collapseMs: 200,
});

export const TIMINGS = Object.freeze({
    levelDwellMs: 1600,
    statusDwellMs: 2400,
    noticeDwellMs: 4800,
    elapsedDwellMs: 8000,
    mediaPauseExpiryMs: 45000,
    hoverCloseGraceMs: 600,
    maxQueueLength: 3,
    maxMailboxSize: 256,
});
