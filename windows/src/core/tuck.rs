use std::f32::consts::{PI, TAU};

pub const HOME: f32 = 121.0;
pub const CHAIR: f32 = 113.0;
pub const LAMP: f32 = 136.0;
pub const FLOOR: f32 = 25.8;
pub const RIM: f32 = 27.5;
pub const RUNNER: f32 = 24.0;
pub const KNOB: [f32; 2] = [LAMP - 4.9, 14.0];
pub const MUZZLE: f32 = 6.4;
pub const WAND: f32 = 10.0;
pub const STAGE_WIDTH: f32 = 148.0;
pub const STAGE_HEIGHT: f32 = 28.0;
pub const STAGE_DROP: f32 = 42.0;

const STEP: f32 = 1.0 / 240.0;
const MAX_CATCH_UP: f32 = 0.1;
const SEAT: f32 = CHAIR - HOME;
const CHAIR_AWAY: f32 = 58.0;
const TAIL_LINK: f32 = 3.7;
const TAIL_GRAVITY: f32 = 330.0;
const TAIL_REST: [[f32; 2]; 3] = [[-1.9, -19.6], [-5.4, -20.6], [-8.6, -18.6]];
const TAIL_CEILING: [f32; 3] = [5.4, 4.2, 3.8];
const CROWN_CEILING: f32 = 7.4;
const KNOCKS: [f32; 5] = [0.95, 1.19, 2.75, 2.93, 3.11];
const NOTES: [f32; 8] = [1.0, 1.75, 2.5, 3.5, 4.25, 5.0, 6.0, 6.75];
const SNORES: [f32; 6] = [1.7, 2.7, 5.3, 6.3, 8.9, 9.9];
const PAGE_TURNS: [f32; 2] = [7.5, 9.65];
const HEAVES: [f32; 5] = [CHAIR_AWAY, 35.0, 15.0, 0.0, 0.0];
const BANG: f32 = 1.52;
const LAST_POP: f32 = 4.62;
const EMBER_EVERY: f32 = 0.065;
const FLIGHT: f32 = 0.58;
const ROCKETS: [[f32; 3]; 5] = [
    [0.62, 84.0, 12.6],
    [2.02, 52.0, 13.0],
    [3.42, 91.0, 12.2],
    [3.7, 63.0, 13.4],
    [3.98, 37.0, 12.4],
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
pub enum Chan {
    X = 0, Y, Rot, Tilt, S, Lean,
    Gx, Gy, EL, ER, CL, CR,
    Mc, Mo, Mw, Mx, Blush, BL, BR,
    Lx, Ly, Rx, Ry, Ls, Rs,
    Grip, Legs, HatK, Pdy, Prot,
    Chair, Rock, Sit, Lamp, Lit, Pull, Reach, Haul,
    Book, Open, Bx, By, Hold, Phones,
    Popper, Cord, Wand, Blaze, Aim,
}

const CHAN_COUNT: usize = 49;

const REST: [(f32, f32, f32); CHAN_COUNT] = [
    (0.0, 3.2, 0.7), (0.0, 5.0, 0.62), (0.0, 3.4, 0.8), (0.0, 3.2, 0.5),
    (1.0, 5.0, 0.42), (1.0, 3.0, 0.75),
    (0.0, 9.0, 0.9), (0.0, 9.0, 0.9),
    (1.0, 17.0, 0.95), (1.0, 17.0, 0.95), (1.0, 9.0, 1.0), (1.0, 9.0, 1.0),
    (0.55, 6.0, 0.7), (0.0, 8.0, 0.8), (1.0, 7.0, 0.8), (0.0, 6.0, 0.7), (0.25, 2.0, 1.0),
    (0.0, 6.0, 0.5), (0.0, 6.0, 0.5),
    (-8.5, 6.0, 0.68), (-3.2, 6.0, 0.68), (8.5, 6.0, 0.68), (-3.2, 6.0, 0.68),
    (1.0, 9.0, 0.6), (1.0, 9.0, 0.6),
    (0.0, 7.0, 0.95), (0.0, 5.0, 0.6), (250.0, 3.0, 1.0),
    (0.0, 10.0, 0.36), (0.0, 6.0, 0.42),
    (CHAIR_AWAY, 2.4, 0.9), (0.0, 1.25, 0.13), (0.0, 5.0, 0.9),
    (0.0, 3.4, 0.8), (0.0, 13.0, 0.9), (0.0, 9.0, 0.45), (0.0, 4.6, 0.9), (0.0, 6.0, 0.95),
    (0.0, 7.0, 0.8), (0.0, 4.2, 0.62), (9.0, 5.0, 0.8), (-1.0, 5.0, 0.8), (0.0, 5.0, 0.9),
    (0.0, 3.0, 0.62),
    (0.0, 5.5, 0.62), (0.0, 9.0, 0.9), (0.0, 5.5, 0.7), (0.0, 7.0, 0.5), (-2.6, 6.0, 0.7),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TuckAnim {
    Breathe,
    Sleep,
    Listen,
    Read,
    Dance,
    Smile,
    Wink,
    Knock,
    Sneak,
    Popper,
    Sparkler,
    Firework,
}

impl TuckAnim {
    pub const ALL: [TuckAnim; 11] = [
        TuckAnim::Sleep,
        TuckAnim::Listen,
        TuckAnim::Read,
        TuckAnim::Dance,
        TuckAnim::Smile,
        TuckAnim::Wink,
        TuckAnim::Knock,
        TuckAnim::Sneak,
        TuckAnim::Popper,
        TuckAnim::Sparkler,
        TuckAnim::Firework,
    ];

    pub const IDLE_CYCLE: [TuckAnim; 6] = [
        TuckAnim::Smile,
        TuckAnim::Wink,
        TuckAnim::Knock,
        TuckAnim::Sneak,
        TuckAnim::Dance,
        TuckAnim::Sleep,
    ];

    pub const NEW_YEAR_CYCLE: [TuckAnim; 9] = [
        TuckAnim::Smile,
        TuckAnim::Popper,
        TuckAnim::Wink,
        TuckAnim::Sparkler,
        TuckAnim::Knock,
        TuckAnim::Firework,
        TuckAnim::Sneak,
        TuckAnim::Dance,
        TuckAnim::Sleep,
    ];

    pub fn idle_cycle(month: u32, day: u32) -> &'static [TuckAnim] {
        if (month == 12 && day >= 29) || (month == 1 && day <= 5) {
            &Self::NEW_YEAR_CYCLE
        } else {
            &Self::IDLE_CYCLE
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            TuckAnim::Breathe => "breathe",
            TuckAnim::Sleep => "sleep",
            TuckAnim::Listen => "listen",
            TuckAnim::Read => "read",
            TuckAnim::Dance => "dance",
            TuckAnim::Smile => "smile",
            TuckAnim::Wink => "wink",
            TuckAnim::Knock => "knock",
            TuckAnim::Sneak => "sneak",
            TuckAnim::Popper => "popper",
            TuckAnim::Sparkler => "sparkler",
            TuckAnim::Firework => "firework",
        }
    }

    pub fn from_name(name: &str) -> Option<Self> {
        match name {
            "breathe" => Some(TuckAnim::Breathe),
            "sleep" => Some(TuckAnim::Sleep),
            "listen" => Some(TuckAnim::Listen),
            "read" => Some(TuckAnim::Read),
            "dance" => Some(TuckAnim::Dance),
            "smile" => Some(TuckAnim::Smile),
            "wink" => Some(TuckAnim::Wink),
            "knock" => Some(TuckAnim::Knock),
            "sneak" => Some(TuckAnim::Sneak),
            "popper" => Some(TuckAnim::Popper),
            "sparkler" => Some(TuckAnim::Sparkler),
            "firework" => Some(TuckAnim::Firework),
            _ => None,
        }
    }

    fn spec(self) -> (f32, f32, Option<(f32, f32)>) {
        match self {
            TuckAnim::Breathe => (5.0, 1.0, None),
            TuckAnim::Listen => (8.0, 3.06, Some((1.5, 7.5))),
            TuckAnim::Read => (12.0, 6.3, Some((6.07, 10.32))),
            TuckAnim::Sleep => (10.8, 4.2, None),
            TuckAnim::Dance => (8.0, 0.72, None),
            TuckAnim::Smile => (6.6, 2.25, None),
            TuckAnim::Wink => (4.6, 1.32, None),
            TuckAnim::Knock => (6.8, 0.98, None),
            TuckAnim::Sneak => (9.2, 4.1, None),
            TuckAnim::Popper => (7.0, 2.42, None),
            TuckAnim::Sparkler => (7.6, 2.5, None),
            TuckAnim::Firework => (7.4, 4.72, None),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TuckCue {
    Idle,
    Fixed(TuckAnim),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FxKind {
    Note,
    Z,
    Ring,
    Tick,
    Click,
    Ting,
    Pop,
    Confetti,
    Ember,
    Rocket,
    Bloom,
}

#[derive(Debug, Clone, Copy)]
pub struct TuckFx {
    pub kind: FxKind,
    pub x: f32,
    pub y: f32,
    pub n: i32,
    pub age: f32,
    pub life: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct Bead {
    pub x: f32,
    pub y: f32,
    pub px: f32,
    pub py: f32,
}

#[derive(Debug, Clone, Copy)]
struct Spring {
    v: f32,
    d: f32,
    t: f32,
    f: f32,
    z: f32,
}

pub fn clamp(v: f32, lo: f32, hi: f32) -> f32 {
    v.clamp(lo, hi)
}

pub fn mix(a: f32, b: f32, k: f32) -> f32 {
    a + (b - a) * k
}

pub fn smooth(v: f32, from: f32, to: f32) -> f32 {
    let k = clamp((v - from) / (to - from), 0.0, 1.0);
    k * k * (3.0 - 2.0 * k)
}

fn within(t: f32, from: f32, to: f32) -> bool {
    t >= from && t < to
}

pub fn is_video_app(identity: &str, title: &str, length_us: i64) -> bool {
    let lower_title = title.to_ascii_lowercase();
    for ext in [".mp3", ".flac", ".ogg", ".opus", ".m4a", ".aac", ".wav", ".wma"] {
        if lower_title.ends_with(ext) {
            return false;
        }
    }
    for ext in [".mkv", ".mp4", ".m4v", ".webm", ".avi", ".mov", ".wmv", ".mpeg", ".mpg"] {
        if lower_title.ends_with(ext) {
            return true;
        }
    }
    let lower_app = identity.to_ascii_lowercase();
    for player in ["vlc", "mpv", "mpc-hc", "mpc-be", "potplayer", "kodi", "plex", "jellyfin", "stremio", "netflix", "disney", "primevideo", "films"] {
        if lower_app.contains(player) {
            return true;
        }
    }
    let is_browser = ["chrome", "msedge", "edge", "firefox", "brave", "vivaldi", "opera", "zen"]
        .iter()
        .any(|b| lower_app.contains(b));
    if is_browser {
        let video_word = ["youtube", "netflix", "twitch", "vimeo", "trailer", "episode", "livestream", "movie"]
            .iter()
            .any(|w| lower_title.contains(w));
        if video_word || length_us >= 12 * 60 * 1_000_000 {
            return true;
        }
    }
    false
}

#[derive(Debug, Clone)]
pub struct Tuck {
    channels: [Spring; CHAN_COUNT],
    pub cue: Option<TuckCue>,
    pub held: bool,
    pub turn: usize,
    cycle: &'static [TuckAnim],
    pub anim: TuckAnim,
    pub t: f32,
    dt: f32,
    debt: f32,
    pub yaw: f32,
    pub kick: f32,
    pub flip: f32,
    pub fx: Vec<TuckFx>,
    pub crown: [f32; 2],
    pub hat: [Bead; 3],
}

impl Default for Tuck {
    fn default() -> Self {
        Self::new()
    }
}

impl Tuck {
    pub fn new() -> Self {
        let mut tuck = Self {
            channels: [Spring { v: 0.0, d: 0.0, t: 0.0, f: 1.0, z: 1.0 }; CHAN_COUNT],
            cue: None,
            held: false,
            turn: 0,
            cycle: &TuckAnim::IDLE_CYCLE,
            anim: TuckAnim::Smile,
            t: 0.0,
            dt: 0.0,
            debt: 0.0,
            yaw: 0.0,
            kick: 0.0,
            flip: 0.0,
            fx: Vec::new(),
            crown: [HOME, 9.8],
            hat: [Bead { x: HOME, y: 9.8, px: HOME, py: 9.8 }; 3],
        };
        tuck.reset();
        tuck.play(TuckAnim::Smile);
        tuck
    }

    pub fn reset(&mut self) {
        for (i, &(rest, freq, damp)) in REST.iter().enumerate() {
            self.channels[i] = Spring { v: rest, d: 0.0, t: rest, f: freq, z: damp };
        }
        self.dt = 0.0;
        self.debt = 0.0;
        self.yaw = 0.0;
        self.kick = 0.0;
        self.flip = 0.0;
        self.fx.clear();
        self.crown = [HOME, 9.8];
        for i in 0..3 {
            let [x, y] = self.at(TAIL_REST[i][0], TAIL_REST[i][1]);
            self.hat[i] = Bead { x, y, px: x, py: y };
        }
    }

    pub fn play(&mut self, anim: TuckAnim) {
        self.anim = anim;
        self.t = 0.0;
    }

    pub fn follow(&mut self, cue: Option<TuckCue>, held: bool, restart: bool) {
        if !restart && cue == self.cue && held == self.held {
            return;
        }
        self.cue = cue;
        self.held = held;
        self.turn = 0;
        let pose = self.pose();
        self.play(pose);
    }

    pub fn set_today(&mut self, month: u32, day: u32) {
        self.cycle = TuckAnim::idle_cycle(month, day);
    }

    pub fn pose(&self) -> TuckAnim {
        match self.cue {
            Some(TuckCue::Idle) => self.cycle[0],
            Some(TuckCue::Fixed(anim)) => anim,
            None => self.anim,
        }
    }

    pub fn snap(&mut self, anim: TuckAnim) {
        self.reset();
        self.play(anim);
        let (_, key, _) = anim.spec();
        while self.t < key {
            self.step(STEP);
        }
    }

    pub fn advance(&mut self, seconds: f32) {
        self.debt += clamp(seconds, 0.0, MAX_CATCH_UP);
        while self.debt >= STEP {
            self.step(STEP);
            self.debt -= STEP;
        }
    }

    pub fn advance_total(&mut self, seconds: f32) {
        let steps = (seconds / 0.05).ceil().max(1.0) as usize;
        let dt = seconds / steps as f32;
        for _ in 0..steps {
            self.advance(dt);
        }
    }

    pub fn is_peeking(&self) -> bool {
        self.v(Chan::Rot) > 0.05 || self.v(Chan::Y) > 1.2
    }

    pub fn is_calm(&self) -> bool {
        matches!(self.anim, TuckAnim::Breathe | TuckAnim::Sleep) && self.t > 1.5
    }

    pub fn v(&self, ch: Chan) -> f32 {
        self.channels[ch as usize].v
    }

    fn to(&mut self, ch: Chan, target: f32, freq: Option<f32>, damp: Option<f32>) {
        let c = &mut self.channels[ch as usize];
        c.t = target;
        if let Some(f) = freq {
            c.f = f;
        }
        if let Some(z) = damp {
            c.z = z;
        }
    }

    fn set(&mut self, list: &[(Chan, f32)], freq: Option<f32>, damp: Option<f32>) {
        for &(ch, target) in list {
            self.to(ch, target, freq, damp);
        }
    }

    fn bump(&mut self, ch: Chan, velocity: f32) {
        self.channels[ch as usize].d += velocity;
    }

    fn hit(&self, at: f32) -> bool {
        self.t >= at && self.t - self.dt < at
    }

    fn blink(&mut self, times: &[f32]) {
        if times.iter().any(|&at| within(self.t, at, at + 0.085)) {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0)], None, None);
        }
    }

    fn emit(&mut self, kind: FxKind, x: f32, y: f32, life: f32, n: i32) {
        self.fx.push(TuckFx { kind, x, y, n, age: 0.0, life });
    }

    pub fn at(&self, x: f32, y: f32) -> [f32; 2] {
        let lean = self.v(Chan::Lean);
        let squash = self.v(Chan::S).max(0.1);
        let sx = x * lean / squash.powf(0.75);
        let sy = y * squash * lean;
        let (s_t, c_t) = self.v(Chan::Tilt).sin_cos();
        let tx = sx * c_t - sy * s_t;
        let ty = sx * s_t + sy * c_t + 8.0;
        let (s_r, c_r) = self.v(Chan::Rot).sin_cos();
        let px = HOME + self.v(Chan::X) + tx * c_r - ty * s_r;
        let py = FLOOR + self.v(Chan::Y) - 8.0 + tx * s_r + ty * c_r;
        let rock = self.v(Chan::Rock) * self.v(Chan::Sit);
        let cx = CHAIR + self.v(Chan::Chair);
        let cy = FLOOR - RUNNER;
        let (s_k, c_k) = rock.sin_cos();
        [
            cx + RUNNER * rock + (px - cx) * c_k - (py - cy) * s_k,
            cy + (px - cx) * s_k + (py - cy) * c_k,
        ]
    }

    fn tip(&self, length: f32) -> [f32; 2] {
        let [x, y] = self.at(self.v(Chan::Lx), self.v(Chan::Ly));
        let angle = self.v(Chan::Rot) + self.v(Chan::Tilt) + self.v(Chan::Rock) * self.v(Chan::Sit) + self.v(Chan::Aim);
        [x + length * angle.cos(), y + length * angle.sin()]
    }

    fn step(&mut self, dt: f32) {
        let (duration, _, hold) = self.anim.spec();
        self.dt = dt;
        self.t += dt;
        if self.held {
            if let Some((h0, h1)) = hold {
                if self.t >= h1 {
                    self.t -= h1 - h0;
                }
            } else if self.t >= duration {
                self.finish(duration);
            }
        } else if self.t >= duration {
            self.finish(duration);
        }
        for (i, &(rest, freq, damp)) in REST.iter().enumerate() {
            self.channels[i].t = rest;
            self.channels[i].f = freq;
            self.channels[i].z = damp;
        }
        self.yaw = 0.0;
        self.kick = 0.0;
        self.flip = 0.0;
        let t = self.t;
        match self.anim {
            TuckAnim::Breathe => self.run_breathe(t),
            TuckAnim::Listen => self.run_listen(t),
            TuckAnim::Read => self.run_read(t),
            TuckAnim::Sleep => self.run_sleep(t),
            TuckAnim::Dance => self.run_dance(t),
            TuckAnim::Smile => self.run_smile(t),
            TuckAnim::Wink => self.run_wink(t),
            TuckAnim::Knock => self.run_knock(t),
            TuckAnim::Sneak => self.run_sneak(t),
            TuckAnim::Popper => self.run_popper(t),
            TuckAnim::Sparkler => self.run_sparkler(t),
            TuckAnim::Firework => self.run_firework(t),
        }
        for ch in &mut self.channels {
            let w = ch.f * TAU;
            ch.d += (w * w * (ch.t - ch.v) - 2.0 * ch.z * w * ch.d) * dt;
            ch.v += ch.d * dt;
        }
        self.swing_hat(dt);
        for effect in &mut self.fx {
            effect.age += dt;
        }
        self.fx.retain(|effect| effect.age < effect.life);
    }

    fn finish(&mut self, duration: f32) {
        if self.cue != Some(TuckCue::Idle) {
            self.t -= duration;
        } else if self.anim == TuckAnim::Breathe {
            self.turn = (self.turn + 1) % self.cycle.len();
            self.play(self.cycle[self.turn]);
        } else {
            self.play(TuckAnim::Breathe);
        }
    }

    fn swing_hat(&mut self, dt: f32) {
        let stiffness = self.v(Chan::HatK);
        let damp = (-6.5 * dt).exp();
        let [root_x, root_y] = self.at(0.2, -16.4);
        self.crown = [root_x, root_y.max(CROWN_CEILING)];
        for i in 0..3 {
            let [rest_x, rest_y] = self.at(TAIL_REST[i][0], TAIL_REST[i][1]);
            let pull = stiffness * (1.5 - i as f32 * 0.35);
            let b = &mut self.hat[i];
            let vx = (b.x - b.px) * damp;
            let vy = (b.y - b.py) * damp;
            b.px = b.x;
            b.py = b.y;
            b.x += vx + (rest_x - b.x) * pull * dt * dt;
            b.y += vy + ((rest_y - b.y) * pull + TAIL_GRAVITY) * dt * dt;
        }
        for _ in 0..4 {
            let mut ax = self.crown[0];
            let mut ay = self.crown[1];
            for i in 0..3 {
                let dx = self.hat[i].x - ax;
                let dy = self.hat[i].y - ay;
                let dist = dx.hypot(dy).max(1.0);
                let excess = (dist - TAIL_LINK) / dist * if i > 0 { 0.5 } else { 1.0 };
                self.hat[i].x -= dx * excess;
                self.hat[i].y -= dy * excess;
                if i > 0 {
                    self.hat[i - 1].x += dx * excess;
                    self.hat[i - 1].y += dy * excess;
                }
                ax = self.hat[i].x;
                ay = self.hat[i].y;
            }
            for i in 0..3 {
                self.hat[i].y = self.hat[i].y.max(TAIL_CEILING[i]);
            }
        }
    }

    fn run_breathe(&mut self, t: f32) {
        self.to(Chan::S, 1.005 + 0.016 * (t * 2.1).sin(), Some(2.4), Some(0.9));
        self.to(Chan::Tilt, 0.02 * (t * 1.05).sin(), Some(1.6), Some(0.9));
        self.set(&[(Chan::Mc, 0.75), (Chan::Blush, 0.4)], None, None);
        if within(t, 1.7, 2.7) {
            self.set(&[(Chan::Gx, -0.7), (Chan::Gy, 0.15)], Some(5.0), Some(0.95));
        }
        self.blink(&[1.6, 3.9]);
    }

    fn run_listen(&mut self, t: f32) {
        let beat = 0.5;
        let index = (t / beat).floor() as i32;
        let phase = t / beat - index as f32;
        let side = if (index / 2) % 2 != 0 { 1.0 } else { -1.0 };
        if t < 0.2 {
            self.set(&[(Chan::EL, 1.15), (Chan::ER, 1.15), (Chan::Gy, -0.9), (Chan::BL, -1.0), (Chan::BR, -1.0)], None, None);
        }
        if t < 7.6 {
            self.to(Chan::Phones, 1.0, Some(3.1), Some(0.66));
        }
        if t < 0.98 {
            let y = -7.6 - 4.2 * (1.0 - smooth(t, 0.3, 0.56));
            self.set(&[(Chan::Lx, -10.9), (Chan::Ly, y), (Chan::Rx, 10.9), (Chan::Ry, y), (Chan::Gy, if t < 0.2 { -0.9 } else { 0.0 })], Some(8.0), Some(0.8));
        }
        if self.hit(0.5) {
            self.bump(Chan::S, -3.2);
            self.bump(Chan::Pdy, 10.0);
        }
        if t > 1.0 && t < 7.6 {
            let down = phase < 0.2;
            let hand_y = -2.7 - if down { 0.0 } else { 0.9 };
            self.set(&[(Chan::S, if down { 0.93 } else { 1.035 }), (Chan::Y, if down { 0.2 } else { -0.5 })], Some(6.5), Some(0.5));
            self.to(Chan::Tilt, side * if down { 0.11 } else { 0.06 }, Some(3.4), Some(0.55));
            self.to(Chan::X, side * 1.1, Some(2.2), Some(0.7));
            self.kick = 2.1 * (PI * smooth(phase, 0.3, 1.0)).sin();
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.0), (Chan::CR, 1.0), (Chan::Mc, 1.05), (Chan::Mw, 1.05), (Chan::Blush, 0.85), (Chan::BL, -0.3), (Chan::BR, -0.3)], None, None);
            self.set(&[(Chan::Lx, -8.8), (Chan::Ly, hand_y), (Chan::Rx, 8.8), (Chan::Ry, hand_y)], Some(6.0), Some(0.65));
            if within(t, 3.0, 5.0) {
                self.set(&[(Chan::Rx, 11.0), (Chan::Ry, -7.2), (Chan::Tilt, 0.13 * if down { 1.1 } else { 0.8 }), (Chan::Mo, 0.3)], Some(6.0), Some(0.7));
            }
            if within(t, 5.5, 6.5) {
                self.set(&[(Chan::EL, 1.05), (Chan::ER, 0.0), (Chan::Gx, -0.5), (Chan::Mx, 0.5)], None, None);
            }
            if self.hit(index as f32 * beat) {
                self.bump(Chan::Pdy, 6.0);
            }
        }
        if t >= 7.6 {
            self.set(&[(Chan::Lx, -10.6), (Chan::Ly, -11.4), (Chan::Rx, 10.6), (Chan::Ry, -11.4), (Chan::Mc, 1.0)], Some(7.0), Some(0.75));
        }
        for (n, &at) in NOTES.iter().enumerate() {
            if self.hit(at) {
                self.emit(FxKind::Note, 46.0, if n % 2 != 0 { 17.5 } else { 12.0 }, 2.9, n as i32);
            }
        }
    }

    fn run_read(&mut self, t: f32) {
        if t < 0.2 {
            self.set(&[(Chan::Gx, 1.0), (Chan::Gy, -0.3), (Chan::EL, 1.2), (Chan::ER, 1.2), (Chan::BL, -1.2), (Chan::BR, -1.2), (Chan::Mc, 0.9), (Chan::S, 0.9)], None, None);
        } else if t < 0.78 {
            let swing = (t * 30.0).sin();
            self.set(&[(Chan::X, 47.0), (Chan::Tilt, 0.22), (Chan::Gx, 1.0), (Chan::Mc, 0.9)], Some(3.4), Some(0.95));
            self.set(&[(Chan::Lx, -9.4 + swing), (Chan::Ly, -4.6 - 1.6 * swing), (Chan::Rx, 9.4 + swing), (Chan::Ry, -4.6 + 1.6 * swing)], Some(8.0), Some(0.8));
            self.kick = swing * 1.6;
        } else if t < 2.2 {
            let heave = (t - 0.82) / 0.36;
            let pulling = heave.rem_euclid(1.0) < 0.5;
            let idx = (heave.floor() as i32).clamp(-1, 3) + 1;
            self.to(Chan::Chair, HEAVES[idx as usize], Some(2.5), Some(0.95));
            self.to(Chan::Haul, 1.0, None, None);
            let chair_x = self.v(Chan::Chair);
            self.to(Chan::X, chair_x + SEAT - 23.9, Some(9.0), Some(1.0));
            self.set(&[
                (Chan::Tilt, if pulling { -0.24 } else { -0.08 }),
                (Chan::S, if pulling { 0.93 } else { 1.02 }),
                (Chan::Gx, 0.7),
                (Chan::EL, if pulling { 0.0 } else { 1.0 }),
                (Chan::ER, if pulling { 0.0 } else { 1.0 }),
                (Chan::CL, -0.7), (Chan::CR, -0.7), (Chan::Mw, 0.7),
                (Chan::Mc, if pulling { -0.5 } else { 0.4 }), (Chan::Blush, 0.7),
            ], Some(7.0), Some(0.7));
            if pulling {
                self.set(&[(Chan::Lx, -11.6), (Chan::Ly, -6.8)], Some(5.0), Some(0.7));
            } else {
                self.set(&[(Chan::Lx, -9.4), (Chan::Ly, -3.4)], Some(5.0), Some(0.7));
            }
            self.to(Chan::Rock, if pulling { 0.05 } else { -0.03 }, Some(2.2), Some(0.6));
            self.kick = (t * 24.0).sin() * 1.5;
        } else if t < 11.42 {
            self.to(Chan::Chair, 0.0, Some(2.5), Some(0.95));
        }
        if self.hit(2.02) {
            self.bump(Chan::Rock, -1.0);
        }
        if within(t, 2.2, 2.64) {
            let rub = (t * 34.0).sin() * 0.9;
            self.set(&[(Chan::X, SEAT - 21.5), (Chan::Gx, 0.4), (Chan::Mc, 1.1), (Chan::Mw, 1.1), (Chan::Lx, -2.6 + rub * 0.5), (Chan::Ly, -1.5 + rub), (Chan::Rx, 2.6 + rub * 0.5), (Chan::Ry, -1.5 - rub)], Some(7.0), Some(0.75));
        }
        if within(t, 2.64, 2.8) {
            self.set(&[(Chan::X, SEAT - 21.5), (Chan::S, 0.74), (Chan::Gx, 0.9), (Chan::Gy, -0.3), (Chan::Lx, -10.8), (Chan::Ly, -3.0), (Chan::Rx, 10.8), (Chan::Ry, -3.0)], Some(8.0), Some(0.7));
        }
        if within(t, 2.8, 2.98) {
            self.set(&[(Chan::X, SEAT - 2.5), (Chan::S, 0.94), (Chan::Tilt, 0.16), (Chan::Gx, 0.5), (Chan::Lx, -11.0), (Chan::Ly, -10.6), (Chan::Rx, 11.0), (Chan::Ry, -10.6), (Chan::EL, 1.2), (Chan::ER, 1.2)], Some(5.0), Some(0.75));
            self.to(Chan::Y, -5.8, Some(4.6), Some(0.9));
            self.to(Chan::HatK, 520.0, None, None);
            self.kick = 1.2;
        }
        if within(t, 2.92, 11.5) {
            self.to(Chan::Sit, 1.0, None, None);
            if t >= 2.98 {
                self.set(&[(Chan::X, SEAT + 0.9), (Chan::Y, -4.7)], Some(5.0), Some(0.7));
            }
            self.set(&[(Chan::S, 0.91), (Chan::HatK, 105.0), (Chan::Tilt, 0.05), (Chan::Lx, -8.6), (Chan::Ly, -3.2), (Chan::Rx, 9.5), (Chan::Ry, -5.0)], None, None);
            let rhythm = smooth(t, 3.9, 5.2);
            self.to(
                Chan::Rock,
                mix(0.03, 0.012 + 0.082 * ((t - 3.9) * TAU * 0.44).sin(), rhythm),
                Some(mix(0.8, 2.4, rhythm)),
                Some(mix(0.13, 0.8, rhythm)),
            );
        }
        if self.hit(3.12) {
            self.bump(Chan::Rock, 1.15);
            self.bump(Chan::S, -5.0);
            self.bump(Chan::Pdy, 16.0);
        }
        if within(t, 3.12, 3.95) {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.1), (Chan::Mw, 1.15), (Chan::Mo, if t < 3.6 { 0.3 } else { 0.0 }), (Chan::Blush, 0.9)], None, None);
        }
        if within(t, 3.55, 11.42) {
            self.to(Chan::Lamp, 1.0, Some(2.5), Some(0.72));
        }
        if within(t, 3.95, 4.92) {
            self.set(&[(Chan::Gx, 0.3), (Chan::Gy, -0.6), (Chan::BL, -0.8), (Chan::BR, -0.8), (Chan::EL, 1.12), (Chan::ER, 1.12), (Chan::Mc, 0.6)], None, None);
        }
        if within(t, 4.16, 4.88) {
            self.set(&[(Chan::Reach, 1.0), (Chan::X, SEAT + 2.9), (Chan::Tilt, 0.18)], Some(4.0), Some(0.85));
            self.to(Chan::Rock, 0.07, Some(2.4), Some(0.8));
        }
        if within(t, 4.62, 4.78) {
            self.set(&[(Chan::Pull, 1.0), (Chan::S, 0.84)], Some(9.0), Some(0.7));
        }
        if within(t, 4.7, 11.18) {
            self.to(Chan::Lit, if within(t, 4.77, 4.83) { 0.25 } else { 1.0 }, None, None);
        }
        if self.hit(4.7) {
            self.emit(FxKind::Click, KNOB[0], KNOB[1], 0.34, 0);
        }
        if within(t, 4.88, 5.12) {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.1), (Chan::Mw, 1.1), (Chan::Blush, 1.0)], None, None);
        }
        let reading = within(t, 5.5, 10.4);
        if within(t, 4.98, 5.24) {
            self.set(&[(Chan::Rx, 11.4), (Chan::Ry, -3.4), (Chan::Gx, 0.7), (Chan::Gy, 0.6), (Chan::Bx, 11.0), (Chan::By, -2.6), (Chan::Book, if t > 5.08 { 1.0 } else { 0.0 })], Some(7.0), Some(0.85));
        }
        if within(t, 5.24, 10.62) {
            self.set(&[(Chan::Book, 1.0), (Chan::Bx, -0.3), (Chan::By, -1.35), (Chan::Hold, 1.0), (Chan::Open, if reading { 1.0 } else { 0.0 })], None, None);
            let x = self.v(Chan::Bx);
            let y = self.v(Chan::By);
            let edge = mix(3.6, 6.6, clamp(self.v(Chan::Open), 0.0, 1.0));
            let freq = if t < 5.6 { 7.0 } else { 10.0 };
            self.set(&[(Chan::Lx, x.min(-0.3) - edge), (Chan::Ly, y + 0.7), (Chan::Rx, (x + edge).min(11.4)), (Chan::Ry, y + 0.7), (Chan::Ls, 0.9), (Chan::Rs, 0.9)], Some(freq), Some(0.9));
            self.set(&[(Chan::Gx, -0.05), (Chan::Gy, 0.12), (Chan::BL, -0.9), (Chan::BR, -0.9), (Chan::Mc, 0.95), (Chan::Mw, 0.85), (Chan::Blush, 0.7), (Chan::Tilt, -0.02), (Chan::S, 0.97)], None, None);
        }
        if reading {
            let line = (t - 5.9) / 0.85;
            let across = clamp(line.rem_euclid(1.0), 0.0, 1.0);
            self.set(&[
                (Chan::Gx, if across < 0.82 { 0.4 - 0.95 * across } else { 0.4 }),
                (Chan::Gy, 0.06 + 0.09 * ((line.floor() as i32).rem_euclid(3) as f32)),
            ], Some(6.0), Some(0.95));
            for &start in &PAGE_TURNS {
                if !within(t, start, start + 0.66) {
                    continue;
                }
                let k = (t - start) / 0.66;
                let lift = (PI * clamp(k / 0.62, 0.0, 1.0)).sin();
                let greet = (PI * clamp((k - 0.5) / 0.5, 0.0, 1.0)).sin();
                let x = self.v(Chan::Bx);
                let y = self.v(Chan::By);
                self.flip = smooth(k, 0.1, 0.94);
                self.set(&[(Chan::Lx, x - 6.6 + 1.5 * lift), (Chan::Ly, y + 0.7 - 3.5 * lift)], Some(11.0), Some(0.9));
                self.set(&[(Chan::Rx, x + 6.6 - 0.2 * greet), (Chan::Ry, y + 0.7 - 1.6 * greet)], Some(11.0), Some(0.9));
                self.to(Chan::Gx, mix(-0.4, 0.4, self.flip), Some(8.0), Some(0.95));
            }
            if within(t, 8.4, 9.3) {
                self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.15), (Chan::Mw, 1.05), (Chan::Blush, 1.0), (Chan::Tilt, -0.05)], None, None);
                self.to(Chan::S, 0.96 + 0.03 * (t * 26.0).sin(), Some(7.0), Some(0.6));
            }
        }
        if within(t, 10.62, 10.86) {
            self.set(&[(Chan::Book, 1.0), (Chan::Bx, 11.4), (Chan::By, -2.4), (Chan::Rx, 11.4), (Chan::Ry, -3.4), (Chan::Hold, 0.3), (Chan::Gx, 0.6), (Chan::Gy, 0.6)], Some(6.0), Some(0.9));
        }
        if within(t, 10.84, 11.3) {
            self.set(&[(Chan::Reach, 1.0), (Chan::X, SEAT + 2.9), (Chan::Tilt, 0.18)], Some(5.0), Some(0.85));
            self.to(Chan::Rock, 0.07, Some(2.4), Some(0.8));
            self.set(&[(Chan::Gx, 0.3), (Chan::Gy, -0.5), (Chan::Mc, 0.8)], None, None);
        }
        if within(t, 11.12, 11.26) {
            self.to(Chan::Pull, 1.0, Some(9.0), Some(0.7));
        }
        if t >= 11.42 {
            self.to(Chan::Chair, CHAIR_AWAY, Some(2.5), Some(0.9));
        }
        if within(t, 11.5, 11.75) {
            self.set(&[(Chan::EL, 1.3), (Chan::ER, 1.3), (Chan::BL, -1.4), (Chan::BR, -1.4), (Chan::Mw, 0.4), (Chan::Mo, 0.35), (Chan::Lx, -11.4), (Chan::Ly, -9.0), (Chan::Rx, 11.4), (Chan::Ry, -9.0)], Some(8.0), Some(0.65));
        }
        if self.hit(11.66) {
            self.bump(Chan::S, -4.0);
            self.bump(Chan::Pdy, 10.0);
        }
        if t >= 11.75 {
            self.set(&[(Chan::Mc, 1.1), (Chan::Mw, 1.1), (Chan::Blush, 0.7)], None, None);
        }
        self.blink(&[4.1, 6.55, 7.42, 10.45, 11.85]);
    }

    fn run_sleep(&mut self, t: f32) {
        let phase = (t % 3.6) / 3.6;
        let breath = if phase < 0.4 { smooth(phase, 0.0, 0.4) } else { 1.0 - smooth(phase, 0.42, 0.95) };
        self.set(&[(Chan::S, 0.8 + 0.09 * breath), (Chan::X, -1.0)], Some(3.0), Some(0.9));
        self.to(Chan::Tilt, -0.15 - 0.03 * breath, Some(1.6), Some(0.8));
        self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, -1.0), (Chan::CR, -1.0), (Chan::BL, 1.5), (Chan::BR, 1.0), (Chan::HatK, 62.0), (Chan::Blush, 0.7), (Chan::Lx, -5.0), (Chan::Ly, -1.9), (Chan::Rx, 5.0), (Chan::Ry, -1.9), (Chan::Gx, -0.25), (Chan::Gy, 0.35)], None, None);
        self.set(&[(Chan::Mw, 0.42), (Chan::Mo, 0.16 + 0.2 * (1.0 - breath)), (Chan::Mc, 0.2)], Some(3.0), Some(1.0));
        if within(t, 6.1, 7.5) {
            self.set(&[(Chan::Mc, 0.9), (Chan::Mw, 0.9), (Chan::Mo, 0.0)], None, None);
            self.kick = if t < 6.7 { ((t - 6.1) * 22.0).sin() * 0.7 } else { 0.0 };
        }
        for &at in &SNORES {
            if self.hit(at) {
                self.emit(FxKind::Z, HOME - 13.0, 15.0, 3.4, 0);
            }
        }
    }

    fn run_dance(&mut self, t: f32) {
        let beat = t / 0.5;
        let index = beat.floor() as i32;
        let phase = beat - index as f32;
        let side = if index % 2 != 0 { 1.0 } else { -1.0 };
        let spinning = index % 8 >= 6;
        self.to(Chan::Y, -3.4 * 4.0 * phase * (1.0 - phase) * if spinning { 1.15 } else { 1.0 }, Some(13.0), Some(0.8));
        self.to(Chan::S, if phase < 0.17 { 0.76 } else if phase < 0.5 { 1.13 } else { 1.02 }, Some(7.0), Some(0.45));
        self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.0), (Chan::Mo, 0.85), (Chan::Mw, 1.1), (Chan::Blush, 0.8), (Chan::Gx, side * 0.35)], None, None);
        if index > 0 && self.hit(index as f32 * 0.5) {
            self.bump(Chan::Pdy, 14.0);
            self.bump(Chan::Prot, side * 0.035);
        }
        if spinning {
            let k = (beat - (beat / 8.0).floor() * 8.0 - 6.0) / 2.0;
            let turn = smooth(k, 0.08, 0.86);
            let width = 12.6 - 2.4 * (PI * turn).sin();
            let y = -7.6 - 1.6 * (PI * k).sin();
            self.yaw = TAU * turn;
            self.set(&[(Chan::Lx, -width), (Chan::Ly, y), (Chan::Rx, width), (Chan::Ry, y)], Some(5.0), Some(0.8));
            self.set(&[(Chan::X, 0.0), (Chan::EL, 1.1), (Chan::ER, 1.1)], None, None);
        } else if index >= 8 {
            let sway = (beat * TAU).sin() * 1.3;
            self.set(&[(Chan::X, side * 1.4), (Chan::Tilt, -side * 0.09)], None, None);
            self.set(&[(Chan::Lx, -10.9), (Chan::Ly, -10.2 + sway), (Chan::Rx, 10.9), (Chan::Ry, -10.2 - sway)], Some(7.0), Some(0.7));
        } else {
            let y = if phase < 0.2 { -8.6 } else { -11.4 };
            let x = if phase < 0.2 { 11.4 } else { 10.8 };
            self.set(&[(Chan::X, side * 3.2), (Chan::Tilt, side * 0.17)], None, None);
            if side > 0.0 {
                self.set(&[(Chan::Rx, x), (Chan::Ry, y), (Chan::Lx, -9.8), (Chan::Ly, -3.4)], Some(6.5), Some(0.65));
            } else {
                self.set(&[(Chan::Lx, -x), (Chan::Ly, y), (Chan::Rx, 9.8), (Chan::Ry, -3.4)], Some(6.5), Some(0.65));
            }
        }
    }

    fn run_smile(&mut self, t: f32) {
        self.to(Chan::Tilt, 0.05 * (t * 1.9).sin(), Some(2.0), Some(0.8));
        self.to(Chan::S, 1.01 + 0.018 * (t * 2.6).sin(), Some(3.0), Some(0.8));
        self.set(&[(Chan::Mc, 0.9), (Chan::Mw, 1.05), (Chan::Blush, 0.55)], None, None);
        if t < 0.5 {
            self.set(&[(Chan::S, 1.07), (Chan::EL, 1.18), (Chan::ER, 1.18), (Chan::BL, -0.9), (Chan::BR, -0.9)], None, None);
        }
        if within(t, 1.05, 3.3) {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.05), (Chan::Mw, 1.25), (Chan::Mo, 0.42), (Chan::Blush, 1.0), (Chan::BL, -0.6), (Chan::BR, -0.6), (Chan::Tilt, 0.1)], None, None);
            if t < 2.95 {
                let angle = 0.24 + 0.46 * ((t - 1.05) * 13.0).sin();
                self.set(&[(Chan::Rx, 10.8 + 4.2 * angle.sin()), (Chan::Ry, -6.9 - 4.2 * angle.cos())], Some(9.0), Some(0.85));
            }
        }
        if within(t, 4.9, 5.6) {
            self.set(&[(Chan::Gx, -0.8), (Chan::Gy, 0.4)], None, None);
        }
        self.blink(&[0.62, 3.95, 4.17, 5.62]);
    }

    fn run_wink(&mut self, t: f32) {
        self.to(Chan::S, 1.0 + 0.012 * (t * 2.6).sin(), Some(3.0), Some(0.8));
        if t < 0.45 {
            self.set(&[(Chan::Gx, -0.95), (Chan::Gy, -0.2), (Chan::Mc, 0.25)], None, None);
        } else if t < 0.8 {
            self.set(&[(Chan::Gx, -0.5), (Chan::S, 0.9), (Chan::Tilt, -0.11), (Chan::Mc, 0.35), (Chan::Mx, 0.4), (Chan::Rx, 10.8), (Chan::Ry, -7.6)], None, None);
        } else if t < 1.95 {
            self.set(&[(Chan::ER, 0.0), (Chan::CR, 1.15), (Chan::EL, 1.12), (Chan::BR, 1.9), (Chan::BL, -1.1), (Chan::Mx, 1.0), (Chan::Mc, 1.15), (Chan::Mw, 1.05), (Chan::Blush, 0.95), (Chan::Gx, 0.1)], Some(16.0), Some(0.75));
            self.to(Chan::Tilt, 0.2, Some(4.6), Some(0.42));
            self.to(Chan::S, 1.05, Some(6.0), Some(0.4));
            self.set(&[(Chan::Rx, 9.9), (Chan::Ry, -11.3)], Some(8.0), Some(0.7));
        } else if t < 2.2 {
            self.set(&[(Chan::Rx, 12.8), (Chan::Ry, -10.6), (Chan::Tilt, 0.05), (Chan::Mc, 1.0), (Chan::Mx, 0.6), (Chan::Blush, 0.9), (Chan::BR, -1.0), (Chan::BL, -1.0)], None, None);
        } else {
            self.set(&[(Chan::Mc, 0.95), (Chan::Mx, if t < 3.4 { 0.35 } else { 0.0 }), (Chan::Blush, 0.6)], None, None);
            if within(t, 2.5, 2.62) || within(t, 2.74, 2.86) {
                self.set(&[(Chan::BL, -1.7), (Chan::BR, -1.7)], Some(10.0), Some(0.6));
            }
        }
        if self.hit(0.84) {
            self.emit(FxKind::Ting, 0.0, 0.0, 0.32, 0);
        }
        self.blink(&[3.5]);
    }

    fn run_knock(&mut self, t: f32) {
        self.set(&[(Chan::X, -1.5), (Chan::Mc, 0.2), (Chan::Mw, 0.7), (Chan::Lean, 1.05)], None, None);
        if t < 0.75 {
            self.set(&[(Chan::Gx, 0.0), (Chan::Gy, -0.25), (Chan::EL, 1.12), (Chan::ER, 1.12), (Chan::BL, -0.7), (Chan::BR, -0.7)], None, None);
        }
        if within(t, 0.68, 1.36) || within(t, 2.5, 3.28) {
            self.set(&[(Chan::Gx, -0.75), (Chan::Gy, -0.05), (Chan::Tilt, -0.07), (Chan::Mw, 0.6)], None, None);
            self.set(&[(Chan::Lx, -10.8), (Chan::Ly, -10.4), (Chan::Ls, 0.95)], Some(10.0), Some(0.75));
            if KNOCKS.iter().any(|&at| within(t, at - 0.05, at + 0.055)) {
                self.set(&[(Chan::Lx, -14.4), (Chan::Ly, -8.0), (Chan::Ls, 1.25)], Some(17.0), Some(0.75));
                self.set(&[(Chan::Tilt, -0.14), (Chan::X, -2.4), (Chan::S, 0.96)], Some(8.0), Some(0.6));
            }
        }
        for &at in &KNOCKS {
            if !self.hit(at) {
                continue;
            }
            self.emit(FxKind::Ring, HOME - 19.4, 16.0, 0.62, 0);
            self.emit(FxKind::Tick, HOME - 19.4, 16.0, 0.24, 0);
            self.bump(Chan::Pdy, 44.0);
            self.bump(Chan::Prot, -0.07);
            self.bump(Chan::S, -1.4);
        }
        if within(t, 1.42, 2.45) {
            self.set(&[(Chan::Tilt, 0.2), (Chan::Rx, 10.7), (Chan::Ry, -8.6), (Chan::Rs, 1.05), (Chan::Gx, 0.7), (Chan::Gy, -0.6), (Chan::BL, -1.2), (Chan::BR, 0.3), (Chan::Mc, 0.05), (Chan::Mw, 0.5)], None, None);
        }
        if within(t, 3.36, 5.2) {
            self.set(&[(Chan::Lean, 1.13), (Chan::X, -2.5), (Chan::Lx, -10.4), (Chan::Ly, -8.0), (Chan::Rx, 10.4), (Chan::Ry, -8.0), (Chan::Ls, 1.15), (Chan::Rs, 1.15), (Chan::EL, 1.28), (Chan::ER, 1.28), (Chan::BL, -1.3), (Chan::BR, -1.3), (Chan::Mw, 0.42), (Chan::Mo, 0.3)], None, None);
            self.to(Chan::Gx, if t < 3.95 { -1.0 } else if t < 4.55 { 1.0 } else { 0.0 }, None, None);
        }
        if t >= 5.2 {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mc, 1.1), (Chan::Mw, 1.2), (Chan::Mo, if t < 6.2 { 0.4 } else { 0.0 }), (Chan::Blush, 1.0), (Chan::Lean, 1.0), (Chan::X, 0.0)], None, None);
        }
        if t >= 6.3 {
            self.set(&[(Chan::EL, 1.0), (Chan::ER, 1.0)], None, None);
        }
        self.blink(&[0.5, 1.95, 4.66]);
    }

    fn run_sneak(&mut self, t: f32) {
        if t < 0.85 {
            let side = if t < 0.4 { -1.0 } else { 1.0 };
            self.set(&[(Chan::S, 0.86), (Chan::BL, 1.1), (Chan::BR, 1.1), (Chan::Mc, 0.1), (Chan::Mw, 0.6), (Chan::Gx, side), (Chan::X, side)], None, None);
        } else if t < 1.08 {
            self.set(&[(Chan::S, 1.14), (Chan::Y, -1.5), (Chan::Gy, 1.0), (Chan::Mc, 0.3), (Chan::EL, 1.1), (Chan::ER, 1.1)], None, None);
        } else if t < 6.2 {
            self.to(Chan::Rot, PI, Some(3.6), Some(0.82));
            let gripped = if self.v(Chan::Rot) > 1.7 { 1.0 } else { 0.0 };
            self.set(&[(Chan::Grip, gripped), (Chan::Legs, 1.0), (Chan::Mo, 0.13), (Chan::Mw, 0.45), (Chan::HatK, 70.0)], None, None);
            self.kick = (t * 7.5).sin() * 0.9;
            self.set(&[(Chan::Pdy, 0.7), (Chan::Prot, 0.003)], Some(4.0), Some(0.5));
            if t < 2.55 {
                self.to(Chan::Y, 12.8, Some(3.0), Some(0.72));
                self.set(&[(Chan::BL, 0.2), (Chan::BR, 0.2), (Chan::EL, 1.1), (Chan::ER, 1.1), (Chan::Gy, 0.5)], None, None);
                self.to(Chan::Gx, if t < 1.75 { -1.0 } else if t < 2.2 { 1.0 } else { 0.2 }, None, None);
            } else {
                self.to(Chan::Y, 16.4 + 0.5 * (t * 2.2).sin(), Some(2.0), Some(0.6));
                self.to(Chan::S, 1.07, Some(3.0), Some(0.5));
                self.set(&[(Chan::EL, 1.2), (Chan::ER, 1.2), (Chan::BL, -1.0), (Chan::BR, -1.0)], None, None);
                if t < 5.35 {
                    let line = ((t - 2.95) / 0.8).max(0.0);
                    let look = -1.0 + (((line.rem_euclid(1.0) * 5.4).floor()).min(4.0)) * 0.5;
                    self.set(&[(Chan::Gx, look), (Chan::Gy, 0.35 + 0.25 * line.min(2.9).floor())], Some(13.0), Some(0.95));
                    self.to(Chan::Tilt, -0.05 * look, Some(2.5), Some(0.7));
                } else {
                    self.set(&[(Chan::Gx, 0.0), (Chan::Gy, -0.15), (Chan::EL, 1.45), (Chan::ER, 1.45), (Chan::Mw, 0.38), (Chan::Mo, 0.42), (Chan::BL, -2.0), (Chan::BR, -2.0), (Chan::S, 0.95)], Some(13.0), Some(0.7));
                    self.kick = 0.0;
                }
            }
        } else if t < 6.32 {
            self.set(&[(Chan::Rot, PI), (Chan::Grip, 1.0), (Chan::Legs, 0.4), (Chan::HatK, 70.0), (Chan::EL, 1.45), (Chan::ER, 1.45), (Chan::Mw, 0.38), (Chan::Mo, 0.42), (Chan::BL, -2.0), (Chan::BR, -2.0), (Chan::Pdy, 1.6)], None, None);
            self.to(Chan::Y, 18.2, Some(8.0), Some(0.8));
            self.to(Chan::S, 0.8, Some(9.0), Some(0.7));
        } else if t < 6.52 {
            self.to(Chan::Y, -1.0, Some(9.0), Some(0.85));
            self.to(Chan::Rot, 0.0, Some(6.5), Some(0.9));
            self.to(Chan::S, 1.34, Some(10.0), Some(0.7));
            self.set(&[(Chan::Grip, 0.0), (Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::Mw, 0.5), (Chan::HatK, 120.0)], None, None);
        } else {
            if self.hit(6.6) {
                self.bump(Chan::Pdy, -45.0);
                self.bump(Chan::Prot, 0.06);
                self.bump(Chan::S, -6.0);
            }
            let fidget = 0.35 * (t * 11.0).sin();
            self.set(&[(Chan::Gx, 0.85), (Chan::Gy, -0.75), (Chan::Mw, 0.36), (Chan::Mo, 0.3), (Chan::BL, -0.7), (Chan::BR, -0.7), (Chan::Tilt, 0.07 * (t * 5.5).sin()), (Chan::Blush, 0.6), (Chan::Lx, -2.9), (Chan::Ly, -1.1 + fidget), (Chan::Rx, 2.9), (Chan::Ry, -1.1 - fidget)], None, None);
            if within(t, 7.75, 8.2) {
                self.set(&[(Chan::Gx, -0.35), (Chan::Gy, 0.0)], None, None);
            }
            if t > 8.45 {
                self.set(&[(Chan::Gx, 0.0), (Chan::Gy, 0.0), (Chan::Mc, 1.0), (Chan::Mw, 1.1), (Chan::Mo, 0.0)], None, None);
            }
        }
        self.blink(&[2.62, 5.72, 5.9, 7.5, 8.36]);
    }

    fn run_popper(&mut self, t: f32) {
        if within(t, 0.12, 5.95) {
            self.to(Chan::Popper, 1.12, None, None);
        }
        if t < 0.55 {
            self.set(&[(Chan::Gx, -0.75), (Chan::Gy, 0.35), (Chan::Mc, 0.7), (Chan::Lx, -11.2), (Chan::Ly, -4.0), (Chan::BL, -0.6), (Chan::BR, -0.6)], None, None);
        } else if t < 0.98 {
            self.set(&[(Chan::Gx, 0.1), (Chan::BL, -1.3), (Chan::BR, -0.2), (Chan::Mc, 1.0), (Chan::Mx, 0.7), (Chan::Blush, 0.6), (Chan::S, 1.03)], None, None);
        } else if t < BANG {
            let strain = smooth(t, 0.98, 1.44);
            self.set(&[(Chan::X, 1.3), (Chan::Tilt, 0.05 + 0.13 * strain), (Chan::S, 1.0 - 0.17 * strain)], Some(5.0), Some(0.8));
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, -0.8), (Chan::CR, -0.8), (Chan::BL, 1.1), (Chan::BR, 1.1), (Chan::Mc, -0.35), (Chan::Mw, 0.75), (Chan::Blush, 0.75)], None, None);
            self.kick = (t * 46.0).sin() * 0.35 * strain;
        }
        if within(t, 0.42, BANG) {
            let strain = smooth(t, 0.98, 1.44);
            self.to(Chan::Cord, 1.0, None, None);
            self.set(&[(Chan::Hold, 1.0), (Chan::Lx, -11.2), (Chan::Ly, -4.0), (Chan::Rx, 2.0 + 3.0 * strain), (Chan::Ry, -1.9)], Some(8.0), Some(0.85));
        }
        if self.hit(BANG) {
            let [x, y] = self.tip(MUZZLE);
            self.emit(FxKind::Confetti, x, y, 3.4, 0);
            self.emit(FxKind::Pop, x, y, 0.26, 0);
            self.bump(Chan::X, 20.0);
            self.bump(Chan::S, 1.5);
            self.bump(Chan::Pdy, 20.0);
            self.bump(Chan::Prot, 0.05);
            self.bump(Chan::Aim, 9.0);
        }
        if within(t, BANG, BANG + 0.3) {
            self.set(&[(Chan::Y, -2.7), (Chan::S, 1.04), (Chan::Tilt, 0.1)], Some(6.0), Some(0.7));
            self.set(&[(Chan::EL, 1.3), (Chan::ER, 1.3), (Chan::Mw, 1.0), (Chan::Mo, 0.7), (Chan::BL, -0.7), (Chan::BR, -0.7), (Chan::Lx, -13.4), (Chan::Ly, -6.0)], None, None);
            self.set(&[(Chan::Rx, 11.0), (Chan::Ry, -8.6)], Some(13.0), Some(0.7));
        }
        if within(t, BANG + 0.3, 3.72) {
            let beat = (t - BANG - 0.3) / 0.46;
            let phase = beat.fract();
            let side = if beat as i32 % 2 != 0 { 1.0 } else { -1.0 };
            self.to(Chan::Y, -11.6 * phase * (1.0 - phase), Some(12.0), Some(0.8));
            self.to(Chan::S, if phase < 0.18 { 0.84 } else if phase < 0.55 { 1.07 } else { 1.01 }, Some(7.0), Some(0.5));
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Mc, 1.1), (Chan::Mo, 0.78), (Chan::Mw, 1.15), (Chan::Blush, 1.0)], None, None);
            self.set(&[(Chan::Tilt, side * 0.09), (Chan::X, side * 0.9)], None, None);
            self.set(&[(Chan::Lx, -13.6), (Chan::Ly, -7.0), (Chan::Rx, 11.0 + side * 0.9), (Chan::Ry, -11.0)], Some(7.0), Some(0.7));
        }
        if within(t, 3.72, LAST_POP) {
            self.set(&[(Chan::Gx, -1.0), (Chan::Gy, 0.05), (Chan::Tilt, -0.13), (Chan::Mc, 0.2), (Chan::Mw, 0.55), (Chan::BL, -1.1), (Chan::BR, 0.3), (Chan::Ly, -3.4), (Chan::Aim, -1.95), (Chan::S, 0.97)], None, None);
            let shake = if within(t, 4.1, 4.4) { (t * 40.0).sin() * 0.8 } else { 0.0 };
            self.to(Chan::Lx, -12.0 + shake, Some(9.0), Some(0.8));
        }
        if self.hit(LAST_POP) {
            let [x, y] = self.tip(MUZZLE);
            self.emit(FxKind::Confetti, x, y, 2.0, 1);
            self.bump(Chan::Pdy, 9.0);
            self.bump(Chan::S, 1.0);
        }
        if within(t, LAST_POP, 4.98) {
            self.set(&[(Chan::X, 0.8), (Chan::Tilt, 0.07), (Chan::EL, 1.4), (Chan::ER, 1.4), (Chan::BL, -0.9), (Chan::BR, -0.9), (Chan::Mw, 0.42), (Chan::Mo, 0.42), (Chan::Lx, -12.0), (Chan::Ly, -4.0), (Chan::Aim, -2.1), (Chan::Rx, 11.2), (Chan::Ry, -8.8), (Chan::Gx, -0.5)], Some(9.0), Some(0.7));
            self.to(Chan::Y, -1.0, Some(7.0), Some(0.8));
        }
        if within(t, 4.98, 6.25) {
            self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Mc, 1.15), (Chan::Mw, 1.2), (Chan::Mo, if t < 5.8 { 0.6 } else { 0.0 }), (Chan::Blush, 1.0), (Chan::Tilt, -0.05)], None, None);
            self.to(Chan::S, 0.97 + 0.035 * (t * 25.0).sin(), Some(8.0), Some(0.6));
            self.set(&[(Chan::Rx, 5.0), (Chan::Ry, -1.9)], None, None);
        }
        if t >= 6.25 {
            self.set(&[(Chan::Mc, 1.0), (Chan::Blush, 0.7)], None, None);
        }
        self.blink(&[0.5, 3.8, 6.6]);
    }

    fn run_sparkler(&mut self, t: f32) {
        let burning = within(t, 0.9, 5.5);
        if within(t, 0.1, 6.2) {
            self.to(Chan::Wand, 1.0, None, None);
        }
        if t < 0.9 {
            self.set(&[(Chan::Lx, -12.8), (Chan::Ly, -7.6), (Chan::Aim, -2.5), (Chan::Gx, -0.85), (Chan::Gy, -0.1), (Chan::BL, -0.8), (Chan::BR, -0.8), (Chan::Mc, 0.6)], None, None);
            if t > 0.62 {
                self.set(&[(Chan::S, 0.92), (Chan::EL, 0.7), (Chan::ER, 0.7), (Chan::Mw, 0.7)], None, None);
            }
        }
        if self.hit(0.9) {
            self.bump(Chan::S, 3.0);
            self.bump(Chan::Pdy, 7.0);
        }
        if burning {
            let flourish = within(t, 3.3, 4.7);
            let sweep = if flourish { ((t - 3.3) * TAU * 1.43).sin() } else { -((t - 0.9) * TAU * 0.625).cos() };
            let angle = -2.77 + 0.47 * sweep;
            self.to(Chan::Blaze, 1.0, None, None);
            self.set(&[(Chan::Lx, -7.9 + 7.0 * angle.cos()), (Chan::Ly, -4.9 + 7.0 * angle.sin()), (Chan::Aim, angle)], Some(9.0), Some(0.85));
            self.set(&[(Chan::X, 1.6 - 0.9 * sweep), (Chan::Tilt, 0.075 * sweep), (Chan::S, 1.01 + 0.02 * (t * 5.0).sin())], Some(3.0), Some(0.8));
            self.set(&[(Chan::Gx, -0.8), (Chan::Gy, -0.15 - 0.55 * sweep), (Chan::Mc, 1.05), (Chan::Mw, 1.1), (Chan::Blush, 0.95), (Chan::BL, -1.0), (Chan::BR, -0.8), (Chan::HatK, 170.0)], None, None);
            self.set(&[(Chan::EL, 1.14), (Chan::ER, 1.14), (Chan::Rx, 9.8), (Chan::Ry, -4.4 - 0.8 * sweep)], None, None);
            if t < 1.35 {
                self.set(&[(Chan::EL, 1.35), (Chan::ER, 1.35), (Chan::Mw, 0.5), (Chan::Mo, 0.36), (Chan::BL, -1.8), (Chan::BR, -1.8), (Chan::Rx, 10.8), (Chan::Ry, -8.0)], None, None);
            }
            if flourish {
                self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Mo, 0.72), (Chan::Mw, 1.2), (Chan::Rx, 10.9), (Chan::Ry, -10.6 - 0.9 * sweep)], None, None);
                self.to(Chan::Y, -0.9 - 0.9 * ((t - 3.3) * TAU * 1.43).cos(), Some(7.0), Some(0.8));
            }
            if t > 1.0 && self.hit((t / EMBER_EVERY).floor() * EMBER_EVERY) {
                let [x, y] = self.tip(WAND);
                self.emit(FxKind::Ember, x, y, 0.72, (t / EMBER_EVERY) as i32);
            }
        }
        if within(t, 5.5, 6.2) {
            self.set(&[(Chan::Lx, -13.0), (Chan::Ly, -6.6), (Chan::Aim, -2.75), (Chan::Gx, -0.85), (Chan::Gy, 0.0), (Chan::Mc, 0.15), (Chan::Mw, 0.5), (Chan::BL, -0.9), (Chan::BR, 0.4), (Chan::Tilt, -0.06)], None, None);
        }
        if t >= 6.2 {
            self.set(&[(Chan::EL, if t < 7.0 { 0.0 } else { 1.0 }), (Chan::ER, if t < 7.0 { 0.0 } else { 1.0 }), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Mc, 1.1), (Chan::Mw, 1.1), (Chan::Blush, 0.9), (Chan::Tilt, 0.05)], None, None);
        }
        self.blink(&[0.5, 2.2, 5.9]);
    }

    fn run_firework(&mut self, t: f32) {
        let mut sky: Option<f32> = None;
        let mut burst = 0.0;
        for (n, &[at, x, y]) in ROCKETS.iter().enumerate() {
            if self.hit(at) {
                self.emit(FxKind::Rocket, x, y, FLIGHT, n as i32);
            }
            if self.hit(at + FLIGHT) {
                self.emit(FxKind::Bloom, x, y, 1.7, n as i32);
                self.bump(Chan::S, 1.0);
                self.bump(Chan::Pdy, 8.0);
                self.bump(Chan::Prot, if n % 2 != 0 { 0.02 } else { -0.02 });
            }
            if t >= at {
                sky = Some(x);
            }
            if t >= at + FLIGHT {
                burst = at + FLIGHT;
            }
        }
        let finale = within(t, 4.0, 5.9);
        if sky.is_none() {
            self.set(&[(Chan::Gx, -0.8), (Chan::Gy, 0.2), (Chan::EL, 1.1), (Chan::ER, 1.1), (Chan::BL, -0.7), (Chan::BR, 0.2), (Chan::Mc, 0.4), (Chan::Tilt, 0.04)], None, None);
        } else if t < 5.9 {
            let lit = burst > 0.0 && t < burst + 0.95;
            self.set(&[(Chan::Gx, clamp((sky.unwrap_or(HOME) - HOME) / 48.0, -1.0, -0.5)), (Chan::Gy, -0.85), (Chan::Tilt, -0.1), (Chan::BL, -0.8), (Chan::BR, -0.8), (Chan::X, 0.8)], None, None);
            if lit || finale {
                self.set(&[(Chan::EL, 1.22), (Chan::ER, 1.22), (Chan::Mc, 1.1), (Chan::Mo, 0.62), (Chan::Mw, 1.05), (Chan::Blush, 0.95), (Chan::HatK, 190.0)], None, None);
                self.set(&[(Chan::Lx, -12.2), (Chan::Ly, -10.4), (Chan::Rx, 11.4), (Chan::Ry, -11.2)], Some(8.0), Some(0.6));
                self.set(&[(Chan::Ls, 1.08), (Chan::Rs, 1.08)], None, None);
                if t < burst + 0.3 && !finale {
                    self.set(&[(Chan::Y, -2.5), (Chan::S, 1.05)], Some(6.0), Some(0.7));
                }
            } else {
                self.set(&[(Chan::EL, 1.12), (Chan::ER, 1.12), (Chan::Mw, 0.42), (Chan::Mo, 0.26), (Chan::S, 0.93), (Chan::Blush, 0.6)], None, None);
                self.set(&[(Chan::Lx, -7.6), (Chan::Ly, -4.6), (Chan::Rx, 7.6), (Chan::Ry, -4.6)], None, None);
            }
        }
        if finale {
            let beat = (t - 4.0) / 0.475;
            let phase = beat.fract();
            let side = if beat as i32 % 2 != 0 { 1.0 } else { -1.0 };
            self.to(Chan::Y, -11.6 * phase * (1.0 - phase), Some(12.0), Some(0.8));
            self.to(Chan::S, if phase < 0.18 { 0.84 } else if phase < 0.55 { 1.06 } else { 1.01 }, Some(7.0), Some(0.5));
            self.set(&[(Chan::Tilt, side * 0.09 - 0.03), (Chan::Lx, -12.0 + side * 0.8), (Chan::Rx, 11.2 + side * 0.8), (Chan::BL, 0.0), (Chan::BR, 0.0)], Some(6.0), Some(0.7));
            if t > 4.95 {
                self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Mo, 0.8), (Chan::Mw, 1.15)], None, None);
            }
        }
        if t >= 5.9 {
            self.set(&[(Chan::Mc, 1.1), (Chan::Mw, 1.1), (Chan::Blush, 1.0), (Chan::Tilt, 0.06 * ((t - 5.9) * 4.0).sin())], None, None);
            if t < 6.75 {
                self.set(&[(Chan::EL, 0.0), (Chan::ER, 0.0), (Chan::CL, 1.1), (Chan::CR, 1.1), (Chan::Lx, -7.6), (Chan::Ly, -4.4), (Chan::Rx, 7.6), (Chan::Ry, -4.4)], None, None);
            }
        }
        self.blink(&[0.4, 1.96, 6.95]);
    }
}
