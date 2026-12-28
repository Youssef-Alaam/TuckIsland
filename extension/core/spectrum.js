const RATE = 8000;
const HOP = 256;
const TILT = [1, 1.6, 3];
const GATE = 0.0015;
const LEAK = 0.2;
const SUSTAIN = 0.5;
const REST = 0.002;

const keep = seconds => Math.exp(-HOP / RATE / seconds);
const PEAK_KEEP = keep(4);
const MEAN_KEEP = keep(0.35);
const FALL_KEEP = keep(0.11);

const BANDS = [
    [['low', 180], ['low', 180]],
    [['high', 350], ['high', 350], ['low', 1400], ['low', 1400]],
    [['high', 2200], ['high', 2200]],
];

function createFilter([kind, hz]) {
    const angle = 2 * Math.PI * hz / RATE;
    const alpha = Math.sin(angle) * Math.SQRT1_2;
    const scale = 1 + alpha;
    const sign = kind === 'low' ? 1 : -1;
    const edge = (1 - sign * Math.cos(angle)) / 2 / scale;
    const slope = 2 * sign * edge;
    const back1 = 2 * Math.cos(angle) / scale;
    const back2 = (alpha - 1) / scale;
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    return x => {
        const y = edge * (x + x2) + slope * x1 + back1 * y1 + back2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = Math.abs(y) < 1e-12 ? 0 : y;
        return y1;
    };
}

function createBand(filters, tilt) {
    const chain = filters.map(createFilter);
    let [energy, level, peak, mean, shown] = [0, 0, 0, 0, 0];
    return {
        feed(sample) {
            let value = sample;
            for (const filter of chain)
                value = filter(value);
            energy += value * value;
        },
        measure() {
            const loudness = Math.sqrt(energy / HOP) * tilt;
            energy = 0;
            level = loudness < GATE ? 0 : loudness;
            peak = Math.max(level, peak * PEAK_KEEP);
            mean = level + (mean - level) * MEAN_KEEP;
            return peak;
        },
        show(loudest) {
            const rise = Math.max(0, level - mean);
            const drive = SUSTAIN * level + (1 - SUSTAIN) * 1.6 * rise;
            const target = Math.min(1, drive / Math.max(peak, loudest * LEAK));
            shown = Math.max(target, shown * FALL_KEEP);
            if (shown < REST)
                shown = 0;
            return shown;
        },
    };
}

export function createSpectrum({ low, high }) {
    let bands;
    let levels;
    let filled;
    let pending;

    const reset = () => {
        bands = BANDS.map((filters, index) => createBand(filters, TILT[index]));
        levels = [low, low, low];
        filled = 0;
        pending = -1;
    };

    const feed = sample => {
        for (const band of bands)
            band.feed(sample);
        if (++filled < HOP)
            return;
        filled = 0;
        const loudest = Math.max(GATE, ...bands.map(band => band.measure()));
        levels = bands.map(band => low + (high - low) * band.show(loudest));
    };

    reset();
    return {
        push(bytes) {
            for (const byte of bytes) {
                if (pending < 0) {
                    pending = byte;
                    continue;
                }
                feed(((pending | byte << 8) << 16 >> 16) / 32768);
                pending = -1;
            }
            return levels;
        },
        reset,
    };
}
