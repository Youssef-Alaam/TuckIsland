#![cfg_attr(windows, windows_subsystem = "windows")]

fn main() {
    if let Err(err) = tuck_island::platform::run() {
        eprintln!("{err}");
        std::process::exit(1);
    }
}
