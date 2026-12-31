import {
    monthGrid,
    nextMidnight,
    sameMonth,
    shiftMonth,
    startOfDay,
} from '../extension/core/calendar.js';
import { previewClip, rememberClip } from '../extension/core/clips.js';
import { createConductor } from '../extension/core/conductor.js';
import { nextProfile, nextSource, showsLevel, stepVolume, volumeIcon } from '../extension/core/controls.js';
import { newestFirst, plainBody, relativeTime } from '../extension/core/feed.js';
import {
    clampText,
    formatClockDuration,
    formatPercent,
    formatSignedRemaining,
} from '../extension/core/format.js';
import { computeLayout, withinRect } from '../extension/core/geometry.js';
import { glyphFor } from '../extension/core/glyphs.js';
import { createInitialState, step } from '../extension/core/island.js';
import { editPins, inspectPin, normalizePins } from '../extension/core/pins.js';
import { acceptsGesture, acceptsSignal, publicState } from '../extension/core/remote.js';
import { createScrollAxis, verticalOwner } from '../extension/core/scrollAxis.js';
import { createSpectrum } from '../extension/core/spectrum.js';
import { sampleSpring } from '../extension/core/spring.js';
import { editTodos, parseTodos } from '../extension/core/todos.js';
import { MAX_CLIPS, MAX_NOTIFICATIONS, MAX_TODOS, PAGES, SPRINGS, TIMINGS, WIDGETS } from '../extension/core/tokens.js';
import {
    createTuck, isVideoMedia, TUCK_ANIMS, TUCK_IDLE_CYCLE, TUCK_NEW_YEAR_CYCLE, TUCK_STAGE, tuckCue, tuckIdleCycle,
} from '../extension/core/tuck.js';
import { MAX_DROP_BYTES, pickDropType, readDrop } from '../extension/core/urlDrop.js';
import { Scope } from '../extension/shell/scope.js';
import { countSubscriptions, createLive } from '../extension/sources/live.js';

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
    equal({ face, wakeAt, commands }, { face: { tag: 'idle' }, wakeAt: null, commands: [] });
});

test('idle hover peeks and then opens Time & Date after 200 ms', () => {
    const d = island().touch({ tag: 'enter' });
    equal([d.face.tag, d.wakeAt], ['peek', START + 200]);
    equal(d.wakeAfter(200).face, { tag: 'home', floor: 0, minute: START - START % MINUTE });
    equal(d.state.pinned, false);
    equal(island().touch({ tag: 'press' }).face.tag, 'home');
});

test('time page wakes only at each minute and idle never wakes', () => {
    const d = island().touch({ tag: 'open', kind: 'home' });
    const boundary = START - START % MINUTE + MINUTE;
    equal(d.wakeAt, boundary);
    equal([d.wakeAfter(boundary - START).face.minute, d.wakeAt], [boundary, boundary + MINUTE]);
    equal(d.touch({ tag: 'close' }).wakeAt, null);
});

test('swipes walk seven pages in order and stop at both ends', () => {
    equal(PAGES, ['calendar', 'apps', 'home', 'media', 'notifications', 'utility', 'settings']);
    const d = island().touch({ tag: 'press' });
    const walk = (step, count) => Array.from({ length: count }, () => d.touch({ tag: 'swipe', step }).face.tag);
    equal(walk(-1, 3), ['apps', 'calendar', 'calendar']);
    equal(walk(1, 7), ['apps', 'home', 'media', 'notifications', 'utility', 'settings', 'settings']);
    equal([d.state.pinned, walk(Number.NaN, 1), walk('left', 1)], [true, ['settings'], ['settings']]);
});

test('swipe needs an open page and keeps hover ownership', () => {
    equal(island().touch({ tag: 'swipe', step: 1 }).face.tag, 'idle');
    const d = island().touch({ tag: 'enter' }).wakeAfter(200).touch({ tag: 'swipe', step: 1 });
    equal([d.face.tag, d.face.media, d.state.pinned, d.state.guardUntil], ['media', null, false, null]);
    equal(d.touch({ tag: 'leave' }).wakeAfter(380).face.tag, 'idle');
});

for (const [name, signals, side, page] of [
    ['idle', [], 'left', 'home'],
    ['media', [mediaSignal()], 'right', 'media'],
    ['timer', [pausedSignal(MINUTE)], 'left', 'utility'],
]) {
    test(`${name} hover opens ${page}`, () => {
        const d = island();
        signals.forEach(d.sense);
        equal(d.touch({ tag: 'enter', side }).wakeAfter(200).face.tag, page);
    });
}

test('utility page follows the chosen widget live', () => {
    const items = [{ id: '1', text: 'Buy milk', done: false }];
    const d = island().sense({ tag: 'todos', items }).sense({ tag: 'clips', ids: [2, 1] });
    d.touch({ tag: 'open', kind: 'utility' });
    equal(d.face, { tag: 'utility', widget: 'timer', remainingMs: 0, running: false });
    equal(d.sense({ tag: 'utility', widget: 'todo' }).face, { tag: 'utility', widget: 'todo', items });
    equal(d.sense({ tag: 'utility', widget: 'clipboard' }).face, { tag: 'utility', widget: 'clipboard', ids: [2, 1] });
    equal(d.sense({ tag: 'utility', widget: 'weather' }).face.widget, 'clipboard');
    equal(d.touch({ tag: 'swipe', step: 1 }).face, { tag: 'settings', widget: 'clipboard' });
});

test('a running timer stays reachable from its pill when another widget is chosen', () => {
    const d = island().sense({ tag: 'utility', widget: 'todo' }).sense(runningSignal(START + MINUTE));
    equal(d.touch({ tag: 'enter' }).wakeAfter(200).face.widget, 'timer');
    equal(d.touch({ tag: 'press' }).face.widget, 'timer');
    d.touch({ tag: 'swipe', step: 1 }).touch({ tag: 'swipe', step: -1 });
    equal(d.face.widget, 'todo');
});

test('only the visible timer page ticks', () => {
    const d = island().sense(runningSignal(START + MINUTE)).sense({ tag: 'utility', widget: 'todo' });
    equal(d.touch({ tag: 'open', kind: 'utility' }).wakeAt, START + MINUTE);
    equal(d.sense({ tag: 'utility', widget: 'timer' }).wakeAt, START + 1000);
});

test('fullscreen hides ticks and Overview restores them', () => {
    const d = island().sense(runningSignal(START + MINUTE)).touch({ tag: 'environment', fullscreen: true });
    equal(d.wakeAt, START + MINUTE);
    d.touch({ tag: 'environment', fullscreen: false, overview: true });
    equal([d.face.tag, d.wakeAt], ['compact-timer', START + 1000]);
});

test('todos parse defensively and edit immutably', () => {
    equal(['', 'null', '{}', '[1,null,{"id":"a"},{"id":1,"text":"x"}]'].map(parseTodos), [[], [], [], []]);
    equal(parseTodos('[{"id":"a","text":" Buy \\n milk ","done":1},{"id":"a","text":"twin"}]'),
        [{ id: 'a', text: 'Buy milk', done: false }]);
    const one = editTodos([], 'add', '  Call   home ');
    equal(one, [{ id: '1', text: 'Call home', done: false }]);
    const two = editTodos(one, 'add', 'Ship it');
    const done = editTodos(two, 'toggle', '1');
    equal(done.map(item => item.done), [true, false]);
    equal(two[0].done, false, 'toggle must not mutate');
    const cleared = editTodos(done, 'clear');
    equal(cleared, [{ id: '2', text: 'Ship it', done: false }]);
    equal(editTodos(cleared, 'add', 'Again').map(({ id }) => id), ['2', '3']);
    equal(parseTodos(JSON.stringify(done)), done);
    ok([['add', ' '], ['toggle', 'missing'], ['clear'], ['bogus']]
        .every(([action, value]) => editTodos(two, action, value) === two), 'no-op returns the same list');
});

test('todos cap storage at max capacity and preserve order on toggle', () => {
    let items = [];
    for (let index = 0; index < MAX_TODOS + 3; index++)
        items = editTodos(items, 'add', `Task ${index}`);
    equal(items.length, MAX_TODOS);
    const six = editTodos(items.slice(0, 6), 'toggle', '2');
    equal(six.map(({ id }) => id), ['1', '2', '3', '4', '5', '6']);
    equal(six[1].done, true);
    equal(editTodos(six, 'toggle', '2')[1].done, false);
});

test('clipboard keeps the newest five unique texts and previews safely', () => {
    let clips = [];
    for (const text of ['a', 'b', 'c', 'd', 'e', 'f'])
        clips = rememberClip(clips, text);
    equal([clips.length, clips.map(({ text }) => text)], [MAX_CLIPS, ['f', 'e', 'd', 'c', 'b']]);
    const { id } = clips[3];
    const raised = rememberClip(clips, 'c');
    equal([raised[0], raised.length], [{ id, text: 'c' }, MAX_CLIPS]);
    equal(new Set(raised.map(clip => clip.id)).size, MAX_CLIPS);
    ok(['', ' \n ', null, 'c', 'x'.repeat(100_001)].every(text => rememberClip(raised, text) === raised), 'ignored');
    equal(previewClip('  one\n\ttwo '), 'one two');
    equal([...previewClip('y'.repeat(90_000))].length, 120);
});

const steps = (axis, moves) => moves.map(([dx, dy, at]) => axis.glide(dx, dy, at).step);

test('one flick turns one page however long it glides', () => {
    const axis = createScrollAxis();
    const glides = Array.from({ length: 60 }, (_, index) => axis.glide(1.5, 0.2, index * 10));
    equal(glides.map(({ step }) => step).filter(Boolean), [1]);
    ok(glides.every(glide => glide.axis === 'x'), 'the lock holds');
    equal(steps(axis, [[0, 0, 610], [-3, 0, 640], [0, 0, 650], [-3, 0, 700], [-3, 0, 870]]), [0, -1, 0, 0, -1]);
});

test('the scroll axis locks after 0.3 units and ties go vertical', () => {
    const axis = createScrollAxis();
    equal([axis.glide(0.1, 0.1, 0), axis.glide(0.1, 0.1, 10)],
        Array(2).fill({ axis: null, step: 0, delta: 0 }));
    const { axis: locked, delta } = axis.glide(0.2, 0.2, 20);
    equal([locked, Number(delta.toFixed(3))], ['y', 0.4], 'travel before the lock is delivered');
    equal(createScrollAxis().glide(1.19, 1, 0).axis, 'y');
    equal(createScrollAxis().glide(1.21, 1, 0).axis, 'x');
});

test('a vertical glide never turns a page until it finishes', () => {
    const axis = createScrollAxis();
    axis.glide(0, 1, 0);
    const wander = Array.from({ length: 20 }, (_, index) => axis.glide(3, 0.1, 10 + index * 10));
    ok(wander.every(glide => glide.axis === 'y'), 'sideways drift stays vertical');
    equal(axis.glide(0, 0, 220).axis, null);
    equal(axis.glide(3, 0, 230), { axis: 'x', step: 1, delta: 3 });
});

test('lists receive every delta while floors step once', () => {
    const axis = createScrollAxis();
    const glides = Array.from({ length: 10 }, (_, index) => axis.glide(0, 1, index * 10));
    equal(glides.map(({ delta }) => delta), Array(10).fill(1));
    equal(glides.filter(({ step }) => step).length, 1);
});

test('silence drops a partial glide and its lock', () => {
    const axis = createScrollAxis();
    equal(steps(axis, [[1.2, 0, 0], [1.2, 0, 1000], [1.2, 0, 2000]]), [0, 0, 0]);
    equal(axis.glide(0, 1, 3000).axis, 'y');
});

test('discrete steps respect the cooldown on each axis', () => {
    const axis = createScrollAxis();
    equal([['x', 1, 0], ['x', 1, 100], ['y', 1, 110], ['x', 1, 219], ['x', -1, 220]]
        .map(([along, step, at]) => axis.tick(along, step, at)), [1, 0, 1, 0, -1]);
});

test('vertical scrolling belongs to lists, then Home floors, then only the timer page', () => {
    const countdown = { tag: 'countdown', remainingMs: 1, running: true };
    equal([
        { tag: 'notifications' }, { tag: 'utility', widget: 'todo' }, { tag: 'home', floor: 0 },
        { tag: 'utility', widget: 'timer' }, { tag: 'utility', widget: 'clipboard' }, { tag: 'media' },
        { tag: 'compact-timer', countdown }, { tag: 'split', countdown }, { tag: 'calendar' },
    ].map(verticalOwner), ['list', 'list', 'floor', 'timer', null, null, null, null, null]);
});

test('dots jump to a page and keep the pinned state', () => {
    equal(island().touch({ tag: 'go', page: 'media' }).face.tag, 'idle');
    const hovering = island().touch({ tag: 'enter' }).wakeAfter(200).touch({ tag: 'go', page: 'settings' });
    equal([hovering.face.tag, hovering.state.pinned], ['settings', false]);
    equal(hovering.touch({ tag: 'go', page: 'bogus' }).face.tag, 'settings');
    const pinned = island().touch({ tag: 'press' }).touch({ tag: 'go', page: 'calendar' });
    equal([pinned.face.tag, pinned.state.pinned], ['calendar', true]);
});

test('Home has two floors that clamp and reset on every way out', () => {
    const d = island().touch({ tag: 'enter' }).wakeAfter(200).touch({ tag: 'floor', floor: 1 });
    equal([d.face, d.wakeAt, d.state.pinned], [{ tag: 'home', floor: 1 }, null, false]);
    equal(d.touch({ tag: 'floor', floor: 7 }).state.floor, 1);
    equal(d.touch({ tag: 'floor', floor: 0.5 }).state.floor, 1);
    equal(d.touch({ tag: 'press' }).state.floor, 1, 'a click keeps the floor');
    equal(d.touch({ tag: 'floor', floor: -1 }).face.floor, 0);
    for (const leave of [
        { tag: 'swipe', step: 1 }, { tag: 'go', page: 'home' }, { tag: 'close' }, { tag: 'toggle' },
        { tag: 'environment', fullscreen: true }, { tag: 'press', target: 'calendar' },
    ])
        equal(d.touch({ tag: 'environment' }).touch({ tag: 'open', kind: 'home' }).touch({ tag: 'floor', floor: 1 })
            .touch(leave).state.floor, 0, leave.tag);
    equal(island().touch({ tag: 'open', kind: 'media' }).touch({ tag: 'floor', floor: 1 }).state.floor, 0);
});

test('a floor turn guards the top bar for 340 ms', () => {
    const d = island().touch({ tag: 'open', kind: 'home' });
    equal(d.state.floorGuardUntil, null);
    equal(d.touch({ tag: 'floor', floor: 1 }).state.floorGuardUntil, START + 340);
    equal(d.after(100).touch({ tag: 'press' }).state.floorGuardUntil, START + 340);
    equal(d.touch({ tag: 'close' }).state.floorGuardUntil, null);
});

test('a shrinking card grants 800 ms of grace that ends on reentry or outside', () => {
    const shrunk = () => island().touch({ tag: 'enter' }).wakeAfter(200)
        .touch({ tag: 'floor', floor: 1 }).touch({ tag: 'floor', floor: 0 }).touch({ tag: 'leave', vacated: true });
    const waited = shrunk();
    equal(waited.state.closeAt - waited.at, 800);
    equal([waited.wakeAfter(799).face.tag, waited.wakeAfter(1).face.tag], ['home', 'idle']);
    equal(shrunk().after(700).touch({ tag: 'enter' }).state.closeAt, null);
    const outside = shrunk().after(100).touch({ tag: 'leave' });
    equal(outside.state.closeAt - outside.at, 380);
    const late = shrunk().after(700).touch({ tag: 'leave' });
    equal(late.state.closeAt - late.at, 100, 'moving out never extends the grace');
});

test('calendar wakes at the next local midnight', () => {
    const d = island().touch({ tag: 'open', kind: 'calendar' });
    equal([d.face, d.wakeAt], [{ tag: 'calendar', today: startOfDay(START) }, nextMidnight(START)]);
    d.wakeAfter(d.wakeAt - d.at);
    equal(d.face.today, d.at);
});

test('notifications expose only a minute and wake once per minute', () => {
    const d = island().touch({ tag: 'open', kind: 'notifications' });
    const minute = START - START % MINUTE;
    equal([d.face, d.wakeAt], [{ tag: 'notifications', minute }, minute + MINUTE]);
});

test('midnight and month arithmetic use the local calendar across DST', () => {
    for (let month = 0; month < 12; month++) {
        for (let day = 1; day <= 28; day++) {
            const noon = new Date(2027, month, day, 12, 34).getTime();
            const next = new Date(nextMidnight(noon));
            equal([next.getHours(), next.getMinutes(), startOfDay(next.getTime())], [0, 0, next.getTime()]);
            ok(Math.abs(next.getTime() - startOfDay(noon) - 86_400_000) <= 3_600_000, 'one day apart');
        }
    }
    equal([shiftMonth({ year: 2026, month: 11 }, 1), shiftMonth({ year: 2026, month: 0 }, -1),
        shiftMonth({ year: 2026, month: 5 }, -18)],
    [{ year: 2027, month: 0 }, { year: 2025, month: 11 }, { year: 2024, month: 11 }]);
    equal([sameMonth({ year: 2026, month: 1 }, { year: 2026, month: 1 }),
        sameMonth({ year: 2026, month: 1 }, { year: 2025, month: 1 })], [true, false]);
});

test('every month fits six weeks with a leading day and one today', () => {
    for (let year = 2020; year < 2040; year++) {
        for (let month = 0; month < 12; month++) {
            for (const weekStart of [0, 1, 6]) {
                const grid = monthGrid({ year, month }, weekStart, new Date(year, month, 15, 18).getTime());
                const inside = grid.filter(({ outside }) => !outside).map(({ day }) => day);
                equal([grid.length, grid[0].weekday, grid[0].outside, grid.at(-1).outside], [42, weekStart, true, true]);
                equal([inside.length, inside[0], inside.at(-1)],
                    [new Date(year, month + 1, 0).getDate(), 1, inside.length]);
                equal(grid.filter(({ today }) => today).map(({ day }) => day), [15]);
            }
        }
    }
    ok(!monthGrid({ year: 2026, month: 0 }, 1, new Date(2026, 5, 1).getTime()).some(({ today }) => today), 'off month');
});

test('notification bodies become one safe plain line', () => {
    equal([
        plainBody('<b>Hi</b> &amp; bye<br/>there\n\nnow', true),
        plainBody('<a href="https://example.org">Link</a> &lt;3 &#39;ok&#x27; &bogus;', true),
        plainBody('a <3 b &amp; <i>c</i>', false),
        plainBody(null, true),
        plainBody('&#0;&#99999999;', true),
    ], ['Hi & bye there now', 'Link <3 \'ok\' &bogus;', 'a <3 b &amp; <i>c</i>', '', '&#0;&#99999999;']);
    equal(plainBody('&amp;lt;b&amp;gt;', true), '&lt;b&gt;', 'entities decode once');
    equal([...plainBody('x'.repeat(9000), true)].length, 160);
});

test('the feed is newest first and capped', () => {
    const items = Array.from({ length: 30 }, (_, id) => ({ id, at: Math.floor(id / 2) }));
    const feed = newestFirst(items);
    equal([feed.length, feed.slice(0, 4).map(({ id }) => id)], [MAX_NOTIFICATIONS, [29, 28, 27, 26]]);
    equal(items[0].id, 0, 'input order survives');
    equal([0, 59_999, MINUTE, 59 * MINUTE, 60 * MINUTE, 1439 * MINUTE, 1440 * MINUTE, -5]
        .map(age => relativeTime(START, START + age)),
    ['now', 'now', '1m ago', '59m ago', '1h ago', '23h ago', '1d ago', 'now']);
});

test('power profiles and input sources cycle and need a choice', () => {
    const all = ['performance', 'power-saver', 'balanced'];
    equal(['power-saver', 'balanced', 'performance', 'custom'].map(active => nextProfile(all, active)),
        ['balanced', 'performance', 'power-saver', 'power-saver']);
    equal([nextProfile(['balanced'], 'balanced'), nextProfile([], 'balanced')], [null, null]);
    const sources = [{ index: 0 }, { index: 2 }, { index: 3 }];
    equal([0, 2, 3, undefined].map(index => nextSource(sources, index)?.index), [2, 3, 0, 0]);
    equal(nextSource([{ index: 0 }], 0), null);
});

test('volume steps by five percent, caps at full and unmutes only upward', () => {
    equal([stepVolume({ value: 0.42, muted: false }, 1), stepVolume({ value: 0.02, muted: false }, -1),
        stepVolume({ value: 0.98, muted: false }, 1), stepVolume({ value: 1.3, muted: false }, 1),
        stepVolume({ value: 0.4, muted: true }, -1), stepVolume({ value: 0.4, muted: true }, 1)],
    [0.45, 0, 1, null, null, 0.45]);
    equal([[0, false], [0.5, true], [0.2, false], [0.5, false], [1.4, false]].map(args => volumeIcon(...args)),
        ['muted', 'muted', 'low', 'medium', 'high'].map(name => `audio-volume-${name}-symbolic`));
});

test('a card hides only the levels it already shows', () => {
    const shown = face => ['audio-volume-high-symbolic', 'display-brightness-symbolic',
        'microphone-sensitivity-high-symbolic'].map(icon => showsLevel(face, icon));
    equal(shown({ tag: 'home', floor: 1 }), [true, true, false]);
    equal(shown({ tag: 'media' }), [true, false, false]);
    equal(shown({ tag: 'home', floor: 0 }), [false, false, false]);
    equal(shown({ tag: 'idle' }), [false, false, false]);
});

test('GNOME icon names map to island glyphs and app icons pass through', () => {
    const map = names => names.map(name => glyphFor(`${name}-symbolic`));
    equal(map(['battery-level-100-charged', 'battery-level-10-charging', 'battery-level-80-plugged-in', 'ac-adapter']),
        Array(4).fill('battery-charging'));
    equal(map(['battery-level-0', 'battery-level-20', 'battery-caution', 'battery-level-30', 'battery-level-60',
        'battery-level-70', 'battery-good', 'battery-level-90', 'battery-level-100']),
    ['battery-low', 'battery-low', 'battery-low', 'battery-half', 'battery-half',
        'battery', 'battery', 'battery-full', 'battery-full']);
    equal(map(['audio-volume-muted', 'audio-volume-low', 'audio-volume-medium', 'audio-volume-high',
        'audio-volume-overamplified']),
    ['volume-muted', 'volume-low', 'volume-medium', 'volume-high', 'volume-high']);
    equal(map(['microphone-sensitivity-muted', 'microphone-sensitivity-high', 'display-brightness',
        'keyboard-brightness']), ['mic-muted', 'mic', 'brightness', 'keyboard-brightness']);
    equal(map(['network-wireless', 'network-wireless-signal-good', 'network-wireless-disabled',
        'network-wireless-offline']), ['wifi', 'wifi', 'wifi-off', 'wifi-off']);
    equal(map(['bluetooth-active', 'bluetooth-disabled', 'power-profile-balanced', 'power-profile-performance',
        'night-light', 'dark-mode', 'notifications-disabled', 'alarm', 'dialog-information',
        'system-log-out', 'system-reboot']),
    ['bluetooth', 'bluetooth', 'power-mode', 'power-mode', 'night-light', 'dark-style', 'dnd', 'timer', 'bell',
        'logout', 'restart']);
    equal(['org.gnome.Nautilus', 'bluetooth-manager', 'battery-monitor', 'mail-unread-symbolic', ''].map(name => glyphFor(name)),
        Array(5).fill(null));
    equal(['chevron-left', 'media-next', 'media-play'].map(name => glyphFor(name, true)),
        ['chevron-right', 'media-prev', 'media-play']);
});

test('public state exposes counts and playback while private text stays in the island', () => {
    const d = island().sense(mediaSignal({ title: 'private track', artUrl: 'https://private.art' }))
        .sense(runningSignal(START + 3000))
        .sense({ tag: 'todos', items: [{ text: 'private task' }] })
        .sense({ tag: 'clips', ids: ['private clip'] })
        .sense({ tag: 'pins', ids: ['private.desktop'] })
        .sense(notice('private title', { body: 'private body' })).sense(notice('private queue'));
    const read = () => publicState(d.state, d.face, d.at);
    equal(read(), {
        face: 'notice', open: null, floor: 0, pinned: false, hovered: false, fullscreen: false,
        overview: false, menuOpen: false, media: { playing: true },
        countdown: { tag: 'running', remainingMs: 3000 },
        pinnedCount: 1, todoCount: 1, clipCount: 1, utility: 'timer', queueLength: 1,
    });
    d.sense({ tag: 'utility', widget: 'todo' }).touch({ tag: 'open', kind: 'utility' });
    equal(d.face.items[0].text, 'private task');
    ok(!JSON.stringify(read()).includes('private'), 'private utility data leaked');
    d.touch({ tag: 'go', page: 'media' });
    equal(d.face.media.title, 'private track');
    ok(!JSON.stringify(read()).includes('private'), 'private media data leaked');
});

test('the session bus cannot reach system actions or spoof owned state', () => {
    for (const tag of ['powerOff', 'suspend', 'lock', 'screenshot', 'openSettings', 'reboot', 'logout',
        'environment', 'drag', 'demote', 'hold', undefined])
        equal(acceptsGesture({ tag }), false, String(tag));
    for (const tag of ['pins', 'utility', 'todos', 'clips', 'notifications', 'volume', undefined])
        equal(acceptsSignal({ tag }), false, String(tag));
    ok(acceptsGesture({ tag: 'floor' }) && acceptsSignal({ tag: 'level' }), 'documented input still works');
    equal([acceptsGesture(null), acceptsSignal(null)], [false, false]);
    for (const tag of ['powerOff', 'suspend', 'lock', 'screenshot', 'openSettings']) {
        const d = island().touch({ tag: 'open', kind: 'home' }).touch({ tag: 'floor', floor: 1 }).touch({ tag });
        equal([d.commands, d.face], [[], { tag: 'home', floor: 1 }], tag);
    }
});

test('live sources connect once, share and release idempotently', () => {
    const log = [];
    let emit = null;
    const live = createLive((scope, notify) => {
        log.push('connect');
        emit = notify;
        scope.defer(() => log.push('disconnect'));
    });
    equal([countSubscriptions(), log], [0, []]);
    const seen = [];
    const first = live.subscribe(() => seen.push('first'));
    const second = live.subscribe(() => {
        seen.push('second');
        first();
    });
    emit();
    first();
    emit();
    equal([seen, countSubscriptions(), log], [['first', 'second', 'second'], 1, ['connect']]);
    second();
    second();
    emit();
    equal([seen.length, countSubscriptions(), log], [3, 0, ['connect', 'disconnect']]);
    live.subscribe(() => {})();
    equal(log, ['connect', 'disconnect', 'connect', 'disconnect']);
});

test('a live source that fails to connect leaves nothing behind', () => {
    const cleaned = [];
    const live = createLive(scope => {
        scope.defer(() => cleaned.push('partial'));
        throw new Error('missing service');
    }, () => {});
    const release = live.subscribe(() => {});
    equal([countSubscriptions(), cleaned], [0, ['partial']]);
    release();
});

test('hover and grace use exact deadlines and reentry cancels closure', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter' });
    equal(d.wakeAfter(199).face.tag, 'peek');
    equal(d.wakeAfter(1).face.tag, 'media');
    equal(d.state.pinned, false);
    equal(d.touch({ tag: 'leave' }).wakeAfter(379).face.tag, 'media');
    equal(d.touch({ tag: 'enter' }).wakeAfter(1).face.tag, 'media');
    equal(d.touch({ tag: 'leave' }).wakeAfter(380).face.tag, 'compact-media');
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
        equal(driver.wakeAfter(1).face.tag, 'idle');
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
    equal(island().sense(status()).sense(level()).wakeAfter(1600).face.tag, 'idle');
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
    equal(driver.sense({ tag: 'retract', id: 'a' }).face.tag, 'idle');
});

test('only a local click on the current notice activates it and restores compact media', () => {
    const d = island().sense(mediaSignal()).sense(notice('first')).sense(notice('second'));
    const click = { tag: 'activate-notice', id: 'first' };
    equal(acceptsGesture(click), false);
    d.touch({ tag: 'dismiss' });
    equal([d.face.id, d.commands], ['second', [{ to: 'notifications', action: 'release', id: 'first' }]]);
    d.touch(click);
    equal([d.face.id, d.commands], ['second', []]);
    d.touch({ tag: 'enter' }).touch({ ...click, id: 'second' });
    equal([d.face.tag, d.commands], ['compact-media', [{ to: 'notifications', action: 'activate', id: 'second' }]]);
    equal(d.wakeAfter(500).face.tag, 'compact-media');
});

test('expired, retracted and evicted notices release their previews once', () => {
    const d = island().sense(notice('a')).sense(notice('b')).sense(notice('c')).sense(notice('d'));
    const release = id => [{ to: 'notifications', action: 'release', id }];
    equal(d.sense(notice('e')).commands, release('b'));
    equal(d.wakeAfter(4800).commands, release('a'));
    equal(d.face.id, 'c');
    equal(d.sense({ tag: 'retract', id: 'd' }).commands, release('d'));
    equal(d.sense({ tag: 'retract', id: 'c' }).commands, release('c'));
    equal(d.face.id, 'e');
    d.touch({ tag: 'enter' }).sense({ tag: 'retract', id: 'e' });
    equal([d.face.tag, d.wakeAt, d.commands], ['idle', null, release('e')]);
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
    equal(driver.wakeAt - driver.at, 380);
});

test('hover holds elapsed but never a level', () => {
    equal(withElapsed().touch({ tag: 'enter' }).wakeAfter(60_000).face.tag, 'elapsed');
    equal(island().sense(level()).touch({ tag: 'enter' }).wakeAfter(1600).face.tag, 'peek');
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
    equal(driver.wakeAfter(35_000).face.tag, 'idle');
    equal(driver.sense(mediaSignal({ playing: false })).face.tag, 'idle');
    equal(driver.sense(mediaSignal()).face.tag, 'compact-media');
    equal(driver.wakeAfter(600_000).face.tag, 'compact-media');
});

test('an open media card stays pinned past pause expiry until it closes', () => {
    const driver = island().sense(mediaSignal({ playing: false })).touch({ tag: 'press', side: 'left' });
    equal(driver.wakeAt, null);
    equal(driver.wakeAfter(50_000).face.tag, 'media');
    equal(driver.touch({ tag: 'close' }).face.tag, 'idle');
});

test('cards stay open through hover leave', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'press', side: 'left' });
    driver.touch({ tag: 'enter' }).touch({ tag: 'leave' });
    equal(driver.wakeAfter(10_000).face.tag, 'media');
});

test('notices wait behind an open card while levels and statuses drop', () => {
    const driver = island().sense(mediaSignal()).touch({ tag: 'open', kind: 'media' });
    driver.sense(level()).sense(status()).sense(notice());
    equal([driver.face.tag, driver.state.queue.length], ['media', 1]);
    equal(driver.touch({ tag: 'press', target: 'backdrop' }).face.tag, 'notice');
});

for (const page of PAGES) {
    test(`completion closes a pinned ${page} page and never takes the keyboard back`, () => {
        const driver = island().sense(mediaSignal()).sense(runningSignal(START + 100)).touch({ tag: 'open', kind: page });
        driver.wakeAfter(100);
        equal([driver.face.tag, driver.state.countdown, driver.state.open, driver.state.pinned],
            ['elapsed', null, null, false]);
        driver.wakeAfter(TIMINGS.elapsedDwellMs);
        equal([driver.face.tag, driver.state.open], ['compact-media', null]);
    });
}

test('opening a page over an elapsed item keeps it waiting until the page closes', () => {
    const driver = withElapsed().touch({ tag: 'toggle' });
    equal([driver.face.tag, driver.state.queue.length], ['home', 1]);
    equal(driver.wakeAfter(60_000).face.tag, 'home');
    equal(driver.touch({ tag: 'close' }).face.tag, 'elapsed');
});

test('countdown ticks each second while visible', () => {
    const driver = island().sense(runningSignal(START + 3000));
    equal([driver.wakeAt, driver.face.countdown.remainingMs], [START + 1000, 3000]);
    driver.wakeAfter(1004);
    equal([driver.wakeAt, driver.face.countdown.remainingMs], [START + 2000, 1996]);
    driver.touch({ tag: 'open', kind: 'utility' });
    equal([driver.face.tag, driver.face.running, driver.wakeAt], ['utility', true, START + 2000]);
    equal(driver.sense(level()).face.tag, 'utility');
});

test('a hidden countdown wakes only for the front and its own end', () => {
    equal(island().sense(runningSignal(START + 60_000)).sense(level()).wakeAt, START + 1600);
    equal(island().sense(runningSignal(START + 500)).sense(level()).wakeAt, START + 500);
});

test('countdown completion emits complete then persist exactly once', () => {
    const driver = island().sense(runningSignal(START + 3000)).touch({ tag: 'open', kind: 'utility' }).wakeAfter(3000);
    equal(driver.face.tag, 'elapsed');
    equal(driver.commands, [
        { to: 'timer', action: 'complete' },
        { to: 'timer', action: 'persist', countdown: null },
    ]);
    equal([driver.state.countdown, driver.state.open], [null, null]);
    equal(driver.wake().commands, []);
    equal(driver.wakeAfter(8000).face.tag, 'idle');
});

test('a stale restored countdown completes once even when state also carried it', () => {
    const carried = island().sense(runningSignal(START + 1000)).part().state;
    const restored = island(carried, START + 9000).sense(runningSignal(START + 1000));
    equal([restored.face.tag, restored.commands.length], ['elapsed', 2]);
    equal(restored.wake().commands, []);
});

test('wind never starts a countdown', () => {
    const driver = island().touch({ tag: 'wind', minutes: 5 });
    equal([driver.face.tag, driver.state.countdown, driver.commands], ['idle', null, []]);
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
    equal(driver.face.tag, 'idle');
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

test('split opens the entered half', () => {
    for (const [side, page] of [['left', 'media'], ['right', 'utility']]) {
        const d = island().sense(mediaSignal()).sense(pausedSignal(MINUTE));
        equal(d.face.tag, 'split');
        equal(d.touch({ tag: 'enter', side }).wakeAfter(200).face.tag, page);
    }
});

test('losing media empties its page and releases scrub', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'toggle' }).touch({ tag: 'hold', active: true });
    d.sense({ tag: 'media', media: null });
    equal([d.face, d.state.held, d.wakeAt], [{ tag: 'media', media: null, positionUs: 0, lengthUs: 0 }, false, null]);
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

test('skips move ten seconds and stack before the player answers', () => {
    for (const [seconds, expected] of [[10, 53_000_000], [-10, 13_000_000]]) {
        const d = island().sense(mediaSignal({ positionUs: 30_000_000 })).after(3000);
        d.touch({ tag: 'skip', seconds }).touch({ tag: 'skip', seconds });
        equal(d.commands, [{ to: 'media', action: 'skip', positionUs: expected, offsetUs: seconds * 1e6 }]);
    }
    const early = island().sense(mediaSignal({ positionUs: 4_000_000 })).touch({ tag: 'skip', seconds: -10 });
    equal(early.commands[0], { to: 'media', action: 'skip', positionUs: 0, offsetUs: -4_000_000 });
    const live = island().sense(mediaSignal({ lengthUs: 0 })).touch({ tag: 'skip', seconds: 10 });
    equal(live.commands[0], { to: 'media', action: 'skip', positionUs: null, offsetUs: 10_000_000 });
    equal(island().sense(mediaSignal({ canSeek: false })).touch({ tag: 'skip', seconds: 10 }).commands, []);
    equal(island().touch({ tag: 'skip', seconds: 10 }).commands, []);
});

test('a slider hold keeps a hover card open on Home and Now Playing only', () => {
    for (const [page, held] of [['home', true], ['media', true], ['settings', false]]) {
        const d = island().touch({ tag: 'enter' }).wakeAfter(200).touch({ tag: 'go', page });
        d.touch({ tag: 'hold', active: true }).touch({ tag: 'leave' }).wakeAfter(2000);
        equal(d.face.tag, held ? page : 'idle');
    }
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
        { tag: 'pins', ids: ['a.desktop'] },
        { tag: 'utility', widget: pick([...WIDGETS, 'bogus']) },
        { tag: 'todos', items: [{ id: '1', text: 'Task', done: random() < 0.5 }] },
        { tag: 'clips', ids: [1] },
        level(random() * 2),
        status(),
        notice(pick(['a', 'b', 'c', 'd', 'e'])),
        { tag: 'retract', id: pick(['a', 'b']) },
    ]);
    const gesture = () => pick([
        { tag: 'press', target: pick(['housing', 'calendar', 'backdrop', 'close']) },
        { tag: 'open', kind: pick([...PAGES, 'bogus']) },
        { tag: 'swipe', step: pick([-1, 1]) },
        { tag: 'go', page: pick([...PAGES, 'bogus']) },
        { tag: 'floor', floor: pick([-1, 0, 1, 2]) },
        { tag: 'skip', seconds: pick([-10, 10]) },
        { tag: 'hold', active: random() < 0.5 },
        { tag: 'drag', item: pick([{ id: 'a.desktop', action: 'add' }, { kind: 'web', action: 'open' }, null]) },
        { tag: 'environment', fullscreen: random() < 0.25, menuOpen: random() < 0.25, overview: random() < 0.25 },
        { tag: 'demote' },
        { tag: 'toggle' },
        { tag: 'close' },
        { tag: 'dismiss' },
        { tag: 'enter' },
        { tag: 'leave', vacated: random() < 0.5 },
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
    ok(state.open === null || PAGES.includes(state.open), 'only carousel pages open');
    ok(state.floor === 0 || state.floor === 1 && state.open === 'home', 'only Home has a second floor');
    ok(state.visiting === null || state.open === 'utility', 'a visit belongs to the utility page');
    ok(WIDGETS.includes(state.utility), 'utility widget is known');
    ok(!state.pinned || state.open, 'a grab requires a page');
    ok(!state.suppressed || state.hovered, 'suppression ends on exit');
    ok(!state.drag || face.tag === 'drop', 'drop owns the front');
    ok(state.drag || state.passing === null || face.tag === state.passing.kind, 'front matches face');
    ok(!state.openAt || state.hovered && !state.suppressed && !state.open, 'hover deadline only while peeking');
    ok(!state.closeAt || state.open && !state.pinned && !state.held && !state.hovered, 'grace only outside');
    ok(!state.fullscreen || !state.open, 'no card in fullscreen');
    ok(state.passing === null || state.open === null, 'nothing covers a page');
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
    equal(driver.face.tag, 'idle');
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
    equal([rig.conductor.getFace().tag, rig.faces], ['compact-media', ['compact-media', 'compact-media']]);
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
    rig.touch({ tag: 'press', target: 'calendar' });
    equal(order, ['render idle', 'begin calendar', 'end calendar', 'render level']);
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
    equal([rig.conductor.getFace().tag, rig.clock.pending()], ['idle', 0]);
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
    equal(rig.conductor.getFace().tag, 'home');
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
    rig.touch({ tag: 'press', target: 'calendar' });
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
    equal([rig.faces.length, rig.conductor.getFace().tag], [rendered, 'idle']);
    equal(conductorRig({ initialState: carried }).conductor.getFace().countdown.remainingMs, MINUTE);
});

test('stopping from inside a command leaves no wake behind', () => {
    const rig = conductorRig({ onPerform: ({ conductor }) => conductor.stop() });
    rig.emit(runningSignal(START + 100));
    rig.clock.advance(100);
    equal([rig.commands.length, rig.detached, rig.clock.pending()], [1, 1, 0]);
});

test('press during peek cancels the hover wake and pins immediately', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter' }).after(90).touch({ tag: 'press' });
    equal([d.state.openAt, d.state.pinned, d.face.tag], [null, true, 'media']);
    equal(d.touch({ tag: 'leave' }).wakeAfter(800).face.tag, 'media');
});

test('Escape suppresses only until genuine exit', () => {
    const d = island().touch({ tag: 'enter' }).wakeAfter(200);
    equal(d.state.guardUntil, d.at + 180);
    d.touch({ tag: 'close' }).touch({ tag: 'enter' }).wakeAfter(500);
    equal([d.face.tag, d.state.suppressed, d.wakeAt], ['idle', true, null]);
    equal(d.touch({ tag: 'leave' }).touch({ tag: 'enter' }).wakeAfter(200).face.tag, 'home');
    d.touch({ tag: 'leave' }).touch({ tag: 'close' });
    equal(d.state.suppressed, false);
});

test('held mouse button cannot hover-open', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter', buttons: true });
    equal([d.wakeAt, d.face.tag], [null, 'compact-media']);
});

for (const reason of ['overview', 'menuOpen', 'fullscreen']) {
    test(`${reason} cancels hover, press and pending deadlines`, () => {
        const d = island().sense(mediaSignal()).touch({ tag: 'enter' });
        d.touch({ tag: 'environment', [reason]: true }).touch({ tag: 'press' });
        equal([d.wakeAt, d.state.held, d.state.open, d.state.suppressed], [null, false, null, true]);
        d.touch({ tag: 'environment', [reason]: false }).wakeAfter(300);
        equal(d.face.tag, 'compact-media');
    });
}

test('fullscreen sleeps to the countdown deadline and announces exactly once', () => {
    const d = island().sense(runningSignal(START + MINUTE)).sense(mediaSignal());
    d.touch({ tag: 'open', kind: 'media' }).touch({ tag: 'hold', active: true });
    d.touch({ tag: 'environment', fullscreen: true });
    equal([d.state.held, d.wakeAt], [false, START + MINUTE]);
    equal(d.wakeAfter(MINUTE).commands.map(c => c.action), ['complete', 'persist']);
    equal(d.wake().commands, []);
});

test('elapsed closes a hover card and holds while inside', () => {
    const d = island().sense(runningSignal(START + 800)).touch({ tag: 'enter' }).wakeAfter(200);
    equal(d.face.tag, 'utility');
    d.wakeAfter(600);
    equal([d.face.tag, d.state.open, d.state.openAt, d.state.held, d.wakeAt], ['elapsed', null, null, true, null]);
    d.touch({ tag: 'leave' }).wakeAfter(8000);
    equal(d.face.tag, 'idle');
});

test('hovered notice interrupts the peek deadline without opening a card', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter' }).sense(notice());
    equal([d.state.openAt, d.wakeAt, d.state.held], [null, null, true]);
    equal(d.touch({ tag: 'close' }).state.held, false);
});

test('scrub release outside starts fresh grace', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter' }).wakeAfter(200);
    d.touch({ tag: 'hold', active: true }).touch({ tag: 'leave' }).wakeAfter(500);
    equal(d.face.tag, 'media');
    d.touch({ tag: 'hold', active: false });
    equal(d.wakeAfter(380).face.tag, 'compact-media');
});

test('switching page cancels scrub and preserves hover ownership', () => {
    const d = island().sense(mediaSignal()).touch({ tag: 'enter' }).wakeAfter(200);
    d.touch({ tag: 'hold', active: true }).touch({ tag: 'swipe', step: -1 });
    equal([d.face.tag, d.state.held, d.state.pinned], ['home', false, false]);
});

test('failed grab demotes to hover or closes outside', () => {
    const d = island().touch({ tag: 'enter' }).touch({ tag: 'press' }).touch({ tag: 'demote' });
    equal([d.face.tag, d.state.pinned], ['home', false]);
    d.touch({ tag: 'leave' }).touch({ tag: 'press' }).touch({ tag: 'demote' });
    equal(d.face.tag, 'idle');
});

test('a web drop takes the front with its action and nothing the user dragged', () => {
    const d = island().sense(notice()).touch({ tag: 'drag', item: { kind: 'web', action: 'open' } });
    equal(d.face, { kind: 'web', action: 'open', tag: 'drop' });
    d.touch({ tag: 'drag', item: { kind: 'web', action: 'search', tag: 'home' } });
    equal([d.face.tag, d.face.action], ['drop', 'search']);
    d.touch({ tag: 'drag', item: null, inside: true });
    equal([d.face.tag, d.state.drag, d.state.suppressed], ['notice', null, true]);
});

test('drop owns the front and its release suppresses hover inside', () => {
    const d = island().sense(notice()).touch({ tag: 'drag', item: { id: 'a.desktop', action: 'add' } });
    equal(d.face.tag, 'drop');
    d.touch({ tag: 'drag', item: null, inside: true });
    equal([d.face.tag, d.state.suppressed], ['notice', true]);
});

const pins = ['a.desktop', 'b.desktop', 'c.desktop', 'd.desktop'];
test('pins reject paths, duplicates and entries above capacity', () => {
    equal(normalizePins([null, '/app.desktop', 'missing', ...pins, ...pins, 'e.desktop']), pins);
    equal(inspectPin(pins, 'e.desktop'), 'full');
    equal(inspectPin(pins, pins[1]), 'duplicate');
    equal(editPins(pins, 'add', 'e.desktop'), pins);
});

test('pin order changes immutably and missing IDs remain removable', () => {
    equal(editPins(pins, 'move', pins[3], 1), [pins[0], pins[3], pins[1], pins[2]]);
    equal(editPins(pins, 'remove', pins[0]), pins.slice(1));
    equal(editPins([], 'add', pins[0]), [pins[0]]);
    equal(editPins(pins, 'move', pins[0], -1), pins);
    const d = island().touch({ tag: 'open', kind: 'apps' }).sense({ tag: 'pins', ids: [...pins, ...pins] });
    equal(d.face.ids, pins);
});

for (const [kind, spring] of Object.entries(SPRINGS)) {
    test(`${kind} spring has bounded travel and settles exactly`, () => {
        const samples = Array.from({ length: spring.duration + 1 }, (_, ms) =>
            sampleSpring(0, 1, 0, ms, spring).value);
        const peak = Math.max(...samples);
        ok(peak > 1 && peak < 1.09, 'overshoot bounded');
        if (kind === 'expand')
            ok(peak > 1.08, 'organic overshoot');
        if (kind === 'turn')
            ok((peak - 1) * 84 < 1, 'a floor turn overshoots by less than a pixel');
        equal(sampleSpring(0, 1, 0, spring.duration, spring), { value: 1, velocity: 0 });
    });
}

test('reversal retains velocity and position', () => {
    const mid = sampleSpring(128, 360, 0, 74, SPRINGS.expand);
    equal(sampleSpring(mid.value, 128, mid.velocity, 0, SPRINGS.collapse), mid);
});

for (const scaleFactor of [1, 1.25, 2]) {
    test(`all faces retain monitor center at scale ${scaleFactor}`, () => {
        const metrics = { monitorX: -1920, monitorY: 70, monitorWidth: 1920, scaleFactor };
        for (const [tag, w, h] of [
            ['idle', 128, 28], ['compact-media', 160, 28], ['compact-timer', 144, 28],
            ['split', 224, 28], ...PAGES.map(page => [page, 360, 212]),
        ]) {
            const layout = computeLayout({ tag }, metrics);
            equal([layout.width, layout.height, layout.y], [w * scaleFactor, h * scaleFactor, 70 + 2 * scaleFactor]);
            ok(Math.abs(layout.x + layout.width / 2 + 960) <= 0.5, 'center');
        }
    });
}

test('the Action Panel grows downward and drops the brightness row', () => {
    const metrics = { monitorX: 0, monitorY: 0, monitorWidth: 1920, scaleFactor: 1 };
    const height = (floor, backlight) => computeLayout({ tag: 'home', floor }, { ...metrics, backlight }).height;
    equal([height(0, true), height(1, true), height(1, false), height(0, false)], [212, 296, 264, 212]);
    const [tall, short] = [1, 0].map(floor => computeLayout({ tag: 'home', floor }, metrics));
    equal([tall.x, tall.y, tall.width, tall.radius], [short.x, short.y, short.width, short.radius]);
    equal([[960, 212], [960, 298], [779, 100], [780, 2]].map(point => withinRect(tall, ...point)),
        [true, false, false, true]);
    equal(withinRect(null, 0, 0), false);
});

test('narrow panels constrain both edges symmetrically', () => {
    for (const [leftEdge, rightEdge] of [[30, 260], [140, 370]]) {
        const layout = computeLayout({ tag: 'media' },
            { monitorX: 0, monitorY: 0, monitorWidth: 400, leftEdge, rightEdge });
        equal([layout.width, layout.x], [104, 148]);
    }
});

test('disposing a scope restores only its own method overrides', () => {
    const target = Object.create({ inherited: () => 'base' });
    target.own = () => 'original';
    const scope = new Scope();
    const wrap = original => () => `wrapped ${original()}`;
    scope.override(target, 'inherited', wrap);
    scope.override(target, 'own', wrap);
    equal([target.own(), target.inherited()], ['wrapped original', 'wrapped base']);
    target.own = () => 'later extension';
    scope.dispose();
    equal([target.own(), target.inherited(), Object.hasOwn(target, 'inherited')], ['later extension', 'base', false]);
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

const utf8 = text => new TextEncoder().encode(text);
const utf16 = (text, prefix = []) => new Uint8Array([
    ...prefix, ...[...text].flatMap(letter => [letter.charCodeAt(0) & 255, letter.charCodeAt(0) >> 8]),
]);
const google = query => `https://www.google.com/search?q=${query}`;

test('drop types follow one order whatever order the source offers them in', () => {
    const chosen = mimes => pickDropType(mimes)?.mime ?? null;
    equal(chosen(['text/plain', 'text/x-moz-url', 'text/uri-list']), 'text/uri-list');
    equal(chosen(['UTF8_STRING', 'text/plain; charset=utf-8', 'text/html', 'text/x-moz-url']), 'text/x-moz-url');
    equal(chosen(['text/plain', 'Text/Plain; Charset=UTF-8']), 'Text/Plain; Charset=UTF-8');
    equal(chosen(['STRING', 'UTF8_STRING']), 'UTF8_STRING');
    equal(chosen(['image/png', 'text/html']), null);
    equal(chosen(['application/x-moz-tabbrowser-tab']), null);
    equal(chosen([]), null);
});

test('a password manager drag is never read', () => {
    for (const hint of ['x-kde-passwordManagerHint', 'X-KDE-PASSWORDMANAGERHINT'])
        equal(pickDropType(['text/uri-list', 'text/plain', hint]), null);
});

for (const [name, text, uri] of [
    ['one link', 'https://example.com/a\r\n', 'https://example.com/a'],
    ['comments and blank lines', '# saved\r\n\r\nhttps://example.com/a\r\nhttps://other.org\r\n', 'https://example.com/a'],
    ['bare newlines', '#x\nhttp://example.com', 'http://example.com'],
    ['a file', 'file:///home/someone/plan.pdf\r\n', null],
    ['a file before a link', 'file:///tmp/a\r\nhttps://example.com\r\n', null],
    ['a mail address', 'mailto:someone@example.com', null],
    ['a script', 'javascript:alert(1)', null],
    ['a name without a scheme', 'example.com', null],
    ['only comments', '# nothing\r\n', null],
    ['nothing', '', null],
]) {
    test(`a uri list with ${name} ${uri ? 'opens its first link' : 'opens nothing'}`, () => {
        equal(readDrop('uris', utf8(text))?.uri ?? null, uri);
    });
}

test('browser links decode as UTF-16LE from Firefox and UTF-8 from Chrome', () => {
    const link = 'https://example.com/a/b?x=1#part';
    for (const bytes of [
        utf16(`${link}\nExample title`),
        utf16(`${link}\nExample title`, [0xff, 0xfe]),
        utf8(`${link}\nExample title`),
        utf8(link),
    ])
        equal(readDrop('moz', bytes), { action: 'open', uri: link, label: 'example.com' });
    equal(readDrop('moz', utf16('https://example.com/\u0645')).uri, 'https://example.com/\u0645');
});

test('broken or foreign browser links open nothing', () => {
    const whole = utf16('https://example.com');
    equal(readDrop('moz', whole.slice(0, -1)), null, 'odd UTF-16 length');
    equal(readDrop('moz', utf8('javascript:alert(1)\nhttps://example.com')), null, 'title is not a link');
    equal(readDrop('moz', utf8('\nhttps://example.com')), null, 'empty first line');
    equal(readDrop('moz', new Uint8Array([0x68, 0xff, 0xff, 0x68])), null, 'invalid UTF-8');
    equal(readDrop('moz', new Uint8Array(0)), null, 'no bytes');
});

for (const text of [
    'about:config', 'blob:https://example.com/1', 'chrome://settings', 'chrome-extension://abc/x', 'data:text/html,hi',
    'data: text', 'file:///etc/passwd', 'filesystem:https://example.com/x', 'javascript:alert(1)', ' JavaScript:alert(1)',
    'java\u200bscript:alert(1)', 'java\u202escript: alert(1)', 'resource://gre/x', 'vbscript:x', 'view-source:https://example.com',
    'mailto:someone@example.com', 'ssh://host/x', 'tel:+20100', 'magnet:?xt=urn:btih:abc', 'otpauth://totp/x?secret=ABC',
    '/home/someone/secret.txt', '~/notes', '../notes', '\\\\server\\share', 'C:\\Users\\some one\\a.txt',
]) {
    test(`text ${JSON.stringify(text)} neither opens nor searches`, () => {
        equal(readDrop('text', utf8(text)), null);
    });
}

test('a link that carries credentials or hidden structure is refused, never searched', () => {
    for (const text of [
        'https://google.com@evil.example/', 'https://user:pass@example.com', 'someone@example.com',
        'user:pass@example.com/path', 'https://example.com\\@evil.example', 'https://example.com/a\\b',
        'https://example.com/a\tb', 'https://example.com/a\r\nb', 'https:example.com', 'https:///path',
        'https://exa%6dple.com', 'https://example.com:99999999',
    ])
        equal(readDrop('text', utf8(text)), null, text);
    for (const text of ['https://example.com/a\tb', 'https://exam\u200bple.com', 'https://example.com/\u202egnp'])
        equal(readDrop('uris', utf8(text)), null, text);
    equal(readDrop('text', utf8('https://example.com/@someone')).label, 'example.com');
});

test('links longer than 2048 characters are refused', () => {
    const link = length => `https://example.com/${'a'.repeat(length - 20)}`;
    equal(readDrop('text', utf8(link(2048))).uri.length, 2048);
    for (const kind of ['uris', 'moz', 'text'])
        equal(readDrop(kind, utf8(link(2049))), null, kind);
});

test('a preview names the host and nothing else', () => {
    for (const [text, label] of [
        ['HTTPS://Example.com/Private?token=abc#frag', 'example.com'],
        ['http://www.example.com:8443/x', 'www.example.com'],
        ['https://accounts.google.com.evil.example/login', 'accounts.google.com.evil.example'],
        ['http://[::1]:3000/x', '[::1]'],
        ['http://localhost:3000', 'localhost'],
    ])
        equal(readDrop('text', utf8(text)).label, label);
    equal(readDrop('text', utf8('HTTPS://Example.com/A')).uri, 'HTTPS://Example.com/A');
});

test('bare domains open over https and file names are searched', () => {
    for (const text of ['github.com/user/repo', 'www.example.com', 'example.com', 'example.co.uk', 'example.com:8443/x',
        'www.main.py', 'main.py/docs', ' example.org\n'])
        equal(readDrop('text', utf8(text)).uri, `https://${text.trim()}`);
    for (const text of ['main.py', 'notes.md', 'index.html', 'package.json', 'foo.txt', 'lib.rs', 'System.out', 'node.js'])
        equal(readDrop('text', utf8(text)), { action: 'search', uri: google(text), label: text });
});

test('plain text becomes one encoded search', () => {
    for (const [text, query, label] of [
        ['how tall is\r\n\teverest ', 'how%20tall%20is%20everest', 'how tall is everest'],
        ['C++ & C# "x"', 'C%2B%2B%20%26%20C%23%20%22x%22', 'C++ & C# "x"'],
        ['std::vector push', 'std%3A%3Avector%20push', 'std::vector push'],
        ['TypeError: x is undefined', 'TypeError%3A%20x%20is%20undefined', 'TypeError: x is undefined'],
        ['vector<int> size', 'vector%3Cint%3E%20size', 'vector<int> size'],
        ['pass\u200bword\u202e tips', 'password%20tips', 'password tips'],
        ['example.com is down', 'example.com%20is%20down', 'example.com is down'],
    ])
        equal(readDrop('text', utf8(text)), { action: 'search', uri: google(query), label });
    for (const text of ['', ' \n\t ', '\u200b\u200b', '<b>Hello</b>', '<!DOCTYPE html><p>x', 'a <i>slanted</i> word'])
        equal(readDrop('text', utf8(text)), null, text);
});

test('a search keeps 256 whole characters', () => {
    const { uri, label } = readDrop('text', utf8('\u{1f600}'.repeat(300)));
    equal([...label].length, 256);
    equal(uri, google('%F0%9F%98%80'.repeat(256)));
});

test('a drop above the byte cap is refused whole', () => {
    ok(readDrop('text', utf8('a'.repeat(MAX_DROP_BYTES))), 'the cap itself is allowed');
    equal(MAX_DROP_BYTES, 65536);
    for (const kind of ['uris', 'moz', 'text'])
        equal(readDrop(kind, utf8(`https://example.com\n${'a'.repeat(MAX_DROP_BYTES)}`)), null, kind);
});

const RANGE = { low: 0.25, high: 1 };
const samples = (seconds, wave) => {
    const bytes = new Uint8Array(Math.round(seconds * 8000) * 2);
    const view = new DataView(bytes.buffer);
    for (let index = 0; index < bytes.length / 2; index++)
        view.setInt16(index * 2, Math.round(Math.max(-1, Math.min(1, wave(index / 8000))) * 32767), true);
    return bytes;
};
const tone = (hz, gain = 0.5) => at => gain * Math.sin(2 * Math.PI * hz * at);
const beat = gain => at => {
    const since = at % 0.5;
    return gain * (0.6 * Math.exp(-since * 12) * Math.sin(2 * Math.PI * 60 * at) + 0.25 * Math.sin(2 * Math.PI * 660 * at) * (at % 1 < 0.5));
};
const play = (spectrum, bytes) => Array.from({ length: Math.floor(bytes.length / 512) },
    (_, hop) => [...spectrum.push(bytes.subarray(hop * 512, (hop + 1) * 512))]);
const travel = (levels, bar) => Math.max(...levels.map(level => level[bar])) - Math.min(...levels.map(level => level[bar]));

test('each bar answers its own band', () => {
    for (const [hz, bar] of [[80, 0], [700, 1], [3000, 2]]) {
        const last = play(createSpectrum(RANGE), samples(1, tone(hz))).at(-1);
        ok(last[bar] > 0.5, `${hz} Hz raises bar ${bar}: ${last}`);
        ok(last.every((level, index) => index === bar || level < 0.35), `${hz} Hz leaves the others: ${last}`);
    }
});

test('the wave follows a beat, loud or 30 dB quieter', () => {
    for (const gain of [1, 10 ** (-30 / 20)]) {
        const levels = play(createSpectrum(RANGE), samples(3, beat(gain))).slice(32);
        ok(travel(levels, 0) > 0.3, `bass travels ${travel(levels, 0)} at gain ${gain}`);
        ok(travel(levels, 1) > 0.3, `mid travels ${travel(levels, 1)} at gain ${gain}`);
    }
});

test('silence rests every bar on the floor', () => {
    const spectrum = createSpectrum(RANGE);
    equal(play(spectrum, new Uint8Array(4096)).at(-1), [0.25, 0.25, 0.25]);
    play(spectrum, samples(1, beat(1)));
    equal(play(spectrum, new Uint8Array(16000 * 2)).at(-1), [0.25, 0.25, 0.25]);
});

test('audio chunks may split anywhere, even inside a sample', () => {
    const bytes = samples(1, beat(0.8));
    const whole = createSpectrum(RANGE);
    const split = createSpectrum(RANGE);
    const expected = [...whole.push(bytes)];
    let actual = [];
    for (let start = 0, size = 1; start < bytes.length; start += size, size = size % 700 + 37)
        actual = [...split.push(bytes.subarray(start, start + size))];
    equal(actual, expected);
    equal([...split.push(new Uint8Array(0))], expected, 'an empty chunk changes nothing');
});

test('extreme samples stay finite and inside the range', () => {
    const spectrum = createSpectrum(RANGE);
    const square = new Uint8Array(32000);
    for (let index = 0; index < square.length; index += 2)
        square.set(index % 64 < 32 ? [0x00, 0x80] : [0xff, 0x7f], index);
    const random = seededRandom(11);
    const noise = Uint8Array.from({ length: 32000 }, () => Math.floor(random() * 256));
    const floor = Uint8Array.from({ length: 16000 }, () => 0x80).map((_, index) => index % 2 ? 0x80 : 0x00);
    for (const level of [square, noise, floor, new Uint8Array(64000)].flatMap(bytes => play(spectrum, bytes)))
        ok(level.length === 3 && level.every(value => Number.isFinite(value) && value >= 0.25 && value <= 1), `${level}`);
});

test('a reset spectrum behaves like a new one', () => {
    const bytes = samples(0.5, beat(0.1));
    const used = createSpectrum(RANGE);
    used.push(samples(1, tone(80, 1)).subarray(0, 9001));
    used.reset();
    equal(play(used, bytes), play(createSpectrum(RANGE), bytes));
});

const FRAME = 1 / 60;

function playTuck(tuck, seconds, inspect = () => {}) {
    for (let elapsed = 0; elapsed < seconds; elapsed += FRAME) {
        tuck.advance(FRAME);
        inspect(tuck);
    }
}

function tuckNumbers(tuck) {
    return [
        ...Object.values(tuck.channels).flatMap(({ v, d }) => [v, d]),
        ...tuck.hat.flatMap(({ x, y }) => [x, y]), tuck.crown.x, tuck.crown.y, tuck.yaw, tuck.kick, tuck.flip,
        ...tuck.fx.flatMap(({ x, y, age }) => [x, y, age]), ...tuck.at(0, -8),
    ];
}

test('tuck plays all eleven animations with finite bounded values', () => {
    equal([...TUCK_ANIMS].sort(), [
        'dance', 'firework', 'knock', 'listen', 'popper', 'read', 'sleep', 'smile', 'sneak', 'sparkler', 'wink',
    ]);
    for (const name of TUCK_ANIMS) {
        const tuck = createTuck();
        tuck.play(name);
        playTuck(tuck, 26, () => {
            ok(tuck.name === name, `${name} turned into ${tuck.name}`);
            ok(tuckNumbers(tuck).every(value => Number.isFinite(value) && Math.abs(value) < 5000), `${name} diverged`);
            ok(tuck.fx.length <= 16, `${name} kept ${tuck.fx.length} effects`);
        });
    }
    let refused = false;
    try {
        createTuck().play('constructor');
    } catch (_error) {
        refused = true;
    }
    ok(refused, 'an unknown animation was accepted');
});

test('tuck snaps to the same key pose from any state', () => {
    for (const name of TUCK_ANIMS) {
        const fresh = createTuck();
        fresh.snap(name);
        const used = createTuck();
        used.play('sneak');
        playTuck(used, 4);
        used.snap(name);
        equal(tuckNumbers(used), tuckNumbers(fresh), name);
        equal(fresh.isPeeking(), name === 'sneak', `${name} peeking`);
    }
});

test('tuck hangs below the rim only while sneaking', () => {
    const tuck = createTuck();
    tuck.play('sneak');
    const seen = [];
    let deepest = 0;
    playTuck(tuck, 9, () => {
        if (seen.at(-1) !== tuck.isPeeking())
            seen.push(tuck.isPeeking());
        deepest = Math.max(deepest, ...tuck.hat.map(bead => bead.y));
    });
    equal(seen, [false, true, false]);
    ok(deepest > 40 && deepest < 67, `the bell reached ${deepest}`);
    for (const name of TUCK_ANIMS.filter(anim => anim !== 'sneak')) {
        const inside = createTuck();
        inside.play(name);
        playTuck(inside, 16, () => ok(!inside.isPeeking(), `${name} left the pill at ${inside.t}`));
    }
});

test('tuck springs stay continuous when an animation is interrupted', () => {
    for (const from of TUCK_ANIMS) {
        for (const to of TUCK_ANIMS) {
            const tuck = createTuck();
            tuck.play(from);
            playTuck(tuck, 4.3);
            const before = Object.entries(tuck.channels).map(([key, { v }]) => [key, v]);
            tuck.play(to);
            tuck.step(1 / 240);
            for (const [key, value] of before) {
                const jump = Math.abs(tuck.v(key) - value);
                const distance = Math.abs(tuck.channels[key].t - value);
                ok(jump < 0.5 + 0.2 * distance, `${from} to ${to}: ${key} jumped by ${jump}`);
            }
        }
    }
    const tuck = createTuck();
    tuck.play('read');
    playTuck(tuck, 6.3);
    ok(tuck.v('lit') > 0.9 && tuck.v('chair') < 1, 'reading never settled');
    tuck.play('smile');
    playTuck(tuck, 3);
    ok(tuck.v('lit') < 0.05 && tuck.v('book') < 0.05 && tuck.v('chair') > 52, 'an interruption left the props on stage');
});

test('tuck cycles through idle with a breathing pause between clips', () => {
    for (const [today, cycle] of [
        [new Date(2026, 5, 15), TUCK_IDLE_CYCLE], [new Date(2026, 11, 31), TUCK_NEW_YEAR_CYCLE],
    ]) {
        const tuck = createTuck({ today: () => today });
        tuck.follow('idle');
        const order = [];
        playTuck(tuck, 125, () => {
            if (order.at(-1) !== tuck.name)
                order.push(tuck.name);
        });
        const expected = [...cycle.flatMap(name => [name, 'breathe']), cycle[0]];
        equal(order.slice(0, expected.length), expected);
        const { t } = tuck;
        tuck.follow('idle');
        ok(tuck.name === order.at(-1) && tuck.t === t, 'the same cue restarted the cycle');
    }
});

test('tuck adds the New Year clips to idle from Dec 29 to Jan 5', () => {
    for (const [month, day] of [[11, 29], [11, 31], [0, 1], [0, 5]])
        equal(tuckIdleCycle(new Date(2026, month, day, 23, 59)), TUCK_NEW_YEAR_CYCLE, `${month + 1}-${day}`);
    for (const [month, day] of [[11, 28], [0, 6], [0, 29], [10, 30], [6, 1]])
        equal(tuckIdleCycle(new Date(2026, month, day)), TUCK_IDLE_CYCLE, `${month + 1}-${day}`);
    ok([TUCK_IDLE_CYCLE, TUCK_NEW_YEAR_CYCLE].includes(tuckIdleCycle()), 'today has no idle cycle');
    ok(TUCK_NEW_YEAR_CYCLE.every(name => TUCK_ANIMS.includes(name)), 'the cycle names an unknown animation');
    const added = TUCK_NEW_YEAR_CYCLE.filter(name => !TUCK_IDLE_CYCLE.includes(name));
    equal(added, ['popper', 'sparkler', 'firework']);

    let today = new Date(2027, 0, 5, 23, 59);
    const tuck = createTuck({ today: () => today });
    tuck.follow('idle');
    playTuck(tuck, 14);
    ok(tuck.name === 'popper', `the season opened with ${tuck.name}`);
    today = new Date(2027, 0, 6);
    const later = new Set();
    playTuck(tuck, 120, () => {
        if (tuck.t < 1)
            later.add(tuck.name);
    });
    ok(!later.has('sparkler') && !later.has('firework'), 'the New Year clips outlived the season');
});

test('tuck launches the New Year effects on cue and puts the props away', () => {
    const clips = [
        ['popper', 'popper', 7, { confetti: 2, pop: 1 }],
        ['sparkler', 'wand', 7.6, { ember: 69 }],
        ['firework', 'blaze', 7.4, { rocket: 5, bloom: 5 }],
    ];
    for (const [name, prop, duration, expected] of clips) {
        const tuck = createTuck();
        tuck.play(name);
        const seen = new Set();
        let most = 0;
        playTuck(tuck, duration - 0.1, () => {
            most = Math.max(most, tuck.v(prop));
            for (const effect of tuck.fx) {
                seen.add(effect);
                ok(effect.x > 20 && effect.x < TUCK_STAGE.width && effect.y > 0 && effect.y < TUCK_STAGE.height,
                    `${name}: ${effect.kind} starts at ${effect.x}, ${effect.y}`);
            }
        });
        const counts = {};
        for (const { kind } of seen)
            counts[kind] = (counts[kind] ?? 0) + 1;
        if (counts.ember)
            ok(Math.abs(counts.ember - expected.ember) <= 1, `${counts.ember} embers`);
        else
            equal(counts, expected, name);
        ok(name === 'firework' ? most < 0.01 : most > 0.95, `${name}: the ${prop} reached ${most}`);
        ok(Math.abs(tuck.v(prop)) < 0.02, `${name}: the ${prop} stayed at ${tuck.v(prop)}`);
    }
    const tuck = createTuck();
    tuck.play('sparkler');
    playTuck(tuck, 3);
    ok(tuck.v('blaze') > 0.9, 'the sparkler never lit');
    tuck.play('smile');
    playTuck(tuck, 2);
    ok(tuck.v('blaze') < 0.02 && tuck.v('wand') < 0.02 && tuck.fx.length === 0, 'an interruption left the sparkler on');
});

test('tuck keeps his props while media holds the cue', () => {
    for (const [name, prop] of [['listen', 'phones'], ['read', 'book']]) {
        const tuck = createTuck();
        tuck.follow(name);
        playTuck(tuck, 7);
        playTuck(tuck, 30, () => ok(tuck.v(prop) > 0.8, `${name} dropped the ${prop} at ${tuck.t}`));
        tuck.follow(name, { held: false });
        let lowest = 1;
        playTuck(tuck, 14, () => {
            lowest = Math.min(lowest, tuck.v(prop));
        });
        ok(lowest < 0.2, `${name} on request never put the ${prop} away`);
    }
});

test('tuck ignores broken and oversized time steps', () => {
    const tuck = createTuck();
    tuck.advance(-4);
    ok(tuck.t === 0, 'time ran backwards');
    tuck.advance(3600);
    ok(tuck.t <= 0.11, `a sleep skipped ${tuck.t} s`);
});

test('tuck follows the face', () => {
    const video = { desktopId: 'org.gnome.Totem.desktop', title: 'Film', playing: true };
    const cues = [
        { tag: 'idle' }, { tag: 'compact-media', media: song() }, { tag: 'compact-media', media: video },
        { tag: 'compact-media', media: { ...video, playing: false } },
    ];
    equal(cues.map(tuckCue), ['idle', 'listen', 'read', 'sleep']);
    const firefox = { id: 'org.mpris.MediaPlayer2.firefox.instance_1_82|/track|x' };
    const minutes = count => count * 60_000_000;
    for (const media of [
        video, { desktopId: 'vlc.desktop', title: 'Holiday' }, { id: 'org.mpris.MediaPlayer2.mpv|/1|x', title: 'x' },
        { title: 'holiday.MKV' }, { ...firefox, title: 'The Lantern House official trailer' },
        { ...firefox, title: 'Talk', lengthUs: minutes(40) }, { desktopId: 'google-chrome.desktop', title: 'Show S02E04' },
    ])
        ok(isVideoMedia(media), `missed the video ${canonical(media)}`);
    for (const media of [
        null, undefined, {}, song(), { desktopId: 'spotify.desktop', title: 'Trailer', lengthUs: minutes(40) },
        { ...firefox, title: 'Slow Tide', lengthUs: minutes(4) }, { desktopId: 'vlc.desktop', title: 'tide.flac' },
    ])
        ok(!isVideoMedia(media), `took ${canonical(media)} for a video`);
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
