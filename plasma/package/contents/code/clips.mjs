import { clampText } from './format.mjs';
import { MAX_CLIPS } from './tokens.mjs';

const MAX_LENGTH = 100000;
const PREVIEW_SOURCE = 400;
const PREVIEW_LENGTH = 120;

export function rememberClip(clips, text) {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_LENGTH || clips[0]?.text === text)
        return clips;
    const known = clips.find(clip => clip.text === text);
    const id = known?.id ?? 1 + Math.max(0, ...clips.map(clip => clip.id));
    return [{ id, text }, ...clips.filter(clip => clip !== known)].slice(0, MAX_CLIPS);
}

export function previewClip(text) {
    return clampText(String(text ?? '').replace(/^\s+/, '').slice(0, PREVIEW_SOURCE), PREVIEW_LENGTH);
}
