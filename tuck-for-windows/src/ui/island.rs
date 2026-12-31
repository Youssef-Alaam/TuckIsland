//! The island: folded pill, things that pop out of it, and the open pages. Everything moves on springs.
use super::{app::*, gfx::*, kit::{self, color::*, id, Memory, Ui}, pages::{self, Page}, slot::{self, Character, Look}, window::{self, Input, Scene, H, W}};
use crate::{bus::{Event, Image, Inbox}, core::{cursor::{CursorYield, Look as Glance}, duck::{Do, Duck}, mood::{AWAY_AFTER, Mood, Moods, Signals}, spring::*}, data::{self, claude, settings::{Dots, KnownApp, Page as Name, Shows, Side}, timer::Ring}, sys::control::Session};
use std::{collections::VecDeque, time::{Duration, Instant}};
use windows::Win32::{Foundation::{HWND, LPARAM, LRESULT, WPARAM}, UI::WindowsAndMessaging::*};

/// The folded pill without its character, who brings his own width (`Character::width`).
const PILL: f32 = 95.0;
const LIVE: f32 = 133.0;
/// Something with a name: a voice note, a download.
const NAMED: f32 = 196.0;
/// Music and a timer.
const BOTH: f32 = 170.0;
/// All of these, and the levels and statuses that come out of them.
const SLIM: f32 = 32.0;
/// Folded on the left or right edge it stands upright.
const UPRIGHT: (f32, f32) = (44.0, 128.0);
const PAD: f32 = 16.0;
const RADIUS: f32 = 24.0;
/// A figure or a short line in the slim island.
const FIGURE: Text = Text::new(14.0, TEXT).medium();
const OPEN_AFTER: Duration = Duration::from_millis(130);
/// Pixels a second. Nobody aims at a small pill this fast.
const CROSSING: f64 = 260.0;
const FOLD_AFTER: Duration = Duration::from_millis(420);
/// It floats this far from its edge.
const GAP: f32 = 14.0;
/// So near the mouse must be for his eyes to follow it.
const EYES: f32 = 240.0;
/// How far past the outline the mouse still counts as staying.
const NEAR: f32 = 18.0;
const LEVEL_FOR: Duration = Duration::from_millis(1600);
const STATUS_FOR: Duration = Duration::from_millis(2400);
const TIDY: Duration = Duration::from_secs(6);
const LINGERS: Duration = Duration::from_secs(45);
const POP_FOR: Duration = Duration::from_millis(4800);

/// From one page to the next, as in Tuck Island; there sideways, here up and down like the dots and the wheel.
const SLIDE: f32 = 0.18;
/// How long the name of a page stands beside its dot after a turn, and then takes to go.
const NAMED_FOR: f32 = 0.9;
const NAME_GOES: f32 = 0.18;
/// The page that goes: first itself, then a picture of it.
struct Slide { from: Instant, /** 1: the new one comes from below */ by: f32, old: Option<(Box<dyn Page>, f32)>, was: Option<Picture> }
impl Slide { fn at(&self) -> f32 { let t = (self.from.elapsed().as_secs_f32() / SLIDE).min(1.0); 1.0 - (1.0 - t).powi(3) } }

#[derive(Clone, Debug, PartialEq)]
enum View { Page(Name), Settings, Command }

#[derive(Clone, Debug)]
enum Pop {
    /// The volume or the brightness changed: glyph, how much.
    Level(char, f32),
    /// Slim: a glyph and a value in a colour, a name between them (the charger, a Bluetooth device).
    Status(char, Color, String, String),
    /// `from`: the app's name.
    Notice { app: String, from: String, id: u32, at: chrono::DateTime<chrono::Local>, title: String, body: String, icon: Option<Image> },
    Ring(Ring),
    Downloaded(std::path::PathBuf),
    /// A glyph and a line (a drop landed, Claude finished).
    Say(char, String, String),
}
impl Pop {
    /// Stays until answered.
    fn waits(&self) -> bool { matches!(self, Pop::Ring(Ring::Alarm(_) | Ring::Reminder { .. } | Ring::Countdown { .. })) }
}

#[derive(Clone, Debug, PartialEq)]
enum Mode { Folded, Pop, Open(View) }

struct Drag { from: (f32, f32), moved: bool }

pub struct Island {
    pub app: App, inbox: Option<Inbox>, hwnd: HWND, mem: Memory, mode: Mode, last: Name,
    w: Spring, h: Spring, squash: Spring, fade: Spring, body: Spring,
    page: Option<(View, Box<dyn Page>)>, pop: Option<Pop>, queue: VecDeque<Pop>, pop_until: Option<Instant>, ring_again: Option<Instant>, ring_until: Option<Instant>,
    sure: Option<Session>, over: bool, open_at: Option<Instant>, fold_at: Option<Instant>, drag: Option<Drag>,
    duck: Duck, moods: Moods, slot: Box<dyn Character>, mouse: (f32, f32), aside: CursorYield, game: bool, hidden: bool, dropping: bool,
    /** when the mode last changed: a click aimed at what was there before must not land on what came */ changed: Instant,
    /** an open page a ring covered; it comes back with what was typed */ back: Option<View>, /** a click on the background keeps it open */ pinned: bool, /** the largest outline since it opened: a smaller page must not slip away from under the mouse */ room: Rect, /** a Claude request nobody has seen yet */ asked: bool, was_busy: bool, wheel: f32,
    listening: bool, keyboard: bool, dirty: bool, /** see `TIDY` */ busy_until: Option<Instant>, frames: u64, /** the notice has more than two lines */ long: bool, /** when music was last heard; paused, it stays in the pill a while */ heard: Option<Instant>, lingers: bool, /** the pop-out tells what a drop will do */ preview: bool, /** opened from the menu or by a key: it waits for the mouse, wherever that is */ called: bool, next_frame: Option<Instant>, minute: i64,
    slide: Option<Slide>, /** which way the wheel turned, where the list starts over */ turned: Option<f32>, /** since when the page's name shows */ named: Option<Instant>,
}

fn ms(n: u64) -> Duration { Duration::from_millis(n) }

impl Island {
    pub fn new(app: App, inbox: Option<Inbox>, hwnd: HWND) -> Self {
        let last = app.settings.shown().next().unwrap_or(Name::Media);
        Self { app, inbox, hwnd, mem: Memory::default(), mode: Mode::Folded, last, w: Spring::new(12.0, WIDTH, PX), h: Spring::new(12.0, HEIGHT, PX), squash: Spring::new(1.0, JELLY, SCALE),
            fade: Spring::new(1.0, Preset::of(0.3, 1.0), FRACTION), body: Spring::new(1.0, Preset::of(0.34, 1.0), FRACTION), page: None, pop: None, queue: VecDeque::new(), pop_until: None, ring_again: None, ring_until: None,
            sure: None, over: false, open_at: None, fold_at: None, drag: None, duck: Duck::default(), moods: Moods::default(), slot: slot::character(), mouse: (0.0, 0.0), aside: CursorYield::default(), game: false, hidden: false, dropping: false,
            changed: Instant::now(), back: None, pinned: false, room: Rect::default(), asked: false, was_busy: false, wheel: 0.0, listening: false, keyboard: false, dirty: true, busy_until: None, frames: 0, long: false, heard: None, lingers: false, preview: false, called: false, next_frame: None, minute: -1, slide: None, turned: None, named: None }
    }

    fn clock_ms(&self) -> u64 { (self.app.secs() * 1000.0) as u64 }
    fn near(&self, d: f32) -> bool { self.shape().inset(-d).contains(self.mouse.0, self.mouse.1) }
    fn side(&self) -> Side { self.app.settings.position.side }
    fn upright(&self) -> bool { matches!(self.side(), Side::Left | Side::Right) }
    /// Music and a timer share the pill.
    fn both(&self) -> bool { self.app.playing() && self.timer().is_some() && self.app.audio.voice.is_none() }
    fn live(&self) -> bool { self.lingers || self.app.audio.voice.is_some() || self.app.media.current.as_ref().is_some_and(|t| t.playing) || self.app.timers.countdown.is_some() || self.app.timers.pomodoro.is_some() || self.app.timers.stopwatch.since.is_some() || !self.app.downloads.active.is_empty() }

    /// The outline now, in the canvas.
    fn shape(&self) -> Rect {
        let (w, h) = ((self.w.value as f32).max(0.0), (self.h.value as f32).max(0.0));
        match self.side() {
            Side::Top => Rect::new((W - w) / 2.0, GAP, w, h), Side::Bottom => Rect::new((W - w) / 2.0, H - GAP - h, w, h),
            Side::Left => Rect::new(GAP, (H - h) / 2.0, w, h), Side::Right => Rect::new(W - GAP - w, (H - h) / 2.0, w, h),
        }
    }
    /// 16 for the slim ones, 20 for a notice, 24 for a card, and between them while it grows.
    fn radius(&self) -> f32 { let r = self.shape(); let s = r.w.min(r.h); (s / 2.0).min(16.0 + (s - SLIM).max(0.0) * 0.1).min(RADIUS) }

    fn goal(&self) -> (f32, f32) {
        match &self.mode {
            Mode::Folded if self.upright() => UPRIGHT,
            Mode::Folded => {
                let w = if self.both() { BOTH } else if self.app.audio.voice.is_some() || self.live() && !self.app.playing() && !self.lingers && self.timer().is_none() { NAMED } else if self.live() { LIVE } else { PILL };
                (w + self.slot.width(self.mood()) * SLIM / 36.0, SLIM)
            }
            Mode::Pop => match &self.pop { Some(Pop::Level(..)) => (248.0, SLIM), Some(Pop::Status(..)) => (264.0, SLIM), Some(Pop::Say(..) | Pop::Downloaded(_)) => (344.0, 48.0), Some(Pop::Ring(_)) => (344.0, 112.0), _ => (344.0, if self.long { 98.0 } else { 72.0 }) },
            Mode::Open(v) => {
                let page = if self.sure.is_some() { pages::CARD } else { self.page.as_ref().map_or(pages::CARD, |p| p.1.height(&self.app).clamp(pages::CARD, pages::MAX_HEIGHT)) };
                let _ = v;
                (pages::WIDTH, page + 2.0 * PAD)
            }
        }
    }
    /// Sends the springs to the goal; which side goes first makes it open sideways and fold upwards.
    fn aim(&mut self) {
        let (w, h) = self.goal(); let (w, h) = (w as f64, h as f64);
        if (w - self.w.target()).abs() < 0.5 && (h - self.h.target()).abs() < 0.5 { return; }
        let grows = h > self.h.target();
        self.h.preset = if grows { HEIGHT } else { HEIGHT_FOLDING };
        let both = (w - self.w.target()).abs() > 40.0 && (h - self.h.target()).abs() > 40.0;
        if grows { self.w.to(w); self.h.to_after(h, if both { 0.05 } else { 0.0 }); } else { self.h.to(h); self.w.to_after(w, if both { 0.05 } else { 0.0 }); }
        self.dirty = true;
    }

    fn go(&mut self, m: Mode) {
        if self.mode == m { return; }
        let (turned, tall) = (self.turned.take(), self.goal().1);
        self.slide = None;
        if let Some((_, p)) = &mut self.page { p.leaving(&mut self.app); }
        self.mem.forget();
        self.sure = None;
        self.changed = Instant::now();
        self.wheel = 0.0;
        if !matches!(m, Mode::Open(_)) { self.pinned = false; self.room = Rect::default(); }
        let back = self.back.take();
        if let Mode::Open(v) = &m {
            if self.page.as_ref().is_none_or(|p| p.0 != *v) {
                let mut p = match v { View::Page(n) => { self.last = *n; pages::page(*n) } View::Settings => pages::settings(), View::Command => pages::command() };
                p.shown(&mut self.app);
                let old = self.page.replace((v.clone(), p));
                if let (Mode::Open(View::Page(a)), View::Page(b), Some((_, old)), true) = (&self.mode, v, old, lively()) {
                    let at = |n: &Name| self.app.settings.shown().position(|p| p == *n);
                    let by = turned.unwrap_or(if at(b) > at(a) { 1.0 } else { -1.0 });
                    self.slide = Some(Slide { from: Instant::now(), by, old: Some((old, tall)), was: None });
                }
            } else if back.as_ref() != Some(v) { if let Some(p) = &mut self.page { p.1.shown(&mut self.app); } }
        }
        if m == Mode::Folded { self.page = None; self.slide = None; self.fold_at = None; }
        if m == Mode::Pop { self.back = back.or(match &self.mode { Mode::Open(v) => Some(v.clone()), _ => None }); }
        self.mode = m;
        if self.slide.is_some() { self.body.snap(1.0); } else { self.body.snap(0.0); self.body.to(1.0); }
        self.dirty = true;
    }
    /// What it opens on: the music that plays, the timer that runs, else the clock; what the user hid gives way to the page he was on.
    fn first(&self) -> Name {
        let t = &self.app.timers;
        let now = if self.app.playing() { Name::Media } else if t.countdown.is_some() || t.pomodoro.is_some() || t.stopwatch.since.is_some() { Name::Timers } else { Name::Home };
        if self.app.settings.shown().any(|p| p == now) { now } else { self.last }
    }
    pub fn open(&mut self, name: Option<Name>) { let n = name.unwrap_or_else(|| self.first()); self.go(Mode::Open(View::Page(n))); }
    fn turn(&mut self, by: i32) {
        let all: Vec<Name> = self.app.settings.shown().collect();
        if let (Mode::Open(View::Page(n)), false) = (&self.mode, all.is_empty()) {
            let at = all.iter().position(|p| p == n).unwrap_or(0) as i32;
            let to = all[(at + by).rem_euclid(all.len() as i32) as usize];
            self.turned = Some(by as f32);
            self.go(Mode::Open(View::Page(to)));
            self.named = Some(Instant::now());
        }
    }

    // ---- pop-outs
    fn show(&mut self, p: Pop) {
        let ring = matches!(p, Pop::Ring(_));
        if self.pop.as_ref().is_some_and(|p| p.waits()) || !ring && (matches!(self.mode, Mode::Open(_)) || self.hidden) {
            // rings are never dropped and go before notices
            if ring { let at = self.queue.iter().take_while(|p| matches!(p, Pop::Ring(_))).count(); self.queue.insert(at, p); } else if self.queue.len() < 5 { self.queue.push_back(p); }
            return;
        }
        self.pop_now(p);
    }
    fn pop_now(&mut self, p: Pop) {
        let now = Instant::now();
        if p.waits() { self.ring_again = Some(now); self.ring_until = Some(now + Duration::from_secs(60)); self.pop_until = None; }
        else { self.ring_again = None; self.pop_until = Some(now + match p { Pop::Level(..) => LEVEL_FOR, Pop::Status(..) => STATUS_FOR, _ => POP_FOR }); if matches!(p, Pop::Ring(_)) { chime(false); } }
        // a ring is seen even over a film
        if self.hidden { self.hidden = false; self.fade.to(1.0); }
        self.long = false;
        self.pop = Some(p);
        if self.mode == Mode::Pop { self.mem.forget(); self.changed = now; self.body.snap(0.0); self.body.to(1.0); self.dirty = true; } else { self.go(Mode::Pop); }
        self.squash.kick(2.2);
    }
    fn pop_done(&mut self) {
        self.pop = None; self.ring_again = None; self.pop_until = None;
        if self.mode != Mode::Pop { return; }
        if self.queue.front().is_some_and(|p| matches!(p, Pop::Ring(_))) || self.back.is_none() && !self.game { if let Some(p) = self.queue.pop_front() { self.pop_now(p); return; } }
        match self.back.clone() { Some(v) => self.go(Mode::Open(v)), None => self.go(Mode::Folded) }
        if self.game { self.hide(true); }
    }

    fn hide(&mut self, on: bool) {
        if on && self.pop.as_ref().is_some_and(|p| p.waits()) || on == self.hidden { return; }
        self.hidden = on; self.fade.to(if on { 0.0 } else { 1.0 }); self.dirty = true;
        if on { self.go(Mode::Folded); }
    }

    /// Shows a level for a moment, moving in place while it changes.
    fn level(&mut self, glyph: char, v: f32) {
        if self.hidden || matches!(self.mode, Mode::Open(_)) || self.pop.as_ref().is_some_and(|p| !matches!(p, Pop::Level(..))) { return; }
        if self.mode == Mode::Pop { self.pop = Some(Pop::Level(glyph, v)); self.pop_until = Some(Instant::now() + LEVEL_FOR); } else { self.pop_now(Pop::Level(glyph, v)); }
    }
    fn differences(&mut self, e: &Event) {
        match e {
            Event::Audio(a) if !self.app.audio.outputs.is_empty() && !a.outputs.is_empty() => {
                let was = &self.app.audio;
                // another output has its own volume: that is no change of the user's
                let same = was.outputs.iter().find(|o| o.current).map(|o| &o.id) == a.outputs.iter().find(|o| o.current).map(|o| &o.id);
                if same && ((was.volume - a.volume).abs() > 0.004 || was.muted != a.muted) { self.level(if a.muted || a.volume <= 0.0 { '\u{E74F}' } else if a.volume < 0.34 { '\u{E993}' } else if a.volume < 0.67 { '\u{E994}' } else { '\u{E995}' }, if a.muted { 0.0 } else { a.volume }); }
            }
            Event::Control(c) => {
                if let (Some(b), Some(n)) = (self.app.control.brightness, c.brightness) { if (b - n).abs() > 0.004 { self.level('\u{E706}', n); } }
                if let (Some((before, was)), Some((p, on))) = (self.app.control.battery, c.battery) {
                    let says = |t: &str| Some(self.word(t));
                    let (glyph, tone, t) = if was != on { if on { ('\u{EA93}', GOOD, says("Charging")) } else { ('\u{E857}', TEXT, says("On battery")) } }
                        else if !on && p < 10 && before >= 10 { ('\u{E850}', BAD, says("Battery critical")) } else if !on && p < 20 && before >= 20 { ('\u{E850}', WARN, says("Low battery")) } else { (' ', TEXT, None) };
                    if let Some(t) = t { self.show(Pop::Status(glyph, tone, t, format!("{p}%"))); }
                }
                // a list read for the first time is no news, and with Bluetooth off they are all gone at once
                if c.bluetooth == Some(true) && !self.app.control.devices.is_empty() {
                    let was = |id: &str| self.app.control.devices.iter().any(|d| d.id == id && d.connected);
                    let news: Vec<_> = c.devices.iter().filter(|d| d.connected != was(&d.id)).cloned().collect();
                    for d in news {
                        let value = match (d.connected, d.battery) { (true, Some(p)) => format!("{p}%"), (true, None) => self.word("Connected"), _ => self.word("Disconnected") };
                        self.show(Pop::Status('\u{E702}', if d.connected { GOOD } else { SOFT }, d.name, value));
                    }
                }
            }
            _ => {}
        }
    }

    pub fn event(&mut self, e: Event) {
        self.differences(&e);
        if let Event::Audio(a) = &e { if self.app.media.current.is_none() && a.apps != self.app.audio.apps { self.app.ask(|s| s.media.look()); } }
        self.app.take(&e);
        self.dirty = true;
        let s = self.app.settings.clone();
        if let Event::Notice(n) = &e && !n.app_id.is_empty() && !s.notices.known.iter().any(|k| k.id == n.app_id) {
            let k = KnownApp { id: n.app_id.clone(), name: n.app.clone() };
            self.app.ask(|s| s.data.change(|c| if !c.notices.known.iter().any(|o| o.id == k.id) { c.notices.known.push(k); if c.notices.known.len() > 60 { c.notices.known.remove(0); } }));
        }
        match e {
            Event::Notice(n) if !n.old && !s.notices.quiet && s.notices.shows(&n.app_id) != Shows::Nothing => {
                let (title, body) = if s.notices.shows(&n.app_id) == Shows::Private { (n.app.clone(), self.word("New notification")) } else { (n.title, n.body.split_whitespace().collect::<Vec<_>>().join(" ")) };
                self.show(Pop::Notice { app: n.app_id, from: n.app, id: n.id, at: n.at, title, body, icon: n.icon });
            }
            Event::Data(data::Update::Rang(r)) => self.show(Pop::Ring(r)),
            Event::Data(data::Update::Downloaded(p)) if !s.notices.quiet => self.show(Pop::Downloaded(p)),
            Event::Data(data::Update::Claude(claude::Event::Asks(_))) => { chime(false); self.asked = true; }
            Event::Data(data::Update::Claude(claude::Event::Finished { project, .. })) if !s.notices.quiet => { let t = self.word("Claude finished"); self.show(Pop::Say('\u{E73E}', t, project)); }
            Event::Data(data::Update::Unsaved(true)) => { let t = self.word("Could not save"); let b = self.word("Your changes are kept and tried again"); self.show(Pop::Say('\u{E7BA}', t, b)); }
            Event::Data(data::Update::Settings(_)) => { window::moved(); if let Mode::Folded = self.mode { self.aim(); } }
            _ => {}
        }
    }
    fn word(&self, e: &str) -> String { if self.app.arabic { super::lang::arabic(e).unwrap_or(e).into() } else { e.into() } }

    fn wants(&mut self) {
        for w in std::mem::take(&mut self.app.wants) {
            match w {
                Want::Fold => self.go(Mode::Folded),
                Want::Page(n) => self.open(Some(n)),
                Want::Settings => self.go(Mode::Open(View::Settings)),
                Want::Command => self.go(Mode::Open(View::Command)),
                Want::Session(Session::Lock) => { self.app.ask(|s| s.control.session(Session::Lock)); self.go(Mode::Folded); }
                Want::Session(s) => { self.sure = Some(s); self.dirty = true; }
                Want::Quit => unsafe { let _ = PostMessageW(Some(self.hwnd), WM_CLOSE, WPARAM(0), LPARAM(0)); },
            }
        }
    }

    // ---- drawing
    fn draw_folded(&mut self, g: &Gfx, r: Rect) {
        let a = self.body.value.clamp(0.0, 1.0) as f32;
        let who = self.who(r);
        let x = r.x + 16.0;
        let white = TEXT.a(a);
        let line = Text { color: white, ..FIGURE };
        let upright = self.upright();
        let mics = !self.app.audio.camera_in_use.is_empty() as u8 + !self.app.audio.mic_in_use.is_empty() as u8;
        // what stands beside him ends here; his notes come no nearer
        let mut end = x;
        let room = |from: f32| Rect::new(from, r.y, (who.x - 6.0 - 11.0 * mics as f32 - from).max(0.0), r.h);
        let mark = |glyph: char, c: Color| g.icon(glyph, Rect::new(x, r.y, 18.0, r.h), 18.0, c.a(a));
        let art = || { let c = Rect::new(x, r.cy() - 10.0, 20.0, 20.0); match self.app.media.current.as_ref().and_then(|t| t.cover.as_ref()) { Some(i) => g.image(i, c, 6.0, a), None => g.icon('\u{E8D6}', c, 16.0, white) } };
        // three bars: bass, voice, treble
        let bars = |x: f32| { let b = self.app.wave.bars; for (i, v) in [b[0], (b[1] + b[2]) / 2.0, b[3]].into_iter().enumerate() { let h = 16.0 * (0.25 + 0.75 * v); g.rect(Rect::new(x + i as f32 * 4.0, r.cy() - h / 2.0, 2.0, h), 1.0, white); } x + 10.0 };
        let text = |s: &str, from: f32| { let at = room(from); let w = (g.measure(s, line) + 1.0).min(at.w); g.text(s, Rect { w, ..at }, line); from + w };
        if upright {
            let now = self.app.now();
            let t = Text { color: white, ..FIGURE.center() };
            g.text(&now.format(if window::clock_24h() { "%H" } else { "%-I" }).to_string(), Rect::new(r.x, r.y + 14.0, r.w, 18.0), t);
            g.text(&now.format("%M").to_string(), Rect::new(r.x, r.y + 31.0, r.w, 18.0), t);
        } else if let Some(v) = &self.app.audio.voice {
            // a voice note: whose it is, Windows does not say
            mark('\u{E8BD}', ACCENT);
            let at = room(x + 26.0);
            g.text(&v.name, Rect { w: (g.measure(&v.name, line) + 1.0).min((at.w - 18.0).max(0.0)), ..at }, line);
            end = bars(at.right() - 12.0);
        } else if let Some((left, paused)) = self.timer() {
            let mut from = x;
            if self.app.playing() { art(); from = bars(x + 28.0) + 14.0; }
            g.icon(if paused { '\u{E769}' } else { '\u{E916}' }, Rect::new(from, r.y, 18.0, r.h), 18.0, white);
            end = text(&kit::clock(left), from + 26.0);
        } else if self.app.playing() {
            art();
            end = bars(x + 28.0);
        } else if self.lingers {
            art();
            g.icon('\u{E769}', Rect::new(x + 26.0, r.y, 14.0, r.h), 14.0, white);
            end = x + 40.0;
        } else if let Some(d) = self.app.downloads.active.first() {
            mark('\u{E896}', ACCENT);
            end = text(&d.name, x + 26.0);
        } else {
            end = text(&self.app.now().format(if window::clock_24h() { "%H:%M" } else { "%-I:%M" }).to_string(), x);
        }
        if self.mode == Mode::Folded {
            // he comes in with the rest of the pill
            let look = Look { free: if upright { r.x } else { end + 4.0 }, ..self.look(who) };
            if a < 0.995 { g.clip(r, 0.0, a); }
            self.slot.draw(g, who, look);
            if a < 0.995 { g.unclip(); }
        }
        if upright { return; }
        // like a phone: orange for the microphone, green for the camera
        let mut dx = who.x - 8.0;
        if !self.app.audio.camera_in_use.is_empty() { g.circle(dx, r.cy(), 3.0, GOOD.a(a)); dx -= 9.0; }
        if !self.app.audio.mic_in_use.is_empty() { g.circle(dx, r.cy(), 3.0, WARN.a(a)); }
    }
    /// The running timer for the pill: seconds to show, and whether it is held.
    fn timer(&self) -> Option<(f64, bool)> {
        let (t, now) = (&self.app.timers, self.app.tick());
        if let Some(c) = &t.countdown { return Some(((c.run.left_ms(now) as f64 / 1000.0).ceil(), c.run.paused())); }
        if let Some(p) = &t.pomodoro { return Some(((p.run.left_ms(now) as f64 / 1000.0).ceil(), p.run.paused())); }
        t.stopwatch.since.map(|s| ((t.stopwatch.before_ms + now.saturating_sub(s)) as f64 / 1000.0, false))
    }
    /// His place in the folded pill `r`: the right end, in both languages; the foot of an upright one.
    fn who(&self, r: Rect) -> Rect {
        if self.upright() { return Rect::new(r.x, r.bottom() - 42.0, r.w, 34.0); }
        let w = self.slot.width(self.mood()) * r.h / 36.0;
        Rect::new(r.right() - w, r.y, w, r.h)
    }
    /// He hangs out of the top edge's pill only: under the others there is no room, or no straight edge.
    fn mood(&self) -> Mood { match self.app.settings.tuck.unwrap_or(self.moods.mood()) { Mood::Peek if self.side() != Side::Top => Mood::Awake, m => m } }
    fn look(&self, who: Rect) -> Look {
        // what is far away does not interest him: he looks ahead, and nothing needs drawing while the mouse is at work elsewhere
        let (dx, dy) = if self.near(EYES) { (self.mouse.0 - who.cx(), self.mouse.1 - who.cy()) } else { (0.0, 0.0) };
        let d = dx.hypot(dy).max(1.0); let k = (d / 160.0).min(1.0) / d;
        Look { mood: self.mood(), age: self.moods.age(self.app.secs()), beat: self.app.wave.bass, look: (dx * k, dy * k), pill: self.shape(), free: self.shape().x }
    }

    fn draw_pop(&mut self, g: &Gfx, r: Rect) {
        let Some(p) = self.pop.clone() else { return };
        let arabic = self.app.arabic;
        let r = self.full(r);
        let inner = Rect::new(r.x + 16.0, r.y, r.w - 32.0, r.h);
        let mut ui = Ui::new(g, &mut self.mem, inner, arabic);
        let mut done = false;
        // an icon, a title and what it is about, in `h` from the top
        let head = |ui: &Ui, icon: Option<&Image>, glyph: char, size: f32, tone: Color, title: &str, body: &str, h: f32| {
            let c = Rect::new(inner.x, r.y + (h - size) / 2.0, size, size);
            match icon { Some(i) => ui.image(i, c, 6.0), None => ui.icon(glyph, c, size, tone) }
            let tx = Rect::new(c.right() + 12.0, r.y, inner.right() - c.right() - 12.0, 20.0);
            if body.is_empty() { ui.text(title, Rect { h, ..tx }, kit::TITLE); return; }
            let soft = Text { color: SOFT, ..kit::BODY };
            let two = h > 60.0 && g.measure(body, soft) > tx.w;
            let top = r.y + (h - if two { 52.0 } else { 38.0 }) / 2.0;
            ui.text(title, Rect { y: top, ..tx }, kit::TITLE);
            ui.text(body, Rect { y: top + 20.0, h: if two { 34.0 } else { 18.0 }, ..tx }, soft.lines(if two { 2 } else { 1 }));
        };
        match p {
            Pop::Level(glyph, v) => {
                ui.icon(glyph, Rect::new(inner.x, r.y, 18.0, r.h), 18.0, TEXT);
                let value = format!("{}%", (v * 100.0).round());
                let w = g.measure(&value, FIGURE).max(g.measure("00%", FIGURE)) + 1.0;
                ui.text(&value, Rect::new(inner.right() - w, r.y, w, r.h), FIGURE.end());
                let bar = Rect::new(inner.x + 30.0, r.cy() - 2.0, inner.w - 30.0 - 12.0 - w, 4.0);
                ui.rect(bar, 2.0, LINE);
                if v > 0.0 { ui.rect(Rect { w: (bar.w * v.min(1.0)).max(4.0), ..bar }, 2.0, ACCENT); }
            }
            Pop::Status(glyph, tone, title, value) => {
                ui.icon(glyph, Rect::new(inner.x, r.y, 18.0, r.h), 18.0, tone);
                let w = g.measure(&value, FIGURE) + 1.0;
                ui.text(&value, Rect::new(inner.right() - w, r.y, w, r.h), Text { color: tone, ..FIGURE.end() });
                ui.text(&title, Rect::new(inner.x + 30.0, r.y, inner.w - 30.0 - 12.0 - w, r.h), kit::TITLE);
                done = ui.click(id("pop", 0), inner);
            }
            Pop::Notice { app, from, id: number, at, title, body, icon } => {
                // who and from where, then the message: two lines of it, and more on request
                let soft = Text { color: SOFT, ..kit::BODY };
                let tx = inner.x + 28.0 + 12.0;
                let tw = inner.right() - tx;
                let lines = if body.is_empty() { 0 } else { g.lines(&body, tw, soft) };
                let long = lines > 2;
                let all = 20.0 + 17.0 * lines.min(2) as f32 + if long { 26.0 } else { 0.0 };
                let top = r.y + (r.h - all) / 2.0;
                let pic = Rect::new(inner.x, if long { top + 2.0 } else { r.cy() - 14.0 }, 28.0, 28.0);
                match &icon { Some(i) => ui.image(i, pic, 6.0), None => ui.icon('\u{EA8F}', pic, 28.0, TEXT) }
                let small = kit::SMALL.end();
                let fw = if from.is_empty() || from == title { 0.0 } else { (g.measure(&from, small) + 1.0).min(tw * 0.4) };
                if fw > 0.0 { ui.text(&from, Rect::new(tx + tw - fw, top, fw, 20.0), small); }
                ui.text(&title, Rect::new(tx, top, tw - fw - if fw > 0.0 { 8.0 } else { 0.0 }, 20.0), kit::TITLE);
                if lines > 0 { ui.text(&body, Rect::new(tx, top + 20.0, tw, 17.0 * lines.min(2) as f32 + 1.0), soft.lines(lines.min(2))); }
                if long { ui.label("Show more", Rect::new(tx, top + 58.0, tw, 20.0), Text { color: ACCENT, weight: 500, ..kit::BODY }); }
                if ui.click(id("pop", 0), inner) { self.app.ask(|s| s.notify.open_from(&app, number, at)); done = true; }
                if long != self.long { self.long = long; self.dirty = true; if long { self.pop_until = self.pop_until.map(|t| t + ms(2500)); } }
            }
            Pop::Say(glyph, title, body) => { head(&ui, None, glyph, 18.0, match glyph { '\u{E73E}' => GOOD, '\u{E7BA}' => WARN, _ => ACCENT }, &title, &body, r.h); done = ui.click(id("pop", 0), inner); }
            Pop::Downloaded(path) => {
                let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                let t = ui.t("Download finished").to_string();
                head(&ui, None, '\u{E896}', 18.0, ACCENT, &t, &name, r.h);
                if ui.click(id("pop", 0), inner) { if let Some(d) = path.parent() { let d = d.to_string_lossy().into_owned(); self.app.ask(|s| s.data.apps.launch(&d)); } done = true; }
            }
            Pop::Ring(ring) => {
                let (title, body) = match &ring {
                    Ring::Countdown { label, .. } => (ui.t("Time's up").to_string(), label.clone()),
                    Ring::Pomodoro { next, .. } => (ui.t(if *next == data::timer::Phase::Work { "Back to work" } else { "Take a break" }).to_string(), String::new()),
                    Ring::Alarm(a) => (format!("{}:{:02}", a.hour, a.minute), a.label.clone()),
                    Ring::Missed(a) => (ui.t("Missed alarm").to_string(), format!("{}:{:02} {}", a.hour, a.minute, a.label)),
                    Ring::Reminder { reminder, late } => (ui.t(if *late { "Missed reminder" } else { "Reminder" }).to_string(), reminder.text.clone()),
                };
                let timer = matches!(ring, Ring::Countdown { .. } | Ring::Pomodoro { .. });
                head(&ui, None, if timer { '\u{E916}' } else { '\u{EA8F}' }, 18.0, WARN, &title, &body, 64.0);
                let half = (inner.w - 8.0) / 2.0;
                let (a, b) = (Rect::new(inner.x, r.y + 64.0, half, 32.0), Rect::new(inner.x + half + 8.0, r.y + 64.0, half, 32.0));
                let five = ms(300_000);
                match &ring {
                    Ring::Alarm(al) => { let i = al.id; if ui.button(id("ring", 0), a, "Snooze 5 min", false) { self.app.ask(|s| s.data.timers.snooze_alarm(i, five)); done = true; } if ui.button(id("ring", 1), b, "Stop", true) { done = true; } }
                    Ring::Reminder { reminder, .. } => { let i = reminder.id; if ui.button(id("ring", 0), a, "Later", false) { self.app.ask(|s| s.data.timers.snooze_reminder(i, five)); done = true; } if ui.button(id("ring", 1), b, "Done", true) { self.app.ask(|s| s.data.timers.remove_reminder(i)); done = true; } }
                    Ring::Countdown { label, .. } => { let l = label.clone(); if ui.button(id("ring", 0), a, "+5 min", false) { self.app.ask(|s| s.data.timers.countdown(five, &l)); done = true; } if ui.button(id("ring", 1), b, "Stop", true) { done = true; } }
                    Ring::Pomodoro { .. } | Ring::Missed(_) => { if ui.button(id("ring", 1), Rect { w: inner.w, ..a }, "OK", true) { done = true; } }
                }
            }
        }
        if done { self.pop_done(); }
    }

    /// The island at its final size, on the outline `r` of now: laid out there, nothing shifts while it grows.
    fn full(&self, r: Rect) -> Rect { self.sized(r, self.goal()) }
    fn sized(&self, r: Rect, (w, h): (f32, f32)) -> Rect {
        match self.side() { Side::Bottom => Rect::new(r.cx() - w / 2.0, r.bottom() - h, w, h), Side::Left => Rect::new(r.x, r.cy() - h / 2.0, w, h), Side::Right => Rect::new(r.right() - w, r.cy() - h / 2.0, w, h), Side::Top => Rect::new(r.cx() - w / 2.0, r.y, w, h) }
    }
    /// The dots stand under the page, and the pages go sideways.
    fn below(&self) -> bool { self.app.settings.dots == Dots::Bottom }
    /// The page's part of the open island: the rail is beside it, or under it.
    fn area(&self, full: Rect) -> Rect {
        // the strip at the bottom is as high as the padding there: both ways the island has one size
        if self.below() { return Rect::new(full.x + PAD, full.y + PAD, full.w - 2.0 * PAD, full.h - PAD - pages::STRIP); }
        let a = Rect::new(full.x + PAD, full.y + PAD, full.w - PAD - pages::RAIL, full.h - 2.0 * PAD);
        if self.app.arabic { Rect { x: full.right() - PAD - a.w, ..a } } else { a }
    }
    /// The page that goes, once, before anything is clipped.
    fn keep_old(&mut self, g: &Gfx, r: Rect) {
        let Some((mut old, tall)) = self.slide.as_mut().and_then(|s| s.old.take()) else { return };
        let full = self.sized(r, (pages::WIDTH, tall));
        let area = self.area(full);
        let mut mem = Memory::default();
        self.mem.lend_scroll(&mut mem);
        let was = g.picture(full, || { let mut ui = Ui::new(g, &mut mem, area, self.app.arabic); old.draw(&mut ui, area, &mut self.app); });
        mem.lend_scroll(&mut self.mem);
        if let Some(s) = &mut self.slide { s.was = was; s.from = Instant::now(); }
    }
    fn draw_open(&mut self, g: &Gfx, r: Rect) {
        let full = self.full(r);
        let paged = matches!(self.mode, Mode::Open(View::Page(_)));
        let area = self.area(full);
        let (arabic, below) = (self.app.arabic, self.below());
        // how far the pages go: with the dots, along the row (from the other side in Arabic) or up and down
        let slide = self.slide.as_ref().map(|s| (s.at(), if below { (s.by * full.w * if arabic { -1.0 } else { 1.0 }, 0.0) } else { (0.0, s.by * full.h) }));
        if let (Some((t, far)), Some(p)) = (slide, self.slide.as_ref().and_then(|s| s.was.as_ref())) { g.show(p, -far.0 * t, -far.1 * t, 1.0 - t); }
        let mut ui = Ui::new(g, &mut self.mem, area, arabic);
        if let Some(s) = self.sure {
            let q = match s { Session::Sleep => "Put the PC to sleep?", Session::SignOut => "Sign out?", Session::Restart => "Restart the PC?", Session::ShutDown => "Shut down the PC?", Session::Lock => "Lock?" };
            ui.label(q, Rect::new(area.x, area.y + 6.0, area.w, 24.0), kit::TITLE.center());
            let half = (area.w - 8.0) / 2.0;
            if ui.button(id("sure", 0), Rect::new(area.x, area.y + 46.0, half, 36.0), "Cancel", false) { self.sure = None; }
            else if ui.button(id("sure", 1), Rect::new(area.x + half + 8.0, area.y + 46.0, half, 36.0), "Yes", true) { self.app.ask(|x| x.control.session(s)); self.sure = None; self.app.want(Want::Fold); }
            return;
        }
        let Some((_, page)) = &mut self.page else { return };
        let moved = slide.map(|(t, far)| { g.clip(full, 0.0, t); g.moved(1.0, 0.0, 0.0, far.0 * (1.0 - t), far.1 * (1.0 - t)) });
        page.draw(&mut ui, area, &mut self.app);
        ui.finish();
        if let Some(was) = moved { g.back(was); g.unclip(); }
        let spare = ui.m.spare_click() && ui.m.focus.is_none();
        if self.pinned { ui.icon('\u{E840}', Rect::new(full.right() - 20.0, full.y + 5.0, 16.0, 12.0), 9.0, SOFT); }
        let left = ui.wheel_left();
        let mut to = None;
        if paged {
            let all: Vec<Name> = self.app.settings.shown().collect();
            let long = if below { full.w } else { full.h };
            let step = (long - 2.0 * 14.0).min(14.0 * all.len() as f32) / all.len().max(1) as f32;
            let from = if below { full.cx() } else { full.cy() } - step * all.len() as f32 / 2.0;
            ui.area = full;   // the rail is mirrored with the whole card
            let since = self.named.map(|t| t.elapsed().as_secs_f32());
            let mut name = None;
            for (i, n) in all.iter().enumerate() {
                let c = if below { Rect::new(from + step * i as f32, full.bottom() - pages::STRIP, step, pages::STRIP - 2.0) } else { Rect::new(full.right() - pages::RAIL, from + step * i as f32, pages::RAIL, step) };
                let me = *n == self.last;
                let d = if me { 6.0 } else { 4.0 };
                ui.circle(Rect::new(c.cx() - d / 2.0, c.cy() - d / 2.0, d, d), if me { TEXT } else if ui.hot(c) { SOFT } else { FAINT });
                if ui.hot(c) && since.is_none() { name = Some((c, *n, 1.0)); }
                if let (true, Some(t)) = (me, since) { name = Some((c, *n, 1.0 - ((t - NAMED_FOR) / NAME_GOES).clamp(0.0, 1.0))); }
                if ui.click(id("dot", i), c) { to = Some(*n); }
            }
            // which page it is, beside its dot
            if let Some((c, n, a)) = name {
                let s = ui.t(pages::title(n)).to_string();
                let w = g.measure(&s, kit::SMALL) + 18.0;
                let b = if below { Rect::new((c.cx() - w / 2.0).clamp(full.x + 6.0, full.right() - w - 6.0), c.y - 26.0, w, 24.0) } else { Rect::new(c.x - w, (c.cy() - 12.0).clamp(full.y + 6.0, full.bottom() - 30.0), w, 24.0) };
                ui.rect(b, 6.0, LINE.a(a));
                ui.text(&s, b, Text { color: TEXT.a(a), ..kit::SMALL.center() });
            }
        }
        if spare && to.is_none() { self.pinned = !self.pinned; self.dirty = true; }
        if let Some(n) = to { self.open(Some(n)); } else if left != 0.0 && paged {
            // a touchpad sends many small steps: one page for each whole notch, and not faster than one can see
            self.wheel += left;
            if self.wheel.abs() >= 1.0 { let by = if self.wheel < 0.0 { 1 } else { -1 }; if self.changed.elapsed() > ms(180) { self.turn(by); } self.wheel = 0.0; }
        }
    }

    fn step_time(&mut self, now: Instant) {
        // pages follow the pointer: it comes, the island opens; it leaves, the island folds
        // but not a pointer that is only crossing it, on the way to a browser's tabs: it opens as soon as that slows down
        if self.open_at.is_some_and(|t| now >= t) { if self.over && self.aside.pace(self.clock_ms()) > CROSSING { self.open_at = Some(now + ms(25)); } else { self.open_at = None; if self.over && self.drag.is_none() && self.mode == Mode::Folded && !self.aside.yielding() { self.open(None); } } }
        let busy = self.pinned || self.keyboard || self.mem.down || self.dropping || self.mem.focus.is_some() || matches!(&self.mode, Mode::Open(View::Page(Name::Claude))) && !self.app.claude.is_empty();
        if std::mem::replace(&mut self.was_busy, busy) && !busy && !self.over { self.fold_at = Some(now + FOLD_AFTER); }
        if matches!(self.mode, Mode::Open(_)) { let s = self.shape(); self.room = self.room.around(s); }
        // still where the larger page was: wait until the mouse goes away from there (`passing`)
        let stays = matches!(self.mode, Mode::Open(_)) && self.room.w > 0.0 && self.room.inset(-NEAR).contains(self.mouse.0, self.mouse.1);
        if self.fold_at.is_some_and(|t| now >= t) { self.fold_at = None; if !self.over && !busy && !stays && matches!(self.mode, Mode::Open(_)) { self.go(Mode::Folded); } }
        let rings = self.pop.as_ref().is_some_and(|p| p.waits());
        if self.app.claude.is_empty() { self.asked = false; }
        // nobody can see it: the terminal asks instead of waiting for us
        if self.asked && self.hidden { self.asked = false; for r in std::mem::take(&mut self.app.claude) { self.app.ask(|s| s.data.claude.answer(r.id, claude::Decision::Terminal)); } }
        if self.asked && !self.hidden && !rings && self.mem.focus.is_none() { self.asked = false; self.pop = None; self.pop_until = None; self.back = None; self.open(Some(Name::Claude)); }
        // whatever took a ring's place, it comes back; what waited its turn gets it
        if rings && self.mode != Mode::Pop { self.go(Mode::Pop); }
        if self.mode == Mode::Folded && self.pop.is_none() && !self.hidden { if let Some(p) = self.queue.pop_front() { self.pop_now(p); } }
        if self.pop_until.is_some_and(|t| now >= t) { if self.over { self.pop_until = Some(now + ms(1500)); } else { self.pop_done(); } }
        if self.ring_again.is_some_and(|t| now >= t) { chime(true); self.ring_again = if self.ring_until.is_some_and(|u| now < u) { Some(now + ms(2200)) } else { None }; }
        if self.mode == Mode::Pop && self.pop.is_none() { self.go(Mode::Folded); }
        let m = self.app.now().and_utc().timestamp() / 60;
        if m != self.minute { self.minute = m; if matches!(self.mode, Mode::Folded | Mode::Open(View::Page(Name::Home))) { self.dirty = true; } }

        // a while after the last page or pop-out the memory they took goes back
        if self.mode != Mode::Folded { self.busy_until = Some(now + TIDY); } else if self.busy_until.is_some_and(|t| now >= t) { self.busy_until = None; window::step("before giving back"); crate::keep::give_back(); window::step("giving back memory"); }

        // paused music stays in the pill for a moment, one click away
        if self.app.playing() { self.heard = Some(now); }
        let lingers = !self.app.playing() && self.app.media.current.is_some() && self.heard.is_some_and(|t| now < t + LINGERS);
        if lingers != self.lingers { self.lingers = lingers; self.dirty = true; }
        let playing = self.app.media.current.as_ref().filter(|t| t.playing).map(|t| t.player_id.clone());
        if let Some((what, id)) = self.duck.step(self.app.audio.voice.is_some(), playing.as_deref(), self.app.secs()) { self.app.ask(|s| s.media.set_playing(&id, what == Do::Resume)); }
        let sig = self.signals();
        if self.moods.step(sig, self.app.secs()) { self.dirty = true; }
        // the wave: only while something plays and the island can be seen; rests in a long silence
        let want = (self.app.playing() || self.app.audio.voice.is_some()) && (sig.idle < AWAY_AFTER || sig.video || self.app.audio.voice.is_some()) && !self.hidden && matches!(self.mode, Mode::Folded | Mode::Open(View::Page(Name::Media)));
        if want != self.listening { self.listening = want; self.app.ask(|s| s.audio.listen(want)); if !want { self.app.wave = Default::default(); } }
        if want { if let Some(w) = self.app.ask(|s| s.audio.wave()) { self.app.wave = w; } }
    }
    fn signals(&self) -> Signals {
        let t = self.app.media.current.as_ref().filter(|t| t.playing);
        Signals { idle: window::idle(), music: t.is_some_and(|t| !t.video), video: t.is_some_and(|t| t.video), free: self.mode == Mode::Folded && !self.hidden }
    }
    /// Moves without input: how soon is the next picture due?
    fn frame_due(&self) -> Option<f64> {
        if self.hidden { return None; }
        let mut d: Option<f64> = None;
        let mut soon = |t: f64| d = Some(d.map_or(t, |x: f64| x.min(t)));
        if self.mode == Mode::Folded {
            if let Some(t) = self.slot.next(self.look(self.who(self.shape()))) { soon(t); }
            if (self.app.playing() || self.app.audio.voice.is_some()) && self.app.wave.bars.iter().any(|b| *b > 0.01) { soon(1.0 / 30.0); } else if self.listening { soon(0.25); }
            if self.timer().is_some_and(|t| !t.1) { soon(1.0); }
        } else if let (Mode::Open(_), Some((_, p))) = (&self.mode, &self.page) {
            if let Some(t) = self.named { let left = NAMED_FOR - t.elapsed().as_secs_f32(); soon(left.max(1.0 / 60.0) as f64); }
            if let Some(b) = p.beat(&self.app) { soon(b.max(1.0 / 60.0)); } }
        d
    }
}

/// Does the user want things to move (Settings, Accessibility, Visual effects)?
/// Only programs and shortcuts: those go to the apps.
fn programs(f: &[std::path::PathBuf]) -> bool { !f.is_empty() && f.iter().all(|p| p.is_absolute() && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("lnk") || x.eq_ignore_ascii_case("exe"))) }
pub(super) fn lively() -> bool { let mut on = windows::core::BOOL(1); unsafe { let _ = SystemParametersInfoW(SPI_GETCLIENTAREAANIMATION, 0, Some(&mut on as *mut _ as _), Default::default()); } on.as_bool() }

/// Set by the real app: pictures and tests stay silent.
pub static CHIMES: std::sync::OnceLock<()> = std::sync::OnceLock::new();
/// Windows' own sounds: a soft one, or the one for a ring.
fn chime(ring: bool) { unsafe {
    if CHIMES.get().is_none() { return; }
    use windows::{core::w, Win32::Media::Audio::*};
    let _ = PlaySoundW(if ring { w!("Notification.Looping.Alarm") } else { w!("Notification.Default") }, None, SND_ALIAS | SND_ASYNC | SND_NODEFAULT);
} }

impl Drop for Island { fn drop(&mut self) { if let Some((_, p)) = &mut self.page { p.leaving(&mut self.app); } self.app.ask(|s| s.data.flush()); } }

impl Scene for Island {
    fn input(&mut self, i: Input, x: f32, y: f32) {
        let now = Instant::now();
        self.mouse = (x, y);
        match i {
            Input::Move => {
                // over the dots, the one under the mouse says its name
                let r = self.shape();
                if self.named.is_some() && if self.below() { y > r.bottom() - pages::STRIP } else if self.app.arabic { x < r.x + pages::RAIL } else { x > r.right() - pages::RAIL } { self.named = None; }
                self.called = false;
                if !self.over { self.over = true; self.fold_at = None; if self.mode == Mode::Folded { self.open_at = Some(now + OPEN_AFTER); } }
                if let Some(d) = &mut self.drag {
                    if !d.moved && (x - d.from.0).hypot(y - d.from.1) > 14.0 { d.moved = true; self.open_at = None; }
                    if d.moved { window::follow(self.hwnd, d.from); return; }
                }
            }
            // also when the mouse was taken away with the button down (Alt+Tab, a lock screen)
            Input::Leave => { self.over = false; self.open_at = None; self.fold_at = Some(now + FOLD_AFTER); if self.drag.take().is_some_and(|d| d.moved) { window::moved(); } }
            Input::Down if self.mode == Mode::Folded => { self.drag = Some(Drag { from: (x, y), moved: false }); self.squash.kick(-1.2); self.dirty = true; return; }
            Input::Down if self.changed.elapsed() < ms(350) => return,
            Input::Up => if let Some(d) = self.drag.take() {
                if d.moved { if let Some(p) = window::nearest(self.hwnd) { self.app.ask(|s| s.data.change(|c| c.position = p.clone())); if self.app.svc.is_none() { let mut c = (*self.app.settings).clone(); c.position = p; self.app.settings = c.into(); } } window::moved(); }
                else if self.mode == Mode::Folded { self.open(None); }
                self.dirty = true; return;
            },
            Input::Right => { window::ask_menu(self.hwnd); return; }
            Input::Key(27) if self.mem.focus.is_none() => { self.go(Mode::Folded); return; }
            Input::Key(k @ (0x25 | 0x27)) if self.mem.focus.is_none() && self.below() => { self.turn(if (k == 0x27) != self.app.arabic { 1 } else { -1 }); return; }
            Input::Key(k @ (0x26 | 0x28)) if self.mem.focus.is_none() => { self.turn(if k == 0x28 { 1 } else { -1 }); return; }
            _ => {}
        }
        self.mem.input(i, x, y);
        if self.mode != Mode::Folded { self.dirty = true; }
    }
    fn hit(&self, x: f32, y: f32) -> bool { !self.hidden && !self.aside.yielding() && in_rounded(self.shape(), self.radius(), x, y) }
    fn passing(&mut self, x: f32, y: f32, under: bool) {
        let inside = self.mode == Mode::Folded && !self.hidden && in_rounded(self.shape(), self.radius(), x, y);
        let was = self.aside.yielding();
        let g = Glance { ms: self.clock_ms(), x: x as f64, y: y as f64, inside, at_top: y < GAP && self.side() == Side::Top, window_under: under, game: self.game };
        if self.aside.step(g) != was { self.fade.to(if was { 1.0 } else { 0.12 }); self.dirty = true; }
        let away = |r: Rect, p: (f32, f32)| !r.inset(-NEAR).contains(p.0, p.1);
        if matches!(self.mode, Mode::Open(_)) && self.room.w > 0.0 && !self.over && !self.called && away(self.room, (x, y)) && self.fold_at.is_none() { self.fold_at = Some(Instant::now() + FOLD_AFTER); }
        self.mouse = (x, y);
        // his eyes follow: a picture only when they really turn, and no more than he needs
        if self.mode == Mode::Folded && !self.hidden && self.mood() == Mood::Awake && let Some(t) = self.slot.next(self.look(self.who(self.shape()))) {
            let at = Instant::now() + Duration::from_secs_f64(t);
            self.next_frame = Some(self.next_frame.map_or(at, |n| n.min(at)));
        }
    }
    fn full_screen(&mut self, on: bool) { self.game = on; self.hide(on); }
    fn redraw(&mut self) { self.slide = None; self.dirty = true; }
    fn outside(&mut self) { if self.pinned || std::mem::take(&mut self.called) && matches!(self.mode, Mode::Open(_)) { self.pinned = false; self.go(Mode::Folded); } }
    fn test_page(&mut self, n: usize) { match n { 100 => self.go(Mode::Open(View::Settings)), 101 => self.go(Mode::Open(View::Command)), n => self.open(Name::ALL.get(n).copied()) } self.over = true; self.fold_at = None; }
    fn test_break(&mut self, part: usize) { if part == 0 { panic!("asked to"); } self.app.ask(|s| match part { 1 => s.media.break_down(), 2 => s.audio.break_down(), 3 => s.control.break_down(), _ => s.notify.break_down() }); }
    fn state(&self) -> String {
        let a = &self.app;
        let r = self.shape();
        serde_json::json!({
            "mode": format!("{:?}", self.mode), "pop": self.pop.as_ref().map(|p| format!("{p:?}").split(['(', ' ']).next().unwrap_or("").to_string()), "queue": self.queue.len(), "mood": format!("{:?}", self.moods.mood()), "hidden": self.hidden, "faded": self.aside.yielding(),
            "shape": [r.x, r.y, r.w, r.h], "side": format!("{:?}", self.side()), "arabic": a.arabic, "keyboard": self.keyboard, "listening": self.listening, "frames": self.frames,
            "track": a.media.current.as_ref().map(|t| serde_json::json!({"playing": t.playing, "video": t.video, "cover": t.cover.is_some(), "duration": t.duration, "position": a.position(), "seek": t.can_seek, "title_known": !t.title.is_empty()})), "players": a.media.players.len(), "lyrics": a.lyrics.lines.len(),
            "wave": a.wave.bars, "volume": a.audio.volume, "muted": a.audio.muted, "apps_with_sound": a.audio.apps.len(), "outputs": a.audio.outputs.len(), "mic_muted": a.audio.mic_muted, "mic_users": a.audio.mic_in_use.len(), "camera_users": a.audio.camera_in_use.len(),
            "control": {"wifi": a.control.wifi, "bluetooth": a.control.bluetooth, "airplane": a.control.airplane, "night": a.control.night_light, "dark": a.control.dark_mode, "network": a.control.network.is_some(), "power": a.control.power_mode.map(|p| format!("{p:?}")), "brightness": a.control.brightness, "battery": a.control.battery.map(|b| b.0), "language": a.control.language, "vpns": a.control.vpns.len()},
            "access": a.ask(|s| format!("{:?}", s.notify.access())), "popups": crate::sys::notify::popup_state(), "notices": a.notices.len(), "test_notices": a.notices.iter().filter(|n| n.body == "Tuck test, ignore").count(),
            "countdown": a.timers.countdown.as_ref().map(|c| (c.run.left_ms(a.tick()), c.run.paused())), "pomodoro": a.timers.pomodoro.is_some(), "stopwatch": a.timers.stopwatch.since.is_some(), "alarms": a.timers.alarms.len(), "reminders": a.timers.reminders.len(),
            "events": a.calendar.events.len(), "weather": a.weather.report.is_some(), "downloads": a.downloads.active.len(), "clips": a.clip.len(), "notes": a.notes.len(), "todo": a.todo.len(), "done": a.todo.iter().filter(|t| t.done).count(), "shelf": a.shelf.len(), "icons": a.icons.len(), "claude": a.claude.len(), "voice": a.audio.voice.is_some(), "pinned": self.pinned, "away_ms": window::longest_away(), "spots": self.mem.spots.iter().map(|(i, r)| (format!("{i:x}"), [r.x, r.y, r.w, r.h])).collect::<Vec<_>>(),
        }).to_string()
    }
    fn dropping(&mut self, on: bool, what: Option<window::Dropped>) {
        if on == self.dropping { return; }
        self.dropping = on; self.dirty = true; self.squash.kick(if on { 1.5 } else { -1.0 });
        if std::mem::take(&mut self.preview) { self.pop_done(); }
        // says beforehand what letting go will do
        if let (Some(d), Mode::Folded) = (what, &self.mode) {
            let named = |p: &std::path::Path| p.file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let (glyph, title, does) = match &d {
                window::Dropped::Files(f) if programs(f) => ('\u{E710}', named(&f[0]), "Let go to add it to your apps"),
                window::Dropped::Files(f) => ('\u{E8B7}', f.first().map(|p| named(p)).unwrap_or_default(), "Let go to keep it on the shelf"),
                window::Dropped::Text(t) => ('\u{E774}', t.trim().chars().take(80).collect(), "Let go to open it in the browser"),
            };
            let does = self.word(does);
            self.preview = true;
            self.pop_now(Pop::Say(glyph, title, does));
            self.pop_until = None;
        }
    }
    fn dropped(&mut self, d: window::Dropped) {
        self.dropping = false;
        if std::mem::take(&mut self.preview) { self.pop = None; }
        match d {
            // programs and shortcuts go to the apps, everything else on the shelf
            window::Dropped::Files(f) if programs(&f) => {
                let paths: Vec<String> = f.iter().map(|p| p.to_string_lossy().into_owned()).collect();
                self.app.ask(|s| s.data.change(|c| for p in paths { if !c.favourites.iter().any(|o| o.eq_ignore_ascii_case(&p)) { c.favourites.push(p); } }));
                let t = self.word("Added to your apps"); let n = f[0].file_stem().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
                self.show(Pop::Say('\u{E73E}', t, n));
            }
            window::Dropped::Files(f) => { self.app.ask(|s| s.data.shelf.add(&f)); let t = self.word("Kept on the shelf"); let n = f.first().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(); self.show(Pop::Say('\u{E8B7}', t, n)); }
            window::Dropped::Text(t) => { let url = window::web_address(&t); self.app.ask(|s| s.data.apps.open_web(&url)); let w = self.word("Opened in the browser"); self.show(Pop::Say('\u{E774}', w, t.trim().chars().take(80).collect())); }
        }
    }
    fn arabic(&self) -> bool { self.app.arabic }
    fn tuck(&self) -> Option<Mood> { self.app.settings.tuck }
    fn position(&self) -> data::settings::Position { self.app.settings.position.clone() }
    fn command(&mut self, c: window::Command) {
        // says only what he does, whatever else is going on
        if let window::Command::Tuck(m) = c { self.app.ask(|s| s.data.change(|c| c.tuck = m)); return; }
        if self.pop.as_ref().is_some_and(|p| p.waits()) && c != window::Command::Quit { return; }
        self.called = !self.over;
        if self.hidden { self.hidden = false; self.fade.to(1.0); }
        match c {
            window::Command::Bar => if self.mode == Mode::Open(View::Command) { self.go(Mode::Folded) } else { self.go(Mode::Open(View::Command)) },
            window::Command::Toggle => if matches!(self.mode, Mode::Open(_)) { self.go(Mode::Folded) } else { self.open(None) },
            window::Command::Settings => self.go(Mode::Open(View::Settings)),
            window::Command::Tuck(_) => {}
            window::Command::Quit => self.app.want(Want::Quit),
        }
        self.fold_at = None;
    }
    fn message(&mut self, _h: HWND, m: u32, w: WPARAM, _l: LPARAM) -> Option<LRESULT> {
        if m == crate::bus::WM_BUS { return Some(LRESULT(0)); }   // `step` empties the inbox
        // 0: the shutdown was cancelled
        if m == WM_ENDSESSION && w.0 != 0 { if let Some((_, p)) = &mut self.page { p.leaving(&mut self.app); } self.app.ask(|s| s.data.flush()); crate::sys::notify::restore(); return Some(LRESULT(0)); }
        if m == WM_CLIPBOARDUPDATE { self.app.ask(|s| s.data.clip.changed()); return Some(LRESULT(0)); }
        None
    }
    fn step(&mut self, dt: f64) -> bool {
        let now = Instant::now();
        let all = self.inbox.as_ref().map(|i| i.drain()).unwrap_or_default();
        for e in all { self.event(e); }
        if window::lost_keyboard() && self.keyboard {
            if let Some((_, p)) = &mut self.page { p.leaving(&mut self.app); }
            self.mem.focus = None; self.keyboard = false; self.pinned = false; window::keyboard(self.hwnd, false);
            if self.mode == Mode::Open(View::Command) { self.go(Mode::Folded); }
            if !self.over { self.fold_at = Some(now + FOLD_AFTER); }
        }
        if self.aside.yielding() && !self.game { window::look_again(); }
        self.step_time(now);
        self.wants();
        self.aim();
        let need = self.pinned || self.mem.focus.is_some() || self.mode == Mode::Open(View::Command);
        if need != self.keyboard { self.keyboard = need; window::keyboard(self.hwnd, need); if !need && !self.over { self.fold_at = Some(now + FOLD_AFTER); } }
        if self.next_frame.is_some_and(|t| now >= t) { self.next_frame = None; self.dirty = true; }
        if self.mem.wake().is_some_and(|t| now >= t) { self.dirty = true; }
        if self.slide.as_ref().is_some_and(|s| s.old.is_none() && s.at() >= 1.0) { self.slide = None; self.dirty = true; }
        if self.named.is_some_and(|t| t.elapsed().as_secs_f32() >= NAMED_FOR + NAME_GOES) { self.named = None; self.dirty = true; }
        let mut moving = self.slide.is_some();
        for s in [&mut self.w, &mut self.h, &mut self.squash, &mut self.fade, &mut self.body] { if !s.settled() { s.step(dt); moving = true; } }
        moving | std::mem::take(&mut self.dirty)
    }
    fn extent(&self) -> Rect {
        let r = self.shape();
        // pressed or dropped on, it swells for a moment; the outline and its soft edge reach a little further
        let more = r.w.max(r.h) * (self.squash.value as f32 - 1.0).max(0.0) + 3.0;
        // Tuck hangs out below, or leans over the side
        let hangs = if self.mode == Mode::Folded && self.slot.outside() { r.w.min(r.h) * 1.8 } else { 0.0 };
        r.inset(-more - hangs)
    }
    fn far(&self) -> bool { self.mode == Mode::Folded && !self.over && self.drag.is_none() && !self.near(EYES) }
    fn draw(&mut self, g: &Gfx) {
        self.mem.spots.clear();
        self.frames += 1;
        let r = self.shape();
        let a = self.fade.value.clamp(0.0, 1.0) as f32;
        if a > 0.005 {
            let whole = Rect::new(0.0, 0.0, W, H);
            self.keep_old(g, r);
            if a < 0.995 { g.clip(whole, 0.0, a); }
            let s = self.squash.value as f32;
            let anchor = match self.side() { Side::Top => (r.cx(), r.y), Side::Bottom => (r.cx(), r.bottom()), Side::Left => (r.x, r.cy()), Side::Right => (r.right(), r.cy()) };
            g.transform(s, anchor.0, anchor.1, 0.0, 0.0);
            let rad = self.radius();
            g.rect(r, rad, BLACK);
            g.outline(r.inset(0.5), rad, 1.0, if self.dropping { ACCENT } else { Color::hex(0xFFFFFF).a(0.14) });
            let body = self.body.value.clamp(0.0, 1.0) as f32;
            let peeks = self.mode == Mode::Folded && self.slot.outside();
            // only Tuck's lamp and an island on the move reach into the round corners
            let round = if self.mode == Mode::Folded { self.mood() == Mood::Read } else { !self.w.settled() || !self.h.settled() };
            if !peeks { g.clip(r, if round { rad } else { 0.0 }, if self.mode == Mode::Folded { 1.0 } else { body }); }
            match self.mode { Mode::Folded => self.draw_folded(g, r), Mode::Pop => self.draw_pop(g, r), Mode::Open(_) => self.draw_open(g, r) }
            if !peeks { g.unclip(); }
            g.transform(1.0, 0.0, 0.0, 0.0, 0.0);
            if a < 0.995 { g.unclip(); }
        }
        if self.mem.end() { self.dirty = true; }
        self.next_frame = self.frame_due().map(|d| Instant::now() + Duration::from_secs_f64(d));
    }
    fn wake(&self) -> Option<Instant> {
        let now = Instant::now();
        let mood = now + Duration::from_secs_f64(self.moods.next_look(self.signals(), self.app.secs()));
        use chrono::Timelike;
        let minute = now + Duration::from_secs(60 - self.app.now().second().min(59) as u64);
        // a mouse resting on the faded island brings it back
        let duck = self.duck.wake().map(|t| now + Duration::from_secs_f64((t - self.app.secs()).max(0.0) + 0.01));
        let rest = (self.aside.yielding() && !self.game).then(|| now + ms(80));
        let gone = self.heard.filter(|_| self.lingers).map(|t| t + LINGERS);
        [self.busy_until.filter(|_| self.mode == Mode::Folded), gone, duck, rest, self.open_at, self.fold_at, self.pop_until, self.ring_again, self.next_frame, self.mem.wake(), Some(mood), Some(minute)].into_iter().flatten().min()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{data::{settings::Settings, timer::Alarm, Update}, sys::notify::Notice};
    use std::sync::Arc;
    fn island() -> Island { let mut i = Island::new(App::new(Arc::new(Settings::default()), false), None, HWND::default()); tick(&mut i); i }
    fn tick(i: &mut Island) { for _ in 0..5 { i.step(1.0 / 60.0); } }
    fn ring(i: &mut Island, id: u64) { i.event(Event::Data(Update::Rang(Ring::Alarm(Alarm { id, ..Default::default() })))); tick(i); }
    fn notice(i: &mut Island, id: u32) { i.event(Event::Notice(Notice { id, app_id: "a".into(), app: "A".into(), title: "t".into(), body: "b".into(), icon: None, at: chrono::Local::now(), old: false })); tick(i); }
    fn asks(i: &mut Island, id: u64) { i.event(Event::Data(Update::Claude(claude::Event::Asks(claude::Request { id, tool: "Bash".into(), what: "x".into(), description: "".into(), input: "".into(), cut: false, project: "p".into(), folder: "".into() })))); tick(i); }
    fn ringing(i: &Island) -> Option<u64> { match (&i.mode, &i.pop) { (Mode::Pop, Some(Pop::Ring(Ring::Alarm(a)))) => Some(a.id), _ => None } }
    const CLAUDE: Mode = Mode::Open(View::Page(Name::Claude));

    #[test] fn a_private_app_says_only_that_something_came() {
        let mut i = island();
        let show = |i: &mut Island, how| { let mut s = (*i.app.settings).clone(); s.notices.set("a", how); i.app.settings = Arc::new(s); notice(i, 1); let t = match &i.pop { Some(Pop::Notice { title, body, .. }) => Some((title.clone(), body.clone())), _ => None }; if i.pop.is_some() { i.pop_done(); tick(i); } t };
        assert_eq!(show(&mut i, Shows::All), Some(("t".into(), "b".into())));
        assert_eq!(show(&mut i, Shows::Private), Some(("A".into(), "New notification".into())));
        assert_eq!(show(&mut i, Shows::Nothing), None);
    }
    #[test] fn a_long_message_makes_room_for_more() {
        let g = Gfx::offscreen(W, H, 1.0).unwrap();
        let mut i = island();
        for (n, body, high) in [(1, "short".to_string(), 72.0), (2, "a longer message ".repeat(30), 98.0), (3, "short again".into(), 72.0)] {
            i.event(Event::Notice(Notice { id: n, app_id: "a".into(), app: "A".into(), title: "t".into(), body, icon: None, at: chrono::Local::now(), old: false }));
            for _ in 0..5 { i.step(1.0 / 60.0); g.begin(); i.draw(&g); g.present().unwrap(); }
            assert_eq!(i.goal().1, high); i.pop_done(); tick(&mut i);
        }
    }
    #[test] fn a_drop_is_announced_before_it_happens() {
        let mut i = island();
        let says = |i: &Island| match &i.pop { Some(Pop::Say(_, _, b)) => Some(b.clone()), _ => None };
        for (what, does) in [(window::Dropped::Files(vec!["C:/a/b.lnk".into()]), "Let go to add it to your apps"), (window::Dropped::Files(vec!["C:/a/b.png".into()]), "Let go to keep it on the shelf"), (window::Dropped::Text("x.com".into()), "Let go to open it in the browser")] {
            i.dropping(true, Some(what)); for _ in 0..20 { tick(&mut i); }
            assert_eq!(says(&i).as_deref(), Some(does));
            i.dropping(false, None); tick(&mut i); assert!(i.pop.is_none() && i.mode == Mode::Folded);
        }
        i.dropping(true, Some(window::Dropped::Files(vec!["C:/a/b.png".into()]))); tick(&mut i);
        i.dropped(window::Dropped::Files(vec!["C:/a/b.png".into()])); tick(&mut i);
        assert!(says(&i).is_some_and(|s| s == "b.png") && i.pop_until.is_some());
        ring(&mut i, 1); i.dropping(true, Some(window::Dropped::Text("x".into()))); tick(&mut i); assert_eq!(Some(1), ringing(&i));
    }
    #[test] fn what_a_command_opens_waits_for_the_mouse() {
        let mut i = island();
        i.command(window::Command::Settings); for _ in 0..40 { tick(&mut i); }
        i.passing(5000.0, 900.0, false); assert!(i.fold_at.is_none() && i.mode == Mode::Open(View::Settings));
        i.input(Input::Move, W / 2.0, 60.0); i.input(Input::Leave, 0.0, 0.0); assert!(i.fold_at.is_some());
        let mut i = island();
        i.command(window::Command::Settings); tick(&mut i); i.outside(); assert_eq!(Mode::Folded, i.mode);
    }
    #[test] fn two_alarms_are_both_answered() {
        let mut i = island();
        ring(&mut i, 1); ring(&mut i, 2); notice(&mut i, 9);
        assert_eq!(Some(1), ringing(&i)); i.pop_done(); tick(&mut i);
        assert_eq!(Some(2), ringing(&i)); i.pop_done(); tick(&mut i);
        assert!(matches!(i.pop, Some(Pop::Notice { .. }))); i.pop_done(); tick(&mut i);
        assert_eq!(Mode::Folded, i.mode);
    }
    #[test] fn nothing_hides_a_ringing_alarm() {
        let mut i = island();
        ring(&mut i, 1);
        i.command(window::Command::Toggle); tick(&mut i); assert_eq!(Some(1), ringing(&i));
        i.full_screen(true); tick(&mut i); assert!(ringing(&i) == Some(1) && !i.hidden);
        i.pop_done(); tick(&mut i); assert!(i.hidden && i.mode == Mode::Folded);
        i.full_screen(false); tick(&mut i); assert!(!i.hidden);
    }
    #[test] fn an_alarm_rings_over_a_film() { let mut i = island(); i.full_screen(true); tick(&mut i); ring(&mut i, 1); assert!(ringing(&i) == Some(1) && !i.hidden); }
    #[test] fn the_page_comes_back_after_a_ring() {
        let mut i = island();
        i.open(Some(Name::Notes)); tick(&mut i);
        ring(&mut i, 1); assert_eq!(Some(1), ringing(&i));
        i.pop_done(); assert_eq!(Mode::Open(View::Page(Name::Notes)), i.mode); assert!(i.page.is_some());
    }
    #[test] fn claude_waits_for_the_alarm_and_leaves_when_answered() {
        let mut i = island();
        ring(&mut i, 1); asks(&mut i, 7); assert_eq!(Some(1), ringing(&i));
        i.pop_done(); tick(&mut i); assert_eq!(CLAUDE, i.mode);
        i.event(Event::Data(Update::Claude(claude::Event::Gone(7)))); tick(&mut i);
        std::thread::sleep(FOLD_AFTER + ms(30)); tick(&mut i); assert_eq!(Mode::Folded, i.mode);
    }
    #[test] fn claude_does_not_interrupt_typing_or_a_film() {
        let mut i = island();
        i.open(Some(Name::Notes)); i.mem.focus = Some(1); asks(&mut i, 7); assert_eq!(Mode::Open(View::Page(Name::Notes)), i.mode);
        i.mem.focus = None; tick(&mut i); assert_eq!(CLAUDE, i.mode);
        let mut i = island();
        i.full_screen(true); asks(&mut i, 7); assert!(i.mode == Mode::Folded && i.app.claude.is_empty());
    }
    #[test] fn notices_wait_for_the_film_to_end() { let mut i = island(); i.full_screen(true); notice(&mut i, 1); assert!(i.pop.is_none()); i.full_screen(false); tick(&mut i); assert!(i.pop.is_some()); }
    #[test] fn a_mouse_at_work_elsewhere_costs_no_pictures() {
        let mut i = island();
        let g = Gfx::offscreen(W, H, 1.0).unwrap();
        let mut run = |i: &mut Island, secs: f32| { let (t, mut n) = (Instant::now(), 0); while t.elapsed().as_secs_f32() < secs { let x = 900.0 + (t.elapsed().as_secs_f32() * 9.0).sin() * 200.0; i.passing(x, 700.0, true); if i.step(1.0 / 60.0) { g.begin_in(i.extent()); i.draw(&g); g.present().unwrap(); n += 1; } std::thread::sleep(ms(6)); } n };
        run(&mut i, 7.5);
        let n = run(&mut i, 2.0);
        // a blink or two; following the mouse all the time would be sixty
        assert!(n <= 32, "{n} pictures in two seconds");
    }
    #[test] fn a_pointer_on_its_way_past_does_not_open_it() {
        // 500 pixels a second: aiming at a browser's tab, not at the pill
        let mut i = island();
        let (from, t) = (W / 2.0 - 60.0, Instant::now());
        loop {
            let x = from + t.elapsed().as_secs_f32() * 500.0;
            if x > W / 2.0 + 60.0 { break; }
            i.passing(x, 30.0, true); i.input(Input::Move, x, 30.0); i.step(1.0 / 60.0);
            std::thread::sleep(ms(8));
        }
        assert_eq!(Mode::Folded, i.mode);
        // and there it stops
        let t = Instant::now(); while matches!(i.mode, Mode::Folded) && t.elapsed() < ms(400) { i.step(1.0 / 60.0); std::thread::sleep(ms(8)); }
        assert!(matches!(i.mode, Mode::Open(_)) && t.elapsed() < ms(250), "{:?}", t.elapsed());
    }
    #[test] fn a_click_aimed_at_the_pill_does_not_hit_the_page() {
        let mut i = island();
        i.input(Input::Move, W / 2.0, 10.0); std::thread::sleep(OPEN_AFTER + ms(20)); tick(&mut i);
        assert!(matches!(i.mode, Mode::Open(_)));
        i.input(Input::Down, W / 2.0, 10.0); assert!(!i.mem.down);
    }
    #[test] fn a_drag_ends_when_the_mouse_is_taken_away() { let mut i = island(); i.input(Input::Down, W / 2.0, 10.0); assert!(i.drag.is_some()); i.input(Input::Leave, 0.0, 0.0); assert!(i.drag.is_none()); }
    fn heard(i: &mut Island, volume: f32) { let a = crate::sys::audio::State { volume, outputs: vec![crate::sys::audio::Output { id: "a".into(), name: "A".into(), current: true }], ..Default::default() }; i.event(Event::Audio(a)); tick(i); }
    #[test] fn a_new_volume_shows_and_the_first_reading_does_not() {
        let mut i = island();
        heard(&mut i, 0.5); assert_eq!(Mode::Folded, i.mode);
        heard(&mut i, 0.6); assert!(matches!(i.pop, Some(Pop::Level(_, v)) if v == 0.6));
        heard(&mut i, 0.7); assert!(matches!(i.pop, Some(Pop::Level(_, v)) if v == 0.7));
        ring(&mut i, 1); assert_eq!(Some(1), ringing(&i));
        heard(&mut i, 0.9); assert_eq!(Some(1), ringing(&i));   // an alarm is not pushed aside
    }
    #[test] fn a_bluetooth_device_shows_when_it_comes_and_the_first_list_does_not() {
        use crate::sys::control::{Device, State};
        let mut i = island();
        let list = |on: bool, connected: bool| Event::Control(State { bluetooth: Some(on), devices: vec![Device { id: "h".into(), name: "WH-1000XM5".into(), connected, battery: Some(80), ..Default::default() }], ..Default::default() });
        i.event(list(true, true)); tick(&mut i); assert!(i.pop.is_none());
        i.event(list(true, false)); tick(&mut i); assert!(matches!(&i.pop, Some(Pop::Status(_, _, n, v)) if n == "WH-1000XM5" && v == "Disconnected"));
        i.pop_done(); i.event(list(true, true)); tick(&mut i); assert!(matches!(&i.pop, Some(Pop::Status(_, _, _, v)) if v == "80%"));
        i.pop_done(); i.event(list(false, false)); tick(&mut i); assert!(i.pop.is_none(), "Bluetooth was turned off");
    }
    #[test] fn it_opens_on_the_clock_and_rests_there() {
        let mut i = island();
        i.open(Some(Name::Notes)); i.go(Mode::Folded); i.open(None);
        assert_eq!(Mode::Open(View::Page(Name::Home)), i.mode);
        i.over = true;
        let g = Gfx::offscreen(W, H, 1.0).unwrap();
        let mut run = |i: &mut Island, n: usize| (0..n).filter(|_| { let d = i.step(1.0 / 60.0); if d { g.begin(); i.draw(&g); g.present().unwrap(); } d }).count();
        run(&mut i, 240);
        // the minute may turn while we look
        assert!(run(&mut i, 240) <= 1);
    }
    #[test] fn a_turned_page_slides_says_its_name_and_comes_to_rest() {
        let mut i = island();
        let g = Gfx::offscreen(W, H, 1.0).unwrap();
        let mut run = |i: &mut Island, s: f32| { let (t, mut n) = (Instant::now(), 0); while t.elapsed().as_secs_f32() < s { if i.step(1.0 / 60.0) { g.begin(); i.draw(&g); g.present().unwrap(); n += 1; } std::thread::sleep(ms(4)); } n };
        i.open(Some(Name::Notes)); i.over = true; run(&mut i, 1.0);
        i.input(Input::Key(0x28), 0.0, 0.0);
        assert_eq!(Mode::Open(View::Page(Name::Clipboard)), i.mode);
        assert!(i.named.is_some() && i.slide.is_some() == lively());
        run(&mut i, 1.3);
        assert!(i.named.is_none() && i.slide.is_none());
        assert!(run(&mut i, 0.5) <= 1, "still drawing");
    }
    #[test] fn a_pinned_page_stays_until_a_click_elsewhere() {
        let mut i = island();
        i.open(Some(Name::Todo)); i.pinned = true; tick(&mut i);
        i.input(Input::Leave, 0.0, 0.0); std::thread::sleep(FOLD_AFTER + ms(30)); tick(&mut i); assert!(matches!(i.mode, Mode::Open(_)));
        i.outside(); assert_eq!(Mode::Folded, i.mode); assert!(!i.pinned);
    }
    #[test] fn a_smaller_page_does_not_slip_away() {
        let mut i = island();
        i.go(Mode::Open(View::Settings)); i.input(Input::Move, W / 2.0, 100.0);
        for _ in 0..240 { i.step(1.0 / 60.0); }
        let low = i.shape().bottom() - 10.0;
        i.input(Input::Move, W / 2.0, low); i.passing(W / 2.0, low, true);
        i.go(Mode::Open(View::Page(Name::Todo)));
        for _ in 0..240 { i.step(1.0 / 60.0); }
        assert!(i.shape().bottom() < low, "the new page is smaller");
        i.input(Input::Leave, W / 2.0, low); std::thread::sleep(FOLD_AFTER + ms(30)); tick(&mut i);
        assert!(matches!(i.mode, Mode::Open(_)), "the mouse did not move: it stays");
        i.passing(W / 2.0, 590.0, true); std::thread::sleep(FOLD_AFTER + ms(30)); tick(&mut i);
        assert_eq!(Mode::Folded, i.mode);
    }
}
