const MS_PER_SECOND = 1000;
const ELLIPSIS = '…';

const pad = value => String(value).padStart(2, '0');

const finiteOr = (value, fallback) => Number.isFinite(value) ? value : fallback;

export function formatClockDuration(ms) {
    const totalSeconds = Math.round(Math.max(0, finiteOr(ms, 0)) / MS_PER_SECOND);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor(totalSeconds / 60) % 60;
    const seconds = totalSeconds % 60;
    return hours > 0
        ? `${hours}:${pad(minutes)}:${pad(seconds)}`
        : `${minutes}:${pad(seconds)}`;
}

export function formatSignedRemaining(ms) {
    const duration = formatClockDuration(ms);
    return duration === '0:00' ? duration : `-${duration}`;
}

export function percentOf(value, maxLevel = 1) {
    if (!Number.isFinite(value) || !(maxLevel > 0))
        return 0;
    return Math.round(Math.min(1, Math.max(0, value / maxLevel)) * 100);
}

export function formatPercent(value, maxLevel = 1) {
    return `${percentOf(value, maxLevel)}%`;
}

export function clampText(text, maxChars) {
    const characters = [...String(text ?? '').replace(/\s+/gu, ' ').trim()];
    if (characters.length <= maxChars)
        return characters.join('');
    if (maxChars < 1)
        return '';
    return `${characters.slice(0, maxChars - 1).join('').trimEnd()}${ELLIPSIS}`;
}
