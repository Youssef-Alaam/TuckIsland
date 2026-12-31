use std::ffi::{c_void, OsStr};
use std::fs;
use std::os::windows::ffi::OsStrExt;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use windows::core::PCWSTR;
use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
use windows::Win32::Networking::WinHttp::{
    WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest, WinHttpQueryHeaders,
    WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest, WinHttpSetOption,
    WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, WINHTTP_FLAG_SECURE,
    WINHTTP_OPTION_REDIRECT_POLICY, WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP,
    WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_STATUS_CODE,
};
use windows::Win32::UI::WindowsAndMessaging::PostMessageW;

use crate::core::updater::{
    app_version, is_allowed_download_url, parse_https_url, parse_release_json, parse_sha256sums,
    verify_sha256, RELEASE_API_URL, WINDOWS_ASSET_NAME,
};

const MAX_META_BYTES: usize = 512 * 1024;
const MAX_EXE_BYTES: usize = 64 * 1024 * 1024;
const MIN_EXE_BYTES: usize = 64 * 1024;

fn wide_null(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain(std::iter::once(0)).collect()
}

struct WinHttpHandle(*mut c_void);

impl Drop for WinHttpHandle {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe {
                let _ = WinHttpCloseHandle(self.0);
            }
        }
    }
}

fn https_get(url: &str, accept_json: bool, max_bytes: usize) -> Option<Vec<u8>> {
    if !is_allowed_download_url(url) {
        return None;
    }
    let (host, port, path) = parse_https_url(url)?;
    let agent = wide_null(&format!("TuckIsland/{}", app_version()));
    let w_host = wide_null(&host);
    let w_verb = wide_null("GET");
    let w_path = wide_null(&path);
    let headers_w: Vec<u16> = if accept_json {
        OsStr::new("Accept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\n")
            .encode_wide()
            .collect()
    } else {
        Vec::new()
    };

    unsafe {
        let mut session_ptr = WinHttpOpen(
            PCWSTR(agent.as_ptr()),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            PCWSTR::null(),
            PCWSTR::null(),
            0,
        );
        if session_ptr.is_null() {
            session_ptr = WinHttpOpen(
                PCWSTR(agent.as_ptr()),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                PCWSTR::null(),
                PCWSTR::null(),
                0,
            );
        }
        if session_ptr.is_null() {
            return None;
        }
        let session = WinHttpHandle(session_ptr);

        let policy = WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP.to_ne_bytes();
        let _ = WinHttpSetOption(Some(session.0), WINHTTP_OPTION_REDIRECT_POLICY, Some(&policy));

        let connect_ptr = WinHttpConnect(session.0, PCWSTR(w_host.as_ptr()), port, 0);
        if connect_ptr.is_null() {
            return None;
        }
        let connect = WinHttpHandle(connect_ptr);

        let req_ptr = WinHttpOpenRequest(
            connect.0,
            PCWSTR(w_verb.as_ptr()),
            PCWSTR(w_path.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        );
        if req_ptr.is_null() {
            return None;
        }
        let request = WinHttpHandle(req_ptr);

        let hdr_opt = if headers_w.is_empty() {
            None
        } else {
            Some(headers_w.as_slice())
        };
        WinHttpSendRequest(request.0, hdr_opt, None, 0, 0, 0).ok()?;
        WinHttpReceiveResponse(request.0, std::ptr::null_mut()).ok()?;

        let mut status_code: u32 = 0;
        let mut status_len: u32 = std::mem::size_of::<u32>() as u32;
        let mut index: u32 = 0;
        WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            PCWSTR::null(),
            Some(&mut status_code as *mut u32 as *mut c_void),
            &mut status_len,
            &mut index,
        )
        .ok()?;
        if status_code != 200 {
            return None;
        }

        let mut out = Vec::new();
        let mut buf = [0u8; 32 * 1024];
        loop {
            let mut read: u32 = 0;
            WinHttpReadData(
                request.0,
                buf.as_mut_ptr() as *mut c_void,
                buf.len() as u32,
                &mut read,
            )
            .ok()?;
            if read == 0 {
                break;
            }
            if out.len().saturating_add(read as usize) > max_bytes {
                return None;
            }
            out.extend_from_slice(&buf[..read as usize]);
        }
        Some(out)
    }
}

fn sibling_path(exe: &Path, suffix: &str) -> PathBuf {
    let mut name = exe.as_os_str().to_os_string();
    name.push(suffix);
    PathBuf::from(name)
}

pub fn cleanup_previous_binary() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let old = sibling_path(&exe, ".old");
    if !old.exists() {
        return;
    }
    for _ in 0..6 {
        if fs::remove_file(&old).is_ok() || !old.exists() {
            break;
        }
        thread::sleep(Duration::from_millis(150));
    }
}

pub fn check_and_stage_update() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let meta_bytes = https_get(RELEASE_API_URL, true, MAX_META_BYTES)?;
    let meta_text = String::from_utf8(meta_bytes).ok()?;
    let candidate = parse_release_json(&meta_text, app_version())?;

    let sums_bytes = https_get(&candidate.checksums_url, false, MAX_META_BYTES)?;
    let sums_text = String::from_utf8(sums_bytes).ok()?;
    let expected_hash = parse_sha256sums(&sums_text, WINDOWS_ASSET_NAME)?;

    let bin_bytes = https_get(&candidate.exe_url, false, MAX_EXE_BYTES)?;
    if bin_bytes.len() < MIN_EXE_BYTES || !bin_bytes.starts_with(b"MZ") {
        return None;
    }
    if !verify_sha256(&bin_bytes, &expected_hash) {
        return None;
    }

    let staged = sibling_path(&exe, ".new");
    let backup = sibling_path(&exe, ".old");
    let _ = fs::remove_file(&staged);
    if fs::write(&staged, &bin_bytes).is_err() {
        let _ = fs::remove_file(&staged);
        return None;
    }
    let _ = fs::remove_file(&backup);
    if fs::rename(&exe, &backup).is_err() {
        let _ = fs::remove_file(&staged);
        return None;
    }
    if fs::rename(&staged, &exe).is_err() {
        let _ = fs::rename(&backup, &exe);
        let _ = fs::remove_file(&staged);
        return None;
    }
    Some(exe)
}

pub fn relaunch_current_exe() {
    if let Ok(exe) = std::env::current_exe() {
        let _ = Command::new(exe).spawn();
    }
}

#[derive(Default)]
pub struct AutoUpdater {
    in_flight: Arc<AtomicBool>,
}

impl AutoUpdater {
    pub fn trigger(&self, hwnd: HWND, ready_msg: u32) {
        if self.in_flight.swap(true, Ordering::AcqRel) {
            return;
        }
        let flag = Arc::clone(&self.in_flight);
        let hwnd_raw = hwnd.0 as usize;
        thread::spawn(move || {
            let ready = check_and_stage_update().is_some();
            flag.store(false, Ordering::Release);
            if ready {
                unsafe {
                    let _ = PostMessageW(HWND(hwnd_raw as *mut c_void), ready_msg, WPARAM(0), LPARAM(0));
                }
            }
        });
    }
}
