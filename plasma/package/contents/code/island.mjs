import { nextMidnight, startOfDay } from './calendar.mjs';
import { percentOf } from './format.mjs';
import { normalizePins } from './pins.mjs';
import { FLOORS, PAGES, TIMINGS, WIDGETS } from './tokens.mjs';

const RANKS = Object.freeze({ status: 0, notice: 1, elapsed: 2, level: 3 });
const HOLDING_PAGES = new Set(['home', 'media']);
const WAITING_KINDS = new Set(['notice', 'elapsed']);
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60000;
const US_PER_MS = 1000;
const US_PER_SECOND = 1000000;
const MAX_COUNTDOWN_MS = 24 * 60 * MS_PER_MINUTE;
const ELAPSED_ITEM = Object.freeze({ title: 'Time is up', detail: 'Focus countdown finished' });

const finiteOr = (value, fallback) => Number.isFinite(value) ? value : fallback;
const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
const merge = (...parts) => Object.assign({}, ...parts);
const still = state => ({ state, commands: [] });
const persist = countdown => ({ to: 'timer', action: 'persist', countdown });

export function createInitialState() {
    return {
        media: null,
        mediaPausedAt: null,
        expiredMediaId: null,
        countdown: null,
        pinnedApps: [],
        utility: WIDGETS[0],
        visiting: null,
        todos: [],
        clips: [],
        pinned: false,
        hovered: false,
        suppressed: false,
        openAt: null,
        closeAt: null,
        guardUntil: null,
        side: null,
        drag: null,
        overview: false,
        fullscreen: false,
        menuOpen: false,
        open: null,
        floor: 0,
        floorGuardUntil: null,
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
    const holds = state.hovered && !blocked(state) && canWait(passing);
    return merge(state, {
        held: holds,
        openAt: null,
        passing: merge(passing, { until: holds ? null : at + passing.remainingMs }),
    });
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
        : state.queue.map((item, atIndex) => atIndex === index ? passing : item);
    return merge(state, { queue: trimQueue(queue) });
}

function suspendPassing(state, at) {
    const { passing } = state;
    if (passing === null)
        return state;
    const cleared = merge(state, { passing: null });
    const remainingMs = remainingDwell(passing, at);
    if (!canWait(passing) || remainingMs <= 0)
        return cleared;
    return merge(cleared, {
        queue: trimQueue([merge(passing, { remainingMs, until: null }), ...state.queue]),
    });
}

function replacesFront(front, incoming) {
    return front.kind === incoming.kind &&
        (incoming.kind !== 'notice' || front.item.id === incoming.item.id);
}

function outranksFront(state, incoming) {
    if (isHeld(state) && incoming.kind !== 'level')
        return false;
    return incoming.rank > state.passing.rank;
}

function admit(state, incoming, at) {
    if (state.open !== null)
        return canWait(incoming) ? enqueue(state, incoming) : state;
    if (state.passing === null || replacesFront(state.passing, incoming))
        return present(state, incoming, at);
    if (outranksFront(state, incoming))
        return present(suspendPassing(state, at), incoming, at);
    return canWait(incoming) ? enqueue(state, incoming) : state;
}

function promoteQueue(state, at) {
    if (state.passing !== null || state.open !== null || state.queue.length === 0)
        return state;
    const next = state.queue.reduce((best, waiting) => waiting.rank > best.rank ? waiting : best);
    return present(merge(state, { queue: state.queue.filter(waiting => waiting !== next) }), next, at);
}

export function countdownRemaining(countdown, at) {
    if (countdown === null)
        return 0;
    return countdown.tag === 'running'
        ? Math.max(0, countdown.endsAt - at)
        : Math.max(0, countdown.remainingMs);
}

function finishCountdown(state, at) {
    if (state.countdown === null || countdownRemaining(state.countdown, at) > 0)
        return still(state);
    const finished = merge(state, state.open ? closed(state) : {}, { countdown: null });
    return {
        state: admit(finished, createPassing('elapsed', ELAPSED_ITEM), at),
        commands: [{ to: 'timer', action: 'complete' }, persist(null)],
    };
}

function expirePassing(state, at) {
    const until = state.passing?.until ?? null;
    return until !== null && until <= at ? merge(state, { passing: null }) : state;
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
    return merge(state, { media: null, mediaPausedAt: null, expiredMediaId: state.media.id });
}

function blocked(state) {
    return state.overview || state.fullscreen || state.menuOpen || Boolean(state.drag);
}

function closed(state) {
    return {
        open: null, floor: 0, floorGuardUntil: null, visiting: null, pinned: false, held: false, openAt: null, closeAt: null,
        guardUntil: null, suppressed: state.hovered,
    };
}

function openPreferred(state, side, at, pinned) {
    if (state.media && (!state.countdown || side !== 'right'))
        return openCard(state, 'media', at, { pinned });
    if (state.countdown)
        return openCard(state, 'utility', at, { pinned, visiting: 'timer' });
    return openCard(state, 'home', at, { pinned });
}

function canPreview(state) {
    return state.hovered && !state.suppressed && !blocked(state) && !state.open && !state.passing;
}

function settle(state, at) {
    const finished = finishCountdown(expirePassing(state, at), at);
    let next = promoteQueue(expireMedia(finished.state, at), at);
    if (next.held && !next.passing && !HOLDING_PAGES.has(next.open))
        next = merge(next, { held: false });
    if (next.closeAt !== null && next.closeAt <= at)
        next = merge(next, closed(next));
    if (next.openAt !== null && !canPreview(next))
        next = merge(next, { openAt: null });
    if (next.openAt !== null && next.openAt <= at)
        next = openPreferred(next, next.side, at, false);
    return { state: next, commands: finished.commands };
}

function normalizeMedia(media, at) {
    return merge(media, {
        playing: Boolean(media.playing),
        lengthUs: Math.max(0, finiteOr(media.lengthUs, 0)),
        positionUs: Math.max(0, finiteOr(media.positionUs, 0)),
        rate: finiteOr(media.rate, 1),
        sampledAt: finiteOr(media.sampledAt, at),
    });
}

function senseMedia(state, media, at) {
    if (!media) {
        return merge(state, {
            media: null,
            mediaPausedAt: null,
            expiredMediaId: null,
            held: isHeld(state),
            closeAt: state.open && !state.pinned && !state.hovered
                ? state.closeAt ?? at + TIMINGS.hoverCloseGraceMs : null,
        });
    }
    const next = normalizeMedia(media, at);
    if (next.playing)
        return merge(state, { media: next, mediaPausedAt: null, expiredMediaId: null });
    if (state.expiredMediaId !== null && state.expiredMediaId === next.id)
        return state;
    const stillPaused = state.media?.id === next.id && state.mediaPausedAt !== null;
    return merge(state, {
        media: next,
        mediaPausedAt: stillPaused ? state.mediaPausedAt : at,
        expiredMediaId: null,
    });
}

function retract(state, id) {
    const matches = passing => passing !== null && passing.item.id === id &&
        (passing.kind === 'notice' || passing.kind === 'status');
    const removed = matches(state.passing);
    return merge(state, {
        passing: removed ? null : state.passing,
        suppressed: removed ? state.hovered : state.suppressed,
        queue: state.queue.filter(waiting => !matches(waiting)),
    });
}

function sense(state, signal, at) {
    switch (signal.tag) {
    case 'media':
        return senseMedia(state, signal.media, at);
    case 'countdown':
        return merge(state, { countdown: signal.countdown ?? null });
    case 'pins':
        return merge(state, { pinnedApps: normalizePins(signal.ids) });
    case 'utility':
        return WIDGETS.includes(signal.widget) ? merge(state, { utility: signal.widget }) : state;
    case 'todos':
        return merge(state, { todos: signal.items });
    case 'clips':
        return merge(state, { clips: signal.ids });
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

function openCard(state, page, at, { pinned = true, visiting = null, floor = 0 } = {}) {
    if (blocked(state) || !PAGES.includes(page))
        return state;
    return merge(suspendPassing(state, at), {
        open: page, floor, visiting, pinned, held: false, openAt: null,
        floorGuardUntil: floor === state.floor ? state.floorGuardUntil : at + TIMINGS.floorGuardMs,
        closeAt: pinned || state.hovered ? null : at + TIMINGS.hoverCloseGraceMs,
        guardUntil: pinned || state.open ? null : at + TIMINGS.clickGuardMs,
    });
}

function turnPage(state, direction, at) {
    if (state.open === null)
        return state;
    const index = PAGES.indexOf(state.open) + Math.sign(direction);
    return PAGES[index] && PAGES[index] !== state.open
        ? openCard(state, PAGES[index], at, { pinned: state.pinned })
        : state;
}

function goToPage(state, page, at) {
    if (state.open === null || page === state.open && state.floor === 0)
        return state;
    return openCard(state, page, at, { pinned: state.pinned });
}

function turnFloor(state, requested, at) {
    if (state.open !== 'home' || !Number.isInteger(requested))
        return state;
    const floor = clamp(requested, 0, FLOORS.length - 1);
    return floor === state.floor ? state : openCard(state, 'home', at, { pinned: state.pinned, floor });
}

function closeCard(state) {
    return merge(state, closed(state), { passing: null });
}

function enter(state, gesture, at) {
    const next = merge(state, { hovered: true, closeAt: null, side: gesture.side });
    if (blocked(next) || gesture.buttons || next.suppressed)
        return merge(next, { suppressed: true, openAt: null });
    if (next.passing && canWait(next.passing)) {
        const remainingMs = remainingDwell(next.passing, at);
        return merge(next, { held: true, passing: merge(next.passing, { remainingMs, until: null }) });
    }
    if (!canPreview(next))
        return next;
    return merge(next, { openAt: next.openAt ?? at + TIMINGS.hoverOpenMs });
}

function leave(state, gesture, at) {
    const next = merge(state, { hovered: false, suppressed: false, openAt: null });
    if (isHeld(state)) {
        const remainingMs = Math.max(state.passing.remainingMs, TIMINGS.hoverCloseGraceMs);
        return present(next, merge(state.passing, { remainingMs }), at);
    }
    if (!state.open || state.pinned || state.held)
        return next;
    const closeAt = at + (gesture.vacated ? TIMINGS.shrinkGraceMs : TIMINGS.hoverCloseGraceMs);
    return merge(next, { closeAt: Math.min(state.closeAt ?? closeAt, closeAt) });
}

function resetInteraction(state, gesture, at) {
    const next = merge(state, closed(state), { hovered: gesture.inside ?? state.hovered });
    next.suppressed = next.hovered;
    if (isHeld(state))
        next.passing = merge(state.passing, { until: at + state.passing.remainingMs });
    return next;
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
        state: merge(state, { media: merge(media, { positionUs, sampledAt: at }) }),
        commands: [{ to: 'media', action: 'seek', positionUs }],
    };
}

function skipMedia(state, seconds, at) {
    const { media } = state;
    if (!media?.canSeek || !Number.isFinite(seconds) || seconds === 0)
        return still(state);
    if (media.lengthUs <= 0) {
        const offsetUs = Math.round(seconds * US_PER_SECOND);
        return { state, commands: [{ to: 'media', action: 'skip', positionUs: null, offsetUs }] };
    }
    const fromUs = mediaPosition(media, at);
    const positionUs = Math.round(clamp(fromUs + seconds * US_PER_SECOND, 0, media.lengthUs));
    return {
        state: merge(state, { media: merge(media, { positionUs, sampledAt: at }) }),
        commands: [{ to: 'media', action: 'skip', positionUs, offsetUs: Math.round(positionUs - fromUs) }],
    };
}

function hold(state, active, at) {
    if (!HOLDING_PAGES.has(state.open) || state.passing)
        return state;
    return merge(state, {
        held: Boolean(active),
        closeAt: active || state.pinned || state.hovered ? null : at + TIMINGS.hoverCloseGraceMs,
    });
}

function changeCountdown(state, countdown) {
    return { state: merge(state, { countdown }), commands: [persist(countdown)] };
}

function startCountdown(state, minutes, at) {
    if (!Number.isFinite(minutes) || minutes <= 0)
        return still(state);
    const durationMs = Math.min(minutes * MS_PER_MINUTE, MAX_COUNTDOWN_MS);
    const acknowledged = merge(state, {
        passing: state.passing?.kind === 'elapsed' ? null : state.passing,
        queue: state.queue.filter(waiting => waiting.kind !== 'elapsed'),
    });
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
    case 'environment': {
        const { overview, fullscreen, menuOpen } = gesture;
        return still(merge(resetInteraction(state, gesture, at), { overview, fullscreen, menuOpen }));
    }
    case 'drag':
        return still(merge(resetInteraction(state, gesture, at), { drag: gesture.item ?? null }));
    case 'press':
        if (gesture.target === 'calendar')
            return { state: closeCard(state), commands: [{ to: 'calendar', action: 'toggle' }] };
        if (gesture.target === 'backdrop' || gesture.target === 'close')
            return still(closeCard(state));
        return still(state.open
            ? openCard(state, state.open, at, { visiting: state.visiting, floor: state.floor })
            : openPreferred(state, gesture.side ?? state.side, at, true));
    case 'open':
        return still(openCard(state, gesture.kind, at));
    case 'swipe':
        return still(turnPage(state, gesture.step, at));
    case 'go':
        return still(goToPage(state, gesture.page, at));
    case 'floor':
        return still(turnFloor(state, gesture.floor, at));
    case 'toggle':
        return still(state.open ? closeCard(state) : openPreferred(state, null, at, true));
    case 'demote':
        return still(state.hovered ? merge(state, { pinned: false }) : closeCard(state));
    case 'close':
        return still(closeCard(state));
    case 'activate-notice':
        if (state.passing?.kind !== 'notice' || state.passing.item.id !== gesture.id)
            return still(state);
        return {
            state: closeCard(state),
            commands: [{ to: 'notifications', action: 'activate', id: gesture.id }],
        };
    case 'dismiss':
        return still(state.passing ? merge(state, { held: false, passing: null, suppressed: state.hovered })
            : closeCard(state));
    case 'enter':
        return still(enter(state, gesture, at));
    case 'leave':
        return still(leave(state, gesture, at));
    case 'hold':
        return still(hold(state, gesture.active, at));
    case 'media':
        return commandMedia(state, gesture.action);
    case 'seek':
        return seekMedia(state, gesture.positionUs, at);
    case 'skip':
        return skipMedia(state, gesture.seconds, at);
    case 'timer':
        return controlTimer(state, gesture, at);
    case 'wind':
        return adjustCountdown(state, gesture.minutes, at);
    default:
        return still(state);
    }
}

function part(state) {
    return merge(createInitialState(), {
        countdown: state.countdown,
        expiredMediaId: state.expiredMediaId,
    });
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

function cardFace(state, countdown, at) {
    const { media, open } = state;
    const minute = at - at % MS_PER_MINUTE;
    switch (open) {
    case 'calendar':
        return { tag: open, today: startOfDay(at) };
    case 'apps':
        return { tag: open, ids: state.pinnedApps };
    case 'home':
        return state.floor === 0 ? { tag: open, floor: 0, minute } : { tag: open, floor: state.floor };
    case 'notifications':
        return { tag: open, minute };
    case 'media':
        return {
            tag: open,
            media,
            positionUs: media ? mediaPosition(media, at) : 0,
            lengthUs: media?.lengthUs ?? 0,
        };
    case 'settings':
        return { tag: open, widget: state.utility };
    default:
        return merge({ tag: open }, utilityView(state, countdown));
    }
}

function utilityView(state, countdown) {
    const widget = state.visiting ?? state.utility;
    if (widget === 'todo')
        return { widget, items: state.todos };
    if (widget === 'clipboard')
        return { widget, ids: state.clips };
    return { widget, remainingMs: countdown?.remainingMs ?? 0, running: countdown?.running ?? false };
}

function computeFace(state, at) {
    const { media, open, passing } = state;
    if (state.drag)
        return merge(state.drag, { tag: 'drop' });
    const countdown = countdownView(state.countdown, at);
    if (passing !== null)
        return passingFace(passing);
    if (open !== null)
        return cardFace(state, countdown, at);
    const base = media ? (countdown ? 'split' : 'compact-media') : (countdown ? 'compact-timer' : 'idle');
    if (canPreview(state))
        return { tag: 'peek', base, media, countdown };
    return base === 'idle' ? { tag: base } : { tag: base, media, countdown };
}

function countdownTickAt(state, face, at) {
    if (state.fullscreen || state.countdown?.tag !== 'running' ||
        !(face.countdown || face.widget === 'timer' && face.tag === 'utility'))
        return null;
    const remainingMs = countdownRemaining(state.countdown, at);
    const nextSecond = Math.ceil(remainingMs / MS_PER_SECOND) - 1;
    return state.countdown.endsAt - nextSecond * MS_PER_SECOND;
}

function mediaTickAt(face, at) {
    if (face.tag !== 'media' || !face.media?.playing || face.media.rate <= 0)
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
        state.fullscreen ? null : mediaTickAt(face, at),
        face.minute === undefined ? null : face.minute + MS_PER_MINUTE,
        face.tag === 'calendar' ? nextMidnight(at) : null,
        state.openAt,
        state.closeAt,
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

function releaseNotices(previous, next, commands) {
    if (previous.passing?.kind !== 'notice' && !previous.queue.length)
        return;
    for (const entry of [previous.passing, ...previous.queue]) {
        if (entry?.kind !== 'notice')
            continue;
        const { id } = entry.item;
        const matches = item => item?.kind === 'notice' && item.item.id === id;
        if (!matches(next.passing) && !next.queue.some(matches) &&
            !commands.some(command => command.to === 'notifications' && command.id === id))
            commands.push({ to: 'notifications', action: 'release', id });
    }
}

export function step(state, event) {
    const { at } = event;
    if (event.type === 'part')
        return finishStep(part(state), at, []);
    const replacesCountdown = event.type === 'sense' && event.signal.tag === 'countdown';
    const before = replacesCountdown ? still(state) : settle(state, at);
    const applied = applyEvent(before.state, event);
    const after = settle(applied.state, at);
    const commands = [...before.commands, ...applied.commands, ...after.commands];
    releaseNotices(state, after.state, commands);
    return finishStep(after.state, at, commands);
}
