//! Keyboard-interactive authentication prompt bridge.
//!
//! Rust owns the SSH handshake, but the user types OTP/password responses in
//! the webview. The service parks a pending prompt per session, emits a
//! `ssh-auth-prompt` event, and waits for `ssh_auth_respond` or
//! `ssh_auth_cancel`. Responses are never logged or persisted.
//!
//! While a session is in its interactive phase (waiting on the user, or on
//! the server after a response, such as a Duo push awaiting approval) the
//! service marks it interactive so the connection timeout pauses, and
//! `ssh_auth_cancel` can abort the wait.

use serde::Serialize;
use std::collections::HashMap;
use std::future::Future;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Runtime};
use tokio::sync::{oneshot, Mutex, Notify};
use tokio::time::{timeout, Duration};

pub const SSH_AUTH_PROMPT_EVENT: &str = "ssh-auth-prompt";
const AUTH_PROMPT_TIMEOUT: Duration = Duration::from_secs(120);
/// Longest wait for the server after a response. Duo push and phone call
/// approvals time out server-side after about a minute.
pub const INTERACTIVE_REPLY_TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshAuthPromptField {
    pub prompt: String,
    /// `false` means the UI must mask the input (OTP/password).
    pub echo: bool,
}

/// A second factor offered by a Duo challenge.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DuoFactorKind {
    Push,
    Phone,
    Sms,
    Other,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuoFactor {
    /// What to answer to choose this factor, e.g. `"1"`.
    pub option: String,
    pub kind: DuoFactorKind,
    /// The server's description, e.g. `Duo Push to XXX-XXX-1234`.
    pub label: String,
}

/// A recognized Duo Unix (`pam_duo` / `login_duo`) challenge.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DuoChallenge {
    pub factors: Vec<DuoFactor>,
    /// Whether the prompt also accepts a typed passcode.
    pub accepts_passcode: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshAuthPromptEvent {
    pub session_id: String,
    pub name: String,
    pub instructions: String,
    pub prompts: Vec<SshAuthPromptField>,
    /// Set when the round is a Duo challenge, so the UI can offer factors.
    pub duo: Option<DuoChallenge>,
}

/// Recognizes a Duo challenge: a single prompt asking for a passcode or an
/// option, in a round whose text mentions Duo. Factors are the numbered
/// lines (`1. Duo Push to ...`) in the name, instructions, or prompt.
pub fn detect_duo(
    name: &str,
    instructions: &str,
    prompts: &[SshAuthPromptField],
) -> Option<DuoChallenge> {
    let [field] = prompts else {
        return None;
    };
    let prompt = field.prompt.to_lowercase();
    let accepts_passcode = prompt.contains("passcode");
    if !accepts_passcode && !prompt.contains("option") {
        return None;
    }
    let text = format!("{name}\n{instructions}\n{}", field.prompt);
    if !text.to_lowercase().contains("duo") {
        return None;
    }
    Some(DuoChallenge {
        factors: text.lines().filter_map(parse_duo_factor).collect(),
        accepts_passcode,
    })
}

fn parse_duo_factor(line: &str) -> Option<DuoFactor> {
    let (number, label) = line.trim().split_once(". ")?;
    let label = label.trim();
    if number.is_empty()
        || number.len() > 2
        || !number.chars().all(|c| c.is_ascii_digit())
        || label.is_empty()
    {
        return None;
    }
    let lower = label.to_lowercase();
    let kind = if lower.contains("push") {
        DuoFactorKind::Push
    } else if lower.contains("phone call") || lower.starts_with("call") {
        DuoFactorKind::Phone
    } else if lower.contains("sms") || lower.contains("text message") {
        DuoFactorKind::Sms
    } else {
        DuoFactorKind::Other
    };
    Some(DuoFactor {
        option: number.to_string(),
        kind,
        label: label.to_string(),
    })
}

#[derive(Clone, Default)]
pub struct AuthPromptService {
    pending: Arc<Mutex<HashMap<String, PendingPrompt>>>,
    /// Sessions in their interactive phase, with a signal that aborts it.
    interactive: Arc<std::sync::Mutex<HashMap<String, Arc<Notify>>>>,
}

/// Marks a session interactive until dropped.
pub struct InteractiveGuard {
    interactive: Arc<std::sync::Mutex<HashMap<String, Arc<Notify>>>>,
    session_id: String,
    cancel: Arc<Notify>,
}

impl InteractiveGuard {
    /// Awaits a server reply, bounded by `INTERACTIVE_REPLY_TIMEOUT` and
    /// abandoned when the user cancels.
    pub async fn server_reply<T, E: std::fmt::Display>(
        &self,
        reply: impl Future<Output = Result<T, E>>,
    ) -> Result<T, String> {
        tokio::select! {
            result = timeout(INTERACTIVE_REPLY_TIMEOUT, reply) => match result {
                Ok(Ok(value)) => Ok(value),
                Ok(Err(error)) => Err(format!("Keyboard-interactive authentication failed: {error}")),
                Err(_) => Err("Timed out waiting for the server to finish sign-in".into()),
            },
            _ = self.cancel.notified() => Err("Authentication prompt cancelled".into()),
        }
    }
}

impl Drop for InteractiveGuard {
    fn drop(&mut self) {
        if let Ok(mut interactive) = self.interactive.lock() {
            interactive.remove(&self.session_id);
        }
    }
}

struct PendingPrompt {
    expected: usize,
    sender: oneshot::Sender<AuthPromptResponse>,
}

enum AuthPromptResponse {
    Responses(Vec<String>),
    Cancelled,
}

impl AuthPromptService {
    /// Enters the interactive phase for a session; the connection timeout
    /// pauses until the guard drops.
    pub fn begin_interactive(&self, session_id: &str) -> InteractiveGuard {
        let cancel = Arc::new(Notify::new());
        if let Ok(mut interactive) = self.interactive.lock() {
            interactive.insert(session_id.to_string(), cancel.clone());
        }
        InteractiveGuard {
            interactive: self.interactive.clone(),
            session_id: session_id.to_string(),
            cancel,
        }
    }

    pub fn is_interactive(&self, session_id: &str) -> bool {
        self.interactive
            .lock()
            .map(|interactive| interactive.contains_key(session_id))
            .unwrap_or(false)
    }

    fn abort_interactive(&self, session_id: Option<&str>) {
        if let Ok(interactive) = self.interactive.lock() {
            for (id, cancel) in interactive.iter() {
                if session_id.is_none_or(|target| target == id) {
                    // notify_one stores a permit, so a wait that starts
                    // right after the cancel still sees it.
                    cancel.notify_one();
                }
            }
        }
    }

    /// Ask the webview for one keyboard-interactive round and wait for the
    /// answer. A second request for the same session cancels the first.
    pub async fn request<R: Runtime>(
        &self,
        app_handle: &AppHandle<R>,
        session_id: &str,
        name: String,
        instructions: String,
        prompts: Vec<SshAuthPromptField>,
    ) -> Result<Vec<String>, String> {
        let (sender, receiver) = oneshot::channel();
        {
            let mut pending = self.pending.lock().await;
            if let Some(previous) = pending.remove(session_id) {
                let _ = previous.sender.send(AuthPromptResponse::Cancelled);
            }
            pending.insert(
                session_id.to_string(),
                PendingPrompt {
                    expected: prompts.len(),
                    sender,
                },
            );
        }

        let duo = detect_duo(&name, &instructions, &prompts);
        let event = SshAuthPromptEvent {
            session_id: session_id.to_string(),
            name,
            instructions,
            prompts,
            duo,
        };
        if let Err(error) = app_handle.emit(SSH_AUTH_PROMPT_EVENT, event) {
            self.pending.lock().await.remove(session_id);
            return Err(format!("Failed to request authentication input: {error}"));
        }

        match timeout(AUTH_PROMPT_TIMEOUT, receiver).await {
            Ok(Ok(AuthPromptResponse::Responses(responses))) => Ok(responses),
            Ok(Ok(AuthPromptResponse::Cancelled)) => Err("Authentication prompt cancelled".into()),
            Ok(Err(_)) => Err("Authentication prompt closed unexpectedly".into()),
            Err(_) => {
                self.pending.lock().await.remove(session_id);
                Err("Authentication prompt timed out".into())
            }
        }
    }

    pub async fn respond(&self, session_id: &str, responses: Vec<String>) -> Result<(), String> {
        let pending = {
            let mut pending = self.pending.lock().await;
            let expected = pending
                .get(session_id)
                .map(|entry| entry.expected)
                .ok_or("No authentication prompt is pending")?;
            if responses.len() != expected {
                return Err(format!(
                    "Expected {expected} authentication responses, got {}",
                    responses.len()
                ));
            }
            pending
                .remove(session_id)
                .ok_or("No authentication prompt is pending")?
        };
        pending
            .sender
            .send(AuthPromptResponse::Responses(responses))
            .map_err(|_| "Authentication prompt is no longer waiting".to_string())
    }

    /// Cancels a pending prompt, and aborts a session still waiting on the
    /// server after a response (for example an unapproved Duo push).
    pub async fn cancel(&self, session_id: &str) -> Result<(), String> {
        self.abort_interactive(Some(session_id));
        let pending = self.pending.lock().await.remove(session_id);
        match pending {
            Some(pending) => pending
                .sender
                .send(AuthPromptResponse::Cancelled)
                .map_err(|_| "Authentication prompt is no longer waiting".to_string()),
            None => Ok(()),
        }
    }

    pub async fn cancel_all(&self) {
        self.abort_interactive(None);
        let pending = std::mem::take(&mut *self.pending.lock().await);
        for entry in pending.into_values() {
            let _ = entry.sender.send(AuthPromptResponse::Cancelled);
        }
    }

    pub async fn is_pending(&self, session_id: &str) -> bool {
        self.pending.lock().await.contains_key(session_id)
    }
}

#[cfg(test)]
mod tests {
    use super::{detect_duo, AuthPromptService, DuoFactorKind, SshAuthPromptField};
    use std::time::Duration;

    fn field(prompt: &str, echo: bool) -> Vec<SshAuthPromptField> {
        vec![SshAuthPromptField {
            prompt: prompt.to_string(),
            echo,
        }]
    }

    const DUO_INSTRUCTIONS: &str = "Duo two-factor login for jdoe\n\n\
        Enter a passcode or select one of the following options:\n\n \
        1. Duo Push to XXX-XXX-1234\n \
        2. Phone call to XXX-XXX-1234\n \
        3. SMS passcodes to XXX-XXX-1234 (next code starts with: 2)\n";

    #[test]
    fn detects_a_duo_challenge_and_its_factors() {
        let duo = detect_duo(
            "",
            DUO_INSTRUCTIONS,
            &field("Passcode or option (1-3): ", true),
        )
        .expect("Duo challenge");
        assert!(duo.accepts_passcode);
        let kinds: Vec<_> = duo
            .factors
            .iter()
            .map(|f| (f.option.as_str(), f.kind))
            .collect();
        assert_eq!(
            kinds,
            vec![
                ("1", DuoFactorKind::Push),
                ("2", DuoFactorKind::Phone),
                ("3", DuoFactorKind::Sms)
            ]
        );
        assert_eq!(duo.factors[0].label, "Duo Push to XXX-XXX-1234");
    }

    #[test]
    fn detects_factors_listed_inside_the_prompt_text() {
        let prompt = format!("{DUO_INSTRUCTIONS}\nPasscode or option (1-3): ");
        let duo = detect_duo("", "", &field(&prompt, true)).expect("Duo challenge");
        assert_eq!(duo.factors.len(), 3);
    }

    #[test]
    fn accepts_a_passcode_only_duo_prompt() {
        let duo = detect_duo("Duo Security", "", &field("Passcode: ", false)).expect("Duo");
        assert!(duo.factors.is_empty());
        assert!(duo.accepts_passcode);
    }

    #[test]
    fn ignores_prompts_that_are_not_duo() {
        assert!(detect_duo("", "", &field("Verification code: ", false)).is_none());
        assert!(detect_duo("", "1. Read the rules", &field("Password: ", false)).is_none());
        let two = vec![
            SshAuthPromptField {
                prompt: "Duo passcode: ".into(),
                echo: false,
            },
            SshAuthPromptField {
                prompt: "Password: ".into(),
                echo: false,
            },
        ];
        assert!(detect_duo("", "", &two).is_none());
    }

    #[test]
    fn interactive_guard_marks_and_clears_the_session() {
        let service = AuthPromptService::default();
        let guard = service.begin_interactive("session-1");
        assert!(service.is_interactive("session-1"));
        assert!(!service.is_interactive("session-2"));
        drop(guard);
        assert!(!service.is_interactive("session-1"));
    }

    #[tokio::test]
    async fn cancel_aborts_a_wait_for_the_server() {
        let service = AuthPromptService::default();
        let guard = service.begin_interactive("session-1");
        service.cancel("session-1").await.unwrap();
        let never = std::future::pending::<Result<(), String>>();
        let error = tokio::time::timeout(Duration::from_secs(1), guard.server_reply(never))
            .await
            .expect("cancel must end the wait")
            .expect_err("a cancelled wait fails");
        assert_eq!(error, "Authentication prompt cancelled");
    }

    #[tokio::test(start_paused = true)]
    async fn server_reply_wait_is_bounded() {
        let service = AuthPromptService::default();
        let guard = service.begin_interactive("session-1");
        let never = std::future::pending::<Result<(), String>>();
        let error = guard.server_reply(never).await.expect_err("must time out");
        assert!(error.contains("Timed out waiting"), "{error}");
    }

    #[tokio::test]
    async fn respond_validates_the_response_count() {
        let service = AuthPromptService::default();
        let (sender, _receiver) = tokio::sync::oneshot::channel();
        service.pending.lock().await.insert(
            "session-1".into(),
            super::PendingPrompt {
                expected: 2,
                sender,
            },
        );

        let error = service
            .respond("session-1", vec!["only-one".into()])
            .await
            .expect_err("wrong response count must fail");
        assert!(error.contains("Expected 2 authentication responses"));
        assert!(service.is_pending("session-1").await);
    }

    #[tokio::test]
    async fn respond_delivers_the_responses() {
        let service = AuthPromptService::default();
        let (sender, receiver) = tokio::sync::oneshot::channel();
        service.pending.lock().await.insert(
            "session-1".into(),
            super::PendingPrompt {
                expected: 1,
                sender,
            },
        );

        service
            .respond("session-1", vec!["123456".into()])
            .await
            .unwrap();

        match receiver.await.unwrap() {
            super::AuthPromptResponse::Responses(responses) => {
                assert_eq!(responses, vec!["123456".to_string()]);
            }
            super::AuthPromptResponse::Cancelled => panic!("expected responses"),
        }
        assert!(!service.is_pending("session-1").await);
    }

    #[tokio::test]
    async fn cancel_wakes_a_pending_prompt() {
        let service = AuthPromptService::default();
        let (sender, receiver) = tokio::sync::oneshot::channel();
        service.pending.lock().await.insert(
            "session-1".into(),
            super::PendingPrompt {
                expected: 1,
                sender,
            },
        );

        service.cancel("session-1").await.unwrap();

        assert!(matches!(
            receiver.await.unwrap(),
            super::AuthPromptResponse::Cancelled
        ));
        assert!(!service.is_pending("session-1").await);
    }
}
