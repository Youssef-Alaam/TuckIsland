use std::fs;

use ab_glyph::{Font, FontVec, PxScale, ScaleFont};
use tiny_skia::Pixmap;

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

    pub fn measure(&self, text: &str, px: f32, weight: Weight) -> f32 {
        let Some(font) = self.font_for(weight) else {
            return text.chars().count() as f32 * px * 0.55;
        };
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
        let sr = color[0] as f32;
        let sg = color[1] as f32;
        let sb = color[2] as f32;
        let ca = color[3] as f32 / 255.0;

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
                    let sa = cov.clamp(0.0, 1.0) * ca;
                    let inv = 1.0 - sa;
                    let idx = ((dy * dw + dx) * 4) as usize;
                    let dr = data[idx] as f32;
                    let dg = data[idx + 1] as f32;
                    let db = data[idx + 2] as f32;
                    let da = data[idx + 3] as f32;
                    data[idx] = (sr * sa + dr * inv).min(255.0) as u8;
                    data[idx + 1] = (sg * sa + dg * inv).min(255.0) as u8;
                    data[idx + 2] = (sb * sa + db * inv).min(255.0) as u8;
                    data[idx + 3] = (sa * 255.0 + da * inv).min(255.0) as u8;
                });
            }
            cursor_x += scaled.h_advance(gid);
            prev = Some(gid);
        }
    }
}
