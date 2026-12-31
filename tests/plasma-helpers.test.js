import {
    appDisplayName,
    batteryGlyph,
    classifyDrop,
    desktopIdFromUrl,
    formatMonthHeading,
    formatTimeParts,
    glyphName,
    glyphUrl,
    isVideoPlayer,
    parseJsonArray,
    weekdayHeaders,
} from '../plasma/package/contents/code/plasmaHelpers.mjs';
import { createTuck, TUCK_ANIMS } from '../plasma/package/contents/code/tuck.mjs';
import { paintTuck } from '../plasma/package/contents/code/tuckCanvas.mjs';

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
    } catch (error) {
        failed++;
        console.error(`FAIL ${name}: ${error.message}`);
    }
}

function assert(condition, message) {
    if (!condition)
        throw new Error(message || 'assertion failed');
}

function makeFakeCtx() {
    let calls = 0;
    const noop = () => {
        calls++;
    };
    return {
        get calls() {
            return calls;
        },
        lineCap: 'round',
        lineJoin: 'round',
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        bezierCurveTo: noop,
        quadraticCurveTo: noop,
        closePath: noop,
        arc: noop,
        rect: noop,
        fill: noop,
        stroke: noop,
        clip: noop,
        save: noop,
        restore: noop,
        translate: noop,
        rotate: noop,
        scale: noop,
    };
}

test('glyphName resolves direct glyphs and symbolic aliases', () => {
    assert(glyphName('wifi') === 'wifi', 'direct glyph');
    assert(glyphName('audio-volume-high-symbolic') === 'volume-high', 'alias glyph');
    assert(glyphName('unknown-icon', 'timer') === 'timer', 'fallback glyph');
    assert(glyphUrl('logout') === '../icons/di-logout-symbolic.svg', 'glyph url');
});

test('classifyDrop handles desktop apps, urls, bare domains, and search text', () => {
    const app = classifyDrop(['file:///usr/share/applications/org.kde.dolphin.desktop'], '');
    assert(app.kind === 'app' && app.id === 'org.kde.dolphin.desktop', 'desktop app');

    const link = classifyDrop(['https://kde.org/plasma-desktop'], '');
    assert(link.kind === 'web' && link.action === 'open' && link.label === 'kde.org', 'http link');

    const bare = classifyDrop([], 'github.com/amir-azzam/TuckIsland');
    assert(bare.kind === 'web' && bare.action === 'open' && bare.uri === 'https://github.com/amir-azzam/TuckIsland', 'bare domain');

    const search = classifyDrop([], 'KDE Plasma 6');
    assert(search.kind === 'web' && search.action === 'search' && search.label === 'KDE Plasma 6', 'search query');

    const rejected = classifyDrop([], 'javascript:alert(1)');
    assert(rejected === null, 'rejects unsafe scheme');
});

test('helpers format time, calendar headers, battery glyphs, and video players', () => {
    const twelve = formatTimeParts(new Date(2026, 11, 30, 14, 5).getTime(), false);
    assert(twelve.time === '2:05' && twelve.period === 'PM', '12h format');

    const twentyFour = formatTimeParts(new Date(2026, 11, 30, 14, 5).getTime(), true);
    assert(twentyFour.time === '14:05' && twentyFour.period === '', '24h format');

    assert(formatMonthHeading(2026, 11) === 'December 2026', 'month heading');
    assert(weekdayHeaders(1)[0] === 'Mon' && weekdayHeaders(0)[0] === 'Sun', 'weekday headers');
    assert(isVideoPlayer('Haruna', 'org.kde.haruna') === true, 'detects video player');
    assert(isVideoPlayer('Spotify', 'spotify') === false, 'ignores audio player');
    assert(appDisplayName('org.kde.dolphin.desktop') === 'Dolphin', 'app display name');
    assert(desktopIdFromUrl('file:///usr/share/applications/org.kde.kate.desktop') === 'org.kde.kate.desktop', 'desktop id');
    assert(batteryGlyph(92, false) === 'battery-full', 'battery full');
    assert(batteryGlyph(40, true) === 'battery-charging', 'battery charging');
    assert(parseJsonArray('[{"id":"1"}]').length === 1 && parseJsonArray('bad').length === 0, 'json parser');
});

test('paintTuck draws all 11 animations cleanly on Canvas2D context', () => {
    const tuck = createTuck();
    for (const anim of TUCK_ANIMS) {
        tuck.follow(anim, { held: false, restart: true });
        const duration = anim === 'read' ? 5.8 : 1.9;
        const steps = Math.ceil(duration / 0.05);
        for (let i = 0; i < steps; i++)
            tuck.advance(duration / steps);
        const ctx = makeFakeCtx();
        paintTuck(ctx, tuck, anim === 'listen' ? 160 : 128);
        assert(ctx.calls > 50, `expected draw calls for ${anim}, got ${ctx.calls}`);
    }
});

test('paintTuck never nests a clip and never passes a broken number', () => {
    const ctx = makeFakeCtx();
    const saved = [];
    let clipped = false;
    ctx.save = () => saved.push(clipped);
    ctx.restore = () => {
        clipped = saved.pop();
    };
    ctx.clip = () => {
        assert(!clipped, 'clip inside a clip');
        clipped = true;
    };
    for (const name of ['moveTo', 'lineTo', 'bezierCurveTo', 'quadraticCurveTo', 'arc', 'rect', 'translate', 'rotate', 'scale'])
        ctx[name] = (...values) => assert(values.every(value => Number.isFinite(value)), `${name}(${values})`);
    for (const anim of TUCK_ANIMS) {
        const tuck = createTuck();
        tuck.follow(anim, { held: false, restart: true });
        for (let i = 0; i < 130; i++) {
            tuck.advance(0.06);
            paintTuck(ctx, tuck, 128);
            assert(saved.length === 0 && !clipped, `${anim} left state behind`);
        }
    }
});

console.log(`plasma-helpers: ${passed}/${passed + failed} passed`);
if (failed > 0)
    throw new Error(`${failed} tests failed`);
