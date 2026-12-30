use windows::core::w;
use windows::Win32::Foundation::{COLORREF, RECT};
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, CreateFontW, DeleteDC, DeleteObject, DrawTextW, GdiFlush,
    GetTextMetricsW, SelectObject, SetBkMode, SetTextColor, ANTIALIASED_QUALITY, BITMAPINFO,
    BITMAPINFOHEADER, DEFAULT_CHARSET, DIB_RGB_COLORS, DRAW_TEXT_FORMAT, DT_CALCRECT,
    DT_END_ELLIPSIS, DT_NOPREFIX, DT_RTLREADING, DT_SINGLELINE, HDC, HFONT, HGDIOBJ, TEXTMETRICW,
    TRANSPARENT,
};

const WHITE: COLORREF = COLORREF(0x00FF_FFFF);

pub struct Coverage {
    pub width: usize,
    pub height: usize,
    pub ascent: i32,
    pub alpha: Vec<u8>,
}

pub fn is_rtl(c: char) -> bool {
    matches!(c as u32, 0x0590..=0x08FF | 0xFB1D..=0xFDFF | 0xFE70..=0xFEFF)
}

fn starts_rtl(text: &str) -> bool {
    text.chars().find(|c| c.is_alphabetic()).is_some_and(is_rtl)
}

struct Canvas {
    dc: HDC,
    font: HFONT,
    old: HGDIOBJ,
}

impl Canvas {
    fn new(px: f32, weight: i32) -> Self {
        unsafe {
            let dc = CreateCompatibleDC(None);
            let height = px.round().max(1.0) as i32;
            let font = CreateFontW(
                height, 0, 0, 0, weight, 0, 0, 0, DEFAULT_CHARSET.0 as u32, 0, 0,
                ANTIALIASED_QUALITY.0 as u32, 0, w!("Segoe UI"),
            );
            let old = SelectObject(dc, font);
            Self { dc, font, old }
        }
    }

    fn flags(text: &str) -> DRAW_TEXT_FORMAT {
        let base = DT_SINGLELINE | DT_NOPREFIX;
        if starts_rtl(text) { base | DT_RTLREADING } else { base }
    }

    fn measure(&self, text: &str) -> (i32, i32) {
        let mut units: Vec<u16> = text.encode_utf16().collect();
        let mut rect = RECT::default();
        unsafe { DrawTextW(self.dc, &mut units, &mut rect, Self::flags(text) | DT_CALCRECT) };
        (rect.right - rect.left, rect.bottom - rect.top)
    }
}

impl Drop for Canvas {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.old);
            let _ = DeleteObject(self.font);
            let _ = DeleteDC(self.dc);
        }
    }
}

pub fn measure(text: &str, px: f32, weight: i32) -> f32 {
    Canvas::new(px, weight).measure(text).0 as f32
}

pub fn draw(text: &str, px: f32, weight: i32, max_width: f32) -> Option<Coverage> {
    let canvas = Canvas::new(px, weight);
    let (full, height) = canvas.measure(text);
    let width = full.min(max_width.floor() as i32);
    if width <= 0 || height <= 0 {
        return None;
    }
    let info = BITMAPINFO {
        bmiHeader: BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            ..Default::default()
        },
        ..Default::default()
    };
    unsafe {
        let mut bits = std::ptr::null_mut();
        let bitmap = CreateDIBSection(canvas.dc, &info, DIB_RGB_COLORS, &mut bits, None, 0).ok()?;
        let old = SelectObject(canvas.dc, bitmap);
        SetBkMode(canvas.dc, TRANSPARENT);
        SetTextColor(canvas.dc, WHITE);
        let mut units: Vec<u16> = text.encode_utf16().collect();
        let mut rect = RECT { left: 0, top: 0, right: width, bottom: height };
        DrawTextW(canvas.dc, &mut units, &mut rect, Canvas::flags(text) | DT_END_ELLIPSIS);
        let _ = GdiFlush();
        let pixels = std::slice::from_raw_parts(bits as *const u8, (width * height * 4) as usize);
        let alpha = pixels.chunks_exact(4).map(|p| p[1]).collect();
        let mut metrics = TEXTMETRICW::default();
        let _ = GetTextMetricsW(canvas.dc, &mut metrics);
        SelectObject(canvas.dc, old);
        let _ = DeleteObject(bitmap);
        Some(Coverage { width: width as usize, height: height as usize, ascent: metrics.tmAscent, alpha })
    }
}
