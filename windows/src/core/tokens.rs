pub const MAX_PINNED_APPS: usize = 4;
pub const MAX_TODOS: usize = 20;
pub const MAX_CLIPS: usize = 5;
pub const MAX_NOTIFICATIONS: usize = 20;
pub const VOLUME_STEP: f32 = 0.05;
pub const SKIP_SECONDS: i32 = 10;

pub const LEVEL_DWELL_MS: i64 = 1600;
pub const STATUS_DWELL_MS: i64 = 2400;
pub const NOTICE_DWELL_MS: i64 = 4800;
pub const ELAPSED_DWELL_MS: i64 = 8000;
pub const MEDIA_PAUSE_EXPIRY_MS: i64 = 45_000;
pub const HOVER_OPEN_MS: i64 = 200;
pub const HOVER_CLOSE_GRACE_MS: i64 = 380;
pub const MAX_QUEUE_LENGTH: usize = 3;

pub const WAVE_REST: [f32; 3] = [0.5, 1.0, 0.75];
pub const WAVE_LOW: f32 = 0.25;
pub const WAVE_HIGH: f32 = 1.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Page {
    Calendar,
    Apps,
    Home,
    Media,
    Notifications,
    Utility,
    Settings,
}

impl Page {
    pub const ALL: [Page; 7] = [
        Page::Calendar,
        Page::Apps,
        Page::Home,
        Page::Media,
        Page::Notifications,
        Page::Utility,
        Page::Settings,
    ];

    pub fn index(self) -> usize {
        Page::ALL.iter().position(|&p| p == self).unwrap_or(2)
    }

    pub fn step(self, delta: i32) -> Page {
        let idx = self.index() as i32 + delta.signum();
        let clamped = idx.clamp(0, (Page::ALL.len() - 1) as i32) as usize;
        Page::ALL[clamped]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum UtilityWidget {
    Timer,
    Todo,
    Clipboard,
}

impl UtilityWidget {
    pub const ALL: [UtilityWidget; 3] = [
        UtilityWidget::Timer,
        UtilityWidget::Todo,
        UtilityWidget::Clipboard,
    ];

    pub fn label(self) -> &'static str {
        match self {
            UtilityWidget::Timer => "Timer",
            UtilityWidget::Todo => "To-Do",
            UtilityWidget::Clipboard => "Clipboard",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FaceMetrics {
    pub width: f32,
    pub height: f32,
    pub radius: f32,
}

impl FaceMetrics {
    pub const IDLE: Self = Self { width: 128.0, height: 28.0, radius: 14.0 };
    pub const COMPACT_MEDIA: Self = Self { width: 160.0, height: 28.0, radius: 14.0 };
    pub const COMPACT_TIMER: Self = Self { width: 144.0, height: 28.0, radius: 14.0 };
    pub const SPLIT: Self = Self { width: 224.0, height: 28.0, radius: 14.0 };
    pub const CARD: Self = Self { width: 360.0, height: 232.0, radius: 24.0 };
    pub const ACTIONS: Self = Self { width: 360.0, height: 316.0, radius: 24.0 };
    pub const ACTIONS_COMPACT: Self = Self { width: 360.0, height: 284.0, radius: 24.0 };
    pub const DROP: Self = Self { width: 264.0, height: 72.0, radius: 20.0 };
    pub const LEVEL: Self = Self { width: 248.0, height: 32.0, radius: 16.0 };
    pub const STATUS: Self = Self { width: 264.0, height: 32.0, radius: 16.0 };
    pub const ELAPSED: Self = Self { width: 264.0, height: 48.0, radius: 20.0 };
    pub const NOTICE: Self = Self { width: 344.0, height: 72.0, radius: 20.0 };
}
