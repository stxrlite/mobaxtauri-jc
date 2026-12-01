//! Staging a remote file so the OS can open it in the default application.
//!
//! Each open copies the file into a fresh directory only the current user
//! can enter. A fixed `<temp>/<name>` path would let another local user
//! plant a symlink there beforehand (the copy would follow it) and would
//! silently replace an earlier file of the same name. File types the OS
//! runs instead of opening are refused, because a hostile server chooses
//! both the name and the content.

use russh_sftp::client::SftpSession;
use std::path::{Path, PathBuf};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWriteExt};

/// Local name used when the remote path has no usable final segment.
const FALLBACK_NAME: &str = "sftp-file";

/// Prefix of the per-open staging directories under the system temp folder.
const STAGING_DIR_PREFIX: &str = "mobaxtauri-open-";

/// Extensions that run code when handed to the OS opener on at least one
/// desktop platform: Windows programs, installers, scripts and shortcuts,
/// macOS launchers and installers, and Linux desktop entries.
const EXECUTABLE_EXTENSIONS: &[&str] = &[
    "exe",
    "com",
    "scr",
    "pif",
    "cpl",
    "msi",
    "msp",
    "mst",
    "bat",
    "cmd",
    "vbs",
    "vbe",
    "jse",
    "wsf",
    "wsh",
    "wsc",
    "hta",
    "lnk",
    "url",
    "reg",
    "scf",
    "msc",
    "chm",
    "xll",
    "jar",
    "appref-ms",
    "application",
    "gadget",
    "settingcontent-ms",
    "app",
    "command",
    "tool",
    "terminal",
    "workflow",
    "pkg",
    "mpkg",
    "desktop",
];

/// Windows Script Host runs these on double-click; on other platforms they
/// are ordinary source files that open in an editor.
#[cfg(windows)]
const PLATFORM_EXECUTABLE_EXTENSIONS: &[&str] = &["js", "vb", "ws"];
#[cfg(not(windows))]
const PLATFORM_EXECUTABLE_EXTENSIONS: &[&str] = &[];

fn is_executable_name(name: &str) -> bool {
    let Some((_, extension)) = name.rsplit_once('.') else {
        return false;
    };
    let extension = extension.to_ascii_lowercase();
    EXECUTABLE_EXTENSIONS
        .iter()
        .chain(PLATFORM_EXECUTABLE_EXTENSIONS)
        .any(|blocked| *blocked == extension)
}

/// Local file name for a staged remote file: the final remote segment with
/// characters that are separators or invalid on Windows replaced, and the
/// trailing dots and spaces Windows would strip (turning `run.exe.` into
/// `run.exe`) removed before the executable check.
pub fn staged_file_name(remote_path: &str) -> Result<String, String> {
    let sanitized: String = crate::sftp_utils::final_segment(remote_path)
        .chars()
        .map(|ch| {
            if ch.is_control() || matches!(ch, '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') {
                '_'
            } else {
                ch
            }
        })
        .collect();
    let trimmed = sanitized.trim_end_matches(['.', ' ']);
    let name = if trimmed.is_empty() {
        FALLBACK_NAME
    } else {
        trimmed
    };
    if is_executable_name(name) {
        return Err(format!(
            "{name} could run as a program on this computer, so it is not opened directly. \
             Download it and open it deliberately instead."
        ));
    }
    Ok(name.to_string())
}

/// Create a new directory under `parent` that only the current user can
/// enter. Creation fails if the path already exists, so nothing can be
/// planted in it beforehand.
pub fn create_staging_dir(parent: &Path) -> Result<PathBuf, String> {
    let mut suffix = [0_u8; 8];
    getrandom::fill(&mut suffix)
        .map_err(|error| format!("Failed to create a private folder for the file: {error}"))?;
    let suffix: String = suffix.iter().map(|byte| format!("{byte:02x}")).collect();
    let dir = parent.join(format!("{STAGING_DIR_PREFIX}{suffix}"));
    let mut builder = std::fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(&dir)
        .map_err(|error| format!("Failed to create a private folder for the file: {error}"))?;
    Ok(dir)
}

/// Copy `source` into a file that must not exist yet.
async fn copy_into_new_file<S: AsyncRead + Unpin>(
    source: &mut S,
    path: &Path,
) -> Result<(), String> {
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .await
        .map_err(|error| format!("Failed to create temp file: {error}"))?;
    let mut buffer = vec![0_u8; 64 * 1024];
    loop {
        let count = source
            .read(&mut buffer)
            .await
            .map_err(|error| format!("Read failed: {error:?}"))?;
        if count == 0 {
            break;
        }
        file.write_all(&buffer[..count])
            .await
            .map_err(|error| format!("Failed to write temp file: {error:?}"))?;
    }
    file.flush()
        .await
        .map_err(|error| format!("Failed to flush temp file: {error:?}"))
}

/// Copy a remote file into a fresh private staging directory under
/// `temp_root` and return the local path to open.
pub async fn stage_remote_file(
    sftp: &SftpSession,
    remote_path: &str,
    temp_root: &Path,
) -> Result<PathBuf, String> {
    let file_name = staged_file_name(remote_path)?;
    let metadata = sftp
        .metadata(remote_path)
        .await
        .map_err(|error| format!("Failed to stat remote file: {error:?}"))?;
    if let Some(error) = crate::sftp_utils::file_too_large_error(
        metadata.size,
        crate::sftp_utils::OPEN_MAX_FILE_BYTES,
    ) {
        return Err(error);
    }
    let mut remote_file = sftp
        .open(remote_path)
        .await
        .map_err(|error| format!("Failed to open remote file: {error:?}"))?;

    let staging_dir = create_staging_dir(temp_root)?;
    let local_path = staging_dir.join(file_name);
    if let Err(error) = copy_into_new_file(&mut remote_file, &local_path).await {
        let _ = tokio::fs::remove_dir_all(&staging_dir).await;
        return Err(error);
    }
    Ok(local_path)
}

#[cfg(test)]
mod tests {
    use super::{copy_into_new_file, create_staging_dir, staged_file_name, FALLBACK_NAME};

    fn temp_root(name: &str) -> std::path::PathBuf {
        let root =
            std::env::temp_dir().join(format!("moba-sftp-open-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).expect("create test root");
        root
    }

    #[test]
    fn keeps_ordinary_file_names() {
        assert_eq!(
            staged_file_name("/srv/reports/q3.pdf").as_deref(),
            Ok("q3.pdf")
        );
        assert_eq!(
            staged_file_name("/home/u/.bashrc").as_deref(),
            Ok(".bashrc")
        );
        assert_eq!(staged_file_name("notes.md").as_deref(), Ok("notes.md"));
    }

    #[test]
    fn replaces_separators_and_windows_invalid_characters() {
        assert_eq!(
            staged_file_name("/srv/..\\..\\evil.txt").as_deref(),
            Ok(".._.._evil.txt")
        );
        assert_eq!(
            staged_file_name("/srv/a:b*c?.txt").as_deref(),
            Ok("a_b_c_.txt")
        );
    }

    #[test]
    fn falls_back_when_the_remote_path_has_no_usable_name() {
        for path in ["/", "", "/srv/..", "/srv/."] {
            assert_eq!(
                staged_file_name(path).as_deref(),
                Ok(FALLBACK_NAME),
                "{path}"
            );
        }
    }

    #[test]
    fn refuses_types_the_os_would_execute() {
        for path in [
            "/srv/setup.exe",
            "/srv/RUN.BAT",
            "/srv/run.exe.",
            "/srv/run.exe  ",
            "/srv/invoice\u{202E}fdp.exe",
            "/srv/link.lnk",
            "/srv/app.desktop",
            "/srv/tool.jar",
        ] {
            let error = staged_file_name(path).expect_err(path);
            assert!(error.contains("could run as a program"), "{error}");
        }
    }

    #[cfg(not(windows))]
    #[test]
    fn opens_script_sources_outside_windows() {
        assert_eq!(staged_file_name("/srv/app.js").as_deref(), Ok("app.js"));
    }

    #[test]
    fn staging_dirs_are_fresh_and_private() {
        let root = temp_root("staging");
        let first = create_staging_dir(&root).expect("first staging dir");
        let second = create_staging_dir(&root).expect("second staging dir");
        assert_ne!(first, second);
        assert!(first.is_dir() && second.is_dir());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&first).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o700);
        }
        let _ = std::fs::remove_dir_all(root);
    }

    #[tokio::test]
    async fn copies_into_a_new_file_and_never_reuses_one() {
        let root = temp_root("copy");
        let path = root.join("report.txt");
        copy_into_new_file(&mut &b"remote bytes"[..], &path)
            .await
            .expect("copy into a new file");
        assert_eq!(std::fs::read(&path).unwrap(), b"remote bytes");
        assert!(copy_into_new_file(&mut &b"again"[..], &path).await.is_err());
        assert_eq!(std::fs::read(&path).unwrap(), b"remote bytes");
        let _ = std::fs::remove_dir_all(root);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn does_not_follow_a_planted_symlink() {
        let root = temp_root("symlink");
        let victim = root.join("victim");
        std::fs::write(&victim, b"keep").unwrap();
        let planted = root.join("report.txt");
        std::os::unix::fs::symlink(&victim, &planted).unwrap();
        assert!(copy_into_new_file(&mut &b"evil"[..], &planted)
            .await
            .is_err());
        assert_eq!(std::fs::read(&victim).unwrap(), b"keep");
        let _ = std::fs::remove_dir_all(root);
    }
}
