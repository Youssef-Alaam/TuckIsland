//! Settings.
use super::prelude::*;
use crate::data::{self, autostart::{self, Autostart}, calendar::Problem, claude::Connected, google::{self, SignIn}, settings::{CalendarLink, Dots, Language, Page as Name, PageChoice, Settings as Chosen, Shows, Side}, update};

/// What the registry and files say is read when the page comes up and after a change, never while drawing.
#[derive(Default)]
pub struct Settings {
    tall: f32,
    autostart: Option<Autostart>, refused: bool,
    claude: Option<Connected>, claude_error: Option<String>,
    /// (app id, name) of the apps that can be named.
    apps: Vec<(String, String)>,
    name: String, url: String, wrong: Option<&'static str>,
    removing: Option<String>,
    changed_file: bool,
}

const ROW: f32 = 32.0;

fn change(app: &App, f: impl FnOnce(&mut Chosen)) { app.ask(|s| s.data.change(f)); }

fn read_claude() -> Option<Connected> { Some(data::claude::connected(&data::claude::settings_path()?, &std::env::current_exe().ok()?)) }

/// Adds or takes out Tuck's hooks.
fn hooks(on: bool) -> Result<(), String> {
    let settings = data::claude::settings_path().ok_or("Claude Code's settings file was not found.")?;
    if on { data::claude::connect(&settings, &std::env::current_exe().map_err(|e| e.to_string())?) } else { data::claude::disconnect(&settings) }
}

fn page_name(p: Name) -> &'static str {
    match p {
        Name::Home => "Home", Name::Media => "Music", Name::Notices => "Notifications", Name::Control => "Control centre", Name::Calendar => "Calendar",
        Name::Weather => "Weather", Name::Timers => "Timers", Name::Todo => "To-do", Name::Notes => "Notes",
        Name::Clipboard => "Clipboard", Name::Shelf => "Shelf", Name::Apps => "Apps", Name::Claude => "Claude Code",
    }
}

/// One place up or down.
fn move_page(pages: &mut [PageChoice], page: Name, up: bool) {
    let Some(at) = pages.iter().position(|p| p.page == page) else { return };
    let to = if up { at.checked_sub(1) } else { Some(at + 1).filter(|&n| n < pages.len()) };
    if let Some(to) = to { pages.swap(at, to); }
}

/// The next step up or down, within 1..=most.
fn step(value: u32, up: bool, by: u32, most: u32) -> u32 {
    let n = if up { (value / by).saturating_add(1).saturating_mul(by) } else { value.saturating_sub(1) / by * by };
    n.clamp(1, most)
}

fn new_link(name: &str, address: &str, have: &[CalendarLink]) -> Result<CalendarLink, &'static str> {
    let a = address.trim();
    let url = match a.split_once("://") {
        Some((s, rest)) if (s.eq_ignore_ascii_case("https") || s.eq_ignore_ascii_case("webcal")) && !rest.is_empty() && !rest.contains(char::is_whitespace) => format!("https://{rest}"),
        _ => return Err("A calendar address starts with https:// or webcal://"),
    };
    if have.iter().any(|l| l.url == url) { return Err("That calendar is already added."); }
    // a calendar's errors are found by its name
    let name = name.trim();
    if name.is_empty() { return Err("Give the calendar a name."); }
    if have.iter().any(|l| l.name.to_lowercase() == name.to_lowercase()) { return Err("Another calendar has that name."); }
    Ok(CalendarLink { name: name.to_string(), url, on: true })
}

/// A quiet name over a section: space sets it apart, no line.
fn heading(ui: &mut Ui, x: f32, y: &mut f32, w: f32, english: &str) {
    *y += 16.0;
    section(ui, x, y, w, english);
}
fn section(ui: &mut Ui, x: f32, y: &mut f32, w: f32, english: &str) {
    ui.label(english, Rect::new(x, *y, w, 18.0), Text { weight: 500, color: SOFT, ..BODY });
    *y += 24.0;
}

/// Small print, as many lines as it needs. `words` are already in the user's language.
fn note(ui: &mut Ui, x: f32, y: &mut f32, w: f32, words: &str, color: Color) {
    let t = Text { color, ..SMALL };
    let long = ui.g.measure(words, t);
    let lines = if long <= w - 4.0 { 1.0 } else { (long / (w * 0.9)).ceil().min(8.0) };
    ui.text(words, Rect::new(x, *y, w, lines * 17.0 + 2.0), t.lines(lines as u32));
    *y += lines * 17.0 + 6.0;
}

fn switch(ui: &mut Ui, x: f32, y: &mut f32, w: f32, name: &str, english: &str, on: bool) -> bool {
    let r = Rect::new(x, *y, w, ROW);
    ui.label(english, Rect { w: w - 48.0, ..r }, BODY);
    *y += ROW;
    ui.toggle(id(name, 0), r, on)
}

impl Settings {
    fn read(&mut self, app: &App) {
        self.autostart = app.ask(|_| autostart::read(autostart::NAME));
        self.claude = app.ask(|_| read_claude()).flatten();
        let listed = app.ask(|s| s.data.apps.all());
        self.apps = app.notices.iter().map(|n| (n.app_id.clone(), n.app.clone()))
            .chain(listed.iter().flat_map(|l| l.iter()).map(|a| (a.id.clone(), a.name.clone()))).collect();
    }

    fn general(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        section(ui, x, y, w, "General");
        ui.label("Language", Rect::new(x, *y, w, 24.0), BODY);
        *y += 28.0;
        let follow = ui.t("Auto");
        let lang = [Language::Auto, Language::En, Language::Ar];
        if let Some(n) = ui.choice(id("language", 0), Rect::new(x, *y, w, 40.0), &[follow, "English", "العربية"], lang.iter().position(|&l| l == set.language).unwrap_or(0)) {
            change(app, |c| c.language = lang[n]);
        }
        *y += 48.0;
        let on = match self.autostart { Some(a) => a == Autostart::On, None => set.start_with_windows };
        if switch(ui, x, y, w, "autostart", "Start with Windows", on) {
            let want = !on;
            let done = app.ask(|_| std::env::current_exe().is_ok_and(|exe| autostart::set(autostart::NAME, &exe, want)));
            if let Some(ok) = done {
                self.refused = !ok;
                if ok { change(app, |c| c.start_with_windows = want); }
                self.read(app);
                ui.again();
            }
        }
        if self.autostart == Some(Autostart::Blocked) {
            let s = ui.t("Windows has Tuck switched off. Turn it on in Task Manager, under Startup apps.");
            note(ui, x, y, w, s, WARN);
        } else if self.refused {
            let s = ui.t("Windows did not allow the change.");
            note(ui, x, y, w, s, BAD);
        }
        *y += 4.0;
        ui.label("Island position", Rect::new(x, *y, w, 24.0), BODY);
        *y += 28.0;
        let sides = [Side::Top, Side::Bottom, Side::Left, Side::Right];
        let words = [ui.t("Top"), ui.t("Bottom"), ui.t("Left"), ui.t("Right")];
        if let Some(n) = ui.choice(id("side", 0), Rect::new(x, *y, w, 40.0), &words, sides.iter().position(|&s| s == set.position.side).unwrap_or(0)) {
            change(app, |c| c.position.side = sides[n]);
        }
        *y += 48.0;
        // dragged away from the middle: one press brings it back
        if (set.position.offset - 0.5).abs() > 0.001 {
            if ui.button(id("middle", 0), Rect::new(x, *y, w, 32.0), "Put it back in the middle", false) { change(app, |c| c.position.offset = 0.5); }
            *y += 40.0;
        }
        ui.label("Page dots", Rect::new(x, *y, w, 24.0), BODY);
        *y += 28.0;
        let places = [Dots::Right, Dots::Bottom];
        // beside the page is the left in Arabic
        let words = [ui.t(if app.arabic { "Left" } else { "Right" }), ui.t("Bottom")];
        if let Some(n) = ui.choice(id("dots", 0), Rect::new(x, *y, w, 40.0), &words, places.iter().position(|&d| d == set.dots).unwrap_or(0)) { change(app, |c| c.dots = places[n]); }
        *y += 40.0;
    }

    fn pages(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        heading(ui, x, y, w, "Pages");
        let shown = set.shown().count();
        for (n, c) in set.pages.iter().enumerate() {
            let r = Rect::new(x, *y, w, ROW);
            ui.label(page_name(c.page), Rect { w: w - 108.0, ..r }, Text { color: if c.shown { TEXT } else { SOFT }, ..BODY });
            for (up, glyph, at, can) in [(true, '\u{E70E}', 104.0, n > 0), (false, '\u{E70D}', 74.0, n + 1 < set.pages.len())] {
                let b = Rect::new(x + w - at, *y + 2.0, 28.0, 28.0);
                if !can { ui.icon(glyph, b, 12.0, FAINT); }
                else if ui.icon_button(id(if up { "up" } else { "down" }, c.page as usize), b, glyph, 12.0) {
                    let page = c.page;
                    change(app, |s| move_page(&mut s.pages, page, up));
                }
            }
            // the island needs at least one page
            if ui.toggle(id("page", c.page as usize), Rect::new(x + w - 38.0, *y, 38.0, ROW), c.shown) && !(c.shown && shown <= 1) {
                let (page, on) = (c.page, !c.shown);
                change(app, |s| if let Some(p) = s.pages.iter_mut().find(|p| p.page == page) { p.shown = on; });
            }
            *y += ROW;
        }
    }

    fn notifications(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        heading(ui, x, y, w, "Notifications");
        if switch(ui, x, y, w, "popups", "Hide Windows' own popups", set.hide_popups) {
            let on = !set.hide_popups;
            app.ask(|s| { s.data.change(|c| c.hide_popups = on); s.notify.hide_popups(on); });
        }
        if switch(ui, x, y, w, "quiet", "Do Not Disturb", set.notices.quiet) { change(app, |c| c.notices.quiet = !set.notices.quiet); }
        if switch(ui, x, y, w, "hide text", "Hide the message in every app", set.notices.hide_text) { change(app, |c| c.notices.hide_text = !set.notices.hide_text); }
        *y += 6.0;
        ui.label("What each app shows", Rect::new(x, *y, w, 20.0), Text { weight: 500, ..BODY });
        *y += 24.0;
        let words = ui.t("Full: who and what. Hidden: only that something came. Off: no pop-up.");
        note(ui, x, y, w, words, SOFT);
        let rules = &set.notices;
        let mut all: Vec<(&str, &str)> = rules.known.iter().map(|k| (k.id.as_str(), k.name.as_str())).collect();
        for a in rules.muted.iter().chain(&rules.private) {
            if !all.iter().any(|k| k.0 == a) { all.push((a, self.apps.iter().find(|k| &k.0 == a).map_or(a.as_str(), |k| k.1.as_str()))); }
        }
        all.sort_by_key(|k| k.1.to_lowercase());
        if all.is_empty() { let s = ui.t("Apps are listed here after their first notification."); note(ui, x, y, w, s, SOFT); }
        let words = [ui.t("Full"), ui.t("Hidden"), ui.t("Off")];
        const STEPS: [Shows; 3] = [Shows::All, Shows::Private, Shows::Nothing];
        for (app_id, name) in all {
            ui.text(name, Rect::new(x, *y, w - 198.0, 36.0), BODY);
            let own = if rules.muted.iter().any(|m| m == app_id) { 2 } else { rules.private.iter().any(|m| m == app_id) as usize };
            if let Some(n) = ui.choice(id("shows", id(app_id, 0) as usize), Rect::new(x + w - 190.0, *y + 2.0, 190.0, 32.0), &words, own) { change(app, |c| c.notices.set(app_id, STEPS[n])); }
            *y += 40.0;
        }
    }

    fn music(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let on = app.settings.lyrics;
        heading(ui, x, y, w, "Music");
        if switch(ui, x, y, w, "lyrics", "Lyrics", on) { change(app, |c| c.lyrics = !on); }
        let s = ui.t("Song title, artist, album and length are sent to lrclib.net.");
        note(ui, x, y, w, s, SOFT);
    }

    fn calendar(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        heading(ui, x, y, w, "Calendar");
        for link in &set.calendars {
            let n = id(&link.url, 0) as usize;
            let name = if link.name.is_empty() { ui.t("Calendar") } else { &link.name };
            ui.text(name, Rect::new(x, *y, w - 136.0, ROW), Text { color: if link.on { TEXT } else { SOFT }, ..BODY });
            if ui.toggle(id("calendar on", n), Rect::new(x + w - 126.0, *y, 38.0, ROW), link.on) {
                let (url, on) = (link.url.clone(), !link.on);
                change(app, |c| if let Some(l) = c.calendars.iter_mut().find(|l| l.url == url) { l.on = on; });
            }
            // the address cannot be seen again, so removing asks twice
            let sure = self.removing.as_ref() == Some(&link.url);
            if small(ui, id("calendar remove", n), Rect::new(x + w - 76.0, *y + 4.0, 76.0, 24.0), if sure { "Sure?" } else { "Remove" }, sure) {
                if sure { change(app, |c| c.calendars.retain(|l| l.url != link.url)); self.removing = None; } else { self.removing = Some(link.url.clone()); }
                ui.again();
            }
            *y += ROW;
            let problem = app.calendar.problems.iter().find(|p| p.0 == link.name).filter(|_| link.on).map(|p| p.1);
            if let Some(p) = problem {
                let s = ui.t(match p {
                    Problem::BadLink => "This is not a calendar address.",
                    Problem::Offline => "Could not be reached. Check the internet.",
                    Problem::Refused if link.url.starts_with(google::MARK) => "Google asks you to sign in again.",
                    Problem::Refused => "The address was refused. Get a new one and add it again.",
                    Problem::NotACalendar => "The address does not give a calendar.",
                });
                note(ui, x, y, w, s, BAD);
            }
        }
        *y += 6.0;
        let google = app.svc.is_none() || app.ask(|s| s.data.calendar.can_sign_in()) == Some(true);
        if google {
            let r = Rect::new(x, *y, w, 36.0);
            if app.sign_in == SignIn::Waiting {
                ui.label("Pick your account in the browser", Rect { w: w - 88.0, ..r }, BODY);
                if small(ui, id("google stop", 0), Rect::new(x + w - 76.0, *y + 6.0, 76.0, 24.0), "Cancel", false) { app.ask(|s| s.data.calendar.stop_sign_in()); }
            } else if ui.button(id("google", 0), r, "Sign in with Google", true) { app.ask(|s| s.data.calendar.sign_in()); }
            *y += 44.0;
            if let SignIn::Failed(why) = app.sign_in { let s = ui.t(why); note(ui, x, y, w, s, BAD); }
            let s = ui.t("Tuck can only read your calendar. Or add another one by its address:");
            note(ui, x, y, w, s, SOFT);
        }
        let mut enter = ui.field(id("calendar name", 0), Rect::new(x, *y, w, 32.0), &mut self.name, "Calendar name");
        *y += 38.0;
        enter |= ui.field(id("calendar address", 0), Rect::new(x, *y, w - 80.0, 32.0), &mut self.url, "Private address");
        if ui.button(id("calendar add", 0), Rect::new(x + w - 72.0, *y, 72.0, 32.0), "Add", false) || enter {
            match new_link(&self.name, &self.url, &set.calendars) {
                Ok(l) => { change(app, |c| c.calendars.push(l)); self.name.clear(); self.url.clear(); self.wrong = None; }
                Err(e) => self.wrong = Some(e),
            }
            ui.again();
        }
        *y += 40.0;
        if let Some(e) = self.wrong {
            let s = ui.t(e);
            note(ui, x, y, w, s, BAD);
        }
        for help in ["Google Calendar: Settings, pick the calendar, Secret address in iCal format.", "Outlook on the web: Settings, Calendar, Shared calendars, Publish, ICS link."] {
            if google && help.starts_with("Google") { continue; }
            let s = ui.t(help);
            note(ui, x, y, w, s, SOFT);
        }
    }

    fn weather_and_timers(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        heading(ui, x, y, w, "Weather");
        ui.label("City", Rect::new(x, *y, 100.0, ROW), BODY);
        let city = match &set.weather_city {
            Some(p) if p.region.is_empty() => p.name.clone(),
            Some(p) => format!("{}, {}", p.name, p.region),
            None => ui.t("None yet").to_string(),
        };
        ui.text(&city, Rect::new(x + 100.0, *y, w - 100.0, ROW), Text { color: SOFT, ..BODY.end() });
        *y += ROW;
        if switch(ui, x, y, w, "fahrenheit", "Fahrenheit", set.fahrenheit) { change(app, |c| c.fahrenheit = !set.fahrenheit); }
        let s = ui.t("The city is chosen on the Weather page.");
        note(ui, x, y, w, s, SOFT);

        heading(ui, x, y, w, "Timers");
        let l = set.pomodoro;
        for (n, (label, value, by, most)) in [("Focus", l.work, 5, 120), ("Short break", l.short_break, 1, 30), ("Long break", l.long_break, 5, 60)].into_iter().enumerate() {
            ui.label(label, Rect::new(x, *y, w - 144.0, ROW), BODY);
            for (up, glyph, at) in [(false, '\u{E738}', 136.0), (true, '\u{E710}', 28.0)] {
                if ui.icon_button(id(if up { "longer" } else { "shorter" }, n), Rect::new(x + w - at, *y + 2.0, 28.0, 28.0), glyph, 12.0) {
                    let v = step(value, up, by, most);
                    change(app, |c| *[&mut c.pomodoro.work, &mut c.pomodoro.short_break, &mut c.pomodoro.long_break][n] = v);
                }
            }
            let shown = format!("{value} {}", ui.t("minutes"));
            ui.text(&shown, Rect::new(x + w - 108.0, *y, 80.0, ROW), BODY.center());
            *y += ROW;
        }
    }

    fn clipboard_and_claude(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        let set = app.settings.clone();
        heading(ui, x, y, w, "Clipboard");
        if switch(ui, x, y, w, "clipboard", "Clipboard history", set.clipboard_history) { change(app, |c| c.clipboard_history = !set.clipboard_history); }
        let s = ui.t("Kept in memory only. It is gone when Tuck closes.");
        note(ui, x, y, w, s, SOFT);

        heading(ui, x, y, w, "Claude Code");
        if switch(ui, x, y, w, "claude", "Answer permission requests here", set.claude_code) { change(app, |c| c.claude_code = !set.claude_code); }
        let s = ui.t("Connect adds hooks to Claude Code's settings file and keeps a backup of it.");
        note(ui, x, y, w, s, SOFT);
        if let Some(c) = self.claude {
            let s = ui.t(match c { Connected::No => "Not connected.", Connected::Yes => "Connected.", Connected::Elsewhere => "Connected to another copy of Tuck. Connect again." });
            note(ui, x, y, w, s, if c == Connected::Yes { GOOD } else { TEXT });
            let mut press = None;
            let mut bx = x;
            if c != Connected::Yes {
                if ui.button(id("connect", 0), Rect::new(bx, *y, 110.0, 32.0), "Connect", true) { press = Some(true); }
                bx += 118.0;
            }
            if c != Connected::No && ui.button(id("disconnect", 0), Rect::new(bx, *y, 110.0, 32.0), "Disconnect", false) { press = Some(false); }
            *y += 40.0;
            if let Some(on) = press {
                if let Some(done) = app.ask(|_| hooks(on)) {
                    if done.is_ok() { change(app, |c| c.claude_code = on); }
                    self.claude_error = done.err();
                    self.read(app);
                    ui.again();
                }
            }
        }
        if let Some(e) = &self.claude_error {
            // the service's words are English: keep their order in Arabic
            note(ui, x, y, w, &format!("\u{202A}{e}\u{202C}"), BAD);
        }
    }

    fn about(&mut self, ui: &mut Ui, x: f32, y: &mut f32, w: f32, app: &mut App) {
        heading(ui, x, y, w, "About");
        ui.text("Tuck", Rect::new(x, *y, 100.0, 22.0), Text { weight: 500, ..BODY });
        let version = format!("{} {}", ui.t("Version"), env!("CARGO_PKG_VERSION"));
        ui.text(&version, Rect::new(x + 100.0, *y, w - 100.0, 22.0), Text { color: SOFT, ..BODY.end() });
        *y += 28.0;
        use update::{Problem as P, State as S};
        let (words, action) = match &app.update {
            S::Off => (ui.t("Updates are not set up in this version.").to_string(), None),
            S::Nothing => (ui.t("Updates not checked yet.").to_string(), Some("Check")),
            S::UpToDate => (ui.t("Tuck is up to date.").to_string(), Some("Check")),
            S::Available { version, .. } => (format!("{} {version}", ui.t("New version:")), Some("Download")),
            S::Downloading { version, done } => (format!("{} {version}  {}%", ui.t("Downloading"), (done.clamp(0.0, 1.0) * 100.0) as u32), None),
            S::Ready { version, .. } => (format!("{} {version}", ui.t("Ready to install:")), Some("Open installer")),
            S::Failed(p) => (ui.t(match p {
                P::Offline => "The update could not be reached.",
                P::NotUsable => "The new version cannot be checked, so it was not taken.",
                P::WrongChecksum => "The download did not match and was deleted.",
                P::Disk => "The update could not be saved to disk.",
            }).to_string(), Some("Try again")),
        };
        // what there is to say, then the button under it: the column is narrow
        note(ui, x, y, w, &words, if matches!(app.update, S::Failed(_)) { BAD } else { TEXT });
        if let Some(a) = action {
            let by = Rect::new(x, *y, 140.0, 32.0);
            if ui.button(id("update", 0), by, a, false) {
                match &app.update {
                    S::Available { .. } => { app.ask(|s| s.data.update.download()); }
                    S::Ready { path, sha256, .. } => {
                        // nothing runs without a last look at the file, and only on this click
                        let ok = app.ask(|s| { let ok = update::verify(path, sha256); if ok { s.data.apps.launch(&path.to_string_lossy()); } ok });
                        self.changed_file = ok == Some(false);
                    }
                    _ => { app.ask(|s| s.data.update.check()); }
                }
            }
        }
        if action.is_some() { *y += 40.0; }
        if matches!(app.update, S::Ready { .. }) {
            let s = ui.t(if self.changed_file { "The file has changed since the download, so it was not opened." } else { "Nothing installs by itself." });
            note(ui, x, y, w, s, if self.changed_file { BAD } else { SOFT });
        }
        let s = ui.t("Parts translated from Atoll (MIT).");
        note(ui, x, y, w, s, SOFT);
        *y += 4.0;
        if ui.button(id("quit", 0), Rect::new(x, *y, w, 32.0), "Quit Tuck", false) { app.want(Want::Quit); }
        *y += 32.0;
    }
}

impl Page for Settings {
    fn height(&self, _app: &App) -> f32 { MAX_HEIGHT }
    fn shown(&mut self, app: &mut App) {
        *self = Self { tall: self.tall, ..Default::default() };
        self.read(app);
    }
    fn draw(&mut self, ui: &mut Ui, r: Rect, app: &mut App) {
        let (x, w) = (r.x, r.w - 12.0);
        let tall = self.tall.max(r.h);
        ui.scroll(id("settings", 0), r, tall, |ui, top| {
            let mut y = top;
            let y = &mut y;
            self.general(ui, x, y, w, app);
            self.pages(ui, x, y, w, app);
            self.notifications(ui, x, y, w, app);
            self.music(ui, x, y, w, app);
            self.calendar(ui, x, y, w, app);
            self.weather_and_timers(ui, x, y, w, app);
            self.clipboard_and_claude(ui, x, y, w, app);
            self.about(ui, x, y, w, app);
            let now = *y - top;
            if (now - self.tall).abs() > 0.5 { self.tall = now; ui.again(); }
        });
    }
}

/// Tuck Island's small button: 24 high.
fn small(ui: &mut Ui, i: Id, r: Rect, english: &str, strong: bool) -> bool {
    let hit = ui.click(i, r);
    let hot = ui.hot(r);
    ui.rect(r, 8.0, match (strong, hot) { (true, true) => ACCENT_HOT, (true, false) => ACCENT, (false, true) => TILE_HOT, (false, false) => TILE });
    ui.label(english, Rect::new(r.x + 4.0, r.y, r.w - 8.0, r.h), Text { color: if strong { ON_ACCENT } else { TEXT }, weight: 500, ..BODY.center() });
    hit
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn pages_move_and_stop_at_the_ends() {
        let mut p = Chosen::default().pages;
        move_page(&mut p, Name::Calendar, true);
        assert_eq!(p[0].page, Name::Calendar);
        move_page(&mut p, Name::Calendar, false);
        assert_eq!((p[0].page, p[1].page), (Name::Apps, Name::Calendar));
        move_page(&mut p, Name::Claude, false);
        assert_eq!(p[p.len() - 1].page, Name::Claude);
        move_page(&mut [], Name::Media, false);
    }
    #[test] fn lengths_step_in_range() {
        assert_eq!((30, 20, 1, 5, 120), (step(25, true, 5, 120), step(25, false, 5, 120), step(5, false, 5, 120), step(1, true, 5, 120), step(120, true, 5, 120)));
        assert_eq!((1, 6, 30), (step(0, false, 1, 30), step(5, true, 1, 30), step(u32::MAX, true, 1, 30)));
    }
    #[test] fn calendar_addresses() {
        let l = new_link(" Work ", " webcal://a.example/x.ics ", &[]).unwrap();
        assert_eq!((&*l.name, &*l.url, l.on), ("Work", "https://a.example/x.ics", true));
        for bad in ["", "example.com", "http://a.example", "https://", "https://a b"] { assert!(new_link("x", bad, &[]).is_err(), "{bad}"); }
        assert!(new_link("  ", "https://b.example/y.ics", &[]).is_err());
        assert!(new_link("work", "https://b.example/y.ics", std::slice::from_ref(&l)).is_err());
        assert!(new_link("Home", "https://b.example/y.ics", std::slice::from_ref(&l)).is_ok());
        assert!(new_link("Other", "https://a.example/x.ics", &[l]).is_err());
    }
}
