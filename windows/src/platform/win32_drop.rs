use std::cell::Cell;
use std::sync::mpsc::Sender;

use windows::core::{implement, w, Result};
use windows::Win32::Foundation::{HWND, LPARAM, POINTL, WPARAM};
use windows::Win32::System::Com::{IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL};
use windows::Win32::System::DataExchange::RegisterClipboardFormatW;
use windows::Win32::System::Memory::{GlobalLock, GlobalSize, GlobalUnlock};
use windows::Win32::System::Ole::{
    IDropTarget, IDropTarget_Impl, ReleaseStgMedium, CF_HDROP, CF_UNICODETEXT, DROPEFFECT,
    DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE,
};
use windows::Win32::System::SystemServices::MODIFIERKEYS_FLAGS;
use windows::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows::Win32::UI::WindowsAndMessaging::PostMessageW;

use crate::core::collections::{classify_drop, DropAction};

pub enum DropEvent {
    Over(Option<DropAction>),
    Dropped(DropAction),
}

#[implement(IDropTarget)]
pub struct IslandDropTarget {
    pub hwnd: HWND,
    pub message: u32,
    pub events: Sender<DropEvent>,
    pub accepts: Cell<bool>,
}

impl IslandDropTarget_Impl {
    fn answer(&self, offered: DROPEFFECT) -> DROPEFFECT {
        if self.accepts.get() { allowed(offered) } else { DROPEFFECT_NONE }
    }

    fn tell(&self, event: DropEvent) {
        let _ = self.events.send(event);
        unsafe {
            let _ = PostMessageW(self.hwnd, self.message, WPARAM(0), LPARAM(0));
        }
    }
}

fn allowed(offered: DROPEFFECT) -> DROPEFFECT {
    if offered.0 & DROPEFFECT_COPY.0 != 0 {
        DROPEFFECT_COPY
    } else if offered.0 & DROPEFFECT_LINK.0 != 0 {
        DROPEFFECT_LINK
    } else {
        DROPEFFECT_NONE
    }
}

fn format_of(id: u16) -> FORMATETC {
    FORMATETC {
        cfFormat: id,
        ptd: std::ptr::null_mut(),
        dwAspect: DVASPECT_CONTENT.0,
        lindex: -1,
        tymed: TYMED_HGLOBAL.0 as u32,
    }
}

fn read_paths(data: &IDataObject) -> Vec<String> {
    unsafe {
        let Ok(mut medium) = data.GetData(&format_of(CF_HDROP.0)) else { return Vec::new() };
        let hdrop = HDROP(medium.u.hGlobal.0);
        let count = DragQueryFileW(hdrop, u32::MAX, None);
        let paths = (0..count)
            .map(|i| {
                let len = DragQueryFileW(hdrop, i, None) as usize;
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(hdrop, i, Some(&mut buf));
                String::from_utf16_lossy(&buf[..len])
            })
            .collect();
        ReleaseStgMedium(&mut medium);
        paths
    }
}

fn read_text(data: &IDataObject) -> String {
    unsafe {
        let url = RegisterClipboardFormatW(w!("UniformResourceLocatorW")) as u16;
        for id in [url, CF_UNICODETEXT.0] {
            let Ok(mut medium) = data.GetData(&format_of(id)) else { continue };
            let handle = medium.u.hGlobal;
            let units = GlobalLock(handle) as *const u16;
            let text = if units.is_null() {
                String::new()
            } else {
                let slice = std::slice::from_raw_parts(units, GlobalSize(handle) / 2);
                let len = slice.iter().position(|&u| u == 0).unwrap_or(slice.len());
                String::from_utf16_lossy(&slice[..len])
            };
            let _ = GlobalUnlock(handle);
            ReleaseStgMedium(&mut medium);
            if !text.trim().is_empty() {
                return text;
            }
        }
        String::new()
    }
}

fn action_of(data: Option<&IDataObject>) -> Option<DropAction> {
    let data = data?;
    classify_drop(&read_paths(data), &read_text(data))
}

#[allow(non_snake_case)]
impl IDropTarget_Impl for IslandDropTarget_Impl {
    fn DragEnter(&self, data: Option<&IDataObject>, _: MODIFIERKEYS_FLAGS, _: &POINTL, effect: *mut DROPEFFECT) -> Result<()> {
        let action = action_of(data);
        self.accepts.set(action.is_some());
        unsafe { *effect = self.answer(*effect) };
        self.tell(DropEvent::Over(action));
        Ok(())
    }

    fn DragOver(&self, _: MODIFIERKEYS_FLAGS, _: &POINTL, effect: *mut DROPEFFECT) -> Result<()> {
        unsafe { *effect = self.answer(*effect) };
        Ok(())
    }

    fn DragLeave(&self) -> Result<()> {
        self.tell(DropEvent::Over(None));
        Ok(())
    }

    fn Drop(&self, data: Option<&IDataObject>, _: MODIFIERKEYS_FLAGS, _: &POINTL, effect: *mut DROPEFFECT) -> Result<()> {
        let action = action_of(data);
        self.accepts.set(action.is_some());
        unsafe { *effect = self.answer(*effect) };
        self.tell(match action {
            Some(action) => DropEvent::Dropped(action),
            None => DropEvent::Over(None),
        });
        Ok(())
    }
}
