const MS_PER_SECOND: i64 = 1000;
const MS_PER_MINUTE: i64 = 60_000;
const MINUTES_PER_HOUR: i64 = 60;
const MINUTES_PER_DAY: i64 = 24 * MINUTES_PER_HOUR;

pub fn format_clock_duration(ms: i64) -> String {
    let total_seconds = (ms.max(0) / MS_PER_SECOND) as u64;
    let hours = total_seconds / 3600;
    let minutes = (total_seconds % 3600) / 60;
    let seconds = total_seconds % 60;
    if hours > 0 {
        format!("{hours}:{minutes:02}:{seconds:02}")
    } else {
        format!("{minutes:02}:{seconds:02}")
    }
}

pub fn format_signed_remaining(ms: i64) -> String {
    format!("-{}", format_clock_duration(ms.max(0)))
}

pub fn format_percent(value: f32) -> String {
    let clamped = if value.is_finite() {
        value.clamp(0.0, 1.5)
    } else {
        0.0
    };
    format!("{}%", (clamped * 100.0).round() as i32)
}

pub fn percent_of(value: f32, max_level: f32) -> i32 {
    let denom = if max_level > 0.0 { max_level } else { 1.0 };
    ((value / denom).clamp(0.0, 1.0) * 100.0).round() as i32
}

pub fn clamp_text(text: &str, max_chars: usize) -> String {
    let mut normalized = String::with_capacity(text.len());
    let mut prev_space = false;
    for ch in text.trim().chars() {
        if ch.is_whitespace() {
            if !prev_space {
                normalized.push(' ');
                prev_space = true;
            }
        } else {
            normalized.push(ch);
            prev_space = false;
        }
    }
    let count = normalized.chars().count();
    if count <= max_chars {
        return normalized;
    }
    if max_chars <= 1 {
        return "\u{2026}".to_string();
    }
    let mut out: String = normalized.chars().take(max_chars - 1).collect();
    out.push('\u{2026}');
    out
}

pub fn relative_time(at_ms: i64, now_ms: i64) -> String {
    let minutes = (now_ms - at_ms).max(0) / MS_PER_MINUTE;
    if minutes < 1 {
        return "now".to_string();
    }
    if minutes < MINUTES_PER_HOUR {
        return format!("{minutes}m ago");
    }
    if minutes < MINUTES_PER_DAY {
        return format!("{}h ago", minutes / MINUTES_PER_HOUR);
    }
    format!("{}d ago", minutes / MINUTES_PER_DAY)
}
