//! Connection time budget that pauses while sign-in waits on the user.
//!
//! The connection timeout guards against unreachable or stalled servers. It
//! must not count the time a person spends typing a one-time code or
//! approving a Duo push, which can take far longer than the budget; those
//! waits have their own limits in `auth_prompts`.

use std::future::Future;
use std::time::Duration;

/// How often the budget re-checks whether it is paused.
const TICK: Duration = Duration::from_millis(200);

/// Runs `future` with `budget` of time that only drains while `paused()`
/// returns false. Returns `None` when the budget runs out first.
pub async fn run_with_budget<F: Future>(
    budget: Duration,
    paused: impl Fn() -> bool,
    future: F,
) -> Option<F::Output> {
    tokio::pin!(future);
    let mut remaining = budget;
    loop {
        let step = remaining.min(TICK);
        let started = tokio::time::Instant::now();
        tokio::select! {
            output = &mut future => return Some(output),
            _ = tokio::time::sleep(step) => {
                if !paused() {
                    remaining = remaining.saturating_sub(started.elapsed());
                    if remaining.is_zero() {
                        return None;
                    }
                }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    #[tokio::test(start_paused = true)]
    async fn returns_the_output_within_budget() {
        let output = run_with_budget(Duration::from_secs(5), || false, async {
            tokio::time::sleep(Duration::from_secs(2)).await;
            7
        })
        .await;
        assert_eq!(output, Some(7));
    }

    #[tokio::test(start_paused = true)]
    async fn gives_up_when_the_budget_runs_out() {
        let started = tokio::time::Instant::now();
        let output = run_with_budget(
            Duration::from_secs(5),
            || false,
            std::future::pending::<()>(),
        )
        .await;
        assert_eq!(output, None);
        let elapsed = started.elapsed();
        assert!(elapsed >= Duration::from_secs(5) && elapsed < Duration::from_secs(6));
    }

    #[tokio::test(start_paused = true)]
    async fn time_spent_paused_does_not_count() {
        let paused = Arc::new(AtomicBool::new(false));
        let flag = paused.clone();
        let work = async move {
            tokio::time::sleep(Duration::from_secs(2)).await;
            // A 60 second wait on the user, longer than the whole budget.
            flag.store(true, Ordering::SeqCst);
            tokio::time::sleep(Duration::from_secs(60)).await;
            flag.store(false, Ordering::SeqCst);
            tokio::time::sleep(Duration::from_secs(2)).await;
            "connected"
        };
        let output = run_with_budget(
            Duration::from_secs(5),
            || paused.load(Ordering::SeqCst),
            work,
        )
        .await;
        assert_eq!(output, Some("connected"));
    }
}
