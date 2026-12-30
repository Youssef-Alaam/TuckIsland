use std::fs;

use ab_glyph::{Font, FontVec, PxScale, ScaleFont};
use tiny_skia::Pixmap;

#[cfg(windows)]
use crate::render::native_text;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Weight {
    Regular,
    Medium,
    SemiBold,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
    Right,
}

pub struct FontAtlas {
    regular: Option<FontVec>,
    semibold: Option<FontVec>,
}

impl Default for FontAtlas {
    fn default() -> Self {
        Self::load_system()
    }
}

impl FontAtlas {
    fn load_first(paths: &[&str]) -> Option<FontVec> {
        for path in paths {
            if let Ok(bytes) = fs::read(path) {
                if let Ok(font) = FontVec::try_from_vec(bytes) {
                    return Some(font);
                }
            }
        }
        None
    }

    pub fn load_system() -> Self {
        let regular_candidates = [
            "C:\\Windows\\Fonts\\segoeui.ttf",
            "C:\\Windows\\Fonts\\arial.ttf",
            "/usr/share/fonts/adwaita-sans-fonts/AdwaitaSans-Regular.ttf",
            "/usr/share/fonts/open-sans/OpenSans-Regular.ttf",
            "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Regular.ttf",
            "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf",
        ];
        let semibold_candidates = [
            "C:\\Windows\\Fonts\\seguisb.ttf",
            "C:\\Windows\\Fonts\\segoeuib.ttf",
            "C:\\Windows\\Fonts\\arialbd.ttf",
            "/usr/share/fonts/adwaita-sans-fonts/AdwaitaSans-Regular.ttf",
            "/usr/share/fonts/open-sans/OpenSans-Semibold.ttf",
            "/usr/share/fonts/open-sans/OpenSans-Bold.ttf",
            "/usr/share/fonts/liberation-sans-fonts/LiberationSans-Bold.ttf",
            "/usr/share/fonts/dejavu-sans-fonts/DejaVuSans-Bold.ttf",
        ];
        let regular = Self::load_first(&regular_candidates);
        let semibold = Self::load_first(&semibold_candidates);
        Self { regular, semibold }
    }

    fn font_for(&self, weight: Weight) -> Option<&FontVec> {
        match weight {
            Weight::Regular => self.regular.as_ref().or(self.semibold.as_ref()),
            Weight::Medium | Weight::SemiBold => self.semibold.as_ref().or(self.regular.as_ref()),
        }
    }

    #[cfg(windows)]
    fn needs_native(font: &FontVec, text: &str) -> bool {
        text.chars().any(|ch| {
            native_text::is_rtl(ch) || (!ch.is_whitespace() && !ch.is_control() && font.glyph_id(ch).0 == 0)
        })
    }

    pub fn measure(&self, text: &str, px: f32, weight: Weight) -> f32 {
        let Some(font) = self.font_for(weight) else {
            return text.chars().count() as f32 * px * 0.55;
        };
        #[cfg(windows)]
        if Self::needs_native(font, text) {
            return native_text::measure(text, px, native_weight(weight));
        }
        let scaled = font.as_scaled(PxScale::from(px));
        let mut width = 0.0f32;
        let mut prev = None;
        for ch in text.chars() {
            let gid = scaled.glyph_id(ch);
            if let Some(p) = prev {
                width += scaled.kern(p, gid);
            }
            width += scaled.h_advance(gid);
            prev = Some(gid);
        }
        width
    }

    fn ellipsize(&self, text: &str, px: f32, weight: Weight, max_width: f32) -> String {
        if max_width <= 0.0 || self.measure(text, px, weight) <= max_width {
            return text.to_string();
        }
        let ell = "\u{2026}";
        let ell_w = self.measure(ell, px, weight);
        if ell_w >= max_width {
            return String::new();
        }
        let mut out = String::new();
        for ch in text.chars() {
            let mut trial = out.clone();
            trial.push(ch);
            if self.measure(&trial, px, weight) + ell_w > max_width {
                break;
            }
            out.push(ch);
        }
        out.push('\u{2026}');
        out
    }

    pub fn draw(
        &self,
        dst: &mut Pixmap,
        text: &str,
        x: f32,
        y: f32,
        max_width: f32,
        px: f32,
        weight: Weight,
        align: Align,
        color: [u8; 4],
    ) {
        let Some(font) = self.font_for(weight) else {
            return;
        };
        #[cfg(windows)]
        if Self::needs_native(font, text) {
            draw_native(dst, text, x, y + font.as_scaled(PxScale::from(px)).ascent(), max_width, px, weight, align, color);
            return;
        }
        let fitted = self.ellipsize(text, px, weight, max_width);
        if fitted.is_empty() {
            return;
        }
        let scaled = font.as_scaled(PxScale::from(px));
        let total_w = self.measure(&fitted, px, weight);
        let mut cursor_x = match align {
            Align::Left => x,
            Align::Center => x + (max_width - total_w) * 0.5,
            Align::Right => x + (max_width - total_w),
        };
        let baseline = y + scaled.ascent();
        let dw = dst.width() as i32;
        let dh = dst.height() as i32;
        let data = dst.data_mut();

        let mut prev = None;
        for ch in fitted.chars() {
            let gid = scaled.glyph_id(ch);
            if let Some(p) = prev {
                cursor_x += scaled.kern(p, gid);
            }
            let glyph = gid.with_scale_and_position(PxScale::from(px), ab_glyph::point(cursor_x, baseline));
            if let Some(outlined) = font.outline_glyph(glyph) {
                let bounds = outlined.px_bounds();
                let gx0 = bounds.min.x as i32;
                let gy0 = bounds.min.y as i32;
                outlined.draw(|rx, ry, cov| {
                    if cov <= 0.01 {
                        return;
                    }
                    let dx = gx0 + rx as i32;
                    let dy = gy0 + ry as i32;
                    if dx < 0 || dx >= dw || dy < 0 || dy >= dh {
                        return;
                    }
                    let idx = ((dy * dw + dx) * 4) as usize;
                    blend(&mut data[idx..idx + 4], color, cov);
                });
            }
            cursor_x += scaled.h_advance(gid);
            prev = Some(gid);
        }
    }
}

fn blend(pixel: &mut [u8], color: [u8; 4], coverage: f32) {
    let alpha = coverage.clamp(0.0, 1.0) * color[3] as f32 / 255.0;
    let inv = 1.0 - alpha;
    for channel in 0..3 {
        let mixed = color[channel] as f32 * alpha + pixel[channel] as f32 * inv;
        pixel[channel] = mixed.min(255.0) as u8;
    }
    pixel[3] = (alpha * 255.0 + pixel[3] as f32 * inv).min(255.0) as u8;
}

#[cfg(windows)]
fn native_weight(weight: Weight) -> i32 {
    match weight {
        Weight::Regular => 400,
        Weight::Medium | Weight::SemiBold => 600,
    }
}

#[cfg(windows)]
#[allow(clippy::too_many_arguments)]
fn draw_native(
    dst: &mut Pixmap,
    text: &str,
    x: f32,
    baseline: f32,
    max_width: f32,
    px: f32,
    weight: Weight,
    align: Align,
    color: [u8; 4],
) {
    let Some(cover) = native_text::draw(text, px, native_weight(weight), max_width) else {
        return;
    };
    let left = match align {
        Align::Left => x,
        Align::Center => x + (max_width - cover.width as f32) * 0.5,
        Align::Right => x + max_width - cover.width as f32,
    }
    .round() as i32;
    let top = baseline.round() as i32 - cover.ascent;
    let (dw, dh) = (dst.width() as i32, dst.height() as i32);
    let data = dst.data_mut();
    for row in 0..cover.height {
        for col in 0..cover.width {
            let value = cover.alpha[row * cover.width + col];
            let (dx, dy) = (left + col as i32, top + row as i32);
            if value == 0 || dx < 0 || dx >= dw || dy < 0 || dy >= dh {
                continue;
            }
            let idx = ((dy * dw + dx) * 4) as usize;
            blend(&mut data[idx..idx + 4], color, value as f32 / 255.0);
        }
    }
}
