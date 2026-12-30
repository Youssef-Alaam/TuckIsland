export const GLYPHS = Object.freeze([
    'battery', 'battery-charging', 'battery-full', 'battery-half', 'battery-low',
    'bell', 'bluetooth', 'brightness', 'check', 'chevron-left', 'chevron-right', 'close',
    'dark-style', 'dnd', 'globe', 'keyboard-brightness', 'lock', 'logout',
    'media-next', 'media-pause', 'media-play', 'media-prev',
    'mic', 'mic-muted', 'minus', 'music', 'night-light', 'plus', 'power', 'power-mode',
    'restart', 'screenshot', 'search', 'settings', 'sleep', 'timer',
    'volume-high', 'volume-low', 'volume-medium', 'volume-muted', 'wifi', 'wifi-off',
]);

const SYSTEM_NAMES = Object.freeze([
    [/^(?:ac-adapter|battery-.*(?:charg|plugged))/, 'battery-charging'],
    [/^battery-(?:empty|caution|low|action|level-[12]?0-)/, 'battery-low'],
    [/^battery-level-[3-6]0-/, 'battery-half'],
    [/^battery-(?:full|level-(?:90|100)-)/, 'battery-full'],
    [/^battery-/, 'battery'],
    [/^audio-volume-muted/, 'volume-muted'],
    [/^audio-volume-low/, 'volume-low'],
    [/^audio-volume-medium/, 'volume-medium'],
    [/^audio-volume-/, 'volume-high'],
    [/^(?:microphone|audio-input)-.*(?:muted|disabled)/, 'mic-muted'],
    [/^(?:microphone|audio-input)-/, 'mic'],
    [/^display-brightness/, 'brightness'],
    [/^keyboard-brightness/, 'keyboard-brightness'],
    [/^network-wireless-(?:disabled|offline|hardware-disabled)/, 'wifi-off'],
    [/^network-wireless/, 'wifi'],
    [/^bluetooth-/, 'bluetooth'],
    [/^(?:power-profile-|gnome-power-manager)/, 'power-mode'],
    [/^night-light/, 'night-light'],
    [/^dark-mode/, 'dark-style'],
    [/^notifications/, 'dnd'],
    [/^alarm-/, 'timer'],
    [/^dialog-information/, 'bell'],
    [/^audio-x-generic/, 'music'],
    [/^system-log-out/, 'logout'],
    [/^system-reboot/, 'restart'],
]);

const MIRRORED = Object.freeze({
    'chevron-left': 'chevron-right',
    'chevron-right': 'chevron-left',
    'media-next': 'media-prev',
    'media-prev': 'media-next',
});

export function glyphFor(name, rightToLeft = false) {
    const glyph = GLYPHS.includes(name)
        ? name
        : name.endsWith('-symbolic') && SYSTEM_NAMES.find(([pattern]) => pattern.test(name))?.[1];
    return (rightToLeft && MIRRORED[glyph]) || glyph || null;
}
