//! What the island knows, kept fresh by `take`, and the services it can ask. Pages read the states and call the
//! services through `ask`, which does nothing in the demo.
use crate::{bus::*, core::clock::PlaybackClock, data::{self, *}, sys::{audio, control, lyrics, media, notify}};
use std::{collections::HashMap, sync::Arc, time::Instant};

pub struct Services { pub media: media::Media, pub audio: audio::Audio, pub notify: notify::Notify, pub control: control::Control, pub data: Data, pub bus: Bus }

/// What a page asks of the island itself.
#[derive(Clone, Debug, PartialEq)]
pub enum Want { Fold, Page(settings::Page), Settings, Command, /** ask "Sure?" before this */ Session(control::Session), Quit }

pub struct App {
    pub svc: Option<Services>,
    pub settings: Arc<settings::Settings>, pub arabic: bool,
    pub media: media::State, pub play: PlaybackClock, pub lyrics: lyrics::Lyrics, pub audio: audio::State, pub wave: audio::Wave,
    pub control: control::State, /** newest first */ pub notices: Vec<notify::Notice>,
    pub timers: Arc<timer::State>, pub calendar: calendar::State, /** to Google */ pub sign_in: google::SignIn, pub weather: weather::State, pub places: (String, Vec<weather::Place>),
    pub downloads: data::downloads::State, pub clip: Vec<clip::Item>, pub notes: Vec<notes::Note>, pub todo: Vec<todo::Task>, pub shelf: Vec<shelf::Item>,
    pub icons: HashMap<String, Image>, pub claude: Vec<claude::Request>, pub update: update::State,
    /** new items typed but not entered yet, by page: they are there when the page comes back */ pub drafts: HashMap<&'static str, String>, /** something could not be written to disk */ pub unsaved: bool,
    pub wants: Vec<Want>, epoch: Instant, /** the demo's fixed time */ pub fixed: Option<(chrono::NaiveDateTime, u64)>,
}

impl App {
    pub fn new(settings: Arc<settings::Settings>, arabic: bool) -> Self {
        Self { svc: None, settings, arabic, media: Default::default(), play: Default::default(), lyrics: Default::default(), audio: Default::default(), wave: Default::default(),
            control: Default::default(), notices: vec![], timers: Default::default(), calendar: Default::default(), sign_in: Default::default(), weather: Default::default(), places: Default::default(),
            downloads: Default::default(), clip: vec![], notes: vec![], todo: vec![], shelf: vec![], icons: Default::default(), claude: vec![], update: update::State::UpToDate,
            drafts: Default::default(), unsaved: false, wants: vec![], epoch: Instant::now(), fixed: None }
    }
    pub fn ask<R>(&self, f: impl FnOnce(&Services) -> R) -> Option<R> { self.svc.as_ref().map(f) }
    pub fn want(&mut self, w: Want) { self.wants.push(w); }
    /// Seconds on a steady clock.
    pub fn secs(&self) -> f64 { self.epoch.elapsed().as_secs_f64() }
    /// The time on the wall.
    pub fn now(&self) -> chrono::NaiveDateTime { self.fixed.map_or_else(|| chrono::Local::now().naive_local(), |f| f.0) }
    /// `timer::tick()`, for `Run::left_ms`.
    pub fn tick(&self) -> u64 { self.fixed.map_or_else(timer::tick, |f| f.1) }
    /// Where the song is, seconds.
    pub fn position(&self) -> f64 { let d = self.media.current.as_ref().map_or(0.0, |t| t.duration); let p = self.play.position(self.secs()).max(0.0); if d > 0.0 { p.min(d) } else { p } }
    pub fn seek(&mut self, to: f64) { let n = self.secs(); self.play.seeked(to, n); self.ask(|s| s.media.seek(to)); }
    /// An app's icon by its id (or a file's by its path); asks for it the first time.
    pub fn icon(&self, id: &str) -> Option<Image> { self.icons.get(id).cloned().or_else(|| self.ask(|s| s.data.apps.icon(id, 64)).flatten()) }
    pub fn playing(&self) -> bool { self.media.current.as_ref().is_some_and(|t| t.playing) }

    /// Remembers what an event says. The island shows what pops up.
    pub fn take(&mut self, e: &Event) {
        match e {
            Event::Media(m) => {
                let song = |s: &media::State| s.current.as_ref().map(|t| (t.title.clone(), t.artist.clone()));
                let new = song(m) != song(&self.media);
                self.media = m.clone();
                if let Some(t) = &m.current {
                    let n = self.secs();
                    let late = t.at.filter(|_| t.playing).map_or(0.0, |a| a.elapsed().as_secs_f64());
                    self.play.report(&format!("{}\n{}\n{}", t.player_id, t.title, t.artist), t.position + late, t.playing, n);
                    if new { self.lyrics = Default::default(); if self.settings.lyrics && !t.video { let t = t.clone(); self.ask(|s| lyrics::find(&s.bus, &t.title, &t.artist, &t.album, t.duration)); } }
                }
            }
            Event::Lyrics(l) => if self.media.current.as_ref().is_some_and(|t| t.title == l.title && t.artist == l.artist) { self.lyrics = l.clone() },
            Event::Audio(a) => self.audio = a.clone(),
            Event::Control(c) => self.control = c.clone(),
            Event::Notice(n) => { self.notices.retain(|o| o.id != n.id); let at = self.notices.iter().position(|o| o.at <= n.at).unwrap_or(self.notices.len()); self.notices.insert(at, n.clone()); self.notices.truncate(100); }
            Event::NoticeGone(id) => self.notices.retain(|o| o.id != *id),
            Event::Data(u) => match u {
                Update::Settings(s) => { self.arabic = s.arabic(); self.settings = s.clone(); }
                Update::Timer(t) => self.timers = t.clone(),
                Update::SignIn(google::SignIn::Done(email)) => {
                    self.sign_in = Default::default();
                    let url = format!("{}{email}", google::MARK);
                    self.ask(|s| {
                        s.data.change(|c| match c.calendars.iter_mut().find(|l| l.url == url) {
                            Some(l) => l.on = true,
                            None => c.calendars.push(settings::CalendarLink { name: email.clone(), url: url.clone(), on: true }),
                        });
                        // signed in again: the list is the same, the key is new
                        s.data.calendar.refresh();
                    });
                }
                Update::SignIn(s) => self.sign_in = s.clone(),
                Update::Calendar(c) => self.calendar = c.clone(), Update::Weather(w) => self.weather = w.clone(), Update::Places(q, p) => self.places = (q.clone(), p.clone()),
                Update::Downloads(d) => self.downloads = d.clone(), Update::Clip(c) => self.clip = c.clone(), Update::Notes(n) => self.notes = n.clone(), Update::Todo(t) => self.todo = t.clone(), Update::Shelf(s) => self.shelf = s.clone(),
                Update::Icon(id, i) => { self.icons.insert(id.clone(), i.clone()); }
                Update::Claude(claude::Event::Asks(r)) => self.claude.push(r.clone()),
                Update::Claude(claude::Event::Gone(id)) => self.claude.retain(|r| r.id != *id),
                Update::Update(s) => self.update = s.clone(),
                Update::Unsaved(u) => self.unsaved = *u,
                Update::Rang(_) | Update::Downloaded(_) | Update::Apps | Update::Claude(_) => {}
            },
        }
    }
}
