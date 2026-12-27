import { percentOf } from './format.js';
import { TIMINGS } from './tokens.js';

const RANKS = Object.freeze({ status: 0, notice: 1, elapsed: 2, level: 3 });
const WAITING_KINDS = new Set(['notice', 'elapsed']);
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60000;
const US_PER_MS = 1000;
const MAX_COUNTDOWN_MS = 24 * 60 * MS_PER_MINUTE;
const ELAPSED_ITEM = Object.freeze({ title: 'Time is up', detail: 'Focus countdown finished' });

const finiteOr = (value, fallback) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const still = state => ({ state, commands: [] });
const persist = countdown => ({ to: 'timer', action: 'persist', countdown });

export function createInitialState() {
    return {
        media: null,
        mediaPausedAt: null,
        expiredMediaId: null,
        countdown: null,
        unread: false,
        open: null,
        held: false,
        passing: null,
        queue: [],
    };
}

function dwellOf(kind, item) {
    if (kind === 'level')
        return TIMINGS.levelDwellMs;
    if (kind === 'status')
        return TIMINGS.statusDwellMs;
    if (kind === 'elapsed')
        return TIMINGS.elapsedDwellMs;
    return item.dwellMs > 0 && Number.isFinite(item.dwellMs)
        ? item.dwellMs
        : TIMINGS.noticeDwellMs;
}

function createPassing(kind, item) {
    return { kind, rank: RANKS[kind], item, remainingMs: dwellOf(kind, item), until: null };
}

const canWait = passing => WAITING_KINDS.has(passing.kind);

const isHeld = state => state.held && state.passing !== null && canWait(state.passing);

function remainingDwell(passing, at) {
    return passing.until === null ? passing.remainingMs : Math.max(0, passing.until - at);
}

function present(state, passing, at) {
    const holds = state.held && canWait(passing);
    return {
        ...state,
        passing: { ...passing, until: holds ? null : at + passing.remainingMs },
    };
}

function trimQueue(queue) {
    const trimmed = [...queue];
    while (trimmed.length > TIMINGS.maxQueueLength) {
        const oldestNotice = trimmed.findIndex(waiting => waiting.kind === 'notice');
        trimmed.splice(Math.max(0, oldestNotice), 1);
    }
    return trimmed;
}

function enqueue(state, passing) {
    const index = state.queue.findIndex(waiting =>
        waiting.kind === passing.kind && waiting.item.id === passing.item.id);
    const queue = index < 0
        ? [...state.queue, passing]
        : state.queue.with(index, passing);
    return { ...state, queue: trimQueue(queue) };
}

function suspendPassing(state, at) {
    const { passing } = state;
    if (passing === null)
        return state;
    const cleared = { ...state, passing: null };
    const remainingMs = remainingDwell(passing, at);
    if (!canWait(passing) || remainingMs <= 0)
        return cleared;
    return { ...cleared, queue: trimQueue([{ ...passing, remainingMs, until: null }, ...state.queue]) };
}

function replacesFront(front, incoming) {
    return front.kind === incoming.kind &&
        (incoming.kind !== 'notice' || front.item.id === incoming.item.id);
}

function cardBlocks(state, incoming) {
    return state.open !== null && incoming.kind !== 'elapsed';
}

function outranksFront(state, incoming) {
    if (isHeld(state) && incoming.kind !== 'level')
        return false;
    return incoming.rank > state.passing.rank;
}

function admit(state, incoming, at) {
    if (cardBlocks(state, incoming))
        return canWait(incoming) ? enqueue(state, incoming) : state;
    if (state.passing === null || replacesFront(state.passing, incoming))
        return present(state, incoming, at);
    if (outranksFront(state, incoming))
        return present(suspendPassing(state, at), incoming, at);
    return canWait(incoming) ? enqueue(state, incoming) : state;
}

function promoteQueue(state, at) {
    if (state.passing !== null)
        return state;
    const eligible = state.queue.filter(waiting => !cardBlocks(state, waiting));
    if (eligible.length === 0)
        return state;
    const next = eligible.reduce((best, waiting) => waiting.rank > best.rank ? waiting : best);
    return present({ ...state, queue: state.queue.filter(waiting => waiting !== next) }, next, at);
}

function countdownRemaining(countdown, at) {
    if (countdown === null)
        return 0;
    return countdown.tag === 'running'
        ? Math.max(0, countdown.endsAt - at)
        : Math.max(0, countdown.remainingMs);
}

function finishCountdown(state, at) {
    if (state.countdown === null || countdownRemaining(state.countdown, at) > 0)
        return still(state);
    const finished = {
        ...state,
        countdown: null,
        open: state.open === 'countdown' ? null : state.open,
    };
    return {
        state: admit(finished, createPassing('elapsed', ELAPSED_ITEM), at),
        commands: [{ to: 'timer', action: 'complete' }, persist(null)],
    };
}

function expirePassing(state, at) {
    const until = state.passing?.until ?? null;
    return until !== null && until <= at ? { ...state, passing: null } : state;
}

function mediaExpiresAt(state) {
    if (state.media === null || state.mediaPausedAt === null || state.open === 'media')
        return null;
    return state.mediaPausedAt + TIMINGS.mediaPauseExpiryMs;
}

function expireMedia(state, at) {
    const expiresAt = mediaExpiresAt(state);
    if (expiresAt === null || expiresAt > at)
        return state;
    return { ...state, media: null, mediaPausedAt: null, expiredMediaId: state.media.id };
}

function releaseHoldAtRest(state) {
    const atRest = state.passing === null && state.open === null &&
        state.media === null && state.countdown === null;
    return atRest && state.held ? { ...state, held: false } : state;
}

function settle(state, at) {
    const finished = finishCountdown(expirePassing(state, at), at);
    const promoted = promoteQueue(expireMedia(finished.state, at), at);
    return { state: releaseHoldAtRest(promoted), commands: finished.commands };
}

function normalizeMedia(media, at) {
    return {
        ...media,
        playing: Boolean(media.playing),
        lengthUs: Math.max(0, finiteOr(media.lengthUs, 0)),
        positionUs: Math.max(0, finiteOr(media.positionUs, 0)),
        rate: finiteOr(media.rate, 1),
        sampledAt: finiteOr(media.sampledAt, at),
    };
}

function senseMedia(state, media, at) {
    if (!media) {
        return {
            ...state,
            media: null,
            mediaPausedAt: null,
            expiredMediaId: null,
            open: state.open === 'media' ? null : state.open,
        };
    }
    const next = normalizeMedia(media, at);
    if (next.playing)
        return { ...state, media: next, mediaPausedAt: null, expiredMediaId: null };
    if (state.expiredMediaId !== null && state.expiredMediaId === next.id)
        return state;
    const stillPaused = state.media?.id === next.id && state.mediaPausedAt !== null;
    return {
        ...state,
        media: next,
        mediaPausedAt: stillPaused ? state.mediaPausedAt : at,
        expiredMediaId: null,
    };
}

function retract(state, id) {
    const matches = passing => passing !== null && passing.item.id === id &&
        (passing.kind === 'notice' || passing.kind === 'status');
    return {
        ...state,
        passing: matches(state.passing) ? null : state.passing,
        queue: state.queue.filter(waiting => !matches(waiting)),
    };
}

function sense(state, signal, at) {
    switch (signal.tag) {
    case 'media':
        return senseMedia(state, signal.media, at);
    case 'countdown':
        return { ...state, countdown: signal.countdown ?? null };
    case 'unread':
        return { ...state, unread: Boolean(signal.unread) };
    case 'level':
    case 'status':
    case 'notice':
        return admit(state, createPassing(signal.tag, signal), at);
    case 'retract':
        return retract(state, signal.id);
    default:
        return state;
    }
}

function openCard(state, kind, at) {
    if (kind !== 'countdown' && (kind !== 'media' || state.media === null))
        return state;
    const cleared = state.passing?.kind === 'notice'
        ? suspendPassing(state, at)
        : { ...state, passing: null };
    return { ...cleared, open: kind };
}

function closeCard(state) {
    return state.open === null ? { ...state, passing: null } : { ...state, open: null };
}

function dismiss(state) {
    return state.passing === null ? { ...state, open: null } : { ...state, passing: null };
}

function toggleCard(state, at) {
    if (state.open !== null)
        return { ...state, open: null };
    return openCard(state, state.media?.playing ? 'media' : 'countdown', at);
}

function press(state, target, at) {
    switch (target) {
    case 'lead':
        return still(openCard(state, 'media', at));
    case 'trail': {
        const mediaOnly = state.countdown === null && state.media !== null;
        return still(openCard(state, mediaOnly ? 'media' : 'countdown', at));
    }
    case 'clock':
        return {
            state: { ...state, open: null },
            commands: [{ to: 'calendar', action: 'toggle' }],
        };
    case 'backdrop':
    case 'close':
        return still(closeCard(state));
    default:
        return still(state);
    }
}

function hold(state, at) {
    if (state.held)
        return state;
    const held = { ...state, held: true };
    if (!isHeld(held))
        return held;
    const remainingMs = remainingDwell(state.passing, at);
    return { ...held, passing: { ...state.passing, remainingMs, until: null } };
}

function release(state, at) {
    if (!isHeld(state))
        return { ...state, held: false };
    const remainingMs = Math.max(state.passing.remainingMs, TIMINGS.hoverCloseGraceMs);
    return present({ ...state, held: false }, { ...state.passing, remainingMs }, at);
}

function commandMedia(state, action) {
    const { media } = state;
    const allowed = media !== null && (
        action === 'toggle' ||
        action === 'raise' ||
        (action === 'next' && media.canNext) ||
        (action === 'previous' && media.canPrev));
    return { state, commands: allowed ? [{ to: 'media', action }] : [] };
}

function seekMedia(state, requestedUs, at) {
    const { media } = state;
    if (!media?.canSeek || media.lengthUs <= 0 || !Number.isFinite(requestedUs))
        return still(state);
    const positionUs = Math.round(clamp(requestedUs, 0, media.lengthUs));
    return {
        state: { ...state, media: { ...media, positionUs, sampledAt: at } },
        commands: [{ to: 'media', action: 'seek', positionUs }],
    };
}

function changeCountdown(state, countdown) {
    return { state: { ...state, countdown }, commands: [persist(countdown)] };
}

function startCountdown(state, minutes, at) {
    if (!Number.isFinite(minutes) || minutes <= 0)
        return still(state);
    const durationMs = Math.min(minutes * MS_PER_MINUTE, MAX_COUNTDOWN_MS);
    const acknowledged = {
        ...state,
        passing: state.passing?.kind === 'elapsed' ? null : state.passing,
        queue: state.queue.filter(waiting => waiting.kind !== 'elapsed'),
    };
    return changeCountdown(acknowledged, { tag: 'running', endsAt: at + durationMs });
}

function adjustCountdown(state, minutes, at) {
    if (state.countdown === null || !Number.isFinite(minutes) || minutes === 0)
        return still(state);
    const remainingMs = Math.min(
        countdownRemaining(state.countdown, at) + minutes * MS_PER_MINUTE,
        MAX_COUNTDOWN_MS);
    if (remainingMs <= 0)
        return changeCountdown(state, null);
    return changeCountdown(state, state.countdown.tag === 'running'
        ? { tag: 'running', endsAt: at + remainingMs }
        : { tag: 'paused', remainingMs });
}

function controlTimer(state, { action, minutes }, at) {
    const { countdown } = state;
    if (action === 'start')
        return startCountdown(state, minutes, at);
    if (countdown === null)
        return still(state);
    if (action === 'add')
        return adjustCountdown(state, minutes, at);
    if (action === 'stop')
        return changeCountdown(state, null);
    const remainingMs = countdownRemaining(countdown, at);
    if (action === 'pause' && countdown.tag === 'running')
        return changeCountdown(state, { tag: 'paused', remainingMs });
    if (action === 'resume' && countdown.tag === 'paused')
        return changeCountdown(state, { tag: 'running', endsAt: at + remainingMs });
    return still(state);
}

function touch(state, gesture, at) {
    switch (gesture.tag) {
    case 'press':
        return press(state, gesture.target, at);
    case 'open':
        return still(openCard(state, gesture.kind, at));
    case 'toggle':
        return still(toggleCard(state, at));
    case 'close':
        return still(closeCard(state));
    case 'dismiss':
        return still(dismiss(state));
    case 'enter':
        return still(hold(state, at));
    case 'leave':
        return still(release(state, at));
    case 'media':
        return commandMedia(state, gesture.action);
    case 'seek':
        return seekMedia(state, gesture.positionUs, at);
    case 'timer':
        return controlTimer(state, gesture, at);
    case 'wind':
        return adjustCountdown(state, gesture.minutes, at);
    default:
        return still(state);
    }
}

function part(state) {
    return {
        ...createInitialState(),
        countdown: state.countdown,
        expiredMediaId: state.expiredMediaId,
    };
}

function mediaPosition(media, at) {
    const elapsedUs = media.playing
        ? Math.max(0, at - media.sampledAt) * US_PER_MS * media.rate
        : 0;
    return clamp(media.positionUs + elapsedUs, 0, media.lengthUs);
}

function countdownView(countdown, at) {
    if (countdown === null)
        return null;
    return {
        tag: 'countdown',
        remainingMs: countdownRemaining(countdown, at),
        running: countdown.tag === 'running',
    };
}

function passingFace({ kind, item }) {
    switch (kind) {
    case 'level': {
        const { icon, label, value, maxLevel } = item;
        return { tag: kind, icon, label, value, maxLevel, percent: percentOf(value, maxLevel) };
    }
    case 'status': {
        const { id, icon, label, figure, tone } = item;
        return { tag: kind, id, icon, label, figure, tone };
    }
    case 'notice': {
        const { id, icon, title, body, tone } = item;
        return { tag: kind, id, icon, title, body, tone };
    }
    default:
        return { tag: 'elapsed', title: item.title, detail: item.detail };
    }
}

function computeFace(state, at) {
    const { media, open, passing, unread } = state;
    const countdown = countdownView(state.countdown, at);
    if (passing !== null)
        return passingFace(passing);
    if (open === 'media') {
        return {
            tag: 'media',
            media,
            countdown,
            positionUs: mediaPosition(media, at),
            lengthUs: media.lengthUs,
        };
    }
    if (open === 'countdown') {
        return {
            tag: 'countdown',
            remainingMs: countdown?.remainingMs ?? 0,
            running: countdown?.running ?? false,
            media,
        };
    }
    if (media === null && countdown === null)
        return { tag: 'rest' };
    return {
        tag: 'compact',
        lead: media === null ? null : { ...media, tag: 'media' },
        trail: countdown,
        unread,
    };
}

function countdownTickAt(state, face, at) {
    if (state.countdown?.tag !== 'running' || !['compact', 'countdown', 'media'].includes(face.tag))
        return null;
    const remainingMs = countdownRemaining(state.countdown, at);
    const nextSecond = Math.ceil(remainingMs / MS_PER_SECOND) - 1;
    return state.countdown.endsAt - nextSecond * MS_PER_SECOND;
}

function mediaTickAt(face, at) {
    if (face.tag !== 'media' || !face.media.playing || face.media.rate <= 0)
        return null;
    if (face.positionUs >= face.lengthUs)
        return null;
    const positionMs = face.positionUs / US_PER_MS;
    const untilNextSecond = MS_PER_SECOND - positionMs % MS_PER_SECOND;
    return at + Math.max(1, Math.ceil(untilNextSecond / face.media.rate));
}

function computeWakeAt(state, face, at) {
    const candidates = [
        state.passing?.until ?? null,
        mediaExpiresAt(state),
        state.countdown?.tag === 'running' ? state.countdown.endsAt : null,
        countdownTickAt(state, face, at),
        mediaTickAt(face, at),
    ].filter(candidate => candidate !== null);
    return candidates.length === 0 ? null : Math.min(...candidates);
}

function finishStep(state, at, commands) {
    const face = computeFace(state, at);
    return { state, face, wakeAt: computeWakeAt(state, face, at), commands };
}

function applyEvent(state, event) {
    if (event.type === 'sense')
        return still(sense(state, event.signal, event.at));
    if (event.type === 'touch')
        return touch(state, event.gesture, event.at);
    return still(state);
}

export function step(state, event) {
    const { at } = event;
    if (event.type === 'part')
        return finishStep(part(state), at, []);
    const replacesCountdown = event.type === 'sense' && event.signal.tag === 'countdown';
    const before = replacesCountdown ? still(state) : settle(state, at);
    const applied = applyEvent(before.state, event);
    const after = settle(applied.state, at);
    return finishStep(after.state, at, [
        ...before.commands,
        ...applied.commands,
        ...after.commands,
    ]);
}
