export const TAU = Math.PI * 2;
export const HOME = 121;
export const CHAIR = 113;
export const LAMP = 136;
export const FLOOR = 25.8;
export const RIM = 27.5;
export const RUNNER = 24;
export const KNOB = Object.freeze([LAMP - 4.9, 14]);
export const MUZZLE = 6.4;
export const WAND = 10;
export const TUCK_STAGE = Object.freeze({ width: 148, height: 28, drop: 42 });

export const TUCK_ANIMS = Object.freeze([
    'sleep', 'listen', 'read', 'dance', 'smile', 'wink', 'knock', 'sneak', 'popper', 'sparkler', 'firework',
]);
export const TUCK_IDLE_CYCLE = Object.freeze(['smile', 'wink', 'knock', 'sneak', 'dance', 'sleep']);
export const TUCK_NEW_YEAR_CYCLE = Object.freeze([
    'smile', 'popper', 'wink', 'sparkler', 'knock', 'firework', 'sneak', 'dance', 'sleep',
]);

const STEP = 1 / 240;
const MAX_CATCH_UP = 0.1;
const SEAT = CHAIR - HOME;
const CHAIR_AWAY = 58;
const TAIL_LINK = 3.7;
const TAIL_GRAVITY = 330;
const TAIL_REST = [[-1.9, -19.6], [-5.4, -20.6], [-8.6, -18.6]];
const TAIL_CEILING = [5.4, 4.2, 3.8];
const CROWN_CEILING = 7.4;
const KNOCKS = [0.95, 1.19, 2.75, 2.93, 3.11];
const NOTES = [1, 1.75, 2.5, 3.5, 4.25, 5, 6, 6.75];
const SNORES = [1.7, 2.7, 5.3, 6.3, 8.9, 9.9];
const PAGE_TURNS = [7.5, 9.65];
const HEAVES = [CHAIR_AWAY, 35, 15, 0, 0];
const BANG = 1.52;
const LAST_POP = 4.62;
const EMBER_EVERY = 0.065;
const FLIGHT = 0.58;
const ROCKETS = [[0.62, 84, 12.6], [2.02, 52, 13], [3.42, 91, 12.2], [3.7, 63, 13.4], [3.98, 37, 12.4]];

const CHANNELS = Object.freeze({
    x: [0, 3.2, 0.7], y: [0, 5, 0.62], rot: [0, 3.4, 0.8], tilt: [0, 3.2, 0.5],
    s: [1, 5, 0.42], lean: [1, 3, 0.75],
    gx: [0, 9, 0.9], gy: [0, 9, 0.9],
    eL: [1, 17, 0.95], eR: [1, 17, 0.95], cL: [1, 9, 1], cR: [1, 9, 1],
    mc: [0.55, 6, 0.7], mo: [0, 8, 0.8], mw: [1, 7, 0.8], mx: [0, 6, 0.7], blush: [0.25, 2, 1],
    bL: [0, 6, 0.5], bR: [0, 6, 0.5],
    lx: [-8.5, 6, 0.68], ly: [-3.2, 6, 0.68], rx: [8.5, 6, 0.68], ry: [-3.2, 6, 0.68],
    ls: [1, 9, 0.6], rs: [1, 9, 0.6],
    grip: [0, 7, 0.95], legs: [0, 5, 0.6], hatK: [250, 3, 1],
    pdy: [0, 10, 0.36], prot: [0, 6, 0.42],
    chair: [CHAIR_AWAY, 2.4, 0.9], rock: [0, 1.25, 0.13], sit: [0, 5, 0.9],
    lamp: [0, 3.4, 0.8], lit: [0, 13, 0.9], pull: [0, 9, 0.45], reach: [0, 4.6, 0.9], haul: [0, 6, 0.95],
    book: [0, 7, 0.8], open: [0, 4.2, 0.62], bx: [9, 5, 0.8], by: [-1, 5, 0.8], hold: [0, 5, 0.9],
    phones: [0, 3, 0.62],
    popper: [0, 5.5, 0.62], cord: [0, 9, 0.9], wand: [0, 5.5, 0.7], blaze: [0, 7, 0.5], aim: [-2.6, 6, 0.7],
});
const KEYS = Object.freeze(Object.keys(CHANNELS));

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
export const mix = (from, to, amount) => from + (to - from) * amount;
export const smooth = (value, from, to) => {
    const k = clamp((value - from) / (to - from), 0, 1);
    return k * k * (3 - 2 * k);
};
const within = (t, from, to) => t >= from && t < to;

const VIDEO_APP = /\b(?:vlc|mpv|totem|celluloid|showtime|haruna|smplayer|clapper|kodi|jellyfin|plex|stremio|freetube|dragonplayer|mpc-qt|gnome-mpv|netflix)\b/i;
const BROWSER_APP = /\b(?:chrome|chromium|firefox|brave|edge|vivaldi|opera|epiphany|librewolf|zen|floorp)\b/i;
const VIDEO_FILE = /\.(?:mkv|mp4|m4v|webm|avi|mov|wmv|mpe?g|ogv)\s*$/i;
const AUDIO_FILE = /\.(?:mp3|flac|ogg|opus|m4a|aac|wav|wma)\s*$/i;
const VIDEO_TITLE = /\b(?:trailer|teaser|episode|full movie|documentary|gameplay|livestream|youtube|netflix|twitch|vimeo|s\d{1,2}\s?e\d{1,3})\b/i;
const LONG_VIDEO_US = 12 * 60 * 1_000_000;

export function isVideoMedia(media) {
    const title = String(media?.title ?? '');
    if (!media || AUDIO_FILE.test(title))
        return false;
    const player = String(media.id ?? '').split('|')[0].replace('org.mpris.MediaPlayer2.', '');
    const app = `${media.desktopId ?? ''} ${player}`.replace(/_/g, ' ');
    if (VIDEO_FILE.test(title) || VIDEO_APP.test(app))
        return true;
    return BROWSER_APP.test(app) && (VIDEO_TITLE.test(title) || (media.lengthUs ?? 0) >= LONG_VIDEO_US);
}

export function tuckCue(face) {
    if (face.tag !== 'compact-media')
        return 'idle';
    if (!face.media?.playing)
        return 'sleep';
    return isVideoMedia(face.media) ? 'read' : 'listen';
}

export function tuckIdleCycle(now = new Date()) {
    const month = now.getMonth();
    const day = now.getDate();
    const newYear = month === 11 && day >= 29 || month === 0 && day <= 5;
    return newYear ? TUCK_NEW_YEAR_CYCLE : TUCK_IDLE_CYCLE;
}

function breathe(t, r) {
    r.to('s', 1.005 + 0.016 * Math.sin(t * 2.1), 2.4, 0.9);
    r.to('tilt', 0.02 * Math.sin(t * 1.05), 1.6, 0.9);
    r.set({ mc: 0.75, blush: 0.4 });
    if (within(t, 1.7, 2.7))
        r.set({ gx: -0.7, gy: 0.15 }, 5, 0.95);
    r.blink(1.6, 3.9);
}

function listen(t, r) {
    const beat = 0.5;
    const index = Math.floor(t / beat);
    const phase = t / beat - index;
    const side = Math.floor(index / 2) % 2 ? 1 : -1;
    if (t < 0.2)
        r.set({ eL: 1.15, eR: 1.15, gy: -0.9, bL: -1, bR: -1 });
    if (t < 7.6)
        r.to('phones', 1, 3.1, 0.66);
    if (t < 0.98) {
        const y = -7.6 - 4.2 * (1 - smooth(t, 0.3, 0.56));
        r.set({ lx: -10.9, ly: y, rx: 10.9, ry: y, gy: t < 0.2 ? -0.9 : 0 }, 8, 0.8);
    }
    if (r.hit(0.5)) {
        r.bump('s', -3.2);
        r.bump('pdy', 10);
    }
    if (t > 1 && t < 7.6) {
        const down = phase < 0.2;
        const handY = -2.7 - (down ? 0 : 0.9);
        r.set({ s: down ? 0.93 : 1.035, y: down ? 0.2 : -0.5 }, 6.5, 0.5);
        r.to('tilt', side * (down ? 0.11 : 0.06), 3.4, 0.55);
        r.to('x', side * 1.1, 2.2, 0.7);
        r.kick = 2.1 * Math.sin(Math.PI * smooth(phase, 0.3, 1));
        r.set({ eL: 0, eR: 0, cL: 1, cR: 1, mc: 1.05, mw: 1.05, blush: 0.85, bL: -0.3, bR: -0.3 });
        r.set({ lx: -8.8, ly: handY, rx: 8.8, ry: handY }, 6, 0.65);
        if (within(t, 3, 5))
            r.set({ rx: 11, ry: -7.2, tilt: 0.13 * (down ? 1.1 : 0.8), mo: 0.3 }, 6, 0.7);
        if (within(t, 5.5, 6.5))
            r.set({ eL: 1.05, eR: 0, gx: -0.5, mx: 0.5 });
        if (r.hit(index * beat))
            r.bump('pdy', 6);
    }
    if (t >= 7.6)
        r.set({ lx: -10.6, ly: -11.4, rx: 10.6, ry: -11.4, mc: 1 }, 7, 0.75);
    NOTES.forEach((at, n) => {
        if (r.hit(at))
            r.emit('note', 46, n % 2 ? 17.5 : 12, 2.9, n);
    });
}

function fetchChair(t, r) {
    if (t < 0.2) {
        r.set({ gx: 1, gy: -0.3, eL: 1.2, eR: 1.2, bL: -1.2, bR: -1.2, mc: 0.9, s: 0.9 });
    } else if (t < 0.78) {
        const swing = Math.sin(t * 30);
        r.set({ x: 47, tilt: 0.22, gx: 1, mc: 0.9 }, 3.4, 0.95);
        r.set({ lx: -9.4 + swing, ly: -4.6 - 1.6 * swing, rx: 9.4 + swing, ry: -4.6 + 1.6 * swing }, 8, 0.8);
        r.kick = swing * 1.6;
    } else if (t < 2.2) {
        const heave = (t - 0.82) / 0.36;
        const pulling = heave % 1 < 0.5;
        r.to('chair', HEAVES[clamp(Math.floor(heave), -1, 3) + 1], 2.5, 0.95);
        r.to('haul', 1);
        r.to('x', r.v('chair') + SEAT - 23.9, 9, 1);
        r.set({
            tilt: pulling ? -0.24 : -0.08, s: pulling ? 0.93 : 1.02, gx: 0.7,
            eL: pulling ? 0 : 1, eR: pulling ? 0 : 1, cL: -0.7, cR: -0.7,
            mw: 0.7, mc: pulling ? -0.5 : 0.4, blush: 0.7,
        }, 7, 0.7);
        r.set(pulling ? { lx: -11.6, ly: -6.8 } : { lx: -9.4, ly: -3.4 }, 5, 0.7);
        r.to('rock', pulling ? 0.05 : -0.03, 2.2, 0.6);
        r.kick = Math.sin(t * 24) * 1.5;
    } else if (t < 11.42) {
        r.to('chair', 0, 2.5, 0.95);
    }
    if (r.hit(2.02))
        r.bump('rock', -1);
    if (within(t, 2.2, 2.64)) {
        const rub = Math.sin(t * 34) * 0.9;
        r.set({
            x: SEAT - 21.5, gx: 0.4, mc: 1.1, mw: 1.1,
            lx: -2.6 + rub * 0.5, ly: -1.5 + rub, rx: 2.6 + rub * 0.5, ry: -1.5 - rub,
        }, 7, 0.75);
    }
    if (within(t, 2.64, 2.8))
        r.set({ x: SEAT - 21.5, s: 0.74, gx: 0.9, gy: -0.3, lx: -10.8, ly: -3, rx: 10.8, ry: -3 }, 8, 0.7);
    if (within(t, 2.8, 2.98)) {
        r.set({
            x: SEAT - 2.5, s: 0.94, tilt: 0.16, gx: 0.5, lx: -11, ly: -10.6, rx: 11, ry: -10.6, eL: 1.2, eR: 1.2,
        }, 5, 0.75);
        r.to('y', -5.8, 4.6, 0.9);
        r.to('hatK', 520);
        r.kick = 1.2;
    }
}

function settleIn(t, r) {
    if (within(t, 2.92, 11.5)) {
        r.to('sit', 1);
        if (t >= 2.98)
            r.set({ x: SEAT + 0.9, y: -4.7 }, 5, 0.7);
        r.set({ s: 0.91, hatK: 105, tilt: 0.05, lx: -8.6, ly: -3.2, rx: 9.5, ry: -5 });
        const rhythm = smooth(t, 3.9, 5.2);
        r.to('rock', mix(0.03, 0.012 + 0.082 * Math.sin((t - 3.9) * TAU * 0.44), rhythm),
            mix(0.8, 2.4, rhythm), mix(0.13, 0.8, rhythm));
    }
    if (r.hit(3.12)) {
        r.bump('rock', 1.15);
        r.bump('s', -5);
        r.bump('pdy', 16);
    }
    if (within(t, 3.12, 3.95))
        r.set({ eL: 0, eR: 0, mc: 1.1, mw: 1.15, mo: t < 3.6 ? 0.3 : 0, blush: 0.9 });
}

function lightLamp(t, r) {
    if (within(t, 3.55, 11.42))
        r.to('lamp', 1, 2.5, 0.72);
    if (within(t, 3.95, 4.92))
        r.set({ gx: 0.3, gy: -0.6, bL: -0.8, bR: -0.8, eL: 1.12, eR: 1.12, mc: 0.6 });
    if (within(t, 4.16, 4.88)) {
        r.set({ reach: 1, x: SEAT + 2.9, tilt: 0.18 }, 4, 0.85);
        r.to('rock', 0.07, 2.4, 0.8);
    }
    if (within(t, 4.62, 4.78))
        r.set({ pull: 1, s: 0.84 }, 9, 0.7);
    if (within(t, 4.7, 11.18))
        r.to('lit', within(t, 4.77, 4.83) ? 0.25 : 1);
    if (r.hit(4.7))
        r.emit('click', KNOB[0], KNOB[1], 0.34);
    if (within(t, 4.88, 5.12))
        r.set({ eL: 0, eR: 0, mc: 1.1, mw: 1.1, blush: 1 });
}

function holdBook(t, r) {
    const reading = within(t, 5.5, 10.4);
    if (within(t, 4.98, 5.24)) {
        r.set({ rx: 11.4, ry: -3.4, gx: 0.7, gy: 0.6, bx: 11, by: -2.6, book: t > 5.08 ? 1 : 0 }, 7, 0.85);
    }
    if (within(t, 5.24, 10.62)) {
        r.set({ book: 1, bx: -0.3, by: -1.35, hold: 1, open: reading ? 1 : 0 });
        const x = r.v('bx');
        const y = r.v('by');
        const edge = mix(3.6, 6.6, clamp(r.v('open'), 0, 1));
        r.set({
            lx: Math.min(x, -0.3) - edge, ly: y + 0.7, rx: Math.min(x + edge, 11.4), ry: y + 0.7, ls: 0.9, rs: 0.9,
        }, t < 5.6 ? 7 : 10, 0.9);
        r.set({ gx: -0.05, gy: 0.12, bL: -0.9, bR: -0.9, mc: 0.95, mw: 0.85, blush: 0.7, tilt: -0.02, s: 0.97 });
    }
    if (!reading)
        return;
    const line = (t - 5.9) / 0.85;
    const across = clamp(line % 1, 0, 1);
    r.set({ gx: across < 0.82 ? 0.4 - 0.95 * across : 0.4, gy: 0.06 + 0.09 * (Math.floor(line) % 3) }, 6, 0.95);
    for (const start of PAGE_TURNS) {
        if (!within(t, start, start + 0.66))
            continue;
        const k = (t - start) / 0.66;
        const lift = Math.sin(Math.PI * clamp(k / 0.62, 0, 1));
        const greet = Math.sin(Math.PI * clamp((k - 0.5) / 0.5, 0, 1));
        const x = r.v('bx');
        const y = r.v('by');
        r.flip = smooth(k, 0.1, 0.94);
        r.set({ lx: x - 6.6 + 1.5 * lift, ly: y + 0.7 - 3.5 * lift }, 11, 0.9);
        r.set({ rx: x + 6.6 - 0.2 * greet, ry: y + 0.7 - 1.6 * greet }, 11, 0.9);
        r.to('gx', mix(-0.4, 0.4, r.flip), 8, 0.95);
    }
    if (within(t, 8.4, 9.3)) {
        r.set({ eL: 0, eR: 0, mc: 1.15, mw: 1.05, blush: 1, tilt: -0.05 });
        r.to('s', 0.96 + 0.03 * Math.sin(t * 26), 7, 0.6);
    }
}

function packUp(t, r) {
    if (within(t, 10.62, 10.86))
        r.set({ book: 1, bx: 11.4, by: -2.4, rx: 11.4, ry: -3.4, hold: 0.3, gx: 0.6, gy: 0.6 }, 6, 0.9);
    if (within(t, 10.84, 11.3)) {
        r.set({ reach: 1, x: SEAT + 2.9, tilt: 0.18 }, 5, 0.85);
        r.to('rock', 0.07, 2.4, 0.8);
        r.set({ gx: 0.3, gy: -0.5, mc: 0.8 });
    }
    if (within(t, 11.12, 11.26))
        r.to('pull', 1, 9, 0.7);
    if (t >= 11.42)
        r.to('chair', CHAIR_AWAY, 2.5, 0.9);
    if (within(t, 11.5, 11.75)) {
        r.set({
            eL: 1.3, eR: 1.3, bL: -1.4, bR: -1.4, mw: 0.4, mo: 0.35, lx: -11.4, ly: -9, rx: 11.4, ry: -9,
        }, 8, 0.65);
    }
    if (r.hit(11.66)) {
        r.bump('s', -4);
        r.bump('pdy', 10);
    }
    if (t >= 11.75)
        r.set({ mc: 1.1, mw: 1.1, blush: 0.7 });
}

function read(t, r) {
    fetchChair(t, r);
    settleIn(t, r);
    lightLamp(t, r);
    holdBook(t, r);
    packUp(t, r);
    r.blink(4.1, 6.55, 7.42, 10.45, 11.85);
}

function sleep(t, r) {
    const phase = (t % 3.6) / 3.6;
    const breath = phase < 0.4 ? smooth(phase, 0, 0.4) : 1 - smooth(phase, 0.42, 0.95);
    r.set({ s: 0.8 + 0.09 * breath, x: -1 }, 3, 0.9);
    r.to('tilt', -0.15 - 0.03 * breath, 1.6, 0.8);
    r.set({
        eL: 0, eR: 0, cL: -1, cR: -1, bL: 1.5, bR: 1, hatK: 62, blush: 0.7,
        lx: -5, ly: -1.9, rx: 5, ry: -1.9, gx: -0.25, gy: 0.35,
    });
    r.set({ mw: 0.42, mo: 0.16 + 0.2 * (1 - breath), mc: 0.2 }, 3, 1);
    if (within(t, 6.1, 7.5)) {
        r.set({ mc: 0.9, mw: 0.9, mo: 0 });
        r.kick = t < 6.7 ? Math.sin((t - 6.1) * 22) * 0.7 : 0;
    }
    for (const at of SNORES) {
        if (r.hit(at))
            r.emit('z', HOME - 13, 15, 3.4);
    }
}

function dance(t, r) {
    const beat = t / 0.5;
    const index = Math.floor(beat);
    const phase = beat - index;
    const side = index % 2 ? 1 : -1;
    const spinning = index % 8 >= 6;
    r.to('y', -3.4 * 4 * phase * (1 - phase) * (spinning ? 1.15 : 1), 13, 0.8);
    r.to('s', phase < 0.17 ? 0.76 : phase < 0.5 ? 1.13 : 1.02, 7, 0.45);
    r.set({ eL: 0, eR: 0, mc: 1, mo: 0.85, mw: 1.1, blush: 0.8, gx: side * 0.35 });
    if (index > 0 && r.hit(index * 0.5)) {
        r.bump('pdy', 14);
        r.bump('prot', side * 0.035);
    }
    if (spinning) {
        const k = (beat - Math.floor(beat / 8) * 8 - 6) / 2;
        const turn = smooth(k, 0.08, 0.86);
        const width = 12.6 - 2.4 * Math.sin(Math.PI * turn);
        const y = -7.6 - 1.6 * Math.sin(Math.PI * k);
        r.yaw = TAU * turn;
        r.set({ lx: -width, ly: y, rx: width, ry: y }, 5, 0.8);
        r.set({ x: 0, eL: 1.1, eR: 1.1 });
    } else if (index >= 8) {
        const sway = Math.sin(beat * TAU) * 1.3;
        r.set({ x: side * 1.4, tilt: -side * 0.09 });
        r.set({ lx: -10.9, ly: -10.2 + sway, rx: 10.9, ry: -10.2 - sway }, 7, 0.7);
    } else {
        const y = phase < 0.2 ? -8.6 : -11.4;
        const x = phase < 0.2 ? 11.4 : 10.8;
        r.set({ x: side * 3.2, tilt: side * 0.17 });
        r.set(side > 0 ? { rx: x, ry: y, lx: -9.8, ly: -3.4 } : { lx: -x, ly: y, rx: 9.8, ry: -3.4 }, 6.5, 0.65);
    }
}

function smile(t, r) {
    r.to('tilt', 0.05 * Math.sin(t * 1.9), 2, 0.8);
    r.to('s', 1.01 + 0.018 * Math.sin(t * 2.6), 3, 0.8);
    r.set({ mc: 0.9, mw: 1.05, blush: 0.55 });
    if (t < 0.5)
        r.set({ s: 1.07, eL: 1.18, eR: 1.18, bL: -0.9, bR: -0.9 });
    if (within(t, 1.05, 3.3)) {
        r.set({ eL: 0, eR: 0, mc: 1.05, mw: 1.25, mo: 0.42, blush: 1, bL: -0.6, bR: -0.6, tilt: 0.1 });
        if (t < 2.95) {
            const angle = 0.24 + 0.46 * Math.sin((t - 1.05) * 13);
            r.set({ rx: 10.8 + 4.2 * Math.sin(angle), ry: -6.9 - 4.2 * Math.cos(angle) }, 9, 0.85);
        }
    }
    if (within(t, 4.9, 5.6))
        r.set({ gx: -0.8, gy: 0.4 });
    r.blink(0.62, 3.95, 4.17, 5.62);
}

function wink(t, r) {
    r.to('s', 1 + 0.012 * Math.sin(t * 2.6), 3, 0.8);
    if (t < 0.45) {
        r.set({ gx: -0.95, gy: -0.2, mc: 0.25 });
    } else if (t < 0.8) {
        r.set({ gx: -0.5, s: 0.9, tilt: -0.11, mc: 0.35, mx: 0.4, rx: 10.8, ry: -7.6 });
    } else if (t < 1.95) {
        r.set({ eR: 0, cR: 1.15, eL: 1.12, bR: 1.9, bL: -1.1, mx: 1, mc: 1.15, mw: 1.05, blush: 0.95, gx: 0.1 },
            16, 0.75);
        r.to('tilt', 0.2, 4.6, 0.42);
        r.to('s', 1.05, 6, 0.4);
        r.set({ rx: 9.9, ry: -11.3 }, 8, 0.7);
    } else if (t < 2.2) {
        r.set({ rx: 12.8, ry: -10.6, tilt: 0.05, mc: 1, mx: 0.6, blush: 0.9, bR: -1, bL: -1 });
    } else {
        r.set({ mc: 0.95, mx: t < 3.4 ? 0.35 : 0, blush: 0.6 });
        if (within(t, 2.5, 2.62) || within(t, 2.74, 2.86))
            r.set({ bL: -1.7, bR: -1.7 }, 10, 0.6);
    }
    if (r.hit(0.84))
        r.emit('ting', 0, 0, 0.32);
    r.blink(3.5);
}

function knock(t, r) {
    r.set({ x: -1.5, mc: 0.2, mw: 0.7, lean: 1.05 });
    if (t < 0.75)
        r.set({ gx: 0, gy: -0.25, eL: 1.12, eR: 1.12, bL: -0.7, bR: -0.7 });
    if (within(t, 0.68, 1.36) || within(t, 2.5, 3.28)) {
        r.set({ gx: -0.75, gy: -0.05, tilt: -0.07, mw: 0.6 });
        r.set({ lx: -10.8, ly: -10.4, ls: 0.95 }, 10, 0.75);
        if (KNOCKS.some(at => within(t, at - 0.05, at + 0.055))) {
            r.set({ lx: -14.4, ly: -8, ls: 1.25 }, 17, 0.75);
            r.set({ tilt: -0.14, x: -2.4, s: 0.96 }, 8, 0.6);
        }
    }
    for (const at of KNOCKS) {
        if (!r.hit(at))
            continue;
        r.emit('ring', HOME - 19.4, 16, 0.62);
        r.emit('tick', HOME - 19.4, 16, 0.24);
        r.bump('pdy', 44);
        r.bump('prot', -0.07);
        r.bump('s', -1.4);
    }
    if (within(t, 1.42, 2.45)) {
        r.set({ tilt: 0.2, rx: 10.7, ry: -8.6, rs: 1.05, gx: 0.7, gy: -0.6, bL: -1.2, bR: 0.3, mc: 0.05, mw: 0.5 });
    }
    if (within(t, 3.36, 5.2)) {
        r.set({
            lean: 1.13, x: -2.5, lx: -10.4, ly: -8, rx: 10.4, ry: -8, ls: 1.15, rs: 1.15,
            eL: 1.28, eR: 1.28, bL: -1.3, bR: -1.3, mw: 0.42, mo: 0.3,
        });
        r.to('gx', t < 3.95 ? -1 : t < 4.55 ? 1 : 0);
    }
    if (t >= 5.2)
        r.set({ eL: 0, eR: 0, mc: 1.1, mw: 1.2, mo: t < 6.2 ? 0.4 : 0, blush: 1, lean: 1, x: 0 });
    if (t >= 6.3)
        r.set({ eL: 1, eR: 1 });
    r.blink(0.5, 1.95, 4.66);
}

function hang(t, r) {
    r.to('rot', Math.PI, 3.6, 0.82);
    r.set({ grip: r.v('rot') > 1.7 ? 1 : 0, legs: 1, mo: 0.13, mw: 0.45, hatK: 70 });
    r.kick = Math.sin(t * 7.5) * 0.9;
    r.set({ pdy: 0.7, prot: 0.003 }, 4, 0.5);
    if (t < 2.55) {
        r.to('y', 12.8, 3, 0.72);
        r.set({ bL: 0.2, bR: 0.2, eL: 1.1, eR: 1.1, gy: 0.5 });
        r.to('gx', t < 1.75 ? -1 : t < 2.2 ? 1 : 0.2);
        return;
    }
    r.to('y', 16.4 + 0.5 * Math.sin(t * 2.2), 2, 0.6);
    r.to('s', 1.07, 3, 0.5);
    r.set({ eL: 1.2, eR: 1.2, bL: -1, bR: -1 });
    if (t < 5.35) {
        const line = Math.max(0, (t - 2.95) / 0.8);
        const look = -1 + Math.min(4, Math.floor((line % 1) * 5.4)) * 0.5;
        r.set({ gx: look, gy: 0.35 + 0.25 * Math.floor(Math.min(line, 2.9)) }, 13, 0.95);
        r.to('tilt', -0.05 * look, 2.5, 0.7);
    } else {
        r.set({ gx: 0, gy: -0.15, eL: 1.45, eR: 1.45, mw: 0.38, mo: 0.42, bL: -2, bR: -2, s: 0.95 }, 13, 0.7);
        r.kick = 0;
    }
}

function sneak(t, r) {
    if (t < 0.85) {
        const side = t < 0.4 ? -1 : 1;
        r.set({ s: 0.86, bL: 1.1, bR: 1.1, mc: 0.1, mw: 0.6, gx: side, x: side });
    } else if (t < 1.08) {
        r.set({ s: 1.14, y: -1.5, gy: 1, mc: 0.3, eL: 1.1, eR: 1.1 });
    } else if (t < 6.2) {
        hang(t, r);
    } else if (t < 6.32) {
        r.set({
            rot: Math.PI, grip: 1, legs: 0.4, hatK: 70, eL: 1.45, eR: 1.45, mw: 0.38, mo: 0.42,
            bL: -2, bR: -2, pdy: 1.6,
        });
        r.to('y', 18.2, 8, 0.8);
        r.to('s', 0.8, 9, 0.7);
    } else if (t < 6.52) {
        r.to('y', -1, 9, 0.85);
        r.to('rot', 0, 6.5, 0.9);
        r.to('s', 1.34, 10, 0.7);
        r.set({ grip: 0, eL: 0, eR: 0, mw: 0.5, hatK: 120 });
    } else {
        if (r.hit(6.6)) {
            r.bump('pdy', -45);
            r.bump('prot', 0.06);
            r.bump('s', -6);
        }
        const fidget = 0.35 * Math.sin(t * 11);
        r.set({
            gx: 0.85, gy: -0.75, mw: 0.36, mo: 0.3, bL: -0.7, bR: -0.7, tilt: 0.07 * Math.sin(t * 5.5), blush: 0.6,
            lx: -2.9, ly: -1.1 + fidget, rx: 2.9, ry: -1.1 - fidget,
        });
        if (within(t, 7.75, 8.2))
            r.set({ gx: -0.35, gy: 0 });
        if (t > 8.45)
            r.set({ gx: 0, gy: 0, mc: 1, mw: 1.1, mo: 0 });
    }
    r.blink(2.62, 5.72, 5.9, 7.5, 8.36);
}

function popper(t, r) {
    if (within(t, 0.12, 5.95))
        r.to('popper', 1.12);
    if (t < 0.55) {
        r.set({ gx: -0.75, gy: 0.35, mc: 0.7, lx: -11.2, ly: -4, bL: -0.6, bR: -0.6 });
    } else if (t < 0.98) {
        r.set({ gx: 0.1, bL: -1.3, bR: -0.2, mc: 1, mx: 0.7, blush: 0.6, s: 1.03 });
    } else if (t < BANG) {
        const strain = smooth(t, 0.98, 1.44);
        r.set({ x: 1.3, tilt: 0.05 + 0.13 * strain, s: 1 - 0.17 * strain }, 5, 0.8);
        r.set({ eL: 0, eR: 0, cL: -0.8, cR: -0.8, bL: 1.1, bR: 1.1, mc: -0.35, mw: 0.75, blush: 0.75 });
        r.kick = Math.sin(t * 46) * 0.35 * strain;
    }
    if (within(t, 0.42, BANG)) {
        const strain = smooth(t, 0.98, 1.44);
        r.to('cord', 1);
        r.set({ hold: 1, lx: -11.2, ly: -4, rx: 2 + 3 * strain, ry: -1.9 }, 8, 0.85);
    }
    if (r.hit(BANG)) {
        const [x, y] = r.tip(MUZZLE);
        r.emit('confetti', x, y, 3.4);
        r.emit('pop', x, y, 0.26);
        r.bump('x', 20);
        r.bump('s', 1.5);
        r.bump('pdy', 20);
        r.bump('prot', 0.05);
        r.bump('aim', 9);
    }
    if (within(t, BANG, BANG + 0.3)) {
        r.set({ y: -2.7, s: 1.04, tilt: 0.1 }, 6, 0.7);
        r.set({ eL: 1.3, eR: 1.3, mw: 1, mo: 0.7, bL: -0.7, bR: -0.7, lx: -13.4, ly: -6 });
        r.set({ rx: 11, ry: -8.6 }, 13, 0.7);
    }
    if (within(t, BANG + 0.3, 3.72)) {
        const beat = (t - BANG - 0.3) / 0.46;
        const phase = beat % 1;
        const side = Math.floor(beat) % 2 ? 1 : -1;
        r.to('y', -11.6 * phase * (1 - phase), 12, 0.8);
        r.to('s', phase < 0.18 ? 0.84 : phase < 0.55 ? 1.07 : 1.01, 7, 0.5);
        r.set({ eL: 0, eR: 0, cL: 1.1, cR: 1.1, mc: 1.1, mo: 0.78, mw: 1.15, blush: 1 });
        r.set({ tilt: side * 0.09, x: side * 0.9 });
        r.set({ lx: -13.6, ly: -7, rx: 11 + side * 0.9, ry: -11 }, 7, 0.7);
    }
    if (within(t, 3.72, LAST_POP)) {
        const shake = within(t, 4.1, 4.4) ? Math.sin(t * 40) * 0.8 : 0;
        r.set({ gx: -1, gy: 0.05, tilt: -0.13, mc: 0.2, mw: 0.55, bL: -1.1, bR: 0.3, ly: -3.4, aim: -1.95, s: 0.97 });
        r.to('lx', -12 + shake, 9, 0.8);
    }
    if (r.hit(LAST_POP)) {
        const [x, y] = r.tip(MUZZLE);
        r.emit('confetti', x, y, 2, 1);
        r.bump('pdy', 9);
        r.bump('s', 1);
    }
    if (within(t, LAST_POP, 4.98)) {
        r.set({
            x: 0.8, tilt: 0.07, eL: 1.4, eR: 1.4, bL: -0.9, bR: -0.9, mw: 0.42, mo: 0.42, lx: -12, ly: -4, aim: -2.1,
            rx: 11.2, ry: -8.8, gx: -0.5,
        }, 9, 0.7);
        r.to('y', -1, 7, 0.8);
    }
    if (within(t, 4.98, 6.25)) {
        r.set({ eL: 0, eR: 0, cL: 1.1, cR: 1.1, mc: 1.15, mw: 1.2, mo: t < 5.8 ? 0.6 : 0, blush: 1, tilt: -0.05 });
        r.to('s', 0.97 + 0.035 * Math.sin(t * 25), 8, 0.6);
        r.set({ rx: 5, ry: -1.9 });
    }
    if (t >= 6.25)
        r.set({ mc: 1, blush: 0.7 });
    r.blink(0.5, 3.8, 6.6);
}

function sparkler(t, r) {
    const burning = within(t, 0.9, 5.5);
    if (within(t, 0.1, 6.2))
        r.to('wand', 1);
    if (t < 0.9) {
        r.set({ lx: -12.8, ly: -7.6, aim: -2.5, gx: -0.85, gy: -0.1, bL: -0.8, bR: -0.8, mc: 0.6 });
        if (t > 0.62)
            r.set({ s: 0.92, eL: 0.7, eR: 0.7, mw: 0.7 });
    }
    if (r.hit(0.9)) {
        r.bump('s', 3);
        r.bump('pdy', 7);
    }
    if (burning) {
        const flourish = within(t, 3.3, 4.7);
        const sweep = flourish ? Math.sin((t - 3.3) * TAU * 1.43) : -Math.cos((t - 0.9) * TAU * 0.625);
        const angle = -2.77 + 0.47 * sweep;
        r.to('blaze', 1);
        r.set({ lx: -7.9 + 7 * Math.cos(angle), ly: -4.9 + 7 * Math.sin(angle), aim: angle }, 9, 0.85);
        r.set({ x: 1.6 - 0.9 * sweep, tilt: 0.075 * sweep, s: 1.01 + 0.02 * Math.sin(t * 5) }, 3, 0.8);
        r.set({ gx: -0.8, gy: -0.15 - 0.55 * sweep, mc: 1.05, mw: 1.1, blush: 0.95, bL: -1, bR: -0.8, hatK: 170 });
        r.set({ eL: 1.14, eR: 1.14, rx: 9.8, ry: -4.4 - 0.8 * sweep });
        if (t < 1.35)
            r.set({ eL: 1.35, eR: 1.35, mw: 0.5, mo: 0.36, bL: -1.8, bR: -1.8, rx: 10.8, ry: -8 });
        if (flourish) {
            r.set({ eL: 0, eR: 0, cL: 1.1, cR: 1.1, mo: 0.72, mw: 1.2, rx: 10.9, ry: -10.6 - 0.9 * sweep });
            r.to('y', -0.9 - 0.9 * Math.cos((t - 3.3) * TAU * 1.43), 7, 0.8);
        }
        if (t > 1 && r.hit(Math.floor(t / EMBER_EVERY) * EMBER_EVERY)) {
            const [x, y] = r.tip(WAND);
            r.emit('ember', x, y, 0.72, Math.floor(t / EMBER_EVERY));
        }
    }
    if (within(t, 5.5, 6.2)) {
        r.set({ lx: -13, ly: -6.6, aim: -2.75, gx: -0.85, gy: 0, mc: 0.15, mw: 0.5, bL: -0.9, bR: 0.4, tilt: -0.06 });
    }
    if (t >= 6.2)
        r.set({ eL: t < 7 ? 0 : 1, eR: t < 7 ? 0 : 1, cL: 1.1, cR: 1.1, mc: 1.1, mw: 1.1, blush: 0.9, tilt: 0.05 });
    r.blink(0.5, 2.2, 5.9);
}

function firework(t, r) {
    let sky = null;
    let burst = 0;
    ROCKETS.forEach(([at, x, y], n) => {
        if (r.hit(at))
            r.emit('rocket', x, y, FLIGHT, n);
        if (r.hit(at + FLIGHT)) {
            r.emit('bloom', x, y, 1.7, n);
            r.bump('s', 1);
            r.bump('pdy', 8);
            r.bump('prot', n % 2 ? 0.02 : -0.02);
        }
        if (t >= at)
            sky = x;
        if (t >= at + FLIGHT)
            burst = at + FLIGHT;
    });
    const finale = within(t, 4, 5.9);
    if (sky === null) {
        r.set({ gx: -0.8, gy: 0.2, eL: 1.1, eR: 1.1, bL: -0.7, bR: 0.2, mc: 0.4, tilt: 0.04 });
    } else if (t < 5.9) {
        const lit = burst > 0 && t < burst + 0.95;
        r.set({ gx: clamp((sky - HOME) / 48, -1, -0.5), gy: -0.85, tilt: -0.1, bL: -0.8, bR: -0.8, x: 0.8 });
        if (lit || finale) {
            r.set({ eL: 1.22, eR: 1.22, mc: 1.1, mo: 0.62, mw: 1.05, blush: 0.95, hatK: 190 });
            r.set({ lx: -12.2, ly: -10.4, rx: 11.4, ry: -11.2 }, 8, 0.6);
            r.set({ ls: 1.08, rs: 1.08 });
            if (t < burst + 0.3 && !finale)
                r.set({ y: -2.5, s: 1.05 }, 6, 0.7);
        } else {
            r.set({ eL: 1.12, eR: 1.12, mw: 0.42, mo: 0.26, s: 0.93, blush: 0.6 });
            r.set({ lx: -7.6, ly: -4.6, rx: 7.6, ry: -4.6 });
        }
    }
    if (finale) {
        const beat = (t - 4) / 0.475;
        const phase = beat % 1;
        const side = Math.floor(beat) % 2 ? 1 : -1;
        r.to('y', -11.6 * phase * (1 - phase), 12, 0.8);
        r.to('s', phase < 0.18 ? 0.84 : phase < 0.55 ? 1.06 : 1.01, 7, 0.5);
        r.set({ tilt: side * 0.09 - 0.03, lx: -12 + side * 0.8, rx: 11.2 + side * 0.8, bL: 0, bR: 0 }, 6, 0.7);
        if (t > 4.95)
            r.set({ eL: 0, eR: 0, cL: 1.1, cR: 1.1, mo: 0.8, mw: 1.15 });
    }
    if (t >= 5.9) {
        r.set({ mc: 1.1, mw: 1.1, blush: 1, tilt: 0.06 * Math.sin((t - 5.9) * 4) });
        if (t < 6.75)
            r.set({ eL: 0, eR: 0, cL: 1.1, cR: 1.1, lx: -7.6, ly: -4.4, rx: 7.6, ry: -4.4 });
    }
    r.blink(0.4, 1.96, 6.95);
}

const CLIPS = Object.freeze({
    breathe: { duration: 5, key: 1, run: breathe },
    listen: { duration: 8, key: 3.06, hold: [1.5, 7.5], run: listen },
    read: { duration: 12, key: 6.3, hold: [6.07, 10.32], run: read },
    sleep: { duration: 10.8, key: 4.2, run: sleep },
    dance: { duration: 8, key: 0.72, run: dance },
    smile: { duration: 6.6, key: 2.25, run: smile },
    wink: { duration: 4.6, key: 1.32, run: wink },
    knock: { duration: 6.8, key: 0.98, run: knock },
    sneak: { duration: 9.2, key: 4.1, run: sneak },
    popper: { duration: 7, key: 2.42, run: popper },
    sparkler: { duration: 7.6, key: 2.5, run: sparkler },
    firework: { duration: 7.4, key: 4.72, run: firework },
});

class Tuck {
    constructor(today) {
        this.today = today;
        this.cue = null;
        this.held = false;
        this.turn = 0;
        this.reset();
        this.play('smile');
    }

    reset() {
        this.channels = {};
        for (const key of KEYS) {
            const [rest, frequency, damping] = CHANNELS[key];
            this.channels[key] = { v: rest, d: 0, t: rest, f: frequency, z: damping };
        }
        this.dt = 0;
        this.debt = 0;
        this.yaw = 0;
        this.kick = 0;
        this.flip = 0;
        this.fx = [];
        this.crown = { x: HOME, y: 9.8 };
        this.hat = TAIL_REST.map(([restX, restY]) => {
            const [x, y] = this.at(restX, restY);
            return { x, y, px: x, py: y };
        });
    }

    play(name) {
        if (!Object.prototype.hasOwnProperty.call(CLIPS, name))
            throw new RangeError(`Unknown Tuck animation ${name}`);
        this.name = name;
        this.t = 0;
    }

    follow(cue, { held = true, restart = false } = {}) {
        if (!restart && cue === this.cue && held === this.held)
            return;
        this.cue = cue;
        this.held = held;
        this.turn = 0;
        this.play(this.pose());
    }

    pose() {
        return this.cue === 'idle' ? TUCK_IDLE_CYCLE[0] : this.cue ?? this.name;
    }

    snap(name = this.pose()) {
        this.reset();
        this.play(name);
        while (this.t < CLIPS[name].key)
            this.step(STEP);
    }

    advance(seconds) {
        this.debt += clamp(seconds, 0, MAX_CATCH_UP);
        for (; this.debt >= STEP; this.debt -= STEP)
            this.step(STEP);
    }

    isPeeking() {
        return this.v('rot') > 0.05 || this.v('y') > 1.2;
    }

    isCalm() {
        return ['breathe', 'sleep'].includes(this.name) && this.t > 1.5;
    }

    to(key, target, frequency, damping) {
        const channel = this.channels[key];
        channel.t = target;
        if (frequency)
            channel.f = frequency;
        if (damping)
            channel.z = damping;
    }

    set(targets, frequency, damping) {
        for (const key in targets)
            this.to(key, targets[key], frequency, damping);
    }

    bump(key, velocity) {
        this.channels[key].d += velocity;
    }

    v(key) {
        return this.channels[key].v;
    }

    hit(at) {
        return this.t >= at && this.t - this.dt < at;
    }

    blink(...times) {
        if (times.some(at => within(this.t, at, at + 0.085)))
            this.set({ eL: 0, eR: 0 });
    }

    emit(kind, x, y, life, n = 0) {
        this.fx.push({ kind, x, y, n, age: 0, life });
    }

    at(x, y) {
        const lean = this.v('lean');
        const squash = this.v('s');
        const sx = x * lean / Math.pow(squash, 0.75);
        const sy = y * squash * lean;
        let c = Math.cos(this.v('tilt'));
        let s = Math.sin(this.v('tilt'));
        const tx = sx * c - sy * s;
        const ty = sx * s + sy * c + 8;
        c = Math.cos(this.v('rot'));
        s = Math.sin(this.v('rot'));
        const px = HOME + this.v('x') + tx * c - ty * s;
        const py = FLOOR + this.v('y') - 8 + tx * s + ty * c;
        const rock = this.v('rock') * this.v('sit');
        const cx = CHAIR + this.v('chair');
        const cy = FLOOR - RUNNER;
        c = Math.cos(rock);
        s = Math.sin(rock);
        return [
            cx + RUNNER * rock + (px - cx) * c - (py - cy) * s,
            cy + (px - cx) * s + (py - cy) * c,
        ];
    }

    tip(length) {
        const [x, y] = this.at(this.v('lx'), this.v('ly'));
        const angle = this.v('rot') + this.v('tilt') + this.v('rock') * this.v('sit') + this.v('aim');
        return [x + length * Math.cos(angle), y + length * Math.sin(angle)];
    }

    step(dt) {
        const clip = CLIPS[this.name];
        this.dt = dt;
        this.t += dt;
        if (this.held && clip.hold && this.t >= clip.hold[1])
            this.t -= clip.hold[1] - clip.hold[0];
        else if (this.t >= clip.duration)
            this.finish(clip.duration);
        for (const key of KEYS) {
            const channel = this.channels[key];
            [channel.t, channel.f, channel.z] = CHANNELS[key];
        }
        this.yaw = 0;
        this.kick = 0;
        this.flip = 0;
        CLIPS[this.name].run(this.t, this);
        for (const key of KEYS) {
            const channel = this.channels[key];
            const w = channel.f * TAU;
            channel.d += (w * w * (channel.t - channel.v) - 2 * channel.z * w * channel.d) * dt;
            channel.v += channel.d * dt;
        }
        this.swingHat(dt);
        for (const effect of this.fx)
            effect.age += dt;
        if (this.fx.some(effect => effect.age >= effect.life))
            this.fx = this.fx.filter(effect => effect.age < effect.life);
    }

    finish(duration) {
        if (this.cue !== 'idle') {
            this.t -= duration;
        } else if (this.name === 'breathe') {
            const cycle = tuckIdleCycle(this.today());
            this.turn = (this.turn + 1) % cycle.length;
            this.play(cycle[this.turn]);
        } else {
            this.play('breathe');
        }
    }

    swingHat(dt) {
        const stiffness = this.v('hatK');
        const damp = Math.exp(-6.5 * dt);
        const [rootX, rootY] = this.at(0.2, -16.4);
        this.crown = { x: rootX, y: Math.max(rootY, CROWN_CEILING) };
        this.hat.forEach((bead, i) => {
            const [restX, restY] = this.at(...TAIL_REST[i]);
            const pull = stiffness * (1.5 - i * 0.35);
            const vx = (bead.x - bead.px) * damp;
            const vy = (bead.y - bead.py) * damp;
            bead.px = bead.x;
            bead.py = bead.y;
            bead.x += vx + (restX - bead.x) * pull * dt * dt;
            bead.y += vy + ((restY - bead.y) * pull + TAIL_GRAVITY) * dt * dt;
        });
        for (let pass = 0; pass < 4; pass++) {
            let anchor = { x: this.crown.x, y: this.crown.y };
            this.hat.forEach((bead, i) => {
                const dx = bead.x - anchor.x;
                const dy = bead.y - anchor.y;
                const distance = Math.hypot(dx, dy) || 1;
                const excess = (distance - TAIL_LINK) / distance * (i ? 0.5 : 1);
                bead.x -= dx * excess;
                bead.y -= dy * excess;
                if (i) {
                    anchor.x += dx * excess;
                    anchor.y += dy * excess;
                }
                anchor = bead;
            });
            this.hat.forEach((bead, i) => {
                bead.y = Math.max(bead.y, TAIL_CEILING[i]);
            });
        }
    }
}

export function createTuck({ today = () => new Date() } = {}) {
    return new Tuck(today);
}
