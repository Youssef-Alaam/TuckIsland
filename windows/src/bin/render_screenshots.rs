use std::fs;
use std::path::PathBuf;

use tiny_skia::{Color, Pixmap};
use tuck_island::core::calendar::{DateTimeParts, YearMonth};
use tuck_island::core::collections::{ClipEntry, DropAction, PinnedApp, TodoItem};
use tuck_island::core::island::{Countdown, IslandState, MediaInfo, NotificationItem, PassingItem};
use tuck_island::core::tokens::{Page, UtilityWidget};
use tuck_island::core::tuck::{Tuck, TuckAnim, TuckCue};
use tuck_island::render::ui::{FrameContext, Renderer};

fn save_shot(out_dir: &PathBuf, name: &str, renderer: &mut Renderer, state: &IslandState, tuck: &Tuck) {
    let scale = 2.0f32;
    let canvas_w = 420.0f32;
    let canvas_h = 344.0f32;
    let mut pm = Pixmap::new((canvas_w * scale) as u32, (canvas_h * scale) as u32).unwrap();
    pm.fill(Color::from_rgba8(27, 34, 48, 255));
    let face = state.face();
    let m = face.metrics(state.system.brightness_available);
    let pad_x = (canvas_w - m.width) * 0.5;
    let pad_y = if face.is_expanded() { 14.0 } else { 24.0 };
    let now_ms = 1_798_641_300_000i64;
    let ctx = FrameContext {
        now_ms,
        dt: DateTimeParts { year: 2026, month: 12, day: 30, weekday: 3, hour: 14, minute: 35 },
        shown_month: YearMonth { year: 2026, month: 12 },
        wave_levels: [0.65, 0.94, 0.54],
        scale,
        pad_x,
        pad_y,
    };
    renderer.render_into(&mut pm, state, tuck, &ctx);
    let path = out_dir.join(format!("{name}.png"));
    pm.save_png(&path).unwrap();
    println!("SAVED {}", path.display());
}

fn main() {
    let out_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join("artifacts")
        .join("screenshots-windows");
    fs::create_dir_all(&out_dir).unwrap();

    let mut renderer = Renderer::new();
    let now_ms = 1_798_641_300_000i64;

    let base_state = || {
        let mut s = IslandState::default();
        s.system.battery_percent = Some(84);
        s.system.battery_charging = false;
        s.system.keyboard_layout = "EN".into();
        s.system.volume = 0.68;
        s.system.brightness = 0.78;
        s.system.brightness_available = true;
        s.pinned_apps = vec![
            PinnedApp { path: "C:\\Windows\\explorer.exe".into(), name: "Explorer".into() },
            PinnedApp { path: "C:\\Windows\\System32\\wt.exe".into(), name: "Terminal".into() },
            PinnedApp { path: "C:\\Program Files\\Chrome\\chrome.exe".into(), name: "Chrome".into() },
            PinnedApp { path: "C:\\Users\\Dev\\Code.exe".into(), name: "VS Code".into() },
        ];
        s.notifications = vec![
            NotificationItem {
                id: "1".into(),
                app: "Windows".into(),
                title: "Pure Rust Build Ready".into(),
                body: "0% GPU usage and ~5 MB RAM".into(),
                icon: "bell".into(),
                at_ms: now_ms - 120_000,
            },
            NotificationItem {
                id: "2".into(),
                app: "Calendar".into(),
                title: "Design review".into(),
                body: "Starts in 10 minutes".into(),
                icon: "bell".into(),
                at_ms: now_ms - 900_000,
            },
        ];
        s.todos = vec![
            TodoItem { id: "1".into(), text: "Ship Windows native Rust build".into(), done: true },
            TodoItem { id: "2".into(), text: "Verify 0% GPU in Task Manager".into(), done: false },
        ];
        s.clips = vec![
            ClipEntry { id: 1, text: "cargo build --release".into(), preview: "cargo build --release".into() },
        ];
        s
    };

    let mut s = base_state();
    let mut tuck = Tuck::new();
    tuck.follow(Some(TuckCue::Fixed(TuckAnim::Smile)), false, true);
    tuck.advance_total(0.7);
    save_shot(&out_dir, "01-idle-tuck-smile", &mut renderer, &s, &tuck);

    tuck.reset();
    tuck.follow(Some(TuckCue::Fixed(TuckAnim::Read)), false, true);
    tuck.advance_total(5.8);
    save_shot(&out_dir, "02-tuck-read", &mut renderer, &s, &tuck);

    tuck.reset();
    tuck.follow(Some(TuckCue::Fixed(TuckAnim::Sneak)), false, true);
    tuck.advance_total(1.9);
    save_shot(&out_dir, "03-tuck-sneak", &mut renderer, &s, &tuck);

    s.set_media(
        Some(MediaInfo {
            id: "Spotify.exe".into(),
            identity: "Spotify.exe".into(),
            title: "Midnight City".into(),
            artist: "M83".into(),
            playing: true,
            can_next: true,
            can_prev: true,
            can_seek: true,
            position_us: 94_000_000,
            length_us: 243_000_000,
            sampled_at_ms: now_ms,
        }),
        now_ms,
    );
    tuck.reset();
    tuck.follow(Some(TuckCue::Fixed(TuckAnim::Listen)), false, true);
    tuck.advance_total(1.8);
    save_shot(&out_dir, "04-compact-media-listen", &mut renderer, &s, &tuck);

    let mut notice = base_state();
    notice.admit(
        PassingItem::Notice {
            id: "n1".into(),
            app: "Messages".into(),
            icon: "bell".into(),
            title: "Tuck Island on Windows 11".into(),
            body: "Pure Rust native pill with zero GPU overhead".into(),
        },
        now_ms,
    );
    save_shot(&out_dir, "05-live-notice", &mut renderer, &notice, &tuck);

    let mut home0 = base_state();
    home0.open_page(Page::Home, 0, true);
    save_shot(&out_dir, "06-home-clock", &mut renderer, &home0, &tuck);

    let mut home1 = base_state();
    home1.open_page(Page::Home, 1, true);
    save_shot(&out_dir, "07-home-control-center", &mut renderer, &home1, &tuck);

    let mut media_card = s.clone();
    media_card.open_page(Page::Media, 0, true);
    save_shot(&out_dir, "08-media-card", &mut renderer, &media_card, &tuck);

    let mut cal = base_state();
    cal.open_page(Page::Calendar, 0, true);
    save_shot(&out_dir, "09-calendar-card", &mut renderer, &cal, &tuck);

    let mut notes = base_state();
    notes.open_page(Page::Notifications, 0, true);
    save_shot(&out_dir, "10-notifications-card", &mut renderer, &notes, &tuck);

    let mut timer = base_state();
    timer.utility = UtilityWidget::Timer;
    timer.countdown = Some(Countdown::Running { ends_at_ms: now_ms + 1_485_000 });
    timer.open_page(Page::Utility, 0, true);
    save_shot(&out_dir, "11-utility-timer", &mut renderer, &timer, &tuck);

    let mut drop_s = base_state();
    drop_s.drag = Some(DropAction::OpenLink { uri: "https://github.com/amir-azzam/TuckIsland".into(), host: "github.com".into() });
    save_shot(&out_dir, "12-drop-link", &mut renderer, &drop_s, &tuck);

    let idle = base_state();
    for (name, anim, seconds) in [
        ("13-tuck-popper", TuckAnim::Popper, 2.42),
        ("14-tuck-sparkler", TuckAnim::Sparkler, 2.5),
        ("15-tuck-firework", TuckAnim::Firework, 4.72),
    ] {
        tuck.reset();
        tuck.follow(Some(TuckCue::Fixed(anim)), false, true);
        tuck.advance_total(seconds);
        save_shot(&out_dir, name, &mut renderer, &idle, &tuck);
    }

    println!("windows-screenshots: captured 15 images");
}
