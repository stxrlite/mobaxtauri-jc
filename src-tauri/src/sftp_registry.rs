//! Per-session SFTP clients that may still be starting.
//!
//! A session's SFTP channel opens after its shell, in the background: on
//! servers that run a second factor inside every session (Duo's login_duo),
//! the SFTP channel waits on that factor too, and the terminal must not wait
//! with it. SFTP commands look sessions up here and wait for one that is
//! still opening instead of failing straight away. On those servers the
//! open can also be deferred until SFTP is first used, so its Duo approval
//! comes when the user asks for files rather than at every login.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{watch, Mutex};

pub const SFTP_NOT_FOUND: &str = "SFTP session not found";
/// Reported for a deferred slot; restart it with `begin_if_deferred`.
pub const SFTP_DEFERRED: &str = "SFTP opens when first used";
/// How long an SFTP command waits for a session that is still opening.
pub const SFTP_READY_WAIT: Duration = Duration::from_secs(90);

enum SftpState<T> {
    Opening,
    Deferred,
    Ready(Arc<T>),
    Failed(String),
}

impl<T> Clone for SftpState<T> {
    fn clone(&self) -> Self {
        match self {
            Self::Opening => Self::Opening,
            Self::Deferred => Self::Deferred,
            Self::Ready(value) => Self::Ready(Arc::clone(value)),
            Self::Failed(message) => Self::Failed(message.clone()),
        }
    }
}

pub struct SftpRegistry<T> {
    slots: Mutex<HashMap<String, watch::Receiver<SftpState<T>>>>,
}

impl<T> Default for SftpRegistry<T> {
    fn default() -> Self {
        Self {
            slots: Mutex::new(HashMap::new()),
        }
    }
}

/// The open in progress for one session; resolve it once.
pub struct SftpOpening<T> {
    sender: watch::Sender<SftpState<T>>,
}

impl<T> SftpOpening<T> {
    pub fn ready(self, value: T) {
        let _ = self.sender.send(SftpState::Ready(Arc::new(value)));
    }

    pub fn failed(self, message: impl Into<String>) {
        let _ = self.sender.send(SftpState::Failed(message.into()));
    }

    /// Leaves the session without SFTP until it is first used.
    pub fn defer(self) {
        let _ = self.sender.send(SftpState::Deferred);
    }

    /// Resolves when the session was removed, so the open can stop early.
    pub async fn abandoned(&self) {
        self.sender.closed().await;
    }
}

impl<T> SftpRegistry<T> {
    /// Starts tracking an open; replaces any previous slot for the session.
    pub async fn begin(&self, session_id: &str) -> SftpOpening<T> {
        let (sender, receiver) = watch::channel(SftpState::Opening);
        self.slots
            .lock()
            .await
            .insert(session_id.to_string(), receiver);
        SftpOpening { sender }
    }

    /// Restarts a deferred slot as opening and hands back the open to run;
    /// `None` when the session is not deferred.
    pub async fn begin_if_deferred(&self, session_id: &str) -> Option<SftpOpening<T>> {
        let mut slots = self.slots.lock().await;
        if !matches!(*slots.get(session_id)?.borrow(), SftpState::Deferred) {
            return None;
        }
        let (sender, receiver) = watch::channel(SftpState::Opening);
        slots.insert(session_id.to_string(), receiver);
        Some(SftpOpening { sender })
    }

    pub async fn remove(&self, session_id: &str) {
        self.slots.lock().await.remove(session_id);
    }

    /// The session's SFTP client, waiting up to `SFTP_READY_WAIT` if it is
    /// still opening.
    pub async fn get(&self, session_id: &str) -> Result<Arc<T>, String> {
        self.get_within(session_id, SFTP_READY_WAIT).await
    }

    pub async fn get_within(&self, session_id: &str, wait: Duration) -> Result<Arc<T>, String> {
        let mut receiver = self
            .slots
            .lock()
            .await
            .get(session_id)
            .cloned()
            .ok_or(SFTP_NOT_FOUND)?;
        let settled = tokio::time::timeout(wait, async {
            loop {
                let state = receiver.borrow_and_update().clone();
                match state {
                    SftpState::Ready(value) => return Ok(value),
                    SftpState::Failed(message) => return Err(message),
                    SftpState::Deferred => return Err(SFTP_DEFERRED.to_string()),
                    SftpState::Opening => {
                        if receiver.changed().await.is_err() {
                            return Err("SFTP stopped before it was ready".to_string());
                        }
                    }
                }
            }
        })
        .await;
        settled.unwrap_or_else(|_| Err("SFTP is still starting; try again shortly".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn unknown_sessions_are_not_found() {
        let registry = SftpRegistry::<String>::default();
        assert_eq!(registry.get("missing").await.unwrap_err(), SFTP_NOT_FOUND);
    }

    #[tokio::test]
    async fn a_waiting_lookup_gets_the_session_once_ready() {
        let registry = Arc::new(SftpRegistry::<String>::default());
        let opening = registry.begin("s1").await;
        let waiter = {
            let registry = Arc::clone(&registry);
            tokio::spawn(async move { registry.get("s1").await })
        };
        tokio::task::yield_now().await;
        opening.ready("client".to_string());
        assert_eq!(*waiter.await.unwrap().unwrap(), "client");
        assert_eq!(*registry.get("s1").await.unwrap(), "client");
    }

    #[tokio::test]
    async fn a_failed_open_reports_its_reason() {
        let registry = SftpRegistry::<String>::default();
        registry
            .begin("s1")
            .await
            .failed("SFTP is off for this session");
        assert_eq!(
            registry.get("s1").await.unwrap_err(),
            "SFTP is off for this session"
        );
    }

    #[tokio::test(start_paused = true)]
    async fn a_slow_open_times_out_for_the_caller() {
        let registry = SftpRegistry::<String>::default();
        let _opening = registry.begin("s1").await;
        let error = registry
            .get_within("s1", Duration::from_secs(5))
            .await
            .unwrap_err();
        assert!(error.contains("still starting"), "{error}");
    }

    #[tokio::test]
    async fn a_dropped_open_does_not_hang_lookups() {
        let registry = SftpRegistry::<String>::default();
        drop(registry.begin("s1").await);
        assert!(registry.get("s1").await.is_err());
    }

    #[tokio::test]
    async fn a_deferred_session_opens_on_first_use() {
        let registry = SftpRegistry::<String>::default();
        assert!(registry.begin_if_deferred("missing").await.is_none());
        let opening = registry.begin("s1").await;
        assert!(
            registry.begin_if_deferred("s1").await.is_none(),
            "still opening"
        );
        opening.defer();
        assert_eq!(registry.get("s1").await.unwrap_err(), SFTP_DEFERRED);

        let reopening = registry.begin_if_deferred("s1").await.expect("deferred");
        assert!(
            registry.begin_if_deferred("s1").await.is_none(),
            "only one opener"
        );
        reopening.ready("client".to_string());
        assert_eq!(*registry.get("s1").await.unwrap(), "client");
        assert!(registry.begin_if_deferred("s1").await.is_none());
    }

    #[tokio::test]
    async fn removing_a_session_abandons_its_open() {
        let registry = SftpRegistry::<String>::default();
        let opening = registry.begin("s1").await;
        registry.remove("s1").await;
        tokio::time::timeout(Duration::from_secs(1), opening.abandoned())
            .await
            .expect("removal is observed");
        assert_eq!(registry.get("s1").await.unwrap_err(), SFTP_NOT_FOUND);
    }
}
