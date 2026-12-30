import { MAX_TODOS } from './tokens.mjs';

const MAX_TEXT = 200;

const tidy = text => [...String(text ?? '').replace(/\s+/gu, ' ').trim()].slice(0, MAX_TEXT).join('');

export function parseTodos(json) {
    let parsed;
    try {
        parsed = JSON.parse(json);
    } catch (_error) {
        return [];
    }
    const items = new Map();
    for (const entry of Array.isArray(parsed) ? parsed : []) {
        const text = tidy(typeof entry?.text === 'string' ? entry.text : '');
        if (typeof entry?.id === 'string' && entry.id && text && !items.has(entry.id))
            items.set(entry.id, { id: entry.id, text, done: entry.done === true });
    }
    return [...items.values()].slice(0, MAX_TODOS);
}

function unusedId(items) {
    let number = items.length + 1;
    while (items.some(({ id }) => id === String(number)))
        number++;
    return String(number);
}

export function editTodos(items, action, value) {
    if (action === 'add') {
        const text = tidy(value);
        return text && items.length < MAX_TODOS
            ? [...items, { id: unusedId(items), text, done: false }]
            : items;
    }
    if (action === 'toggle' && items.some(({ id }) => id === value))
        return items.map(item => item.id === value ? Object.assign({}, item, { done: !item.done }) : item);
    if (action === 'clear' && items.some(({ done }) => done))
        return items.filter(({ done }) => !done);
    return items;
}
