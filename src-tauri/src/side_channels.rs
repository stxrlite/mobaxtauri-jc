//! Whether a session may open SSH channels besides its shell.
//!
//! The app opens extra channels for SFTP, OS detection, and health metrics.
//! Servers that run Duo inside every session (`login_duo` as a ForceCommand)
//! challenge each of those channels again, so a single login raised several
//! Duo prompts. Such a session opens no extra channels on its own: SFTP
//! waits until the user first uses it (one Duo approval then), and health
//! polling and OS detection are skipped. That applies when the user set it,
//! or once the shell prints a Duo login banner. Extra channels wait a short
//! grace period after the shell opens so the banner can arrive first.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::Notify;
use tokio::time::Instant;

/// Emitted with the session id when a session switches to its shell only.
pub const SINGLE_CHANNEL_EVENT: &str = "ssh-single-channel";
/// How long extra channels wait after the shell opens for a Duo banner.
pub const BANNER_GRACE: Duration = Duration::from_millis(2500);
/// How much early shell output is scanned for a banner.
pub const BANNER_SCAN_BYTES: usize = 8 * 1024;
/// Error returned to work that needs an extra channel on such a session.
pub const SINGLE_CHANNEL_REFUSAL: &str =
    "Skipped because the server asks for Duo on every new channel";

#[derive(Clone, Default)]
pub struct SideChannelPolicy {
    sessions: Arc<Mutex<HashMap<String, Entry>>>,
}

#[derive(Default)]
struct Entry {
    shell_ready_at: Option<Instant>,
    single_channel: bool,
    changed: Arc<Notify>,
}

impl SideChannelPolicy {
    fn with_entry<T>(&self, session_id: &str, update: impl FnOnce(&mut Entry) -> T) -> T {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        update(sessions.entry(session_id.to_string()).or_default())
    }

    /// Starts the banner grace period once the shell is open.
    /// `single_channel` is the session's saved setting.
    pub fn shell_ready(&self, session_id: &str, single_channel: bool) {
        self.with_entry(session_id, |entry| {
            entry.shell_ready_at = Some(Instant::now());
            entry.single_channel |= single_channel;
            entry.changed.notify_waiters();
        });
    }

    /// Keeps the session to its shell. Returns true the first time.
    pub fn mark_single_channel(&self, session_id: &str) -> bool {
        self.with_entry(session_id, |entry| {
            let newly = !entry.single_channel;
            entry.single_channel = true;
            entry.changed.notify_waiters();
            newly
        })
    }

    pub fn remove(&self, session_id: &str) {
        let mut sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(entry) = sessions.remove(session_id) {
            entry.changed.notify_waiters();
        }
    }

    /// Waits out the banner grace period, then says whether the session may
    /// open extra channels. Sessions this policy does not track may.
    pub async fn allows_extra_channels(&self, session_id: &str) -> bool {
        loop {
            let (wait, changed) = {
                let sessions = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
                let Some(entry) = sessions.get(session_id) else {
                    return true;
                };
                if entry.single_channel {
                    return false;
                }
                let wait = match entry.shell_ready_at {
                    Some(ready_at) => BANNER_GRACE.saturating_sub(ready_at.elapsed()),
                    None => BANNER_GRACE,
                };
                if wait.is_zero() {
                    return true;
                }
                (wait, Arc::clone(&entry.changed))
            };
            tokio::select! {
                _ = tokio::time::sleep(wait) => {}
                _ = changed.notified() => {}
            }
        }
    }
}

/// Recognizes the banner Duo Unix prints before asking for a factor.
pub fn shows_duo_login(output: &str) -> bool {
    let lower = output.to_lowercase();
    lower.contains("duo two-factor login")
        || (lower.contains("duo push") && lower.contains("passcode"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_duo_login_banners() {
        assert!(shows_duo_login(
            "Duo two-factor login for administrator\r\n\r\nEnter a passcode or select one"
        ));
        assert!(shows_duo_login(
            " 1. Duo Push to XXX-XXX-0427\r\nPasscode or option (1-4): "
        ));
        assert!(!shows_duo_login(
            "Welcome to Ubuntu 24.04 LTS\r\nroot@vps:~# "
        ));
        assert!(!shows_duo_login("Last login: Mon Dec  1 from 10.0.0.2"));
    }

    #[tokio::test]
    async fn untracked_sessions_may_open_channels() {
        assert!(
            SideChannelPolicy::default()
                .allows_extra_channels("s1")
                .await
        );
    }

    #[tokio::test(start_paused = true)]
    async fn extra_channels_wait_out_the_grace_period() {
        let policy = SideChannelPolicy::default();
        policy.shell_ready("s1", false);
        let started = Instant::now();
        assert!(policy.allows_extra_channels("s1").await);
        assert!(started.elapsed() >= BANNER_GRACE);
    }

    #[tokio::test(start_paused = true)]
    async fn a_banner_during_the_grace_period_refuses_at_once() {
        let policy = SideChannelPolicy::default();
        policy.shell_ready("s1", false);
        let waiter = {
            let policy = policy.clone();
            tokio::spawn(async move { policy.allows_extra_channels("s1").await })
        };
        tokio::time::sleep(Duration::from_millis(300)).await;
        assert!(policy.mark_single_channel("s1"));
        assert!(
            !policy.mark_single_channel("s1"),
            "only the first mark is new"
        );
        assert!(!waiter.await.unwrap());
    }

    #[tokio::test]
    async fn the_saved_setting_refuses_without_waiting() {
        let policy = SideChannelPolicy::default();
        policy.shell_ready("s1", true);
        assert!(!policy.allows_extra_channels("s1").await);
    }

    #[tokio::test]
    async fn a_banner_seen_before_the_shell_was_ready_is_kept() {
        let policy = SideChannelPolicy::default();
        policy.mark_single_channel("s1");
        policy.shell_ready("s1", false);
        assert!(!policy.allows_extra_channels("s1").await);
        policy.remove("s1");
        assert!(policy.allows_extra_channels("s1").await);
    }
}
