import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Scripting from 'resource:///org/gnome/shell/ui/scripting.js';

const OUTPUT_DIR = GLib.getenv('ISLAND_OUTPUT_DIR');
const ASSET_DIR = GLib.getenv('ISLAND_ASSET_DIR');
const PILL_CROP = { width: 640, height: 36 };
const SECONDS = 90;
const RATE = 24000;
const REST = '0.5,1,0.75';
const FLOOR = '0.25,0.25,0.25';
const SHELL_PID = GLib.file_read_link('/proc/self');

const readText = path => new TextDecoder().decode(GLib.file_get_contents(path)[1]);

function recorders() {
    return readText(`/proc/${SHELL_PID}/task/${SHELL_PID}/children`).trim().split(' ').filter(Boolean).flatMap(pid => {
        try {
            const [, name, status] = readText(`/proc/${pid}/stat`).match(/\((.*)\) (\w)/);
            return name === 'parec' ? [{ pid, zombie: status === 'Z' }] : [];
        } catch (_error) {
            return [];
        }
    });
}

function openFiles() {
    const files = Gio.File.new_for_path('/proc/self/fd')
        .enumerate_children('standard::name', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null);
    let count = 0;
    while (files.next_file(null))
        count++;
    files.close(null);
    return count;
}

function writeBeat(path) {
    const samples = new Int16Array(RATE * SECONDS);
    const turn = 2 * Math.PI / RATE;
    for (let index = 0; index < samples.length; index++) {
        const beat = index / RATE % 0.5;
        const bar = index / RATE % 1;
        const kick = 0.6 * Math.exp(-beat * 12) * Math.sin(turn * 60 * index);
        const chord = bar > 0.25 && bar < 0.6 ? 0.2 * Math.sin(turn * 660 * index) : 0;
        const hat = bar > 0.7 && bar < 0.8 ? 0.12 * Math.sin(turn * 3000 * index) : 0;
        samples[index] = Math.round((kick + chord + hat) * 32767 * 0.8);
    }
    const header = new DataView(new ArrayBuffer(44));
    const word = (at, text) => [...text].forEach((letter, index) => header.setUint8(at + index, letter.charCodeAt(0)));
    word(0, 'RIFF');
    header.setUint32(4, 36 + samples.byteLength, true);
    word(8, 'WAVEfmt ');
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, RATE, true);
    header.setUint32(28, RATE * 2, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    word(36, 'data');
    header.setUint32(40, samples.byteLength, true);
    const bytes = new Uint8Array(44 + samples.byteLength);
    bytes.set(new Uint8Array(header.buffer));
    bytes.set(new Uint8Array(samples.buffer), 44);
    GLib.file_set_contents(path, bytes);
}

export function createWaveSuite(kit) {
    const {
        artPath, check, note, controller, settle, capture, sense, touch, mediaFixture, findAll, hasClass, islandRoot,
        toggleExtension, assertActive,
    } = kit;
    const bars = () => findAll(islandRoot(), actor => hasClass(actor, 'di-bar'));
    const scales = () => bars().map(bar => Number(bar.scale_y.toFixed(4)));
    const live = () => controller()?.subscriptions() ?? 0;
    const play = (playing = true) => sense({ tag: 'media', media: mediaFixture(artPath, { playing }) });
    const waitFor = async (ready, message, ms = 4000) => {
        for (let waited = 0; waited < ms && !ready(); waited += 4)
            await Scripting.sleep(4);
        check(ready(), message);
    };
    const record = async (ms, every = 25) => {
        const samples = [];
        for (const end = GLib.get_monotonic_time() + ms * 1000; GLib.get_monotonic_time() < end;) {
            samples.push(scales());
            await Scripting.sleep(every);
        }
        return samples;
    };
    const travel = samples => [0, 1, 2].map(index => {
        const values = samples.map(sample => sample[index]);
        return Math.max(...values) - Math.min(...values);
    });
    const checkMoving = async name => {
        const spans = travel(await record(1600));
        check(spans.every(span => span > 0.3), `${name}: bars moved by ${spans}`);
        check(recorders().length === 1 && live() === 1, `${name}: ${recorders().length} recorders, ${live()} subscriptions`);
        return spans;
    };
    const checkQuiet = async name => {
        check(live() === 0, `${name}: ${live()} subscriptions`);
        if (controller())
            check(scales().join() === REST, `${name}: bars at ${scales()}`);
        await settle(400);
        check(recorders().length === 0, `${name}: recorders ${JSON.stringify(recorders())}`);
    };
    const run = (...argv) => {
        const process = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        return new Promise(resolve => {
            process.communicate_utf8_async(null, null, (_process, result) =>
                resolve(process.communicate_utf8_finish(result)[1]));
        });
    };

    async function checkRhythm() {
        await checkMoving('music');
        const samples = await record(4000, 12);
        const [low, high] = [0.45, 0.65];
        let hits = 0;
        let raised = true;
        for (const [bass] of samples) {
            if (!raised && bass > high)
                hits++;
            raised = raised ? bass > low : bass > high;
        }
        check(hits >= 7 && hits <= 9, `rhythm: ${hits} bass hits in 4 s at 120 beats per minute`);
        check(samples.some(([bass, mid]) => Math.abs(bass - mid) > 0.3), 'rhythm: bars move in step');
        check(samples.flat().every(scale => scale >= 0.25 && scale <= 1), 'rhythm: a bar left its range');
        check(bars().every(bar => !bar.get_transition('wave') && !bar.get_transition('scale-y')),
            'rhythm: a bar runs a transition');
        note(`wave spans ${travel(samples).map(span => span.toFixed(2))}, ${hits} bass hits in 4 s`);
        const frames = [];
        for (const [name, wanted] of [
            ['02-compact-media', () => scales()[0] > 0.85],
            ['02d-wave-frame', () => scales()[0] < 0.4],
        ]) {
            await waitFor(wanted, `${name}: the bass never reached its frame`);
            await capture(name, PILL_CROP);
            const [, bytes] = GLib.file_get_contents(GLib.build_filenamev([OUTPUT_DIR, `${name}.png`]));
            frames.push(GLib.compute_checksum_for_bytes(GLib.ChecksumType.SHA256, new GLib.Bytes(bytes)));
        }
        check(frames[0] !== frames[1], 'the two wave frames are identical');
    }

    async function checkPrivacy() {
        const links = (await run('pw-link', '-l')).split('\n');
        const start = links.findIndex(line => /^parec:/.test(line));
        const fed = links.slice(start + 1).filter((line, index, rest) =>
            rest.slice(0, index + 1).every(entry => /^\s/.test(entry))).map(line => line.trim());
        check(start >= 0 && fed.length > 0 && fed.every(line => line.startsWith('|<- speakers:monitor_')),
            `the wave records ${JSON.stringify(fed)}`);
        check((await run('pw-link', '-o')).includes('fakemic:'), 'the rig has no microphone to avoid');
        const { _volumeInput: input } = Main.panel.statusArea.quickSettings;
        check(input && !input._indicator.visible, 'the microphone indicator is on');
        note(`recorded ports ${JSON.stringify(fed)}, microphone indicator ${input?._indicator.visible}`);
    }

    async function checkHalts() {
        const interfaceSettings = new Gio.Settings({ schema_id: 'org.gnome.desktop.interface' });
        const hide = value => {
            Object.defineProperty(Main.layoutManager.primaryMonitor, 'inFullscreen', { value, configurable: true });
            Main.layoutManager.emit('monitors-changed');
        };
        const lock = value => {
            Main.sessionMode.isLocked = value;
            Main.sessionMode.emit('updated');
        };
        const halts = {
            paused: [() => play(false), () => play()],
            expanded: [() => touch({ tag: 'open', kind: 'media' }), () => touch({ tag: 'close' })],
            fullscreen: [() => hide(true), () => hide(false)],
            'reduced motion': [() => interfaceSettings.set_boolean('enable-animations', false),
                () => interfaceSettings.set_boolean('enable-animations', true)],
            lock: [() => lock(true), () => lock(false)],
            idle: [() => sense({ tag: 'media', media: null }), () => play()],
        };
        for (const [name, [halt, resume]] of Object.entries(halts)) {
            halt();
            await Scripting.sleep(30);
            if (name === 'expanded')
                check(live() === 1, `${name}: ${live()} subscriptions`);
            else
                await checkQuiet(name);
            await settle(400);
            check(recorders().length === 0, `${name}: later recorders ${JSON.stringify(recorders())}`);
            resume();
            await settle();
            await checkMoving(`after ${name}`);
        }
        await toggleExtension(false);
        await checkQuiet('disabled');
        await toggleExtension(true);
        play();
        await settle();
        await checkMoving('after enable');
    }

    async function checkPausedCard() {
        play(false);
        touch({ tag: 'open', kind: 'media' });
        await settle();
        const seen = new Set();
        touch({ tag: 'close' });
        for (let index = 0; index < 60; index++) {
            seen.add(live());
            recorders().forEach(({ pid }) => seen.add(`recorder ${pid}`));
            await Scripting.sleep(8);
        }
        check([...seen].join() === '0', `collapsing a paused card touched ${[...seen]}`);
        play();
        await settle();
    }

    async function checkRecovery() {
        const [{ pid }] = recorders();
        await run('kill', '-KILL', pid);
        await waitFor(() => scales().join() === '0.49,1,0.77', `after a kill the bars stand at ${scales()}`, 600);
        await waitFor(() => recorders().some(recorder => recorder.pid !== pid && !recorder.zombie),
            'the recorder did not come back', 3000);
        await settle(400);
        await checkMoving('after a kill');
        const before = openFiles();
        for (let index = 0; index < 25; index++) {
            play(false);
            await Scripting.sleep(index % 5 * 12);
            play();
            await Scripting.sleep(index % 7 * 12);
        }
        await settle();
        const after = openFiles();
        check(after <= before + 1, `25 pauses took open files from ${before} to ${after}`);
        await checkMoving('after 25 pauses');
        note(`open files ${before} before and ${after} after 25 pauses`);
    }

    async function wave() {
        const track = GLib.build_filenamev([ASSET_DIR, 'beat.wav']);
        writeBeat(track);
        play();
        await settle(1500);
        assertActive('compact media', 'compact-media');
        check(bars().length === 3 && scales().join() === FLOOR, `silence: bars at ${scales()}`);
        const player = Gio.Subprocess.new(['pw-cat', '-p', track], Gio.SubprocessFlags.STDERR_SILENCE);
        await settle(1200);
        await checkRhythm();
        await checkPrivacy();
        await checkHalts();
        await checkPausedCard();
        await checkRecovery();
        player.force_exit();
        await settle(1500);
        check(scales().join() === FLOOR, `after the music: bars at ${scales()}`);
        sense({ tag: 'media', media: null });
        await checkQuiet('end');
    }
    return { wave };
}
