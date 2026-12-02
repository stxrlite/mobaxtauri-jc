//! Recent shell output per session, so a terminal that attaches to a live
//! session (a pop-out window or a docked-back tab) shows what was already
//! on screen instead of starting blank.
//!
//! Every chunk gets a sequence number from one counter shared by all
//! sessions. An attaching terminal replays the snapshot and then skips live
//! chunks numbered at or below it, so nothing is lost or shown twice, and a
//! reconnected session never reuses numbers from before.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use serde::Serialize;

/// Output kept per session: several screens of scrollback.
const KEEP_BYTES: usize = 256 * 1024;
/// Trimming waits for this much extra, so busy output does not shift the
/// buffer on every chunk.
const TRIM_SLACK_BYTES: usize = 64 * 1024;

/// One piece of shell output as emitted on `ssh-data-<sessionId>`, or a
/// session's whole replay, numbered like the last chunk it contains.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct TerminalChunk {
    pub seq: u64,
    pub data: String,
}

#[derive(Default)]
struct State {
    next_seq: u64,
    sessions: HashMap<String, Buffer>,
}

#[derive(Default)]
struct Buffer {
    seq: u64,
    data: String,
}

#[derive(Clone, Default)]
pub struct TerminalReplay {
    state: Arc<Mutex<State>>,
}

impl TerminalReplay {
    /// Keeps `data` for the session and returns it numbered for emitting.
    pub fn record(&self, session_id: &str, data: String) -> TerminalChunk {
        let mut state = self.lock();
        state.next_seq += 1;
        let seq = state.next_seq;
        let buffer = state.sessions.entry(session_id.to_string()).or_default();
        buffer.seq = seq;
        buffer.data.push_str(&data);
        if buffer.data.len() > KEEP_BYTES + TRIM_SLACK_BYTES {
            trim_to_recent(&mut buffer.data, KEEP_BYTES);
        }
        TerminalChunk { seq, data }
    }

    /// Everything kept for the session; empty with sequence 0 when nothing
    /// was recorded.
    pub fn snapshot(&self, session_id: &str) -> TerminalChunk {
        self.lock()
            .sessions
            .get(session_id)
            .map(|buffer| TerminalChunk {
                seq: buffer.seq,
                data: buffer.data.clone(),
            })
            .unwrap_or(TerminalChunk {
                seq: 0,
                data: String::new(),
            })
    }

    pub fn remove(&self, session_id: &str) {
        self.lock().sessions.remove(session_id);
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

/// Drops the oldest output so at most `keep` bytes remain, starting the
/// kept part at a new line when one is near, so the replay does not begin
/// inside a half line or an escape sequence.
fn trim_to_recent(data: &mut String, keep: usize) {
    if data.len() <= keep {
        return;
    }
    let mut cut = data.len() - keep;
    while !data.is_char_boundary(cut) {
        cut += 1;
    }
    let start = data[cut..]
        .find('\n')
        .map_or(cut, |offset| cut + offset + 1);
    data.drain(..start);
}

#[cfg(test)]
mod tests {
    use super::{trim_to_recent, TerminalChunk, TerminalReplay, KEEP_BYTES, TRIM_SLACK_BYTES};

    #[test]
    fn replays_what_a_session_printed() {
        let replay = TerminalReplay::default();
        replay.record("a", "login\r\n".into());
        let last = replay.record("a", "$ ".into());
        assert_eq!(
            replay.snapshot("a"),
            TerminalChunk {
                seq: last.seq,
                data: "login\r\n$ ".into()
            }
        );
    }

    #[test]
    fn numbers_chunks_across_sessions_without_reuse() {
        let replay = TerminalReplay::default();
        let first = replay.record("a", "x".into());
        let other = replay.record("b", "y".into());
        replay.remove("a");
        let reconnected = replay.record("a", "z".into());
        assert!(first.seq < other.seq && other.seq < reconnected.seq);
        assert_eq!(replay.snapshot("a").data, "z");
    }

    #[test]
    fn has_nothing_for_unknown_or_removed_sessions() {
        let replay = TerminalReplay::default();
        replay.record("a", "secret output".into());
        replay.remove("a");
        let empty = TerminalChunk {
            seq: 0,
            data: String::new(),
        };
        assert_eq!(replay.snapshot("a"), empty);
        assert_eq!(replay.snapshot("missing"), empty);
    }

    #[test]
    fn keeps_only_recent_output() {
        let replay = TerminalReplay::default();
        let line = format!("{}\n", "x".repeat(99));
        for _ in 0..(KEEP_BYTES + TRIM_SLACK_BYTES) / line.len() + 10 {
            replay.record("a", line.clone());
        }
        let kept = replay.snapshot("a").data;
        assert!(kept.len() <= KEEP_BYTES + TRIM_SLACK_BYTES);
        assert!(kept.len() >= KEEP_BYTES - line.len());
        assert!(kept.starts_with('x'));
    }

    #[test]
    fn trims_at_a_line_start_and_a_character_boundary() {
        let mut data = String::from("old line\nnew line\n");
        trim_to_recent(&mut data, 12);
        assert_eq!(data, "new line\n");

        let mut wide = "é".repeat(10);
        trim_to_recent(&mut wide, 5);
        assert_eq!(wide, "éé");
    }
}
