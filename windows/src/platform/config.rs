use std::fs;
use std::path::PathBuf;

use crate::core::collections::{PinnedApp, TodoItem};
use crate::core::tokens::UtilityWidget;
use crate::core::tuck::TuckAnim;

fn default_auto_update() -> bool {
    true
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct AppConfig {
    pub enable_tuck: bool,
    pub clock_24h: bool,
    pub week_starts_monday: bool,
    pub utility: UtilityWidget,
    pub tuck_override: Option<TuckAnim>,
    pub pinned_apps: Vec<PinnedApp>,
    pub todos: Vec<TodoItem>,
    #[serde(default = "default_auto_update")]
    pub auto_update: bool,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            enable_tuck: true,
            clock_24h: false,
            week_starts_monday: false,
            utility: UtilityWidget::Timer,
            tuck_override: None,
            pinned_apps: Vec::new(),
            todos: Vec::new(),
            auto_update: true,
        }
    }
}

impl AppConfig {
    pub fn path() -> PathBuf {
        let base = std::env::var_os("APPDATA")
            .or_else(|| std::env::var_os("XDG_CONFIG_HOME"))
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        base.join("TuckIsland").join("config.json")
    }

    pub fn load() -> Self {
        let path = Self::path();
        fs::read_to_string(path)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default()
    }

    pub fn save(&self) {
        let path = Self::path();
        if let Some(parent) = path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if let Ok(json) = serde_json::to_string_pretty(self) {
            let _ = fs::write(path, json);
        }
    }
}
