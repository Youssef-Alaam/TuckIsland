use std::collections::HashMap;

use resvg::usvg::{Options, Tree};
use tiny_skia::{Pixmap, Transform};

fn svg_source(name: &str) -> &'static str {
    match name {
        "battery" => include_str!("../../../extension/icons/di-battery-symbolic.svg"),
        "battery-charging" => include_str!("../../../extension/icons/di-battery-charging-symbolic.svg"),
        "battery-full" => include_str!("../../../extension/icons/di-battery-full-symbolic.svg"),
        "battery-half" => include_str!("../../../extension/icons/di-battery-half-symbolic.svg"),
        "battery-low" => include_str!("../../../extension/icons/di-battery-low-symbolic.svg"),
        "bell" => include_str!("../../../extension/icons/di-bell-symbolic.svg"),
        "bluetooth" => include_str!("../../../extension/icons/di-bluetooth-symbolic.svg"),
        "brightness" => include_str!("../../../extension/icons/di-brightness-symbolic.svg"),
        "check" => include_str!("../../../extension/icons/di-check-symbolic.svg"),
        "chevron-left" => include_str!("../../../extension/icons/di-chevron-left-symbolic.svg"),
        "chevron-right" => include_str!("../../../extension/icons/di-chevron-right-symbolic.svg"),
        "close" => include_str!("../../../extension/icons/di-close-symbolic.svg"),
        "dark-style" => include_str!("../../../extension/icons/di-dark-style-symbolic.svg"),
        "dnd" => include_str!("../../../extension/icons/di-dnd-symbolic.svg"),
        "globe" => include_str!("../../../extension/icons/di-globe-symbolic.svg"),
        "keyboard-brightness" => include_str!("../../../extension/icons/di-keyboard-brightness-symbolic.svg"),
        "lock" => include_str!("../../../extension/icons/di-lock-symbolic.svg"),
        "logout" => include_str!("../../../extension/icons/di-logout-symbolic.svg"),
        "media-next" => include_str!("../../../extension/icons/di-media-next-symbolic.svg"),
        "media-pause" => include_str!("../../../extension/icons/di-media-pause-symbolic.svg"),
        "media-play" => include_str!("../../../extension/icons/di-media-play-symbolic.svg"),
        "media-prev" => include_str!("../../../extension/icons/di-media-prev-symbolic.svg"),
        "mic" => include_str!("../../../extension/icons/di-mic-symbolic.svg"),
        "mic-muted" => include_str!("../../../extension/icons/di-mic-muted-symbolic.svg"),
        "minus" => include_str!("../../../extension/icons/di-minus-symbolic.svg"),
        "music" => include_str!("../../../extension/icons/di-music-symbolic.svg"),
        "night-light" => include_str!("../../../extension/icons/di-night-light-symbolic.svg"),
        "plus" => include_str!("../../../extension/icons/di-plus-symbolic.svg"),
        "power" => include_str!("../../../extension/icons/di-power-symbolic.svg"),
        "power-mode" => include_str!("../../../extension/icons/di-power-mode-symbolic.svg"),
        "restart" => include_str!("../../../extension/icons/di-restart-symbolic.svg"),
        "screenshot" => include_str!("../../../extension/icons/di-screenshot-symbolic.svg"),
        "search" => include_str!("../../../extension/icons/di-search-symbolic.svg"),
        "settings" => include_str!("../../../extension/icons/di-settings-symbolic.svg"),
        "sleep" => include_str!("../../../extension/icons/di-sleep-symbolic.svg"),
        "timer" => include_str!("../../../extension/icons/di-timer-symbolic.svg"),
        "volume-high" => include_str!("../../../extension/icons/di-volume-high-symbolic.svg"),
        "volume-low" => include_str!("../../../extension/icons/di-volume-low-symbolic.svg"),
        "volume-medium" => include_str!("../../../extension/icons/di-volume-medium-symbolic.svg"),
        "volume-muted" => include_str!("../../../extension/icons/di-volume-muted-symbolic.svg"),
        "wifi" => include_str!("../../../extension/icons/di-wifi-symbolic.svg"),
        "wifi-off" => include_str!("../../../extension/icons/di-wifi-off-symbolic.svg"),
        _ => include_str!("../../../extension/icons/di-bell-symbolic.svg"),
    }
}

pub struct IconCache {
    masks: HashMap<(String, u32), Vec<u8>>,
}

impl Default for IconCache {
    fn default() -> Self {
        Self::new()
    }
}

impl IconCache {
    pub fn new() -> Self {
        Self {
            masks: HashMap::new(),
        }
    }

    fn rasterize(&mut self, name: &str, px: u32) -> &[u8] {
        let key = (name.to_string(), px.max(1));
        self.masks.entry(key).or_insert_with(|| {
            let size = px.max(1);
            let mut pm = match Pixmap::new(size, size) {
                Some(p) => p,
                None => return vec![0; (size * size) as usize],
            };
            let opts = Options::default();
            if let Ok(tree) = Tree::from_str(svg_source(name), &opts) {
                let s = tree.size();
                let sx = size as f32 / s.width().max(1.0);
                let sy = size as f32 / s.height().max(1.0);
                resvg::render(&tree, Transform::from_scale(sx, sy), &mut pm.as_mut());
            }
            pm.data().chunks_exact(4).map(|px_rgba| px_rgba[3]).collect()
        })
    }

    pub fn draw(&mut self, dst: &mut Pixmap, name: &str, x: f32, y: f32, size: u32, color: [u8; 4]) {
        let side = size.max(1);
        let alpha_mask = self.rasterize(name, side).to_vec();
        let dw = dst.width() as i32;
        let dh = dst.height() as i32;
        let ox = x.round() as i32;
        let oy = y.round() as i32;
        let data = dst.data_mut();
        let sr = color[0] as f32;
        let sg = color[1] as f32;
        let sb = color[2] as f32;
        let ca = color[3] as f32 / 255.0;

        for sy in 0..side as i32 {
            let dy = oy + sy;
            if dy < 0 || dy >= dh {
                continue;
            }
            for sx in 0..side as i32 {
                let dx = ox + sx;
                if dx < 0 || dx >= dw {
                    continue;
                }
                let ma = alpha_mask[(sy as u32 * side + sx as u32) as usize];
                if ma == 0 {
                    continue;
                }
                let sa = (ma as f32 / 255.0) * ca;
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
            }
        }
    }
}
