//! Application log setup: what is written to the log file and stdout, and
//! how a panic is recorded before the process goes down.

use std::any::Any;

use log::LevelFilter;
use tauri::plugin::TauriPlugin;
use tauri::Runtime;
use tauri_plugin_log::RotationStrategy;

/// Info and above. Without a level the log plugin records Trace, and the
/// SSH crates trace every packet: dozens of synchronous log writes per
/// keystroke on the task that also carries the session, which showed up as
/// typing lag and as Ctrl+C reaching the shell late.
const LOG_LEVEL: LevelFilter = LevelFilter::Info;

/// Large enough to hold the lines before a crash; one older file is kept so
/// a rotation never wipes them.
const MAX_LOG_FILE_BYTES: u128 = 1024 * 1024;
const KEPT_LOG_FILES: usize = 2;

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri_plugin_log::Builder::new()
        .level(LOG_LEVEL)
        .max_file_size(MAX_LOG_FILE_BYTES)
        .rotation_strategy(RotationStrategy::KeepSome(KEPT_LOG_FILES))
        .build()
}

/// Records panics in the log file. A packaged app has no visible stderr, so
/// without this a crash leaves nothing behind but the OS crash report.
pub fn log_panics() {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let thread = std::thread::current();
        let location = info
            .location()
            .map(|location| format!("{}:{}", location.file(), location.line()))
            .unwrap_or_else(|| "unknown location".to_string());
        log::error!(
            "Panic on thread {} at {location}: {}\n{}",
            thread.name().unwrap_or("unnamed"),
            panic_message(info.payload()),
            std::backtrace::Backtrace::force_capture()
        );
        previous(info);
    }));
}

/// The text a panic was raised with; `panic!` payloads are `&str` or `String`.
fn panic_message(payload: &(dyn Any + Send)) -> &str {
    payload
        .downcast_ref::<&str>()
        .copied()
        .or_else(|| payload.downcast_ref::<String>().map(String::as_str))
        .unwrap_or("non-text panic payload")
}

#[cfg(test)]
mod tests {
    use super::{panic_message, LOG_LEVEL};
    use log::LevelFilter;

    #[test]
    fn reads_static_and_formatted_panic_messages() {
        let literal: Box<dyn std::any::Any + Send> = Box::new("index out of bounds");
        let formatted: Box<dyn std::any::Any + Send> = Box::new(format!("bad value {}", 7));
        assert_eq!(panic_message(literal.as_ref()), "index out of bounds");
        assert_eq!(panic_message(formatted.as_ref()), "bad value 7");
    }

    #[test]
    fn names_payloads_that_are_not_text() {
        let payload: Box<dyn std::any::Any + Send> = Box::new(42_u8);
        assert_eq!(panic_message(payload.as_ref()), "non-text panic payload");
    }

    #[test]
    fn never_records_per_packet_traces() {
        assert!(LOG_LEVEL <= LevelFilter::Info);
    }
}
