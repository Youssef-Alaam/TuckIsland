import { MAX_PINNED_APPS } from './tokens.mjs';

function validId(id) {
    return typeof id === 'string' && /^[^/\0\n]+\.desktop$/u.test(id);
}

export function normalizePins(ids) {
    return [...new Set(Array.isArray(ids) ? ids.filter(validId) : [])].slice(0, MAX_PINNED_APPS);
}

export function inspectPin(ids, id) {
    if (!validId(id))
        return 'invalid';
    if (ids.includes(id))
        return 'duplicate';
    return ids.length < MAX_PINNED_APPS ? 'add' : 'full';
}

export function editPins(ids, action, id, index) {
    const current = normalizePins(ids);
    if (action === 'add' && inspectPin(current, id) === 'add')
        return [...current, id];
    if (!current.includes(id))
        return current;
    if (action === 'remove')
        return current.filter(value => value !== id);
    if (action === 'move' && Number.isInteger(index) && index >= 0 && index < current.length) {
        current.splice(current.indexOf(id), 1);
        current.splice(index, 0, id);
    }
    return current;
}
