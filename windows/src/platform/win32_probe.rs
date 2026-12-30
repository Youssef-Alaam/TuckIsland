use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;

use windows::core::PCWSTR;
use windows::Devices::Radios::{Radio, RadioKind, RadioState};
use windows::Win32::System::Registry::{
    RegGetValueW, HKEY, HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, RRF_RT_REG_BINARY, RRF_RT_REG_SZ,
};

use crate::core::island::SystemSnapshot;
use crate::platform::win32_system::{poll_battery, wide_null, CREATE_NO_WINDOW};

const POWER_SCHEMES: &str = "SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes";
const NIGHT_LIGHT: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\CloudStore\\Store\\DefaultAccount\\Current\\default$windows.data.bluelightreduction.bluelightreductionstate\\windows.data.bluelightreduction.bluelightreductionstate";
const NIGHT_LIGHT_FLAG_OFFSET: usize = 18;
const NIGHT_LIGHT_ON: u8 = 0x15;
const BEST_PERFORMANCE: &str = "ded574b5-45a0-4f42-8737-46345c09c238";
const BEST_EFFICIENCY: &str = "961cc777-2547-4f9d-8174-7d86181b8a7a";

#[derive(Clone, Default)]
pub struct Probed {
    wifi: Option<bool>,
    bluetooth: Option<bool>,
    night_light: bool,
    power_mode: &'static str,
    brightness: Option<Option<f32>>,
}

#[derive(Default)]
pub struct SystemProbe {
    result: Arc<Mutex<Option<Probed>>>,
    busy: Arc<AtomicBool>,
}

impl SystemProbe {
    pub fn request(&self, with_brightness: bool) {
        if self.busy.swap(true, Ordering::AcqRel) {
            return;
        }
        let result = Arc::clone(&self.result);
        let busy = Arc::clone(&self.busy);
        thread::spawn(move || {
            let probed = probe(with_brightness);
            if let Ok(mut slot) = result.lock() {
                *slot = Some(probed);
            }
            busy.store(false, Ordering::Release);
        });
    }

    pub fn take(&self) -> Option<Probed> {
        self.result.lock().ok()?.take()
    }
}

impl Probed {
    pub fn apply(&self, system: &mut SystemSnapshot) {
        if let Some(brightness) = self.brightness {
            system.brightness_available = brightness.is_some();
            system.brightness = brightness.unwrap_or(system.brightness);
        }
        for tile in system.tiles.iter_mut() {
            match tile.id {
                "wifi" => {
                    set_radio(&mut tile.active, &mut tile.available, &mut tile.detail, self.wifi);
                    tile.icon = if tile.active { "wifi" } else { "wifi-off" };
                }
                "bluetooth" => {
                    set_radio(&mut tile.active, &mut tile.available, &mut tile.detail, self.bluetooth)
                }
                "night" => {
                    tile.active = self.night_light;
                    tile.detail = if self.night_light { "On".into() } else { "Off".into() };
                }
                "power" => tile.detail = self.power_mode.into(),
                _ => {}
            }
        }
    }
}

fn set_radio(active: &mut bool, available: &mut bool, detail: &mut String, state: Option<bool>) {
    *available = state.is_some();
    *active = state == Some(true);
    *detail = match state {
        Some(true) => "On".into(),
        Some(false) => "Off".into(),
        None => "Unavailable".into(),
    };
}

fn probe(with_brightness: bool) -> Probed {
    Probed {
        wifi: radio_state(RadioKind::WiFi),
        bluetooth: radio_state(RadioKind::Bluetooth),
        night_light: read_registry(HKEY_CURRENT_USER, NIGHT_LIGHT, "Data")
            .is_some_and(|data| data.get(NIGHT_LIGHT_FLAG_OFFSET) == Some(&NIGHT_LIGHT_ON)),
        power_mode: power_mode(),
        brightness: with_brightness.then(read_brightness),
    }
}

fn radio_state(kind: RadioKind) -> Option<bool> {
    let radios = Radio::GetRadiosAsync().ok()?.get().ok()?;
    let radio = radios.into_iter().find(|radio| radio.Kind().ok() == Some(kind))?;
    Some(radio.State().ok()? == RadioState::On)
}

fn power_mode() -> &'static str {
    let on_battery = matches!(poll_battery(), (Some(_), false));
    let value = if on_battery { "ActiveOverlayDcPowerScheme" } else { "ActiveOverlayAcPowerScheme" };
    let bytes = read_registry(HKEY_LOCAL_MACHINE, POWER_SCHEMES, value).unwrap_or_default();
    let units: Vec<u16> = bytes.chunks_exact(2).map(|b| u16::from_le_bytes([b[0], b[1]])).collect();
    match String::from_utf16_lossy(&units).trim_end_matches('\0').to_ascii_lowercase().as_str() {
        BEST_PERFORMANCE => "Performance",
        BEST_EFFICIENCY => "Efficiency",
        _ => "Balanced",
    }
}

fn read_brightness() -> Option<f32> {
    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightness -ErrorAction Stop | Select-Object -First 1).CurrentBrightness",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    let percent: f32 = String::from_utf8_lossy(&output.stdout).trim().parse().ok()?;
    Some((percent / 100.0).clamp(0.0, 1.0))
}

fn read_registry(root: HKEY, subkey: &str, value: &str) -> Option<Vec<u8>> {
    let subkey = wide_null(subkey);
    let value = wide_null(value);
    let mut data = vec![0u8; 1024];
    let mut size = data.len() as u32;
    let status = unsafe {
        RegGetValueW(
            root,
            PCWSTR(subkey.as_ptr()),
            PCWSTR(value.as_ptr()),
            RRF_RT_REG_BINARY | RRF_RT_REG_SZ,
            None,
            Some(data.as_mut_ptr() as *mut _),
            Some(&mut size),
        )
    };
    status.is_ok().then(|| {
        data.truncate(size as usize);
        data
    })
}
