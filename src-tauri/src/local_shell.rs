//! Shells for "Local Terminal" tabs: the user's login shell (PowerShell on
//! Windows) in a pseudo-terminal, one per tab.
//!
//! Output streams through the same pipeline as SSH shell output, so the tab
//! renders it the same way. Each shell has a reader thread that forwards
//! output and a waiter thread that notices the shell exiting; a shell that
//! exits on its own is reported as [`ShellEnd::Exited`], one ended by
//! [`LocalShells::close`] as [`ShellEnd::Closed`].

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize, SlavePty};
use tokio::sync::{mpsc, oneshot};

/// Variables the AppImage runtime and its GTK hook set to point at the
/// bundled libraries, plus the WebKitGTK workaround from `linux_graphics`.
/// Programs started from the shell must see the user's own environment.
const APPIMAGE_VARS: &[&str] = &[
    "APPDIR",
    "APPIMAGE",
    "ARGV0",
    "OWD",
    "GDK_BACKEND",
    "GDK_PIXBUF_MODULE_FILE",
    "GIO_MODULE_DIR",
    "GI_TYPELIB_PATH",
    "GSETTINGS_SCHEMA_DIR",
    "GTK_DATA_PREFIX",
    "GTK_EXE_PREFIX",
    "GTK_IM_MODULE_FILE",
    "GTK_PATH",
    "LD_LIBRARY_PATH",
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "__NV_DISABLE_EXPLICIT_SYNC",
];

const READ_BUFFER_BYTES: usize = 16 * 1024;

/// How a shell ended.
#[derive(Debug, PartialEq, Eq)]
pub enum ShellEnd {
    /// The shell exited by itself (`exit`, Ctrl+D, a crash).
    Exited,
    /// [`LocalShells::close`] ended it.
    Closed,
}

pub enum Opened {
    /// A new shell: its output, and how it ends.
    Started {
        output: mpsc::UnboundedReceiver<Vec<u8>>,
        ended: oneshot::Receiver<ShellEnd>,
    },
    /// The session already has a running shell, as when its tab mounts again.
    Running,
}

struct Shell {
    id: u64,
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    killer: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Clone, Default)]
pub struct LocalShells {
    shells: Arc<Mutex<HashMap<String, Shell>>>,
    next_id: Arc<AtomicU64>,
}

impl LocalShells {
    /// Starts the user's shell for the session, or reports the one running.
    pub fn open(&self, session_id: &str, cols: u16, rows: u16) -> Result<Opened, String> {
        self.open_with(session_id, cols, rows, default_shell_commands())
    }

    /// Like [`Self::open`], trying each command until one starts.
    fn open_with(
        &self,
        session_id: &str,
        cols: u16,
        rows: u16,
        commands: Vec<CommandBuilder>,
    ) -> Result<Opened, String> {
        // Held throughout, so two opens of one session never start two shells.
        let mut shells = lock(&self.shells);
        if shells.contains_key(session_id) {
            return Ok(Opened::Running);
        }
        let pair = native_pty_system()
            .openpty(pty_size(cols, rows))
            .map_err(|error| format!("Could not open a terminal: {error}"))?;
        let mut child = spawn_first(pair.slave.as_ref(), commands)?;
        // Only the shell keeps the terminal's other end, so reads end when it exits.
        drop(pair.slave);
        let mut killer = child.clone_killer();
        let streams = pair
            .master
            .try_clone_reader()
            .and_then(|reader| Ok((reader, pair.master.take_writer()?)));
        let (reader, writer) = match streams {
            Ok(streams) => streams,
            Err(error) => {
                let _ = killer.kill();
                return Err(format!("Could not connect to the shell: {error}"));
            }
        };

        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (output_tx, output) = mpsc::unbounded_channel();
        let (ended_tx, ended) = oneshot::channel();
        let registry = Arc::clone(&self.shells);
        let session = session_id.to_string();
        let started = std::thread::Builder::new()
            .name("local-shell-read".into())
            .spawn(move || forward_output(reader, output_tx))
            .and_then(|_| {
                std::thread::Builder::new()
                    .name("local-shell-wait".into())
                    .spawn(move || {
                        let _ = child.wait();
                        // Still registered under this id: it exited by itself.
                        // Removing it closes the terminal, which on Windows is
                        // what ends the reader.
                        let mut shells = lock(&registry);
                        let exited = shells.get(&session).is_some_and(|shell| shell.id == id);
                        if exited {
                            shells.remove(&session);
                        }
                        drop(shells);
                        let _ = ended_tx.send(if exited {
                            ShellEnd::Exited
                        } else {
                            ShellEnd::Closed
                        });
                    })
            });
        if let Err(error) = started {
            let _ = killer.kill();
            return Err(format!("Could not start the shell: {error}"));
        }

        shells.insert(
            session_id.to_string(),
            Shell {
                id,
                master: pair.master,
                writer: Arc::new(Mutex::new(writer)),
                killer,
            },
        );
        Ok(Opened::Started { output, ended })
    }

    /// Sends keystrokes to the session's shell.
    pub fn write(&self, session_id: &str, data: &[u8]) -> Result<(), String> {
        // Writing can block while the shell is busy; the registry stays free.
        let writer = lock(&self.shells)
            .get(session_id)
            .map(|shell| Arc::clone(&shell.writer))
            .ok_or_else(|| "Session not found".to_string())?;
        let mut writer = lock(&writer);
        writer
            .write_all(data)
            .and_then(|()| writer.flush())
            .map_err(|error| format!("Send failed: {error}"))
    }

    pub fn resize(&self, session_id: &str, cols: u16, rows: u16) -> Result<(), String> {
        lock(&self.shells)
            .get(session_id)
            .ok_or_else(|| "Session not found".to_string())?
            .master
            .resize(pty_size(cols, rows))
            .map_err(|error| format!("Resize failed: {error}"))
    }

    /// Ends the session's shell; false when none was running.
    pub fn close(&self, session_id: &str) -> bool {
        let removed = lock(&self.shells).remove(session_id);
        match removed {
            Some(mut shell) => {
                let _ = shell.killer.kill();
                true
            }
            None => false,
        }
    }
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn pty_size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.max(1),
        cols: cols.max(1),
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn spawn_first(
    slave: &dyn SlavePty,
    commands: Vec<CommandBuilder>,
) -> Result<Box<dyn portable_pty::Child + Send + Sync>, String> {
    let mut last_error = String::from("no shell to start");
    for command in commands {
        match slave.spawn_command(command) {
            Ok(child) => return Ok(child),
            Err(error) => last_error = error.to_string(),
        }
    }
    Err(format!("Could not start a shell: {last_error}"))
}

fn forward_output(mut reader: Box<dyn Read + Send>, output: mpsc::UnboundedSender<Vec<u8>>) {
    let mut buffer = vec![0_u8; READ_BUFFER_BYTES];
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                if output.send(buffer[..read].to_vec()).is_err() {
                    break;
                }
            }
        }
    }
}

#[cfg(windows)]
fn default_shell_commands() -> Vec<CommandBuilder> {
    let mut powershell = CommandBuilder::new("powershell.exe");
    powershell.arg("-NoLogo");
    vec![
        prepare(powershell, false),
        prepare(CommandBuilder::new_default_prog(), false),
    ]
}

/// The login shell from the user's account, started in their home folder.
#[cfg(not(windows))]
fn default_shell_commands() -> Vec<CommandBuilder> {
    let inside_appimage = std::env::var_os("APPIMAGE").is_some();
    vec![prepare(CommandBuilder::new_default_prog(), inside_appimage)]
}

fn prepare(mut command: CommandBuilder, inside_appimage: bool) -> CommandBuilder {
    command.env("TERM", "xterm-256color");
    command.env("COLORTERM", "truecolor");
    for name in vars_to_clear(inside_appimage) {
        command.env_remove(name);
    }
    #[cfg(windows)]
    if let Some(profile) = std::env::var_os("USERPROFILE") {
        command.cwd(profile);
    }
    command
}

fn vars_to_clear(inside_appimage: bool) -> &'static [&'static str] {
    if inside_appimage {
        APPIMAGE_VARS
    } else {
        &[]
    }
}

#[cfg(test)]
mod tests {
    use super::{vars_to_clear, LocalShells};

    #[test]
    fn clears_bundled_library_paths_only_inside_an_appimage() {
        assert!(vars_to_clear(true).contains(&"LD_LIBRARY_PATH"));
        assert!(vars_to_clear(true).contains(&"APPIMAGE"));
        assert!(vars_to_clear(false).is_empty());
    }

    #[test]
    fn rejects_input_for_a_session_without_a_shell() {
        let shells = LocalShells::default();
        assert!(shells.write("missing", b"ls\r").is_err());
        assert!(shells.resize("missing", 80, 24).is_err());
        assert!(!shells.close("missing"));
    }

    #[cfg(unix)]
    mod unix {
        use std::time::Duration;

        use portable_pty::CommandBuilder;
        use tokio::sync::mpsc;

        use super::super::{LocalShells, Opened, ShellEnd};

        const WAIT: Duration = Duration::from_secs(10);

        fn script(body: &str) -> Vec<CommandBuilder> {
            let mut command = CommandBuilder::new("sh");
            command.args(["-c", body]);
            vec![command]
        }

        fn start(
            shells: &LocalShells,
            body: &str,
        ) -> (
            mpsc::UnboundedReceiver<Vec<u8>>,
            tokio::sync::oneshot::Receiver<ShellEnd>,
        ) {
            match shells.open_with("local", 80, 24, script(body)).unwrap() {
                Opened::Started { output, ended } => (output, ended),
                Opened::Running => panic!("expected a new shell"),
            }
        }

        async fn read_until(output: &mut mpsc::UnboundedReceiver<Vec<u8>>, needle: &str) -> String {
            let mut seen = String::new();
            while !seen.contains(needle) {
                let chunk = tokio::time::timeout(WAIT, output.recv())
                    .await
                    .expect("shell output in time")
                    .unwrap_or_else(|| panic!("output ended before {needle:?}: {seen:?}"));
                seen.push_str(&String::from_utf8_lossy(&chunk));
            }
            seen
        }

        #[tokio::test]
        async fn runs_a_shell_that_reads_input_and_reports_its_exit() {
            let shells = LocalShells::default();
            let (mut output, ended) = start(
                &shells,
                "printf ready; read line; printf \"got-%s\" \"$line\"",
            );
            read_until(&mut output, "ready").await;
            shells.write("local", b"abc\r").unwrap();
            read_until(&mut output, "got-abc").await;
            assert_eq!(
                tokio::time::timeout(WAIT, ended).await.unwrap().unwrap(),
                ShellEnd::Exited
            );
            assert!(!shells.close("local"));
        }

        #[tokio::test]
        async fn resizes_the_terminal() {
            let shells = LocalShells::default();
            let (mut output, _ended) = start(&shells, "printf ready; read line; stty size");
            read_until(&mut output, "ready").await;
            shells.resize("local", 100, 30).unwrap();
            shells.write("local", b"\r").unwrap();
            read_until(&mut output, "30 100").await;
        }

        #[tokio::test]
        async fn keeps_one_shell_per_session_and_closes_it_on_request() {
            let shells = LocalShells::default();
            let (mut output, ended) = start(&shells, "printf ready; sleep 30");
            read_until(&mut output, "ready").await;
            assert!(matches!(
                shells.open_with("local", 80, 24, script("true")).unwrap(),
                Opened::Running
            ));
            assert!(shells.close("local"));
            assert_eq!(
                tokio::time::timeout(WAIT, ended).await.unwrap().unwrap(),
                ShellEnd::Closed
            );
        }
    }
}
