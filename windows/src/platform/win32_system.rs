use std::ffi::OsStr;
use std::os::windows::ffi::OsStrExt;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use windows::core::PCWSTR;
use windows::Devices::Radios::{Radio, RadioKind, RadioState};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Win32::Foundation::{BOOL, HANDLE, HGLOBAL, HWND, LPARAM, RECT, WPARAM};
use windows::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTOPRIMARY};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator,
    AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, WAVEFORMATEX,
};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoUninitialize, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
};
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows::Win32::System::Power::{GetSystemPowerStatus, SetSuspendState, SYSTEM_POWER_STATUS};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegGetValueW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, KEY_SET_VALUE, REG_DWORD, REG_OPTION_NON_VOLATILE, REG_SZ, RRF_RT_REG_DWORD,
    RRF_RT_REG_SZ,
};
use windows::Win32::System::Shutdown::{
    ExitWindowsEx, LockWorkStation, EWX_LOGOFF, SHTDN_REASON_MAJOR_OTHER,
};
use windows::Win32::System::SystemInformation::GetLocalTime;
use windows::Win32::UI::Input::KeyboardAndMouse::GetKeyboardLayout;
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, ShellExecuteW, QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, MessageBoxW,
    SendMessageTimeoutW, HWND_BROADCAST, IDOK, MB_DEFBUTTON2, MB_ICONWARNING, MB_OKCANCEL,
    MB_SETFOREGROUND, MB_TOPMOST, SMTO_ABORTIFHUNG,
    SW_SHOWNORMAL, WM_INPUTLANGCHANGEREQUEST, WM_SETTINGCHANGE,
};

use crate::core::calendar::DateTimeParts;
use crate::core::island::{MediaInfo, SystemSnapshot};
use crate::core::spectrum::Spectrum;
use crate::core::tokens::WAVE_REST;

const CF_UNICODETEXT_U32: u32 = 13;

pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const HKL_NEXT: isize = 1;
const SHELL_DESKTOP_CLASSES: [&str; 2] = ["Progman", "WorkerW"];

pub fn wide_null(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

pub fn now_unix_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn local_time_parts() -> DateTimeParts {
    let now = unsafe { GetLocalTime() };
    DateTimeParts {
        year: now.wYear as i32,
        month: now.wMonth as u32,
        day: now.wDay as u32,
        weekday: now.wDayOfWeek as u32,
        hour: now.wHour as u32,
        minute: now.wMinute as u32,
    }
}

fn is_desktop(hwnd: HWND) -> bool {
    let mut name = [0u16; 32];
    let len = unsafe { GetClassNameW(hwnd, &mut name) }.max(0) as usize;
    let name = String::from_utf16_lossy(&name[..len]);
    SHELL_DESKTOP_CLASSES.contains(&name.as_str())
}

pub fn is_fullscreen_active(self_hwnd: HWND) -> bool {
    unsafe {
        if let Ok(state) = SHQueryUserNotificationState() {
            if state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_BUSY {
                return true;
            }
        }
        let fg = GetForegroundWindow();
        if fg.0.is_null() || fg == self_hwnd || is_desktop(fg) {
            return false;
        }
        let mut wrect = RECT::default();
        if GetWindowRect(fg, &mut wrect).is_err() {
            return false;
        }
        let mon = MonitorFromWindow(fg, MONITOR_DEFAULTTOPRIMARY);
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(mon, &mut mi).as_bool() {
            return false;
        }
        wrect.left <= mi.rcMonitor.left
            && wrect.top <= mi.rcMonitor.top
            && wrect.right >= mi.rcMonitor.right
            && wrect.bottom >= mi.rcMonitor.bottom
    }
}

pub fn poll_battery() -> (Option<u8>, bool) {
    let mut sps = SYSTEM_POWER_STATUS::default();
    unsafe {
        if GetSystemPowerStatus(&mut sps).is_ok() && sps.BatteryLifePercent <= 100 && sps.BatteryFlag != 128 {
            return (Some(sps.BatteryLifePercent), sps.ACLineStatus == 1);
        }
    }
    (None, false)
}

pub fn poll_keyboard_label() -> String {
    unsafe {
        let hkl = GetKeyboardLayout(GetWindowThreadProcessId(GetForegroundWindow(), None));
        let lang_id = (hkl.0 as usize) & 0x3FF;
        match lang_id {
            0x09 => "EN",
            0x01 => "AR",
            0x0C => "FR",
            0x07 => "DE",
            0x0A => "ES",
            0x11 => "JA",
            0x12 => "KO",
            0x04 => "ZH",
            0x19 => "RU",
            0x1F => "TR",
            _ => "KB",
        }
        .to_string()
    }
}

pub fn switch_keyboard_layout() {
    unsafe {
        let fg = GetForegroundWindow();
        if !fg.0.is_null() {
            let _ = SendMessageTimeoutW(
                fg,
                WM_INPUTLANGCHANGEREQUEST,
                WPARAM(0),
                LPARAM(HKL_NEXT),
                SMTO_ABORTIFHUNG,
                200,
                None,
            );
        }
    }
}

fn with_endpoint_volume<T, F: FnOnce(&IAudioEndpointVolume) -> Option<T>>(f: F) -> Option<T> {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
        let endpoint: IAudioEndpointVolume = device.Activate(CLSCTX_ALL, None).ok()?;
        f(&endpoint)
    }
}

pub fn poll_volume() -> Option<(f32, bool)> {
    with_endpoint_volume(|ep| unsafe {
        let level = ep.GetMasterVolumeLevelScalar().ok()?;
        let muted = ep.GetMute().ok()?.as_bool();
        Some((level.clamp(0.0, 1.0), muted))
    })
}

pub fn set_volume(ratio: f32) {
    let clamped = ratio.clamp(0.0, 1.0);
    let _ = with_endpoint_volume(|ep| unsafe {
        let _ = ep.SetMute(BOOL(0), std::ptr::null());
        let _ = ep.SetMasterVolumeLevelScalar(clamped, std::ptr::null());
        Some(())
    });
}

pub fn toggle_mute() {
    let _ = with_endpoint_volume(|ep| unsafe {
        let current = ep.GetMute().ok()?.as_bool();
        let _ = ep.SetMute(BOOL(if current { 0 } else { 1 }), std::ptr::null());
        Some(())
    });
}

pub fn poll_media(now_ms: i64) -> Option<MediaInfo> {
    let mgr = GlobalSystemMediaTransportControlsSessionManager::RequestAsync().ok()?.get().ok()?;
    let session = mgr.GetCurrentSession().ok()?;
    let playback = session.GetPlaybackInfo().ok()?;
    let status = playback.PlaybackStatus().ok()?;
    let playing = status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing;
    let controls = playback.Controls().ok();
    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
    let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
    if title.is_empty() && artist.is_empty() && !playing {
        return None;
    }
    let app_id = session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default();
    let timeline = session.GetTimelineProperties().ok();
    let (pos_us, len_us) = match timeline {
        Some(tl) => {
            let pos = tl.Position().map(|d| d.Duration / 10).unwrap_or(0).max(0);
            let end = tl.EndTime().map(|d| d.Duration / 10).unwrap_or(0).max(0);
            (pos, end)
        }
        None => (0, 0),
    };
    Some(MediaInfo {
        id: app_id.clone(),
        identity: app_id,
        title: if title.is_empty() { "Unknown track".into() } else { title },
        artist,
        playing,
        can_next: controls.as_ref().and_then(|c| c.IsNextEnabled().ok()).unwrap_or(true),
        can_prev: controls.as_ref().and_then(|c| c.IsPreviousEnabled().ok()).unwrap_or(true),
        can_seek: len_us > 0,
        position_us: pos_us,
        length_us: len_us,
        sampled_at_ms: now_ms,
    })
}

pub fn control_media(action: &str) {
    let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else { return };
    let Ok(mgr) = op.get() else { return };
    let Ok(session) = mgr.GetCurrentSession() else { return };
    match action {
        "toggle" => { let _ = session.TryTogglePlayPauseAsync(); }
        "next" => { let _ = session.TrySkipNextAsync(); }
        "previous" => { let _ = session.TrySkipPreviousAsync(); }
        _ => {}
    }
}

pub fn seek_media_us(position_us: i64) {
    let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else { return };
    let Ok(mgr) = op.get() else { return };
    let Ok(session) = mgr.GetCurrentSession() else { return };
    let _ = session.TryChangePlaybackPositionAsync(position_us.max(0) * 10);
}

pub fn open_shell_target(target: &str) {
    let wide = wide_null(target);
    let verb = wide_null("open");
    unsafe {
        let _ = ShellExecuteW(
            HWND::default(),
            PCWSTR(verb.as_ptr()),
            PCWSTR(wide.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
    }
}

fn confirmed(question: &str) -> bool {
    let text = wide_null(question);
    let caption = wide_null("Tuck Island");
    let flags = MB_OKCANCEL | MB_ICONWARNING | MB_DEFBUTTON2 | MB_TOPMOST | MB_SETFOREGROUND;
    unsafe { MessageBoxW(HWND::default(), PCWSTR(text.as_ptr()), PCWSTR(caption.as_ptr()), flags) == IDOK }
}

fn run_shutdown(mode: &str) {
    let _ = Command::new("shutdown.exe").args([mode, "/t", "0"]).creation_flags(CREATE_NO_WINDOW).spawn();
}

pub fn perform_session_action(action: &str) {
    match action {
        "screenshot" => open_shell_target("ms-screenclip:"),
        "settings" => open_shell_target("ms-settings:"),
        "lock" => unsafe { let _ = LockWorkStation(); },
        "suspend" => {
            thread::spawn(|| unsafe { SetSuspendState(false, false, false) });
        }
        "logout" if confirmed("Log out now? Unsaved work will be lost.") => unsafe { let _ = ExitWindowsEx(EWX_LOGOFF, SHTDN_REASON_MAJOR_OTHER); },
        "restart" if confirmed("Restart now? Unsaved work will be lost.") => run_shutdown("/r"),
        "powerOff" if confirmed("Shut down now? Unsaved work will be lost.") => run_shutdown("/s"),
        _ => {}
    }
}

pub fn is_dark_theme() -> bool {
    let subkey = wide_null("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
    let value = wide_null("AppsUseLightTheme");
    let mut data: u32 = 0;
    let mut size: u32 = std::mem::size_of::<u32>() as u32;
    unsafe {
        let status = RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            PCWSTR(value.as_ptr()),
            RRF_RT_REG_DWORD,
            None,
            Some(&mut data as *mut u32 as *mut _),
            Some(&mut size),
        );
        if status.is_ok() {
            return data == 0;
        }
    }
    true
}

pub fn toggle_dark_theme() -> bool {
    let next_dark = !is_dark_theme();
    let light_val: u32 = if next_dark { 0 } else { 1 };
    let subkey = wide_null("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
    let mut hkey = HKEY::default();
    unsafe {
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            PCWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            for name in ["AppsUseLightTheme", "SystemUsesLightTheme"] {
                let wname = wide_null(name);
                let bytes = light_val.to_le_bytes();
                let _ = RegSetValueExW(hkey, PCWSTR(wname.as_ptr()), 0, REG_DWORD, Some(&bytes));
            }
            let _ = RegCloseKey(hkey);
        }
        let param = wide_null("ImmersiveColorSet");
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(param.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            200,
            None,
        );
    }
    next_dark
}

pub fn toggle_radio(kind: RadioKind) -> Option<bool> {
    let radios = Radio::GetRadiosAsync().ok()?.get().ok()?;
    for radio in radios {
        if radio.Kind().ok() == Some(kind) {
            let currently_on = radio.State().ok() == Some(RadioState::On);
            let target = if currently_on { RadioState::Off } else { RadioState::On };
            let _ = radio.SetStateAsync(target);
            return Some(!currently_on);
        }
    }
    None
}

pub fn set_brightness_percent(ratio: f32) {
    let pct = (ratio.clamp(0.05, 1.0) * 100.0).round() as u32;
    let script = format!("(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,{pct})");
    let _ = Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

pub fn press_toggle(system: &mut SystemSnapshot, tile_id: &str) {
    match tile_id {
        "wifi" => {
            if let Some(on) = toggle_radio(RadioKind::WiFi) {
                if let Some(t) = system.tiles.iter_mut().find(|t| t.id == "wifi") {
                    t.active = on;
                    t.icon = if on { "wifi" } else { "wifi-off" };
                    t.detail = if on { "On".into() } else { "Off".into() };
                }
            }
        }
        "bluetooth" => {
            if let Some(on) = toggle_radio(RadioKind::Bluetooth) {
                if let Some(t) = system.tiles.iter_mut().find(|t| t.id == "bluetooth") {
                    t.active = on;
                    t.detail = if on { "On".into() } else { "Off".into() };
                }
            }
        }
        "dnd" => open_shell_target("ms-settings:quiethours"),
        "night" => open_shell_target("ms-settings:nightlight"),
        "power" => open_shell_target("ms-settings:powersleep"),
        "dark" => {
            let dark = toggle_dark_theme();
            if let Some(t) = system.tiles.iter_mut().find(|t| t.id == "dark") {
                t.active = dark;
                t.detail = if dark { "Dark".into() } else { "Light".into() };
            }
        }
        _ => {}
    }
}

pub fn read_clipboard_text() -> Option<String> {
    unsafe {
        if OpenClipboard(HWND::default()).is_err() {
            return None;
        }
        let result = (|| -> Option<String> {
            let handle = GetClipboardData(CF_UNICODETEXT_U32).ok()?;
            let hglobal = HGLOBAL(handle.0);
            let ptr = GlobalLock(hglobal) as *const u16;
            if ptr.is_null() {
                return None;
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 && len < 65536 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let text = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(hglobal);
            Some(text)
        })();
        let _ = CloseClipboard();
        result
    }
}

pub fn write_clipboard_text(text: &str) {
    let wide = wide_null(text);
    let byte_len = wide.len() * 2;
    unsafe {
        if OpenClipboard(HWND::default()).is_err() {
            return;
        }
        let _ = EmptyClipboard();
        if let Ok(hmem) = GlobalAlloc(GMEM_MOVEABLE, byte_len) {
            let dst = GlobalLock(hmem) as *mut u16;
            if !dst.is_null() {
                std::ptr::copy_nonoverlapping(wide.as_ptr(), dst, wide.len());
                let _ = GlobalUnlock(hmem);
                let _ = SetClipboardData(CF_UNICODETEXT_U32, HANDLE(hmem.0));
            }
        }
        let _ = CloseClipboard();
    }
}

pub fn is_autostart_enabled() -> bool {
    let subkey = wide_null("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let value = wide_null("TuckIsland");
    let mut size: u32 = 0;
    unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            PCWSTR(value.as_ptr()),
            RRF_RT_REG_SZ,
            None,
            None,
            Some(&mut size),
        )
        .is_ok()
    }
}

pub fn toggle_autostart() -> bool {
    let enable = !is_autostart_enabled();
    let subkey = wide_null("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    let value = wide_null("TuckIsland");
    let mut hkey = HKEY::default();
    unsafe {
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            PCWSTR::null(),
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut hkey,
            None,
        )
        .is_ok()
        {
            if enable {
                if let Ok(exe) = std::env::current_exe() {
                    let cmd = format!("\"{}\"", exe.display());
                    let wide = wide_null(&cmd);
                    let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
                    let _ = RegSetValueExW(hkey, PCWSTR(value.as_ptr()), 0, REG_SZ, Some(bytes));
                }
            } else {
                let _ = RegDeleteValueW(hkey, PCWSTR(value.as_ptr()));
            }
            let _ = RegCloseKey(hkey);
        }
    }
    enable
}

pub struct AudioWaveCapture {
    active: Arc<AtomicBool>,
    levels: Arc<Mutex<[f32; 3]>>,
    worker: Option<thread::JoinHandle<()>>,
}

impl Default for AudioWaveCapture {
    fn default() -> Self {
        Self::new()
    }
}

impl AudioWaveCapture {
    pub fn new() -> Self {
        Self {
            active: Arc::new(AtomicBool::new(false)),
            levels: Arc::new(Mutex::new(WAVE_REST)),
            worker: None,
        }
    }

    pub fn set_running(&mut self, should_run: bool) {
        if should_run && !self.active.load(Ordering::Relaxed) {
            self.active.store(true, Ordering::Relaxed);
            let flag = Arc::clone(&self.active);
            let shared = Arc::clone(&self.levels);
            self.worker = Some(thread::spawn(move || capture_loop(flag, shared)));
        } else if !should_run && self.active.load(Ordering::Relaxed) {
            self.active.store(false, Ordering::Relaxed);
            if let Some(handle) = self.worker.take() {
                let _ = handle.join();
            }
            if let Ok(mut guard) = self.levels.lock() {
                *guard = WAVE_REST;
            }
        }
    }

    pub fn levels(&self) -> [f32; 3] {
        self.levels.lock().map(|g| *g).unwrap_or(WAVE_REST)
    }
}

impl Drop for AudioWaveCapture {
    fn drop(&mut self) {
        self.set_running(false);
    }
}

fn capture_loop(active: Arc<AtomicBool>, shared: Arc<Mutex<[f32; 3]>>) {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let run = || -> Option<()> {
            let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
            let client: IAudioClient = device.Activate(CLSCTX_ALL, None).ok()?;
            let fmt_ptr: *mut WAVEFORMATEX = client.GetMixFormat().ok()?;
            let fmt = *fmt_ptr;
            let channels = fmt.nChannels.max(1) as usize;
            let sample_rate = fmt.nSamplesPerSec as f32;
            let bits = fmt.wBitsPerSample;
            client
                .Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 500_000, 0, fmt_ptr, None)
                .ok()?;
            let capture: IAudioCaptureClient = client.GetService().ok()?;
            client.Start().ok()?;
            let mut spectrum = Spectrum::new(sample_rate);
            let mut mono = Vec::with_capacity(2048);

            while active.load(Ordering::Relaxed) {
                thread::sleep(Duration::from_millis(30));
                mono.clear();
                while let Ok(pkt) = capture.GetNextPacketSize() {
                    if pkt == 0 {
                        break;
                    }
                    let mut buf_ptr = std::ptr::null_mut();
                    let mut frames = 0u32;
                    let mut flags = 0u32;
                    if capture.GetBuffer(&mut buf_ptr, &mut frames, &mut flags, None, None).is_err() {
                        break;
                    }
                    if !buf_ptr.is_null() && frames > 0 && bits == 32 {
                        let floats = std::slice::from_raw_parts(buf_ptr as *const f32, frames as usize * channels);
                        for frame in floats.chunks_exact(channels) {
                            let sum: f32 = frame.iter().copied().sum();
                            mono.push(sum / channels as f32);
                        }
                    }
                    let _ = capture.ReleaseBuffer(frames);
                }
                if !mono.is_empty() {
                    let lv = spectrum.push_mono(&mono);
                    if let Ok(mut guard) = shared.lock() {
                        *guard = lv;
                    }
                }
            }
            let _ = client.Stop();
            Some(())
        };
        let _ = run();
        CoUninitialize();
    }
}
