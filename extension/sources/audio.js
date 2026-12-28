import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import { createSpectrum } from '../core/spectrum.js';
import { WAVE } from '../core/tokens.js';
import { createLive } from './live.js';

const CHUNK_BYTES = 4096;
const RETRY_MS = [1000, 2000, 4000];
const ARGUMENTS = [
    '--raw', '--format=s16le', '--channels=1', '--rate=8000', '--latency-msec=32',
    '--device=@DEFAULT_MONITOR@', '--property=media.class=Stream/Input/Audio/Internal',
];

function capture(program, onBytes, onLost) {
    const cancellable = new Gio.Cancellable();
    const process = Gio.Subprocess.new([program, ...ARGUMENTS],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    const stream = process.get_stdout_pipe();
    process.wait_async(null, (_process, result) => process.wait_finish(result));

    const read = () => stream.read_bytes_async(CHUNK_BYTES, GLib.PRIORITY_DEFAULT, cancellable, (_stream, result) => {
        let bytes = null;
        try {
            bytes = stream.read_bytes_finish(result);
        } catch (_error) {
            bytes = null;
        }
        if (bytes?.get_size() > 0 && !cancellable.is_cancelled()) {
            onBytes(bytes.toArray());
            read();
            return;
        }
        stream.close(null);
        process.force_exit();
        if (!cancellable.is_cancelled())
            onLost();
    });
    read();
    return () => {
        cancellable.cancel();
        process.force_exit();
    };
}

export function createAudio() {
    const spectrum = createSpectrum(WAVE);
    let levels = WAVE.rest;
    let generation = 0;

    const { subscribe } = createLive((scope, notify) => {
        const current = ++generation;
        const program = GLib.find_program_in_path('parec');
        let losses = 0;
        let stop = null;
        let cancelRetry = null;

        const show = next => {
            if (generation !== current)
                return;
            levels = next;
            notify();
        };
        const start = () => {
            spectrum.reset();
            stop = capture(program, bytes => {
                losses = 0;
                show(spectrum.push(bytes));
            }, () => {
                stop = null;
                show(WAVE.rest);
                retry();
            });
        };
        const retry = () => {
            if (generation !== current || losses >= RETRY_MS.length)
                return;
            cancelRetry = scope.timeout(GLib, GLib.PRIORITY_DEFAULT, RETRY_MS[losses++], () => {
                start();
                return GLib.SOURCE_REMOVE;
            });
        };

        scope.defer(() => {
            generation++;
            cancelRetry?.();
            stop?.();
            spectrum.reset();
            levels = WAVE.rest;
        });
        if (program)
            start();
    });

    return { subscribe, read: () => levels };
}
