import { createConductor } from '../extension/core/conductor.js';
import {
    clampText,
    formatClockDuration,
    formatPercent,
    formatSignedRemaining,
} from '../extension/core/format.js';
import { computeLayout } from '../extension/core/geometry.js';
import { createInitialState, step } from '../extension/core/island.js';
import { TIMINGS } from '../extension/core/tokens.js';
import { Scope } from '../extension/shell/scope.js';

const tests = [];
const test = (name, run) => tests.push({ name, run });

const canonical = value => JSON.stringify(value, (_key, nested) =>
    nested && typeof nested === 'object' && !Array.isArray(nested)
        ? Object.fromEntries(Object.entries(nested).sort(([a], [b]) => a < b ? -1 : 1))
        : nested);

function ok(condition, message) {
    if (!condition)
        throw new Error(message);
}

function equal(actual, expected, message = 'values differ') {
    ok(canonical(actual) === canonical(expected),
        `${message}\n  actual:   ${canonical(actual)}\n  expected: ${canonical(expected)}`);
}

const print = typeof globalThis.print === 'function' ? globalThis.print : console.log;

const START = 1_000_000;
const MINUTE = 60_000;

const song = (overrides = {}) => ({
    id: 'player|track-1',
    title: 'Song',
    artist: 'Artist',
    artUrl: '',
    playing: true,
    canNext: true,
    canPrev: true,
    canSeek: true,
    lengthUs: 200_000_000,
    positionUs: 10_000_000,
    rate: 1,
    sampledAt: START,
    ...overrides,
});
const mediaSignal = overrides => ({ tag: 'media', media: song(overrides) });
const runningSignal = endsAt => ({ tag: 'countdown', countdown: { tag: 'running', endsAt } });
const pausedSignal = remainingMs => ({ tag: 'countdown', countdown: { tag: 'paused', remainingMs } });
const level = (value = 0.5) =>
    ({ tag: 'level', icon: 'audio-volume-high-symbolic', label: 'Volume', value, maxLevel: 1 });
const status = (id = 'power') =>
    ({ tag: 'status', id, icon: 'battery-good-symbolic', label: 'Charging', figure: '80%', tone: 'positive' });
const notice = (id = 'n1', extra = {}) =>
    ({ tag: 'notice', id, icon: 'dialog-information-symbolic', title: id, body: 'Body', tone: 'neutral', ...extra });

function island(state = createInitialState(), at = START) {
    const driver = { state, at, face: null, wakeAt: null, commands: [] };
    const run = event => {
        Object.assign(driver, step(driver.state, { ...event, at: driver.at }));
        return driver;
    };
    driver.sense = signal => run({ type: 'sense', signal });
    driver.touch = gesture => run({ type: 'touch', gesture });
    driver.wake = () => run({ type: 'wake' });
    driver.part = () => run({ type: 'part' });
    driver.after = ms => {
        driver.at += ms;
        return driver;
    };
    driver.wakeAfter = ms => driver.after(ms).wake();
    return driver;
}

function withElapsed() {
    return island().sense(runningSignal(START + 100)).wakeAfter(100);
}

test('island rests with nothing active', () => {
    const { face, wakeAt, commands } = island().wake();
    equal({ face, wakeAt, commands }, { face: { tag: 'rest' }, wakeAt: null, commands: [] });
});

test('unread alone keeps the stock clock and marks compact faces', () => {
    equal(island().sense({ tag: 'unread', unread: true }).face, { tag: 'rest' });
    const face = island().sense({ tag: 'unread', unread: true }).sense(mediaSignal()).face;
    equal([face.tag, face.unread], ['compact', true]);
});

test('media owns the lead wing and countdown owns the trail wing', () => {
    const mediaOnly = island().sense(mediaSignal());
    equal([mediaOnly.face.lead.title, mediaOnly.face.trail], ['Song', null]);
    const both = mediaOnly.sense(pausedSignal(90_000));
    equal([both.face.lead.title, both.face.trail.remainingMs, both.face.trail.running], ['Song', 90_000, false]);
    equal(island().sense(pausedSignal(90_000)).face.lead, null);
});

for (const [name, signal, dwellMs] of [
    ['level', level(), 1600],
    ['status', status(), 2400],
    ['notice', notice(), 4800],
    ['notice', notice('short', { dwellMs: 900 }), 900],
]) {
    test(`${name} clears exactly after ${dwellMs} ms`, () => {
        const driver = island().sense(signal);
        equal([driver.face.tag, driver.wakeAt], [name, START + dwellMs]);
        equal(driver.wakeAfter(dwellMs - 1).face.tag, name);
        equal(driver.wakeAfter(1).face.tag, 'rest');
    });
}

test('level reports a clamped percentage and refreshes in place', () => {
    const driver = island().sense(level(0.42));
    equal(driver.face.percent, 42);
    driver.after(1000).sense(level(1.4));
    equal([driver.face.percent, driver.wakeAt, driver.state.queue.length], [100, START + 2600, 0]);
});

test('every higher rank takes the front from every lower rank', () => {
    equal(island().sense(status()).sense(notice()).face.tag, 'notice');
    equal(island().sense(notice()).sense(level()).face.tag, 'level');
    equal(withElapsed().sense(level()).face.tag, 'level');
    const completing = island().sense(runningSignal(START + 100)).sense(notice());
    equal(completing.wakeAfter(100).face.tag, 'elapsed');
});

test('lower ranks wait or drop behind the front', () => {
    const behindLevel = island().sense(level()).sense(status()).sense(notice());
    equal([behindLevel.face.tag, behindLevel.state.queue.map(({ kind }) => kind)], ['level', ['notice']]);
    equal(behindLevel.wakeAfter(1600).face.tag, 'notice');
    equal(withElapsed().sense(notice()).face.tag, 'elapsed');
    equal(withElapsed().sense(status()).state.queue, []);
});

test('preempted status drops while notice and elapsed keep their remaining time', () => {
    equal(island().sense(status()).sense(level()).wakeAfter(1600).face.tag, 'rest');
    const waitingNotice = island().sense(notice()).after(1000).sense(level()).wakeAfter(1600);
    equal([waitingNotice.face.tag, waitingNotice.wakeAt - waitingNotice.at], ['notice', 3800]);
    const waitingElapsed = withElapsed().after(3000).sense(level()).wakeAfter(1600);
    equal([waitingElapsed.face.tag, waitingElapsed.wakeAt - waitingElapsed.at], ['elapsed', 5000]);
});

test('an elapsed item leaves the queue before older notices', () => {
    const driver = withElapsed().sense(notice()).sense(level());
    equal(driver.wakeAfter(1600).face.tag, 'elapsed');
    equal(driver.wakeAfter(8000).face.tag, 'notice');
});

test('queue keeps the newest three notices in arrival order', () => {
    const driver = island().sense(level());
    ['a', 'b', 'c', 'd', 'e'].forEach(id => driver.sense(notice(id)));
    equal(driver.state.queue.map(({ item }) => item.id), ['c', 'd', 'e']);
    equal(driver.wakeAfter(1600).face.id, 'c');
    equal(driver.wakeAfter(4800).face.id, 'd');
});

test('queue overflow never discards an elapsed item', () => {
    const driver = withElapsed().sense(level());
    ['a', 'b', 'c', 'd'].forEach(id => driver.sense(notice(id)));
    equal(driver.state.queue.map(({ kind }) => kind), ['elapsed', 'notice', 'notice']);
});

test('a repeated notice replaces itself and retract removes it everywhere', () => {
    const driver = island().sense(notice('a')).sense({ ...notice('a'), title: 'Updated' });
    equal([driver.face.title, driver.state.queue.length], ['Updated', 0]);
    driver.sense(notice('b')).sense({ tag: 'retract', id: 'b' });
    equal(driver.state.queue, []);
    equal(driver.sense({ tag: 'retract', id: 'a' }).face.tag, 'rest');
});

test('hover holds a notice and leaving restores its remaining dwell', () => {
    const driver = island().sense(notice()).after(1000).touch({ tag: 'enter' });
    equal(driver.wakeAt, null);
    equal(driver.wakeAfter(60_000).face.tag, 'notice');
    driver.touch({ tag: 'leave' });
    equal(driver.wakeAt - driver.at, 3800);
});

test('leaving an almost finished item grants a short grace', () => {
    const driver = island().sense(notice()).after(4790).touch({ tag: 'enter' }).after(50).touch({ tag: 'leave' });
    equal(driver.wakeAt - driver.at, 600);
});

test('hover holds elapsed but never a level', () => {
    equal(withElapsed().touch({ tag: 'enter' }).wakeAfter(60_000).face.tag, 'elapsed');
    equal(island().sense(level()).touch({ tag: 'enter' }).wakeAfter(1600).face.tag, 'rest');
});

test('a held notice makes elapsed wait but still yields to level', () => {
    const driver = island().sense(runningSignal(START + 100)).sense(notice()).touch({ tag: 'enter' }).wakeAfter(100);
    equal([driver.face.tag, driver.state.queue.map(({ kind }) => kind)], ['notice', ['elapsed']]);
    equal(driver.sense(level()).face.tag, 'level');
    equal(driver.wakeAfter(1600).face.tag, 'elapsed');
});

test('paused media expires after 45 seconds and playing media does not', () => {
    const driver = island().sense(mediaSignal({ playing: false }));
    equal(driver.wakeAt, START + 45_000);
    driver.after(10_000).sense(mediaSignal({ playing: false, positionUs: 11_000_000 }));
    equal(driver.wakeAt, START + 45_000);
    equal(driver.wakeAfter(35_000).face.tag, 'rest');
    equal(driver.sense(mediaSignal({ playing: false })).face.tag, 'rest');
    equal(driver.sense(mediaSignal()).face.tag, 'compact');
    equal(driver.wakeAfter(600_000).face.tag, 'compact');
});

test('an open media card stays pinned past pause expiry until it closes', () => {
    const driver = island().sense(mediaSignal({ playing: false })).touch({ tag: 'press', target: 'lead' });
    equal(driver.wakeAt, null);
    equal(driver.wakeAfter(50_000).face.tag, 'media');
    equal(driver.touch({ tag: 'close' }).face.tag, 'rest');
});

test('cards stay open through hover leave', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'press', target: 'lead' });
    driver.touch({ tag: 'enter' }).touch({ tag: 'leave' });
    equal(driver.wakeAfter(10_000).face.tag, 'media');
});

test('notices wait behind an open card while levels and statuses drop', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'open', kind: 'media' });
    driver.sense(level()).sense(status()).sense(notice());
    equal([driver.face.tag, driver.state.queue.length], ['media', 1]);
    equal(driver.touch({ tag: 'press', target: 'backdrop' }).face.tag, 'notice');
});

test('completion shows above a media card and returns to it', () => {
    const driver = island().sense(mediaSignal()).sense(runningSignal(START + 100)).touch({ tag: 'open', kind: 'media' });
    equal(driver.wakeAfter(100).face.tag, 'elapsed');
    equal(driver.touch({ tag: 'dismiss' }).face.tag, 'media');
});

test('countdown completion preserves the open media card in state', () => {
    const driver = island().sense(mediaSignal()).sense(runningSignal(START + 100)).touch({ tag: 'open', kind: 'media' });
    driver.wakeAfter(100);
    equal([driver.face.tag, driver.state.countdown, driver.state.open], ['elapsed', null, 'media']);
    driver.wakeAfter(TIMINGS.elapsedDwellMs);
    equal([driver.face.tag, driver.state.open], ['media', 'media']);
});

test('countdown ticks each second while visible', () => {
    const driver = island().sense(runningSignal(START + 3000));
    equal([driver.wakeAt, driver.face.trail.remainingMs], [START + 1000, 3000]);
    driver.wakeAfter(1004);
    equal([driver.wakeAt, driver.face.trail.remainingMs], [START + 2000, 1996]);
    driver.touch({ tag: 'open', kind: 'countdown' });
    equal([driver.face.tag, driver.face.running, driver.wakeAt], ['countdown', true, START + 2000]);
    equal(driver.sense(level()).face.tag, 'countdown');
});

test('a hidden countdown wakes only for the front and its own end', () => {
    equal(island().sense(runningSignal(START + 60_000)).sense(level()).wakeAt, START + 1600);
    equal(island().sense(runningSignal(START + 500)).sense(level()).wakeAt, START + 500);
});

test('countdown completion emits complete then persist exactly once', () => {
    const driver = island().sense(runningSignal(START + 3000)).touch({ tag: 'open', kind: 'countdown' }).wakeAfter(3000);
    equal(driver.face.tag, 'elapsed');
    equal(driver.commands, [
        { to: 'timer', action: 'complete' },
        { to: 'timer', action: 'persist', countdown: null },
    ]);
    equal([driver.state.countdown, driver.state.open], [null, null]);
    equal(driver.wake().commands, []);
    equal(driver.wakeAfter(8000).face.tag, 'rest');
});

test('a stale restored countdown completes once even when state also carried it', () => {
    const carried = island().sense(runningSignal(START + 1000)).part().state;
    const restored = island(carried, START + 9000).sense(runningSignal(START + 1000));
    equal([restored.face.tag, restored.commands.length], ['elapsed', 2]);
    equal(restored.wake().commands, []);
});

test('wind never starts a countdown', () => {
    const driver = island().touch({ tag: 'wind', minutes: 5 });
    equal([driver.face.tag, driver.state.countdown, driver.commands], ['rest', null, []]);
    equal(driver.touch({ tag: 'timer', action: 'add', minutes: 5 }).commands, []);
});

test('wind adjusts running and paused countdowns', () => {
    const running = island().sense(runningSignal(START + 10 * MINUTE)).touch({ tag: 'wind', minutes: 5 });
    equal(running.state.countdown, { tag: 'running', endsAt: START + 15 * MINUTE });
    equal(running.commands, [{ to: 'timer', action: 'persist', countdown: running.state.countdown }]);
    const paused = island().sense(pausedSignal(10 * MINUTE)).touch({ tag: 'wind', minutes: -4 });
    equal(paused.state.countdown, { tag: 'paused', remainingMs: 6 * MINUTE });
});

test('winding to zero stops without completing', () => {
    const driver = island().sense(runningSignal(START + 5 * MINUTE)).touch({ tag: 'wind', minutes: -5 });
    equal(driver.commands, [{ to: 'timer', action: 'persist', countdown: null }]);
    equal(driver.face.tag, 'rest');
});

test('timer gestures start, pause, resume, add and stop', () => {
    const driver = island().touch({ tag: 'timer', action: 'start', minutes: 25 });
    equal(driver.state.countdown, { tag: 'running', endsAt: START + 25 * MINUTE });
    driver.after(MINUTE).touch({ tag: 'timer', action: 'pause' });
    equal(driver.state.countdown, { tag: 'paused', remainingMs: 24 * MINUTE });
    driver.after(MINUTE).touch({ tag: 'timer', action: 'resume' });
    equal(driver.state.countdown, { tag: 'running', endsAt: START + 26 * MINUTE });
    driver.touch({ tag: 'timer', action: 'add', minutes: 5 });
    equal(driver.commands, [{ to: 'timer', action: 'persist', countdown: { tag: 'running', endsAt: START + 31 * MINUTE } }]);
    driver.touch({ tag: 'timer', action: 'stop' });
    equal(driver.commands, [{ to: 'timer', action: 'persist', countdown: null }]);
});

test('invalid timer lengths are ignored', () => {
    for (const minutes of [undefined, 0, -5, Number.NaN, Infinity])
        equal(island().touch({ tag: 'timer', action: 'start', minutes }).commands, [], String(minutes));
});

test('presses open their cards, close them, and toggle the calendar', () => {
    const driver = island().sense(mediaSignal()).sense(pausedSignal(MINUTE));
    equal(driver.touch({ tag: 'press', target: 'lead' }).face.tag, 'media');
    equal(driver.touch({ tag: 'press', target: 'trail' }).face.tag, 'countdown');
    equal(driver.touch({ tag: 'press', target: 'close' }).face.tag, 'compact');
    equal(driver.touch({ tag: 'press', target: 'clock' }).commands, [{ to: 'calendar', action: 'toggle' }]);
    equal(island().touch({ tag: 'press', target: 'lead' }).face.tag, 'rest');
});

test('pressing the trail opens media when no countdown exists', () => {
    const mediaOnly = island().sense(mediaSignal()).touch({ tag: 'press', target: 'trail' });
    equal([mediaOnly.face.tag, mediaOnly.state.open], ['media', 'media']);
    const paused = island().sense(mediaSignal({ playing: false })).touch({ tag: 'press', target: 'trail' });
    equal(paused.face.tag, 'media');
    const timerOnly = island().sense(pausedSignal(MINUTE)).touch({ tag: 'press', target: 'trail' });
    equal(timerOnly.face.tag, 'countdown');
    equal(island().touch({ tag: 'press', target: 'trail' }).face.tag, 'countdown');
});

test('toggle prefers playing media, then countdown, then the picker', () => {
    const toggled = driver => driver.touch({ tag: 'toggle' }).face;
    equal(toggled(island().sense(mediaSignal()).sense(pausedSignal(MINUTE))).tag, 'media');
    equal(toggled(island().sense(mediaSignal({ playing: false })).sense(pausedSignal(MINUTE))).tag, 'countdown');
    equal(toggled(island()), { tag: 'countdown', remainingMs: 0, running: false, media: null });
    equal(island().touch({ tag: 'toggle' }).touch({ tag: 'toggle' }).face.tag, 'rest');
});

test('losing media closes its card', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'toggle' }).sense({ tag: 'media', media: null });
    equal([driver.face.tag, driver.state.open], ['rest', null]);
});

test('media commands respect player capabilities', () => {
    const driver = island().sense(mediaSignal({ canNext: false }));
    equal(driver.touch({ tag: 'media', action: 'toggle' }).commands, [{ to: 'media', action: 'toggle' }]);
    equal(driver.touch({ tag: 'media', action: 'previous' }).commands, [{ to: 'media', action: 'previous' }]);
    equal(driver.touch({ tag: 'media', action: 'next' }).commands, []);
    equal(island().touch({ tag: 'media', action: 'toggle' }).commands, []);
});

test('media position extrapolates by rate and clamps to the track', () => {
    const driver = island().sense(mediaSignal({ rate: 2 })).touch({ tag: 'open', kind: 'media' });
    equal(driver.wakeAfter(5000).face.positionUs, 20_000_000);
    equal(driver.wakeAfter(600_000).face.positionUs, 200_000_000);
    const paused = island().sense(mediaSignal({ playing: false })).touch({ tag: 'open', kind: 'media' });
    equal(paused.wakeAfter(5000).face.positionUs, 10_000_000);
    const live = island().sense(mediaSignal({ lengthUs: 0 })).touch({ tag: 'open', kind: 'media' });
    equal(live.wakeAfter(5000).face.positionUs, 0);
});

test('seek clamps, moves immediately, and needs a seekable track', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'open', kind: 'media' });
    driver.after(3000).touch({ tag: 'seek', positionUs: 50_000_000 });
    equal(driver.commands, [{ to: 'media', action: 'seek', positionUs: 50_000_000 }]);
    equal(driver.wakeAfter(1000).face.positionUs, 51_000_000);
    equal(driver.touch({ tag: 'seek', positionUs: 1e12 }).commands[0].positionUs, 200_000_000);
    equal(island().sense(mediaSignal({ canSeek: false })).touch({ tag: 'seek', positionUs: 1 }).commands, []);
});

test('part keeps only the countdown', () => {
    const driver = island().sense(mediaSignal()).sense(runningSignal(START + MINUTE));
    driver.sense(level()).sense(notice()).touch({ tag: 'toggle' }).part();
    const { media, countdown, open, passing, queue, held } = driver.state;
    equal({ media, countdown, open, passing, queue, held }, {
        media: null,
        countdown: { tag: 'running', endsAt: START + MINUTE },
        open: null,
        passing: null,
        queue: [],
        held: false,
    });
    equal(driver.commands, []);
});

function seededRandom(seed) {
    let value = seed;
    return () => {
        value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
        return value / 4_294_967_296;
    };
}

function randomEvent(random, at) {
    const pick = options => options[Math.floor(random() * options.length)];
    const minutes = Math.floor(random() * 12) - 6;
    const signal = () => pick([
        mediaSignal({ playing: random() < 0.5, id: pick(['a', 'b']), sampledAt: at }),
        { tag: 'media', media: null },
        runningSignal(at + Math.floor(random() * 20_000) - 2000),
        pausedSignal(Math.floor(random() * 20_000)),
        { tag: 'countdown', countdown: null },
        { tag: 'unread', unread: random() < 0.5 },
        level(random() * 2),
        status(),
        notice(pick(['a', 'b', 'c', 'd', 'e'])),
        { tag: 'retract', id: pick(['a', 'b']) },
    ]);
    const gesture = () => pick([
        { tag: 'press', target: pick(['lead', 'trail', 'clock', 'backdrop', 'close']) },
        { tag: 'open', kind: pick(['media', 'countdown']) },
        { tag: 'toggle' },
        { tag: 'close' },
        { tag: 'dismiss' },
        { tag: 'enter' },
        { tag: 'leave' },
        { tag: 'media', action: pick(['toggle', 'next', 'previous', 'raise']) },
        { tag: 'seek', positionUs: random() * 3e8 },
        { tag: 'timer', action: pick(['start', 'pause', 'resume', 'add', 'stop']), minutes },
        { tag: 'wind', minutes },
    ]);
    const roll = random();
    if (roll < 0.45)
        return { type: 'sense', at, signal: signal() };
    if (roll < 0.85)
        return { type: 'touch', at, gesture: gesture() };
    return { type: roll < 0.98 ? 'wake' : 'part', at };
}

function checkInvariants(previousState, event, next) {
    const { state, face, wakeAt, commands } = next;
    ok(wakeAt === null || Number.isFinite(wakeAt), 'wake is a time');
    ok(wakeAt === null || wakeAt > event.at || event.type === 'part', 'wake must be in the future');
    ok(state.queue.length <= TIMINGS.maxQueueLength, 'queue is capped');
    ok(state.queue.every(({ kind }) => kind === 'notice' || kind === 'elapsed'), 'only readable items wait');
    ok(state.open !== 'media' || state.media !== null, 'media card needs media');
    ok(state.passing === null || face.tag === state.passing.kind, 'front matches face');
    ok(state.passing === null || state.open === null || state.passing.kind === 'elapsed', 'only elapsed covers a card');
    ok(event.gesture?.tag !== 'wind' || previousState.countdown !== null || state.countdown === null,
        'wind never starts a countdown');
    ok(commands.filter(({ action }) => action === 'complete').length <= 1, 'completion is announced once');
    if (face.tag === 'media')
        ok(face.positionUs >= 0 && face.positionUs <= face.lengthUs, 'position stays inside the track');
    if (event.type !== 'part')
        ok(state.countdown === null || (state.countdown.endsAt ?? Infinity) > event.at, 'finished countdown is gone');
}

test('random event sequences preserve every invariant', () => {
    for (let seed = 1; seed <= 200; seed++) {
        const random = seededRandom(seed);
        let state = createInitialState();
        let at = START;
        for (let index = 0; index < 200; index++) {
            at += Math.floor(random() * 3000);
            const event = randomEvent(random, at);
            const before = canonical(state);
            const next = step(state, event);
            equal(canonical(state), before, 'step must not mutate its input');
            try {
                checkInvariants(state, event, next);
            } catch (error) {
                throw new Error(`seed ${seed}, event ${index}, ${canonical(event)}: ${error.message}`);
            }
            state = next.state;
        }
    }
});

test('every wake makes progress until the island is quiet', () => {
    const driver = island().sense(mediaSignal({ playing: false })).sense(runningSignal(START + 5000));
    driver.sense(notice('a')).sense(notice('b')).sense(level());
    let wakes = 0;
    while (driver.wakeAt !== null) {
        ok(++wakes < 100, 'wakes must terminate');
        driver.wakeAfter(driver.wakeAt - driver.at);
    }
    equal(driver.face.tag, 'rest');
});

function manualClock() {
    const wakes = new Map();
    let nextId = 0;
    const clock = {
        time: START,
        now: () => clock.time,
        wakeAt: (at, fn) => {
            const id = nextId++;
            wakes.set(id, { at, fn });
            return () => wakes.delete(id);
        },
        pending: () => wakes.size,
        advance: ms => {
            const target = clock.time + ms;
            for (;;) {
                const due = [...wakes].filter(([, wake]) => wake.at <= target).sort(([, a], [, b]) => a.at - b.at)[0];
                if (!due)
                    break;
                wakes.delete(due[0]);
                clock.time = Math.max(clock.time, due[1].at);
                due[1].fn();
            }
            clock.time = target;
        },
    };
    return clock;
}

function conductorRig({ onPerform = () => {}, onRender = () => {}, onAttach = () => {}, initialState } = {}) {
    const rig = {
        clock: manualClock(), faces: [], commands: [], errors: [], detached: 0, unmounted: 0, emit: null,
    };
    rig.conductor = createConductor({
        initialState,
        clock: rig.clock,
        reportError: error => rig.errors.push(error.message),
        surface: {
            render: (face, state) => {
                rig.faces.push(face.tag);
                onRender(rig, face, state);
            },
            unmount: () => rig.unmounted++,
        },
        desk: emitSignal => {
            rig.emit = emitSignal;
            onAttach(emitSignal);
            return {
                perform: command => {
                    rig.commands.push(command);
                    onPerform(rig, command);
                },
                detach: () => rig.detached++,
            };
        },
    });
    rig.touch = gesture => rig.conductor.dispatch({ type: 'touch', at: rig.clock.now(), gesture });
    return rig;
}

test('conductor delivers signals emitted while the desk attaches', () => {
    const rig = conductorRig({ onAttach: emit => emit(mediaSignal()) });
    equal([rig.conductor.getFace().tag, rig.faces], ['compact', ['compact', 'compact']]);
});

test('conductor finishes an event before handling reentrant ones', () => {
    const order = [];
    const rig = conductorRig({
        onRender: (_rig, face) => order.push(`render ${face.tag}`),
        onPerform: ({ emit }, { to }) => {
            order.push(`begin ${to}`);
            emit(level());
            order.push(`end ${to}`);
        },
    });
    order.length = 0;
    rig.touch({ tag: 'press', target: 'clock' });
    equal(order, ['render rest', 'begin calendar', 'end calendar', 'render level']);
});

test('conductor keeps one wake and drives a countdown to completion', () => {
    const rig = conductorRig();
    rig.emit(runningSignal(START + 5000));
    rig.emit(level());
    rig.emit(notice());
    equal(rig.clock.pending(), 1);
    rig.clock.advance(5000);
    equal(rig.commands.map(({ action }) => action), ['complete', 'persist']);
    equal([rig.conductor.getFace().tag, rig.clock.pending()], ['elapsed', 1]);
    rig.clock.advance(60_000);
    equal([rig.conductor.getFace().tag, rig.clock.pending()], ['rest', 0]);
});

test('conductor never lets event time run backwards', () => {
    const rig = conductorRig();
    rig.clock.advance(1000);
    rig.emit(level());
    rig.conductor.dispatch({ type: 'wake', at: START - 5000 });
    equal(rig.conductor.getState().passing.until, START + 2600);
    equal(rig.conductor.getFace().tag, 'level');
});

test('conductor survives render, command and event failures', () => {
    const rig = conductorRig({
        onRender: () => { throw new Error('render failed'); },
        onPerform: () => { throw new Error('perform failed'); },
    });
    rig.emit(runningSignal(START + 100));
    rig.clock.advance(100);
    equal(rig.commands.length, 2);
    ok(rig.errors.includes('render failed') && rig.errors.includes('perform failed'), 'errors are reported');
    rig.conductor.dispatch({ type: 'sense', at: START + 100, signal: null });
    rig.emit(level());
    equal(rig.conductor.getFace().tag, 'level');
});

test('conductor runs without a desk that failed to attach', () => {
    const rig = conductorRig({ onAttach: () => { throw new Error('desk failed'); } });
    equal(rig.errors, ['desk failed']);
    rig.touch({ tag: 'toggle' });
    equal(rig.conductor.getFace().tag, 'countdown');
});

test('conductor caps its mailbox', () => {
    let flooded = false;
    const rig = conductorRig({
        onPerform: ({ emit }) => {
            if (flooded)
                return;
            flooded = true;
            for (let index = 0; index < TIMINGS.maxMailboxSize + 10; index++)
                emit(level());
        },
    });
    const before = rig.faces.length;
    rig.touch({ tag: 'press', target: 'clock' });
    equal([rig.faces.length - before, rig.errors.length], [1 + TIMINGS.maxMailboxSize, 10]);
});

test('conductor stop is idempotent and returns the carried countdown', () => {
    const rig = conductorRig();
    rig.emit(mediaSignal());
    rig.emit(runningSignal(START + MINUTE));
    const carried = rig.conductor.stop();
    equal([carried.media, carried.countdown], [null, { tag: 'running', endsAt: START + MINUTE }]);
    equal(rig.conductor.stop(), carried);
    equal([rig.detached, rig.unmounted, rig.clock.pending()], [1, 1, 0]);
    const rendered = rig.faces.length;
    rig.emit(level());
    equal([rig.faces.length, rig.conductor.getFace().tag], [rendered, 'rest']);
    equal(conductorRig({ initialState: carried }).conductor.getFace().trail.remainingMs, MINUTE);
});

test('stopping from inside a command leaves no wake behind', () => {
    const rig = conductorRig({ onPerform: ({ conductor }) => conductor.stop() });
    rig.emit(runningSignal(START + 100));
    rig.clock.advance(100);
    equal([rig.commands.length, rig.detached, rig.clock.pending()], [1, 1, 0]);
});

const metrics = (overrides = {}) => ({
    monitorX: 0,
    monitorY: 0,
    monitorWidth: 1920,
    panelHeight: 32,
    clockX: 907,
    clockWidth: 107,
    leftEdge: 80,
    rightEdge: 1800,
    scaleFactor: 1,
    ...overrides,
});
const anchoredFaces = {
    media: { tag: 'compact', lead: {}, trail: null },
    countdown: { tag: 'compact', lead: null, trail: {} },
    both: { tag: 'compact', lead: {}, trail: {} },
    level: { tag: 'level' },
    status: { tag: 'status' },
    elapsed: { tag: 'elapsed' },
};
const compactWings = { media: [128, 40], countdown: [36, 64], both: [128, 84] };
const desktops = {
    standard: metrics(),
    fractional: metrics({ clockX: 906.6667, clockWidth: 106.3333 }),
    offset: metrics({ monitorX: 1920, monitorY: 200, clockX: 2827, leftEdge: 2000, rightEdge: 3700 }),
    scaled: metrics({ monitorWidth: 3840, panelHeight: 64, clockX: 1813, clockWidth: 214, rightEdge: 3600, scaleFactor: 2 }),
    narrow: metrics({ monitorWidth: 480, clockX: 187, clockWidth: 107, leftEdge: 90, rightEdge: 380 }),
    crowded: metrics({ monitorWidth: 320, clockX: 107, clockWidth: 107, leftEdge: 104, rightEdge: 216 }),
};

for (const [desktopName, desktop] of Object.entries(desktops)) {
    test(`the clock never moves on the ${desktopName} desktop`, () => {
        for (const [faceName, face] of Object.entries(anchoredFaces)) {
            const layout = computeLayout(face, desktop);
            ok(layout.x + layout.clockOffsetX === desktop.clockX, `${faceName} moved the clock`);
            if (face.tag !== 'compact')
                equal(layout.leadWidth, layout.trailWidth, `${faceName} is not symmetric`);
            equal(layout.width, desktop.clockWidth + layout.leadWidth + layout.trailWidth, `${faceName} width`);
            equal([layout.leadWidth % 4, layout.trailWidth % 4], [0, 0], `${faceName} is off the 4px grid`);
            equal(layout.visible, true);
            if (layout.leadWidth > 0)
                ok(layout.x >= desktop.leftEdge + 8, `${faceName} covers the left panel`);
            if (layout.trailWidth > 0)
                ok(layout.x + layout.width <= desktop.rightEdge - 8, `${faceName} covers the right panel`);
        }
    });
}

const wingsOf = (face, desktop) => {
    const { leadWidth, trailWidth } = computeLayout(face, desktop);
    return [leadWidth, trailWidth];
};

test('compact wings fit their content at every scale', () => {
    for (const [name, wings] of Object.entries(compactWings)) {
        equal(wingsOf(anchoredFaces[name], desktops.standard), wings, name);
        equal(wingsOf(anchoredFaces[name], desktops.scaled), wings.map(width => width * 2), `${name} scaled`);
    }
});

test('narrow desktops shrink wings and crowded ones close them', () => {
    equal(wingsOf(anchoredFaces.media, desktops.narrow), [88, 40]);
    equal(wingsOf(anchoredFaces.both, desktops.narrow), [88, 76]);
    equal(wingsOf(anchoredFaces.status, desktops.narrow), [76, 76]);
    for (const face of Object.values(anchoredFaces))
        equal(wingsOf(face, desktops.crowded), [0, 0]);
});

test('rest is invisible and matches the clock', () => {
    const { visible, x, width, clockOffsetX } = computeLayout({ tag: 'rest' }, metrics());
    equal({ visible, x, width, clockOffsetX }, { visible: false, x: 907, width: 107, clockOffsetX: 0 });
});

test('pills sit centered inside the panel', () => {
    const { y, height, radius } = computeLayout(anchoredFaces.level, metrics());
    equal({ y, height, radius }, { y: 2, height: 28, radius: 14 });
    equal(computeLayout(anchoredFaces.level, metrics({ panelHeight: 24 })).height, 20);
});

test('expanded faces center on the clock and stay on the monitor', () => {
    for (const [tag, width, height] of [['media', 360, 176], ['countdown', 360, 136], ['notice', 344, 64]]) {
        const layout = computeLayout({ tag }, metrics());
        equal([layout.mode, layout.y, layout.width, layout.height], ['expanded', 2, width, height]);
        ok(Math.abs(layout.x + width / 2 - 960.5) <= 0.5, `${tag} is off center`);
        for (const desktop of [metrics({ clockX: 4 }), metrics({ clockX: 1810 }), metrics({ monitorWidth: 300, clockX: 90 })]) {
            const clamped = computeLayout({ tag }, desktop);
            ok(clamped.x >= 8 && clamped.x + clamped.width <= desktop.monitorWidth - 8, `${tag} leaves the monitor`);
            equal(clamped.x + clamped.clockOffsetX, desktop.clockX);
        }
    }
});

test('scope frees an entry as soon as it is released early', () => {
    const scope = new Scope();
    const calls = [];
    scope.defer(() => calls.push('first'));
    scope.defer(() => calls.push('second'));
    for (let cycle = 0; cycle < 20; cycle++) {
        const release = scope.defer(() => calls.push('cycle'));
        release();
        release();
    }
    equal(calls.splice(0).length, 20);
    equal([...scope._cleanups].length, 2);
    scope.dispose();
    scope.dispose();
    equal(calls, ['second', 'first']);
    equal([...scope._cleanups].length, 0);
});

test('scope frees a timeout that finishes on its own', () => {
    const scope = new Scope();
    const removed = [];
    let fire = null;
    const glib = {
        timeout_add: (_priority, _ms, callback) => {
            fire = callback;
            return 7;
        },
        source_remove: id => removed.push(id),
    };
    scope.timeout(glib, 0, 10, () => false);
    equal(fire(), false);
    equal([[...scope._cleanups].length, removed], [0, []]);
    scope.timeout(glib, 0, 10, () => true);
    fire();
    scope.dispose();
    equal(removed, [7]);
});

test('format helpers', () => {
    equal([0, 1000, 65_000, 1_500_000, 3_605_000, -5, Number.NaN].map(formatClockDuration),
        ['0:00', '0:01', '1:05', '25:00', '1:00:05', '0:00', '0:00']);
    equal([125_000, 0].map(formatSignedRemaining), ['-2:05', '0:00']);
    equal([formatPercent(0.425, 1), formatPercent(3, 2), formatPercent(-1, 1), formatPercent(1, 0)],
        ['43%', '100%', '0%', '0%']);
    equal([clampText('  Long\n title ', 20), clampText('abcdef', 4), clampText('🎧🎧🎧', 2), clampText(null, 4), clampText('abc', 0)],
        ['Long title', 'abc…', '🎧…', '', '']);
});

const failures = tests.filter(({ name, run }) => {
    try {
        run();
        print(`ok   ${name}`);
        return false;
    } catch (error) {
        print(`FAIL ${name}\n${error.message}\n${error.stack}`);
        return true;
    }
});
print(`${tests.length - failures.length}/${tests.length} passed`);
if (failures.length > 0)
    throw new Error(`${failures.length} core tests failed`);
