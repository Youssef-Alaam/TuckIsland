import { VOLUME_STEP } from './tokens.mjs';

const PROFILES = ['power-saver', 'balanced', 'performance'];
const VOLUME_ICONS = ['low', 'medium', 'high'];
const LEVELS_SHOWN = Object.freeze({
    media: ['audio-volume'],
    actions: ['audio-volume', 'display-brightness'],
});

const clampUnit = value => Math.min(1, Math.max(0, value));

export function nextProfile(profiles, active) {
    const offered = PROFILES.filter(profile => profiles.includes(profile));
    return offered.length > 1 ? offered[(offered.indexOf(active) + 1) % offered.length] : null;
}

export function nextSource(sources, current) {
    if (sources.length < 2)
        return null;
    return sources.find(({ index }) => index > current) ?? sources[0];
}

export function volumeIcon(value, muted) {
    if (muted || !(value > 0))
        return 'audio-volume-muted-symbolic';
    const index = Math.min(VOLUME_ICONS.length, Math.ceil(value * VOLUME_ICONS.length)) - 1;
    return `audio-volume-${VOLUME_ICONS[index]}-symbolic`;
}

export function stepVolume({ value, muted }, direction) {
    if (direction > 0 ? value >= 1 && !muted : muted)
        return null;
    const steps = Math.round(value / VOLUME_STEP) + direction;
    return clampUnit(Number((steps * VOLUME_STEP).toFixed(2)));
}

export function showsLevel(face, iconName) {
    const card = face.tag === 'home' && face.floor === 1 ? 'actions' : face.tag;
    return (LEVELS_SHOWN[card] ?? []).some(prefix => iconName.startsWith(prefix));
}
