use tiny_skia::{Color, FillRule, Paint, Pixmap, Stroke, Transform};

use crate::core::calendar::{
    format_time_parts, month_grid, month_heading, weekday_headers, DateTimeParts, YearMonth,
};
use crate::core::collections::DropAction;
use crate::core::format::{
    clamp_text, format_clock_duration, format_percent, format_signed_remaining, relative_time,
};
use crate::core::island::{Face, IslandState, Tone};
use crate::core::tokens::{Page, UtilityWidget, SKIP_SECONDS, WAVE_HIGH, WAVE_LOW};
use crate::core::tuck::{Tuck, STAGE_DROP, STAGE_HEIGHT};
use crate::render::icons::IconCache;
use crate::render::text::{Align, FontAtlas, Weight};
use crate::render::tuck_art::{paint_tuck, rounded_rect_path};

const COL_BG: [u8; 4] = [0, 0, 0, 255];
const COL_BORDER: [u8; 4] = [255, 255, 255, 36];
const COL_ACCENT: [u8; 4] = [81, 162, 218, 255];
const COL_SURFACE: [u8; 4] = [20, 21, 23, 255];
const COL_TRACK: [u8; 4] = [38, 41, 46, 255];
const COL_TEXT: [u8; 4] = [245, 245, 247, 255];
const COL_SECONDARY: [u8; 4] = [152, 152, 157, 255];
const COL_DIM: [u8; 4] = [58, 61, 66, 255];
const COL_INK: [u8; 4] = [11, 12, 13, 255];
const COL_POS: [u8; 4] = [87, 184, 122, 255];
const COL_WARN: [u8; 4] = [217, 163, 91, 255];
const COL_CRIT: [u8; 4] = [224, 100, 92, 255];

#[derive(Debug, Clone, Copy)]
pub struct Rect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

impl Rect {
    pub fn contains(&self, px: f32, py: f32) -> bool {
        px >= self.x && px <= self.x + self.w && py >= self.y && py <= self.y + self.h
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum HitAction {
    TogglePill,
    DismissPassing,
    SelectPage(Page),
    SelectFloor(u8),
    PrevMonth,
    NextMonth,
    TodayMonth,
    LaunchApp(String),
    RemoveApp(String),
    SessionAction(&'static str),
    NextLayout,
    ToggleMute,
    SetVolume(f32),
    SetBrightness(f32),
    PressToggle(&'static str),
    MediaPrev,
    MediaSkip(i32),
    MediaToggle,
    MediaNext,
    MediaSeek(f32),
    DismissNotification(String),
    ClearNotifications,
    TimerStart(i64),
    TimerPauseResume,
    TimerAdd(i64),
    TimerStop,
    TodoToggle(String),
    TodoClearDone,
    ClipCopy(u64),
    ClipClear,
    SelectUtility(UtilityWidget),
    ToggleTuck,
    ToggleClock24h,
}

#[derive(Debug, Clone)]
pub struct HitZone {
    pub rect: Rect,
    pub action: HitAction,
}

pub struct FrameContext {
    pub now_ms: i64,
    pub dt: DateTimeParts,
    pub shown_month: YearMonth,
    pub wave_levels: [f32; 3],
    pub scale: f32,
    pub pad_x: f32,
    pub pad_y: f32,
}

pub struct Renderer {
    pub fonts: FontAtlas,
    pub icons: IconCache,
}

impl Default for Renderer {
    fn default() -> Self {
        Self::new()
    }
}

impl Renderer {
    pub fn new() -> Self {
        Self {
            fonts: FontAtlas::load_system(),
            icons: IconCache::new(),
        }
    }

    fn fill_rr(pm: &mut Pixmap, x: f32, y: f32, w: f32, h: f32, r: f32, col: [u8; 4], scale: f32) {
        if let Some(path) = rounded_rect_path(x, y, w, h, r, r) {
            let mut paint = Paint::default();
            paint.set_color(Color::from_rgba8(col[0], col[1], col[2], col[3]));
            paint.anti_alias = true;
            pm.fill_path(&path, &paint, FillRule::Winding, Transform::from_scale(scale, scale), None);
        }
    }

    fn stroke_rr(pm: &mut Pixmap, x: f32, y: f32, w: f32, h: f32, r: f32, col: [u8; 4], width: f32, scale: f32) {
        if let Some(path) = rounded_rect_path(x, y, w, h, r, r) {
            let mut paint = Paint::default();
            paint.set_color(Color::from_rgba8(col[0], col[1], col[2], col[3]));
            paint.anti_alias = true;
            let stroke = Stroke { width, ..Stroke::default() };
            pm.stroke_path(&path, &paint, &stroke, Transform::from_scale(scale, scale), None);
        }
    }

    fn tone_color(tone: Tone) -> [u8; 4] {
        match tone {
            Tone::Neutral => COL_TEXT,
            Tone::Positive => COL_POS,
            Tone::Warning => COL_WARN,
            Tone::Critical => COL_CRIT,
        }
    }

    fn volume_icon(value: f32, muted: bool) -> &'static str {
        if muted || value <= 0.01 {
            "volume-muted"
        } else if value > 0.66 {
            "volume-high"
        } else if value > 0.33 {
            "volume-medium"
        } else {
            "volume-low"
        }
    }

    fn battery_icon(percent: u8, charging: bool) -> &'static str {
        if charging {
            "battery-charging"
        } else if percent >= 88 {
            "battery-full"
        } else if percent >= 63 {
            "battery"
        } else if percent >= 38 {
            "battery-half"
        } else {
            "battery-low"
        }
    }

    pub fn surface_logical_size(state: &IslandState) -> (f32, f32) {
        let face = state.face();
        let m = face.metrics(state.system.brightness_available);
        let extra_h = if face.is_tuck_host() && state.enable_tuck {
            STAGE_DROP
        } else {
            0.0
        };
        (m.width + 8.0, (m.height + extra_h).max(STAGE_HEIGHT) + 8.0)
    }

    pub fn render_into(
        &mut self,
        pm: &mut Pixmap,
        state: &IslandState,
        tuck: &Tuck,
        ctx: &FrameContext,
    ) -> Vec<HitZone> {
        let mut hits = Vec::new();
        let face = state.face();
        let m = face.metrics(state.system.brightness_available);
        let s = ctx.scale;
        let ox = ctx.pad_x;
        let oy = ctx.pad_y;

        Self::fill_rr(pm, ox, oy, m.width, m.height, m.radius, COL_BG, s);
        let border = if matches!(face, Face::Drop(_)) { COL_ACCENT } else { COL_BORDER };
        Self::stroke_rr(pm, ox + 0.5, oy + 0.5, m.width - 1.0, m.height - 1.0, m.radius, border, 1.0, s);

        match &face {
            Face::Idle | Face::CompactMedia | Face::CompactTimer | Face::Split => {
                hits.push(HitZone {
                    rect: Rect { x: ox, y: oy, w: m.width, h: m.height },
                    action: HitAction::TogglePill,
                });
                if let Some(media) = &state.media {
                    Self::fill_rr(pm, ox + 16.0, oy + 4.0, 20.0, 20.0, 6.0, COL_SURFACE, s);
                    self.icons.draw(pm, "music", (ox + 19.0) * s, (oy + 7.0) * s, (14.0 * s) as u32, COL_SECONDARY);
                    if media.playing {
                        for (i, &lvl) in ctx.wave_levels.iter().enumerate() {
                            let h = (16.0 * lvl.clamp(WAVE_LOW, WAVE_HIGH)).max(4.0);
                            let bx = ox + 44.0 + i as f32 * 4.0;
                            let by = oy + (m.height - h) * 0.5;
                            Self::fill_rr(pm, bx, by, 2.0, h, 1.0, COL_TEXT, s);
                        }
                    } else {
                        self.icons.draw(pm, "media-pause", (ox + 44.0) * s, (oy + 7.0) * s, (14.0 * s) as u32, COL_TEXT);
                    }
                }
                if let Some(cd) = state.countdown {
                    let text = format_clock_duration(cd.remaining_ms(ctx.now_ms));
                    let icon = if cd.is_running() { "timer" } else { "media-pause" };
                    let text_w = self.fonts.measure(&text, 13.0 * s, Weight::Medium) / s;
                    let right_edge = ox + m.width - 16.0;
                    self.icons.draw(pm, icon, (right_edge - text_w - 22.0) * s, (oy + 6.0) * s, (16.0 * s) as u32, COL_TEXT);
                    self.fonts.draw(pm, &text, (right_edge - text_w) * s, (oy + 7.0) * s, text_w * s + 4.0, 13.0 * s, Weight::Medium, Align::Left, COL_TEXT);
                }
                if face.is_tuck_host() && state.enable_tuck && !state.fullscreen {
                    paint_tuck(pm, tuck, ox, oy, m.width, s);
                }
            }
            Face::Level { icon, value, percent, .. } => {
                self.icons.draw(pm, icon, (ox + 16.0) * s, (oy + 7.0) * s, (18.0 * s) as u32, COL_TEXT);
                let tx = ox + 44.0;
                let tw = m.width - 104.0;
                Self::fill_rr(pm, tx, oy + 14.0, tw, 4.0, 2.0, COL_TRACK, s);
                let fw = tw * (*percent as f32 / 100.0).clamp(0.0, 1.0);
                let fill_col = if *value > 1.0 { COL_WARN } else { COL_ACCENT };
                Self::fill_rr(pm, tx, oy + 14.0, fw, 4.0, 2.0, fill_col, s);
                let pct = format_percent(*value);
                self.fonts.draw(pm, &pct, (ox + m.width - 52.0) * s, (oy + 9.0) * s, 36.0 * s, 13.0 * s, Weight::Medium, Align::Right, COL_TEXT);
            }
            Face::Status { icon, label, figure, tone } => {
                let col = Self::tone_color(*tone);
                self.icons.draw(pm, icon, (ox + 16.0) * s, (oy + 7.0) * s, (18.0 * s) as u32, col);
                self.fonts.draw(pm, label, (ox + 44.0) * s, (oy + 8.0) * s, 140.0 * s, 14.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
                self.fonts.draw(pm, figure, (ox + m.width - 80.0) * s, (oy + 9.0) * s, 64.0 * s, 13.0 * s, Weight::Medium, Align::Right, col);
            }
            Face::Notice { icon, title, body, .. } => {
                hits.push(HitZone {
                    rect: Rect { x: ox, y: oy, w: m.width, h: m.height },
                    action: HitAction::DismissPassing,
                });
                self.icons.draw(pm, icon, (ox + 16.0) * s, (oy + 22.0) * s, (28.0 * s) as u32, COL_TEXT);
                let tx = ox + 56.0;
                let tw = m.width - 72.0;
                self.fonts.draw(pm, &clamp_text(title, 80), tx * s, (oy + 17.0) * s, tw * s, 15.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
                if !body.is_empty() {
                    self.fonts.draw(pm, &clamp_text(body, 120), tx * s, (oy + 38.0) * s, tw * s, 13.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
                }
            }
            Face::Elapsed { title, detail } => {
                self.icons.draw(pm, "timer", (ox + 16.0) * s, (oy + 15.0) * s, (18.0 * s) as u32, COL_WARN);
                self.fonts.draw(pm, title, (ox + 44.0) * s, (oy + 8.0) * s, 164.0 * s, 14.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
                self.fonts.draw(pm, detail, (ox + 44.0) * s, (oy + 26.0) * s, 164.0 * s, 12.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
                let dx = ox + m.width - 36.0;
                let dy = oy + 12.0;
                Self::fill_rr(pm, dx, dy, 24.0, 24.0, 8.0, COL_SURFACE, s);
                self.icons.draw(pm, "close", (dx + 4.0) * s, (dy + 4.0) * s, (16.0 * s) as u32, COL_TEXT);
                hits.push(HitZone { rect: Rect { x: dx, y: dy, w: 24.0, h: 24.0 }, action: HitAction::DismissPassing });
            }
            Face::Drop(action) => {
                let (icon, title, detail) = match action {
                    DropAction::PinApp { name, .. } => ("globe", format!("Pin {name}"), "Release to add to Apps".to_string()),
                    DropAction::OpenLink { host, .. } => ("globe", host.clone(), "Open in browser".to_string()),
                    DropAction::SearchWeb { query, .. } => ("search", clamp_text(query, 40), "Search Google".to_string()),
                };
                self.icons.draw(pm, icon, (ox + 16.0) * s, (oy + 22.0) * s, (28.0 * s) as u32, COL_TEXT);
                self.fonts.draw(pm, &title, (ox + 56.0) * s, (oy + 17.0) * s, (m.width - 72.0) * s, 15.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
                self.fonts.draw(pm, &detail, (ox + 56.0) * s, (oy + 38.0) * s, (m.width - 72.0) * s, 13.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
            }
            Face::Page { page, floor } => {
                match page {
                    Page::Home => self.draw_home(pm, state, *floor, ox, oy, m.width, m.height - 20.0, ctx, &mut hits),
                    Page::Media => self.draw_media(pm, state, ox, oy, m.width, ctx, &mut hits),
                    Page::Calendar => self.draw_calendar(pm, state, ox, oy, m.width, ctx, &mut hits),
                    Page::Apps => self.draw_apps(pm, state, ox, oy, m.width, ctx, &mut hits),
                    Page::Notifications => self.draw_notifications(pm, state, ox, oy, m.width, ctx, &mut hits),
                    Page::Utility => self.draw_utility(pm, state, ox, oy, m.width, ctx, &mut hits),
                    Page::Settings => self.draw_settings(pm, state, ox, oy, m.width, ctx, &mut hits),
                }
                self.draw_page_dots(pm, *page, ox, oy + m.height - 20.0, m.width, s, &mut hits);
            }
        }

        hits
    }

    fn draw_page_dots(&self, pm: &mut Pixmap, active: Page, ox: f32, oy: f32, w: f32, s: f32, hits: &mut Vec<HitZone>) {
        let total_w = Page::ALL.len() as f32 * 12.0;
        let start_x = ox + (w - total_w) * 0.5;
        for (i, &page) in Page::ALL.iter().enumerate() {
            let x = start_x + i as f32 * 12.0;
            let col = if page == active { COL_SECONDARY } else { COL_DIM };
            Self::fill_rr(pm, x + 4.0, oy + 8.0, 4.0, 4.0, 2.0, col, s);
            hits.push(HitZone {
                rect: Rect { x, y: oy, w: 12.0, h: 20.0 },
                action: HitAction::SelectPage(page),
            });
        }
    }

    fn draw_button(
        &mut self,
        pm: &mut Pixmap,
        x: f32,
        y: f32,
        w: f32,
        h: f32,
        label: &str,
        glyph: Option<&str>,
        primary: bool,
        s: f32,
        hits: &mut Vec<HitZone>,
        action: HitAction,
    ) {
        let bg = if primary { COL_ACCENT } else { COL_SURFACE };
        let fg = if primary { COL_INK } else { COL_TEXT };
        Self::fill_rr(pm, x, y, w, h, 8.0, bg, s);
        if let Some(icon) = glyph {
            let isize = if h <= 24.0 { 16.0 } else { 18.0 };
            self.icons.draw(pm, icon, (x + (w - isize) * 0.5) * s, (y + (h - isize) * 0.5) * s, (isize * s) as u32, fg);
        }
        if !label.is_empty() {
            let px = if h <= 24.0 { 13.0 } else { 14.0 };
            self.fonts.draw(pm, label, x * s, (y + (h - px) * 0.5 - 1.0) * s, w * s, px * s, Weight::Medium, Align::Center, fg);
        }
        hits.push(HitZone { rect: Rect { x, y, w, h }, action });
    }

    fn draw_home(
        &mut self,
        pm: &mut Pixmap,
        state: &IslandState,
        floor: u8,
        ox: f32,
        oy: f32,
        w: f32,
        body_h: f32,
        ctx: &FrameContext,
        hits: &mut Vec<HitZone>,
    ) {
        let s = ctx.scale;
        if floor == 0 {
            let (time_str, period, date_str) = format_time_parts(ctx.dt, state.clock_24h);
            let time_w = self.fonts.measure(&time_str, 56.0 * s, Weight::Medium) / s;
            let period_w = if period.is_empty() {
                0.0
            } else {
                self.fonts.measure(&period, 15.0 * s, Weight::Medium) / s + 6.0
            };
            let start_x = ox + (w - (time_w + period_w)) * 0.5;
            self.fonts.draw(pm, &time_str, start_x * s, (oy + 56.0) * s, (time_w + 8.0) * s, 56.0 * s, Weight::Medium, Align::Left, COL_TEXT);
            if !period.is_empty() {
                self.fonts.draw(pm, &period, (start_x + time_w + 6.0) * s, (oy + 94.0) * s, period_w * s, 15.0 * s, Weight::Medium, Align::Left, COL_SECONDARY);
            }
            self.fonts.draw(pm, &date_str, ox * s, (oy + 126.0) * s, w * s, 15.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
        } else {
            let left = ox + 16.0;
            let inner_w = w - 36.0;
            let top = oy + 16.0;

            if let Some(pct) = state.system.battery_percent {
                let b_icon = Self::battery_icon(pct, state.system.battery_charging);
                self.icons.draw(pm, b_icon, left * s, (top + 7.0) * s, (18.0 * s) as u32, COL_TEXT);
                let b_txt = format!("{pct}%");
                self.fonts.draw(pm, &b_txt, (left + 22.0) * s, (top + 9.0) * s, 36.0 * s, 13.0 * s, Weight::Medium, Align::Left, COL_TEXT);
            }
            let lang_x = left + if state.system.battery_percent.is_some() { 60.0 } else { 0.0 };
            self.draw_button(pm, lang_x, top + 2.0, 32.0, 28.0, &state.system.keyboard_layout, None, false, s, hits, HitAction::NextLayout);

            let mid_x = left + inner_w * 0.34;
            self.draw_icon_action(pm, mid_x, top + 2.0, "screenshot", s, hits, HitAction::SessionAction("screenshot"));
            self.draw_icon_action(pm, mid_x + 30.0, top + 2.0, "settings", s, hits, HitAction::SessionAction("settings"));

            let session_btns = [
                ("lock", "lock"),
                ("sleep", "suspend"),
                ("logout", "logout"),
                ("restart", "restart"),
                ("power", "powerOff"),
            ];
            let right_start = left + inner_w - (session_btns.len() as f32 * 30.0 - 2.0);
            for (i, &(icon, action_name)) in session_btns.iter().enumerate() {
                self.draw_icon_action(pm, right_start + i as f32 * 30.0, top + 2.0, icon, s, hits, HitAction::SessionAction(action_name));
            }

            let mut row_y = top + 40.0;
            let vol_icon = Self::volume_icon(state.system.volume, state.system.volume_muted);
            self.draw_icon_action(pm, left, row_y, vol_icon, s, hits, HitAction::ToggleMute);
            let vol_val = if state.system.volume_muted { 0.0 } else { state.system.volume };
            self.draw_slider_row(pm, left + 36.0, row_y, inner_w - 76.0, vol_val, state.system.volume > 1.0, s, hits, true);
            self.fonts.draw(pm, &format_percent(vol_val), (left + inner_w - 36.0) * s, (row_y + 7.0) * s, 36.0 * s, 13.0 * s, Weight::Medium, Align::Right, COL_SECONDARY);
            row_y += 32.0;

            if state.system.brightness_available {
                self.icons.draw(pm, "brightness", (left + 5.0) * s, (row_y + 5.0) * s, (18.0 * s) as u32, COL_TEXT);
                self.draw_slider_row(pm, left + 36.0, row_y, inner_w - 76.0, state.system.brightness, false, s, hits, false);
                self.fonts.draw(pm, &format_percent(state.system.brightness), (left + inner_w - 36.0) * s, (row_y + 7.0) * s, 36.0 * s, 13.0 * s, Weight::Medium, Align::Right, COL_SECONDARY);
                row_y += 32.0;
            }

            let grid_y = row_y + 4.0;
            let tile_w = ((inner_w - 16.0) / 3.0).floor();
            let tile_h = 72.0;
            for (idx, tile) in state.system.tiles.iter().take(6).enumerate() {
                let col_idx = (idx % 3) as f32;
                let row_idx = (idx / 3) as f32;
                let tx = left + col_idx * (tile_w + 8.0);
                let ty = grid_y + row_idx * (tile_h + 8.0);
                let bg = if tile.active { COL_ACCENT } else { COL_SURFACE };
                let fg = if tile.active { COL_INK } else { COL_TEXT };
                let sub = if tile.active { COL_INK } else { COL_SECONDARY };
                Self::fill_rr(pm, tx, ty, tile_w, tile_h, 12.0, bg, s);
                self.icons.draw(pm, tile.icon, (tx + (tile_w - 18.0) * 0.5) * s, (ty + 11.0) * s, (18.0 * s) as u32, fg);
                self.fonts.draw(pm, tile.title, (tx + 4.0) * s, (ty + 34.0) * s, (tile_w - 8.0) * s, 12.0 * s, Weight::SemiBold, Align::Center, fg);
                self.fonts.draw(pm, &tile.detail, (tx + 4.0) * s, (ty + 50.0) * s, (tile_w - 8.0) * s, 11.0 * s, Weight::Regular, Align::Center, sub);
                if tile.available {
                    hits.push(HitZone { rect: Rect { x: tx, y: ty, w: tile_w, h: tile_h }, action: HitAction::PressToggle(tile.id) });
                }
            }
        }

        let rail_x = ox + w - 16.0;
        let rail_y = oy + (body_h - 28.0) * 0.5;
        for f in 0..2u8 {
            let fy = rail_y + f as f32 * 14.0;
            let col = if floor == f { COL_SECONDARY } else { COL_DIM };
            Self::fill_rr(pm, rail_x + 4.0, fy + 4.0, 4.0, 4.0, 2.0, col, s);
            hits.push(HitZone { rect: Rect { x: rail_x, y: fy, w: 12.0, h: 12.0 }, action: HitAction::SelectFloor(f) });
        }
    }

    fn draw_icon_action(&mut self, pm: &mut Pixmap, x: f32, y: f32, icon: &str, s: f32, hits: &mut Vec<HitZone>, action: HitAction) {
        self.icons.draw(pm, icon, (x + 5.0) * s, (y + 5.0) * s, (18.0 * s) as u32, COL_TEXT);
        hits.push(HitZone { rect: Rect { x, y, w: 28.0, h: 28.0 }, action });
    }

    fn draw_slider_row(&self, pm: &mut Pixmap, x: f32, y: f32, w: f32, value: f32, warn: bool, s: f32, hits: &mut Vec<HitZone>, is_volume: bool) {
        Self::fill_rr(pm, x, y + 12.0, w, 4.0, 2.0, COL_TRACK, s);
        let fill_w = w * value.clamp(0.0, 1.0);
        Self::fill_rr(pm, x, y + 12.0, fill_w, 4.0, 2.0, if warn { COL_WARN } else { COL_ACCENT }, s);
        hits.push(HitZone {
            rect: Rect { x, y, w, h: 28.0 },
            action: if is_volume { HitAction::SetVolume(value) } else { HitAction::SetBrightness(value) },
        });
    }

    fn draw_media(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        let left = ox + 16.0;
        let inner_w = w - 32.0;
        if let Some(media) = &state.media {
            Self::fill_rr(pm, left, oy + 16.0, 64.0, 64.0, 12.0, COL_SURFACE, s);
            self.icons.draw(pm, "music", (left + 20.0) * s, (oy + 36.0) * s, (24.0 * s) as u32, COL_SECONDARY);
            self.fonts.draw(pm, &clamp_text(&media.title, 80), (left + 76.0) * s, (oy + 28.0) * s, (inner_w - 76.0) * s, 15.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
            self.fonts.draw(pm, &clamp_text(&media.artist, 80), (left + 76.0) * s, (oy + 50.0) * s, (inner_w - 76.0) * s, 13.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);

            if media.can_seek && media.length_us > 0 {
                let pos_us = media.current_position_us(ctx.now_ms);
                let elapsed = format_clock_duration((pos_us / 1_000_000) * 1000);
                let remain = format_signed_remaining(((media.length_us - pos_us).max(0) / 1_000_000) * 1000);
                let sy = oy + 92.0;
                self.fonts.draw(pm, &elapsed, left * s, (sy + 4.0) * s, 38.0 * s, 13.0 * s, Weight::Medium, Align::Left, COL_SECONDARY);
                let bar_x = left + 44.0;
                let bar_w = inner_w - 92.0;
                Self::fill_rr(pm, bar_x, sy + 10.0, bar_w, 4.0, 2.0, COL_TRACK, s);
                let frac = (pos_us as f32 / media.length_us as f32).clamp(0.0, 1.0);
                Self::fill_rr(pm, bar_x, sy + 10.0, bar_w * frac, 4.0, 2.0, COL_ACCENT, s);
                hits.push(HitZone { rect: Rect { x: bar_x, y: sy, w: bar_w, h: 24.0 }, action: HitAction::MediaSeek(frac) });
                self.fonts.draw(pm, &remain, (left + inner_w - 44.0) * s, (sy + 4.0) * s, 44.0 * s, 13.0 * s, Weight::Medium, Align::Right, COL_SECONDARY);
            }

            let ty = oy + 124.0;
            let cx = ox + w * 0.5;
            self.draw_button(pm, cx - 104.0, ty, 32.0, 32.0, "", Some("media-prev"), false, s, hits, HitAction::MediaPrev);
            self.draw_button(pm, cx - 64.0, ty, 40.0, 32.0, &format!("\u{2212}{SKIP_SECONDS}"), None, false, s, hits, HitAction::MediaSkip(-SKIP_SECONDS));
            let play_icon = if media.playing { "media-pause" } else { "media-play" };
            self.draw_button(pm, cx - 16.0, ty, 32.0, 32.0, "", Some(play_icon), true, s, hits, HitAction::MediaToggle);
            self.draw_button(pm, cx + 24.0, ty, 40.0, 32.0, &format!("+{SKIP_SECONDS}"), None, false, s, hits, HitAction::MediaSkip(SKIP_SECONDS));
            self.draw_button(pm, cx + 72.0, ty, 32.0, 32.0, "", Some("media-next"), false, s, hits, HitAction::MediaNext);
        } else {
            self.fonts.draw(pm, "Nothing playing", ox * s, (oy + 84.0) * s, w * s, 13.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
        }

        let vy = oy + 168.0;
        let vol_icon = Self::volume_icon(state.system.volume, state.system.volume_muted);
        self.draw_icon_action(pm, left, vy, vol_icon, s, hits, HitAction::ToggleMute);
        let vol_val = if state.system.volume_muted { 0.0 } else { state.system.volume };
        self.draw_slider_row(pm, left + 36.0, vy, inner_w - 76.0, vol_val, state.system.volume > 1.0, s, hits, true);
        self.fonts.draw(pm, &format_percent(vol_val), (left + inner_w - 36.0) * s, (vy + 7.0) * s, 36.0 * s, 13.0 * s, Weight::Medium, Align::Right, COL_SECONDARY);
    }

    fn draw_calendar(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        let left = ox + 16.0;
        let top = oy + 16.0;
        self.draw_button(pm, left, top, 24.0, 24.0, "", Some("chevron-left"), false, s, hits, HitAction::PrevMonth);
        self.fonts.draw(pm, &month_heading(ctx.shown_month), (left + 28.0) * s, (top + 4.0) * s, 144.0 * s, 14.0 * s, Weight::SemiBold, Align::Center, COL_TEXT);
        self.draw_button(pm, left + 176.0, top, 24.0, 24.0, "", Some("chevron-right"), false, s, hits, HitAction::NextMonth);
        let current_ym = YearMonth { year: ctx.dt.year, month: ctx.dt.month };
        if ctx.shown_month != current_ym {
            self.draw_button(pm, ox + w - 72.0, top, 56.0, 24.0, "Today", None, false, s, hits, HitAction::TodayMonth);
        }

        let grid_x = ox + (w - 322.0) * 0.5;
        let headers = weekday_headers(state.week_starts_monday);
        for (i, label) in headers.iter().enumerate() {
            self.fonts.draw(pm, label, (grid_x + i as f32 * 46.0) * s, (top + 32.0) * s, 46.0 * s, 12.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
        }
        let cells = month_grid(ctx.shown_month, state.week_starts_monday, (ctx.dt.year, ctx.dt.month, ctx.dt.day));
        for (idx, cell) in cells.iter().enumerate() {
            let cx = grid_x + (idx % 7) as f32 * 46.0;
            let cy = top + 52.0 + (idx / 7) as f32 * 22.0;
            if cell.today {
                Self::fill_rr(pm, cx + 9.0, cy, 28.0, 20.0, 10.0, COL_ACCENT, s);
            }
            let col = if cell.today { COL_INK } else if cell.outside { COL_DIM } else { COL_TEXT };
            let weight = if cell.today { Weight::SemiBold } else { Weight::Regular };
            self.fonts.draw(pm, &cell.day.to_string(), cx * s, (cy + 3.0) * s, 46.0 * s, 13.0 * s, weight, Align::Center, col);
        }
    }

    fn draw_apps(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        if state.pinned_apps.is_empty() {
            self.fonts.draw(pm, "Drag .exe or .lnk shortcuts onto the island", ox * s, (oy + 96.0) * s, w * s, 13.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
            return;
        }
        let count = state.pinned_apps.len();
        let total_w = count as f32 * 76.0 + (count.saturating_sub(1)) as f32 * 8.0;
        let start_x = ox + (w - total_w) * 0.5;
        let y = oy + 62.0;
        for (i, app) in state.pinned_apps.iter().enumerate() {
            let x = start_x + i as f32 * 84.0;
            Self::fill_rr(pm, x + 18.0, y + 8.0, 40.0, 40.0, 10.0, COL_SURFACE, s);
            let initial = app.name.chars().next().unwrap_or('A').to_uppercase().to_string();
            self.fonts.draw(pm, &initial, (x + 18.0) * s, (y + 17.0) * s, 40.0 * s, 18.0 * s, Weight::SemiBold, Align::Center, COL_ACCENT);
            self.fonts.draw(pm, &app.name, (x + 4.0) * s, (y + 58.0) * s, 68.0 * s, 12.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
            hits.push(HitZone { rect: Rect { x, y, w: 76.0, h: 88.0 }, action: HitAction::LaunchApp(app.path.clone()) });
        }
    }

    fn draw_notifications(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        let left = ox + 16.0;
        let inner_w = w - 32.0;
        let top = oy + 16.0;
        self.fonts.draw(pm, "Notifications", left * s, (top + 3.0) * s, 120.0 * s, 15.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
        if !state.notifications.is_empty() {
            self.fonts.draw(pm, &state.notifications.len().to_string(), (left + 106.0) * s, (top + 4.0) * s, 30.0 * s, 13.0 * s, Weight::Medium, Align::Left, COL_SECONDARY);
            self.draw_button(pm, left + inner_w - 72.0, top, 72.0, 24.0, "Clear all", None, false, s, hits, HitAction::ClearNotifications);
        }
        if state.notifications.is_empty() {
            self.fonts.draw(pm, "No notifications", ox * s, (oy + 102.0) * s, w * s, 13.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
            return;
        }
        for (i, item) in state.notifications.iter().take(2).enumerate() {
            let ny = top + 34.0 + i as f32 * 76.0;
            Self::fill_rr(pm, left, ny, inner_w, 68.0, 12.0, COL_SURFACE, s);
            self.icons.draw(pm, &item.icon, (left + 12.0) * s, (ny + 22.0) * s, (24.0 * s) as u32, COL_TEXT);
            let tx = left + 48.0;
            let tw = inner_w - 86.0;
            self.fonts.draw(pm, &item.app, tx * s, (ny + 8.0) * s, (tw - 48.0) * s, 12.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
            self.fonts.draw(pm, &relative_time(item.at_ms, ctx.now_ms), (tx + tw - 54.0) * s, (ny + 8.0) * s, 54.0 * s, 12.0 * s, Weight::Regular, Align::Right, COL_SECONDARY);
            self.fonts.draw(pm, &item.title, tx * s, (ny + 25.0) * s, tw * s, 13.0 * s, Weight::SemiBold, Align::Left, COL_TEXT);
            self.fonts.draw(pm, &item.body, tx * s, (ny + 43.0) * s, tw * s, 13.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
            self.draw_button(pm, left + inner_w - 32.0, ny + 22.0, 24.0, 24.0, "", Some("close"), false, s, hits, HitAction::DismissNotification(item.id.clone()));
        }
    }

    fn draw_utility(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        let left = ox + 16.0;
        let inner_w = w - 32.0;
        match state.utility {
            UtilityWidget::Timer => {
                let rem = state.countdown.map(|c| c.remaining_ms(ctx.now_ms)).unwrap_or(0);
                let label = if rem > 0 { format_clock_duration(rem) } else { "00:00".to_string() };
                self.fonts.draw(pm, &label, ox * s, (oy + 56.0) * s, w * s, 40.0 * s, Weight::SemiBold, Align::Center, COL_TEXT);
                let by = oy + 148.0;
                let cx = ox + w * 0.5;
                if let Some(cd) = state.countdown {
                    let p_label = if cd.is_running() { "Pause" } else { "Resume" };
                    self.draw_button(pm, cx - 114.0, by, 72.0, 32.0, p_label, None, true, s, hits, HitAction::TimerPauseResume);
                    self.draw_button(pm, cx - 34.0, by, 68.0, 32.0, "+5 min", None, false, s, hits, HitAction::TimerAdd(5));
                    self.draw_button(pm, cx + 42.0, by, 72.0, 32.0, "Stop", None, false, s, hits, HitAction::TimerStop);
                } else {
                    self.draw_button(pm, cx - 114.0, by, 70.0, 32.0, "5 min", None, false, s, hits, HitAction::TimerStart(5));
                    self.draw_button(pm, cx - 36.0, by, 72.0, 32.0, "25 min", None, true, s, hits, HitAction::TimerStart(25));
                    self.draw_button(pm, cx + 44.0, by, 70.0, 32.0, "50 min", None, false, s, hits, HitAction::TimerStart(50));
                }
            }
            UtilityWidget::Todo => {
                if state.todos.is_empty() {
                    self.fonts.draw(pm, "No tasks yet", ox * s, (oy + 76.0) * s, w * s, 13.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
                } else {
                    for (i, item) in state.todos.iter().take(5).enumerate() {
                        let ty = oy + 16.0 + i as f32 * 26.0;
                        Self::fill_rr(pm, left + 4.0, ty + 4.0, 16.0, 16.0, 8.0, COL_TRACK, s);
                        if item.done {
                            self.icons.draw(pm, "check", (left + 6.0) * s, (ty + 6.0) * s, (12.0 * s) as u32, COL_POS);
                        }
                        let col = if item.done { COL_SECONDARY } else { COL_TEXT };
                        self.fonts.draw(pm, &item.text, (left + 28.0) * s, (ty + 5.0) * s, (inner_w - 32.0) * s, 13.0 * s, Weight::Regular, Align::Left, col);
                        hits.push(HitZone { rect: Rect { x: left, y: ty, w: inner_w, h: 24.0 }, action: HitAction::TodoToggle(item.id.clone()) });
                    }
                }
                let has_done = state.todos.iter().any(|t| t.done);
                let input_w = if has_done { inner_w - 92.0 } else { inner_w };
                Self::fill_rr(pm, left, oy + 160.0, input_w, 32.0, 8.0, COL_SURFACE, s);
                let prompt = if state.todo_input.is_empty() { "Type to add task" } else { &state.todo_input };
                let pcol = if state.todo_input.is_empty() { COL_SECONDARY } else { COL_TEXT };
                self.fonts.draw(pm, prompt, (left + 12.0) * s, (oy + 169.0) * s, (input_w - 24.0) * s, 13.0 * s, Weight::Regular, Align::Left, pcol);
                if has_done {
                    self.draw_button(pm, left + inner_w - 84.0, oy + 160.0, 84.0, 32.0, "Clear done", None, false, s, hits, HitAction::TodoClearDone);
                }
            }
            UtilityWidget::Clipboard => {
                if state.clips.is_empty() {
                    self.fonts.draw(pm, "Clipboard is empty", ox * s, (oy + 90.0) * s, w * s, 13.0 * s, Weight::Regular, Align::Center, COL_SECONDARY);
                } else {
                    for (i, clip) in state.clips.iter().take(5).enumerate() {
                        let cy = oy + 16.0 + i as f32 * 28.0;
                        Self::fill_rr(pm, left, cy, inner_w, 24.0, 6.0, COL_SURFACE, s);
                        self.fonts.draw(pm, &clip.preview, (left + 8.0) * s, (cy + 5.0) * s, (inner_w - 16.0) * s, 13.0 * s, Weight::Regular, Align::Left, COL_TEXT);
                        hits.push(HitZone { rect: Rect { x: left, y: cy, w: inner_w, h: 24.0 }, action: HitAction::ClipCopy(clip.id) });
                    }
                    self.draw_button(pm, left + inner_w - 56.0, oy + 168.0, 56.0, 24.0, "Clear", None, false, s, hits, HitAction::ClipClear);
                }
            }
        }
    }

    fn draw_settings(&mut self, pm: &mut Pixmap, state: &IslandState, ox: f32, oy: f32, w: f32, ctx: &FrameContext, hits: &mut Vec<HitZone>) {
        let s = ctx.scale;
        let left = ox + 16.0;
        let inner_w = w - 32.0;
        self.fonts.draw(pm, "Utility slot", left * s, (oy + 28.0) * s, inner_w * s, 13.0 * s, Weight::Regular, Align::Left, COL_SECONDARY);
        Self::fill_rr(pm, left, oy + 52.0, inner_w, 40.0, 12.0, COL_SURFACE, s);
        let seg_w = (inner_w - 16.0) / 3.0;
        for (i, &widget) in UtilityWidget::ALL.iter().enumerate() {
            let sx = left + 4.0 + i as f32 * (seg_w + 4.0);
            let selected = state.utility == widget;
            if selected {
                Self::fill_rr(pm, sx, oy + 56.0, seg_w, 32.0, 8.0, COL_TRACK, s);
            }
            let col = if selected { COL_TEXT } else { COL_SECONDARY };
            self.fonts.draw(pm, widget.label(), sx * s, (oy + 64.0) * s, seg_w * s, 14.0 * s, Weight::Medium, Align::Center, col);
            hits.push(HitZone { rect: Rect { x: sx, y: oy + 56.0, w: seg_w, h: 32.0 }, action: HitAction::SelectUtility(widget) });
        }

        let by = oy + 116.0;
        let tuck_label = if state.enable_tuck { "Tuck: On" } else { "Tuck: Off" };
        self.draw_button(pm, left, by, 158.0, 32.0, tuck_label, None, state.enable_tuck, s, hits, HitAction::ToggleTuck);
        let clock_label = if state.clock_24h { "Clock: 24h" } else { "Clock: 12h" };
        self.draw_button(pm, left + 170.0, by, 158.0, 32.0, clock_label, None, false, s, hits, HitAction::ToggleClock24h);
    }
}
