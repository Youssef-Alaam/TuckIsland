use crate::core::format::clamp_text;
use crate::core::tokens::{MAX_CLIPS, MAX_PINNED_APPS, MAX_TODOS};

const MAX_TODO_TEXT: usize = 200;
const MAX_CLIP_PREVIEW: usize = 120;
const SEARCH_PREFIX: &str = "https://www.google.com/search?q=";

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct PinnedApp {
    pub path: String,
    pub name: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PinStatus {
    Add,
    Duplicate,
    Full,
    Invalid,
}

pub fn app_name_from_path(path: &str) -> String {
    let trimmed = path.trim().trim_matches('"');
    let file = trimmed
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(trimmed);
    let stem = file
        .strip_suffix(".exe")
        .or_else(|| file.strip_suffix(".EXE"))
        .or_else(|| file.strip_suffix(".lnk"))
        .or_else(|| file.strip_suffix(".LNK"))
        .or_else(|| file.strip_suffix(".url"))
        .unwrap_or(file);
    if stem.is_empty() {
        "App".to_string()
    } else {
        stem.to_string()
    }
}

pub fn inspect_pin(pins: &[PinnedApp], path: &str) -> PinStatus {
    let clean = path.trim();
    if clean.is_empty() {
        return PinStatus::Invalid;
    }
    if pins.iter().any(|p| p.path.eq_ignore_ascii_case(clean)) {
        return PinStatus::Duplicate;
    }
    if pins.len() >= MAX_PINNED_APPS {
        return PinStatus::Full;
    }
    PinStatus::Add
}

pub fn add_pin(pins: &mut Vec<PinnedApp>, path: &str) -> bool {
    if inspect_pin(pins, path) != PinStatus::Add {
        return false;
    }
    let clean = path.trim().to_string();
    let name = app_name_from_path(&clean);
    pins.push(PinnedApp { path: clean, name });
    true
}

pub fn remove_pin(pins: &mut Vec<PinnedApp>, path: &str) -> bool {
    let before = pins.len();
    pins.retain(|p| !p.path.eq_ignore_ascii_case(path.trim()));
    pins.len() != before
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct TodoItem {
    pub id: String,
    pub text: String,
    pub done: bool,
}

pub fn add_todo(items: &mut Vec<TodoItem>, raw: &str) -> bool {
    let text = clamp_text(raw, MAX_TODO_TEXT);
    if text.is_empty() || items.len() >= MAX_TODOS {
        return false;
    }
    let mut next_num = items.len() + 1;
    while items.iter().any(|item| item.id == next_num.to_string()) {
        next_num += 1;
    }
    items.push(TodoItem {
        id: next_num.to_string(),
        text,
        done: false,
    });
    true
}

pub fn toggle_todo(items: &mut [TodoItem], id: &str) -> bool {
    if let Some(item) = items.iter_mut().find(|item| item.id == id) {
        item.done = !item.done;
        return true;
    }
    false
}

pub fn clear_done_todos(items: &mut Vec<TodoItem>) -> bool {
    let before = items.len();
    items.retain(|item| !item.done);
    items.len() != before
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct ClipEntry {
    pub id: u64,
    pub text: String,
    pub preview: String,
}

pub fn remember_clip(clips: &mut Vec<ClipEntry>, raw: &str) -> bool {
    if raw.trim().is_empty() || raw.len() > 100_000 {
        return false;
    }
    if clips.first().is_some_and(|c| c.text == raw) {
        return false;
    }
    let existing_id = clips.iter().find(|c| c.text == raw).map(|c| c.id);
    let next_id = existing_id.unwrap_or_else(|| {
        clips.iter().map(|c| c.id).max().unwrap_or(0) + 1
    });
    clips.retain(|c| c.text != raw);
    let preview = clamp_text(raw.trim_start(), MAX_CLIP_PREVIEW);
    clips.insert(0, ClipEntry {
        id: next_id,
        text: raw.to_string(),
        preview,
    });
    clips.truncate(MAX_CLIPS);
    true
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DropAction {
    PinApp { path: String, name: String },
    OpenLink { uri: String, host: String },
    SearchWeb { uri: String, query: String },
}

fn url_encode_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        let safe = b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~');
        if safe {
            out.push(b as char);
        } else if b == b' ' {
            out.push('+');
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn classify_drop(paths: &[String], text: &str) -> Option<DropAction> {
    for raw in paths {
        let clean = raw.trim().trim_matches('"');
        let lower = clean.to_ascii_lowercase();
        if lower.ends_with(".exe") || lower.ends_with(".lnk") {
            return Some(DropAction::PinApp {
                path: clean.to_string(),
                name: app_name_from_path(clean),
            });
        }
    }
    let clean = text.trim();
    if clean.is_empty() {
        return None;
    }
    let lower = clean.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        let rest = clean.split_once("://")?.1;
        let host = rest.split(['/', '?', '#']).next()?.to_ascii_lowercase();
        if !host.is_empty() && !clean.contains(char::is_whitespace) {
            return Some(DropAction::OpenLink {
                uri: clean.to_string(),
                host,
            });
        }
        return None;
    }
    if lower.starts_with("javascript:")
        || lower.starts_with("data:")
        || lower.starts_with("file:")
        || lower.starts_with("mailto:")
        || clean.starts_with('/')
        || (clean.len() >= 3 && clean.as_bytes()[1] == b':')
    {
        return None;
    }
    if !clean.contains(char::is_whitespace) && clean.contains('.') {
        let host = clean.split(['/', '?', '#']).next().unwrap_or(clean);
        let tld = host.rsplit('.').next().unwrap_or("");
        if tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic()) {
            return Some(DropAction::OpenLink {
                uri: format!("https://{clean}"),
                host: host.to_ascii_lowercase(),
            });
        }
    }
    let query = clamp_text(clean, 256);
    if query.is_empty() {
        return None;
    }
    Some(DropAction::SearchWeb {
        uri: format!("{SEARCH_PREFIX}{}", url_encode_component(&query)),
        query,
    })
}
