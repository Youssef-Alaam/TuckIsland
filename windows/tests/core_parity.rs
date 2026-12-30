use tiny_skia::Pixmap;
use tuck_island::core::calendar::{month_grid, month_heading, shift_month, YearMonth};
use tuck_island::core::collections::{classify_drop, DropAction};
use tuck_island::core::format::{format_clock_duration, relative_time};
use tuck_island::core::island::{Face, IslandState, MediaInfo, NotificationItem, PassingItem};
use tuck_island::core::spectrum::Spectrum;
use tuck_island::core::tokens::{Page, UtilityWidget};
use tuck_island::core::tuck::{is_video_app, Chan, Tuck, TuckAnim, TuckCue};
use tuck_island::render::ui::{FrameContext, Renderer};

#[test]
fn island_state_machine_transitions() {
    let mut s = IslandState::default();
    assert_eq!(s.face(), Face::Idle);

    s.toggle();
    assert_eq!(s.face(), Face::Page { page: Page::Home, floor: 0 });

    s.set_floor(1);
    assert_eq!(s.face(), Face::Page { page: Page::Home, floor: 1 });

    s.step_page(1);
    assert_eq!(s.face(), Face::Page { page: Page::Media, floor: 0 });

    s.close();
    assert_eq!(s.face(), Face::Idle);

    s.admit(
        PassingItem::Notice {
            id: "n1".into(),
            app: "Mail".into(),
            icon: "bell".into(),
            title: "Hello".into(),
            body: "World".into(),
        },
        1000,
    );
    assert!(matches!(s.face(), Face::Notice { .. }));

    s.settle(6000);
    assert_eq!(s.face(), Face::Idle);
}

#[test]
fn tuck_all_eight_animations_stay_finite_and_sneak_peeks() {
    let mut tuck = Tuck::new();
    for anim in TuckAnim::ALL {
        tuck.reset();
        tuck.follow(Some(TuckCue::Fixed(anim)), false, true);
        tuck.advance_total(if anim == TuckAnim::Read { 5.8 } else { 2.0 });
        assert!(tuck.v(Chan::X).is_finite());
        assert!(tuck.v(Chan::Y).is_finite());
        assert!(tuck.hat[2].x.is_finite());
        assert!(tuck.hat[2].y.is_finite());
    }
    tuck.reset();
    tuck.follow(Some(TuckCue::Fixed(TuckAnim::Sneak)), false, true);
    tuck.advance_total(1.9);
    assert!(tuck.is_peeking());
    assert!(is_video_app("vlc.exe", "Movie.mkv", 0));
    assert!(!is_video_app("Spotify.exe", "Song.mp3", 180_000_000));
}

#[test]
fn collections_calendar_and_spectrum_work() {
    assert_eq!(format_clock_duration(1_500_000), "25:00");
    assert_eq!(relative_time(1000, 61_000), "1m ago");

    let ym = YearMonth { year: 2026, month: 12 };
    assert_eq!(month_heading(ym), "December 2026");
    assert_eq!(shift_month(ym, 1), YearMonth { year: 2027, month: 1 });
    assert_eq!(month_grid(ym, false, (2026, 12, 30)).len(), 42);

    assert!(matches!(
        classify_drop(&["C:\\Windows\\notepad.exe".into()], ""),
        Some(DropAction::PinApp { .. })
    ));
    assert!(matches!(
        classify_drop(&[], "https://github.com/amir-azzam/TuckIsland"),
        Some(DropAction::OpenLink { .. })
    ));
    assert!(matches!(
        classify_drop(&[], "rust tiny-skia"),
        Some(DropAction::SearchWeb { .. })
    ));
    assert!(classify_drop(&[], "javascript:alert(1)").is_none());

    let mut spec = Spectrum::new(48_000.0);
    let sine: Vec<f32> = (0..1024).map(|i| (i as f32 * 0.05).sin() * 0.5).collect();
    let levels = spec.push_mono(&sine);
    assert!(levels.iter().all(|v| v.is_finite() && *v >= 0.25 && *v <= 1.0));
}

#[test]
fn renderer_produces_pixels_and_hit_zones() {
    let mut renderer = Renderer::new();
    let mut state = IslandState::default();
    let mut tuck = Tuck::new();
    tuck.advance_total(0.5);
    state.set_media(
        Some(MediaInfo {
            id: "s".into(),
            identity: "Spotify.exe".into(),
            title: "Track".into(),
            artist: "Artist".into(),
            playing: true,
            can_next: true,
            can_prev: true,
            can_seek: true,
            position_us: 10_000_000,
            length_us: 100_000_000,
            sampled_at_ms: 0,
        }),
        0,
    );
    state.utility = UtilityWidget::Timer;
    state.open_page(Page::Home, 1, true);
    let (w, h) = Renderer::surface_logical_size(&state);
    let mut pm = Pixmap::new(w as u32, h as u32).unwrap();
    let ctx = FrameContext {
        now_ms: 1000,
        dt: tuck_island::core::calendar::unix_ms_to_utc_parts(1000),
        shown_month: YearMonth { year: 2026, month: 12 },
        wave_levels: [0.5, 0.8, 0.6],
        scale: 1.0,
        pad_x: 4.0,
        pad_y: 4.0,
    };
    let hits = renderer.render_into(&mut pm, &state, &tuck, &ctx);
    assert!(hits.len() >= 15);
    assert!(pm.data().iter().any(|&b| b > 0));
}

#[test]
fn earlier_notifications_are_listed_without_popping() {
    let item = |id: &str| NotificationItem {
        id: id.into(),
        app: "Mail".into(),
        title: "Hello".into(),
        body: "World".into(),
        icon: "bell".into(),
        at_ms: 0,
    };
    let mut s = IslandState::default();
    s.list_notification(item("1"));
    assert_eq!((s.notifications.len(), s.face()), (1, Face::Idle));
    s.push_notification(item("2"), 1000);
    assert_eq!(s.notifications.len(), 2);
    assert!(matches!(s.face(), Face::Notice { .. }));
}

#[cfg(windows)]
#[test]
fn arabic_and_missing_glyphs_are_drawn() {
    use tuck_island::render::text::{Align, FontAtlas, Weight};
    let fonts = FontAtlas::load_system();
    let ink = |text: &str, width: f32| {
        let mut pm = Pixmap::new(300, 40).unwrap();
        fonts.draw(&mut pm, text, 0.0, 4.0, width, 20.0, Weight::Regular, Align::Left, [255; 4]);
        let columns: Vec<usize> = pm.data().chunks_exact(4).enumerate().filter(|(_, p)| p[3] > 40).map(|(i, _)| i % 300).collect();
        (columns.len(), columns.into_iter().max().unwrap_or(0))
    };
    let joined = fonts.measure("\u{0645}\u{0631}\u{062D}\u{0628}\u{0627}", 20.0, Weight::Regular);
    let apart: f32 = "\u{0645}\u{0631}\u{062D}\u{0628}\u{0627}".chars().map(|c| fonts.measure(&c.to_string(), 20.0, Weight::Regular)).sum();
    assert!(joined < apart);
    assert!(ink("\u{0645}\u{0631}\u{062D}\u{0628}\u{0627}", 280.0).0 > 20);
    let (_, right) = ink(&"\u{0645}\u{0631}\u{062D}\u{0628}\u{0627} ".repeat(20), 100.0);
    assert!(right <= 100);
}

#[test]
fn skipping_works_when_the_track_length_is_unknown() {
    let track = |length_us: i64| MediaInfo {
        id: "player".into(),
        identity: "player".into(),
        title: "Live".into(),
        artist: String::new(),
        playing: false,
        can_next: true,
        can_prev: true,
        can_seek: length_us > 0,
        position_us: 60_000_000,
        length_us,
        sampled_at_ms: 0,
    };
    assert_eq!(track(0).skipped_position_us(0, 10), 70_000_000);
    assert_eq!(track(0).skipped_position_us(0, -10), 50_000_000);
    assert_eq!(track(0).skipped_position_us(0, -90), 0);
    assert_eq!(track(65_000_000).skipped_position_us(0, 10), 65_000_000);
}
