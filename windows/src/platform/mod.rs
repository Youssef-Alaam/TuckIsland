pub mod config;

#[cfg(windows)]
pub mod win32_drop;
#[cfg(windows)]
pub mod win32_notifications;
#[cfg(windows)]
pub mod win32_probe;
#[cfg(windows)]
pub mod win32_system;
#[cfg(windows)]
pub mod win32_updater;
#[cfg(windows)]
pub mod win32_window;

#[cfg(windows)]
pub fn run() -> Result<(), String> {
    win32_window::run_event_loop()
}

#[cfg(not(windows))]
pub fn run() -> Result<(), String> {
    Err("Tuck Island native Win32 runtime runs on Windows 11/10. Run cargo test or render_screenshots on Linux.".to_string())
}
