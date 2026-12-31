#![windows_subsystem = "windows"]
//! `tuck`            the island
//! run by Claude Code as a hook: asks the island, prints its answer (see `data::claude::hook_main`)
//! `tuck --demo`     the island without any services
use std::{panic, path::PathBuf, sync::Arc};
use tuck::{bus, data::{self, Data}, install, sys::{audio::Audio, control::{self, Control}, media::Media, notify::{self, Notify}}, ui::{app::*, island::{Island, CHIMES}, window}};
use windows::{core::w, Win32::{Foundation::{ERROR_ALREADY_EXISTS, GetLastError, LPARAM, WPARAM}, System::Threading::{CreateMutexW, GetCurrentProcess, TerminateProcess}, UI::WindowsAndMessaging::{FindWindowW, PostMessageW, WM_HOTKEY}}};

fn main() {
    if notify::run_watchdog_if_asked() { return; }
    if let Some(code) = data::claude::hook_main() { std::process::exit(code); }
    let arg = std::env::args().nth(1).unwrap_or_default();
    if arg == "--uninstall" {
        let quiet = std::env::args().any(|a| a == "--quiet");
        let data = if quiet { Some(false) } else { install::ask("Remove Tuck?", "Your notes, to-do list and settings are kept unless you tick the box.", "Remove", Some(("Delete my notes, to-do list and settings too", false))) };
        if let Some(d) = data { let dir = data::default_dir(); match install::uninstall(d.then_some(&*dir)) { Ok(None) => {} Ok(Some(n)) if !quiet => { install::ask("Tuck was removed", &n, "OK", None); } Err(e) if !quiet => { install::ask("Tuck was not removed", &e, "OK", None); } Err(_) => std::process::exit(1), Ok(_) => {} } }
        return;
    }
    let demo = arg == "--demo";

    // one island: a second start opens the first one
    let _one = unsafe {
        let m = CreateMutexW(None, true, w!("Local\\TuckIsland"));
        if GetLastError() == ERROR_ALREADY_EXISTS { if let Ok(h) = FindWindowW(w!("TuckIsland"), None) { let _ = PostMessageW(Some(h), WM_HOTKEY, WPARAM(2), LPARAM(0)); } return; }
        m
    };
    let dir: PathBuf = std::env::var_os("TUCK_DATA").map(PathBuf::from).unwrap_or_else(data::default_dir);
    let _ = std::fs::create_dir_all(&dir);
    tuck::keep::log_to(dir.join("tuck.log"));
    let before = panic::take_hook();
    panic::set_hook(Box::new(move |i| {
        // Windows' popups must never stay hidden because of us
        // (a service that broke comes back by itself: `keep`)
        let thread = std::thread::current(); let name = thread.name().unwrap_or("a helper");
        if matches!(name, "main" | "popups") { notify::restore(); }
        tuck::note!("{} {name} broke at {}", env!("CARGO_PKG_VERSION"), i.location().map(|l| l.to_string()).unwrap_or_default());
        before(i);
    }));
    let _ = CHIMES.set(());

    control::prepare();
    notify::restore();
    let (tx, inbox) = bus::channel();
    let end = window::run(move |hwnd| {
        inbox.attach(hwnd);
        if demo { return Box::new(Island::new(App::new(Arc::default(), false), None, hwnd)); }
        let data = Data::start(tx.clone(), dir);
        let settings = data.settings.get();
        let notify = Notify::start(tx.clone());
        notify.hide_popups(settings.hide_popups);
        let mut app = App::new(settings.clone(), settings.arabic());
        app.svc = Some(Services { media: Media::start(tx.clone()), audio: Audio::start(tx.clone()), notify, control: Control::start(tx.clone()), data, bus: tx });
        Box::new(Island::new(app, Some(inbox), hwnd))
    });
    notify::restore();
    // Everything is saved and given back by now. A normal exit takes seconds more, while Windows' audio and network
    // libraries unload; an installer or a restart of Windows waits for that.
    unsafe { let _ = TerminateProcess(GetCurrentProcess(), end.is_err() as u32); }
}
