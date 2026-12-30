import { clampText } from './format.mjs';
import { MAX_NOTIFICATIONS } from './tokens.mjs';

const MAX_BODY = 160;
const MAX_SOURCE = 4000;
const MS_PER_MINUTE = 60000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;
const ENTITIES = Object.freeze({ lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', amp: '&' });

function decodeEntity(match, name) {
    if (!name.startsWith('#'))
        return ENTITIES[name.toLowerCase()] ?? match;
    const hex = name[1].toLowerCase() === 'x';
    const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : match;
}

export function plainBody(body, markup) {
    const text = String(body ?? '').slice(0, MAX_SOURCE);
    const plain = markup
        ? text
            .replace(/<br\s*\/?>/giu, ' ')
            .replace(/<\/?[a-z][^>]*>/giu, '')
            .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/giu, decodeEntity)
        : text;
    return clampText(plain, MAX_BODY);
}

export function newestFirst(items) {
    return items
        .map((item, index) => ({ item, index }))
        .sort((a, b) => b.item.at - a.item.at || b.index - a.index)
        .slice(0, MAX_NOTIFICATIONS)
        .map(({ item }) => item);
}

export function relativeTime(at, now) {
    const minutes = Math.floor(Math.max(0, now - at) / MS_PER_MINUTE);
    if (minutes < 1)
        return 'now';
    if (minutes < MINUTES_PER_HOUR)
        return `${minutes}m ago`;
    if (minutes < MINUTES_PER_DAY)
        return `${Math.floor(minutes / MINUTES_PER_HOUR)}h ago`;
    return `${Math.floor(minutes / MINUTES_PER_DAY)}d ago`;
}
