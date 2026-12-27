import { RADII, SIZES, SPACING } from './tokens.js';

const WING_WIDTHS = Object.freeze({
    level: SIZES.levelWingWidth,
    status: SIZES.statusWingWidth,
    elapsed: SIZES.elapsedWingWidth,
});

const EXPANDED_SIZES = Object.freeze({
    media: { width: SIZES.cardWidth, height: SIZES.mediaCardHeight },
    countdown: { width: SIZES.cardWidth, height: SIZES.countdownCardHeight },
    notice: { width: SIZES.noticeWidth, height: SIZES.noticeHeight },
});

const clamp = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

const snapDown = (value, grid) => Math.floor(value / grid) * grid;

function compactWings(face) {
    const hasMedia = face.lead != null;
    const hasCountdown = face.trail != null;
    if (hasMedia && hasCountdown)
        return { lead: SIZES.compactMediaWingWidth, trail: SIZES.compactSplitCountdownWingWidth };
    if (hasMedia)
        return { lead: SIZES.compactMediaWingWidth, trail: SIZES.compactPlaybackWingWidth };
    return { lead: SIZES.compactAlarmWingWidth, trail: SIZES.compactCountdownWingWidth };
}

function pillFrame(metrics, scale) {
    const inset = SIZES.pillInsetY * scale;
    const available = metrics.panelHeight - 2 * inset;
    const height = available > 0
        ? Math.min(SIZES.pillHeight * scale, available)
        : SIZES.pillHeight * scale;
    const y = metrics.monitorY + Math.max(inset, Math.round((metrics.panelHeight - height) / 2));
    return { y, height, radius: Math.min(RADII.pill * scale, height / 2) };
}

function anchoredLayout(mode, { lead, trail }, metrics, scale) {
    return {
        visible: mode !== 'rest',
        mode,
        x: metrics.clockX - lead,
        ...pillFrame(metrics, scale),
        width: metrics.clockWidth + lead + trail,
        leadWidth: lead,
        trailWidth: trail,
        clockOffsetX: lead,
    };
}

function compactLayout(face, metrics, scale) {
    const margin = SPACING.sm * scale;
    const leadRoom = metrics.clockX - (metrics.leftEdge + margin);
    const trailRoom = metrics.rightEdge - margin - (metrics.clockX + metrics.clockWidth);
    const fitWing = (width, room) => snapDown(clamp(width * scale, 0, room), SPACING.xs);
    const symmetricWidth = WING_WIDTHS[face.tag];
    if (symmetricWidth !== undefined) {
        const wing = fitWing(symmetricWidth, Math.min(leadRoom, trailRoom));
        return anchoredLayout('compact', { lead: wing, trail: wing }, metrics, scale);
    }
    const { lead, trail } = compactWings(face);
    const wings = { lead: fitWing(lead, leadRoom), trail: fitWing(trail, trailRoom) };
    return anchoredLayout('compact', wings, metrics, scale);
}

function expandedLayout(size, metrics, scale) {
    const margin = SPACING.sm * scale;
    const width = Math.min(size.width * scale, metrics.monitorWidth - 2 * margin);
    const centered = Math.round(metrics.clockX + metrics.clockWidth / 2 - width / 2);
    const x = clamp(
        centered,
        metrics.monitorX + margin,
        metrics.monitorX + metrics.monitorWidth - margin - width);
    const clockOffsetX = metrics.clockX - x;
    return {
        visible: true,
        mode: 'expanded',
        x,
        y: metrics.monitorY + SIZES.pillInsetY * scale,
        width,
        height: size.height * scale,
        radius: RADII.card * scale,
        leadWidth: Math.max(0, clockOffsetX),
        trailWidth: Math.max(0, width - clockOffsetX - metrics.clockWidth),
        clockOffsetX,
    };
}

export function computeLayout(face, metrics) {
    const scale = metrics.scaleFactor > 0 ? metrics.scaleFactor : 1;
    if (face.tag === 'rest')
        return anchoredLayout('rest', { lead: 0, trail: 0 }, metrics, scale);
    const expandedSize = EXPANDED_SIZES[face.tag];
    return expandedSize
        ? expandedLayout(expandedSize, metrics, scale)
        : compactLayout(face, metrics, scale);
}
