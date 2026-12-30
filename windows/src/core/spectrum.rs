use std::f32::consts::PI;

use crate::core::tokens::{WAVE_HIGH, WAVE_LOW, WAVE_REST};

const GATE: f32 = 0.0008;
const ATTACK: f32 = 0.55;
const RELEASE: f32 = 0.18;

#[derive(Debug, Clone)]
struct Band {
    coeff: f32,
    s1: f32,
    s2: f32,
    count: usize,
}

impl Band {
    fn new(freq_hz: f32, sample_rate: f32) -> Self {
        let omega = 2.0 * PI * (freq_hz / sample_rate.max(8000.0));
        Self {
            coeff: 2.0 * omega.cos(),
            s1: 0.0,
            s2: 0.0,
            count: 0,
        }
    }

    fn feed(&mut self, sample: f32) {
        let s0 = sample + self.coeff * self.s1 - self.s2;
        self.s2 = self.s1;
        self.s1 = s0;
        self.count += 1;
    }

    fn measure(&mut self) -> f32 {
        let power = (self.s1 * self.s1 + self.s2 * self.s2 - self.coeff * self.s1 * self.s2).max(0.0);
        let denom = (self.count.max(1) as f32) * (self.count.max(1) as f32);
        let rms = (power / denom).sqrt();
        self.s1 = 0.0;
        self.s2 = 0.0;
        self.count = 0;
        rms
    }
}

#[derive(Debug, Clone)]
pub struct Spectrum {
    bands: [Band; 3],
    levels: [f32; 3],
    peak: f32,
}

impl Spectrum {
    pub fn new(sample_rate: f32) -> Self {
        Self {
            bands: [
                Band::new(110.0, sample_rate),
                Band::new(620.0, sample_rate),
                Band::new(2600.0, sample_rate),
            ],
            levels: WAVE_REST,
            peak: 0.08,
        }
    }

    pub fn push_mono(&mut self, samples: &[f32]) -> [f32; 3] {
        if samples.is_empty() {
            return self.levels;
        }
        for &sample in samples {
            for band in &mut self.bands {
                band.feed(sample);
            }
        }
        let mut raw = [0.0f32; 3];
        let mut loudest = GATE;
        for i in 0..3 {
            raw[i] = self.bands[i].measure();
            if raw[i] > loudest {
                loudest = raw[i];
            }
        }
        self.peak = (self.peak * 0.96).max(loudest).max(0.02);
        for i in 0..3 {
            let norm = if loudest <= GATE {
                WAVE_LOW
            } else {
                (WAVE_LOW + (raw[i] / self.peak).sqrt() * (WAVE_HIGH - WAVE_LOW)).clamp(WAVE_LOW, WAVE_HIGH)
            };
            let rate = if norm > self.levels[i] { ATTACK } else { RELEASE };
            self.levels[i] += (norm - self.levels[i]) * rate;
        }
        self.levels
    }

    pub fn levels(&self) -> [f32; 3] {
        self.levels
    }

    pub fn reset(&mut self) {
        self.levels = WAVE_REST;
    }
}
