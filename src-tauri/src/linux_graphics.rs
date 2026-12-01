//! WebKitGTK rendering workarounds for Linux.
//!
//! With the proprietary NVIDIA driver, WebKitGTK's DMA-BUF renderer can paint
//! an all-white window on X11 or abort at startup on Wayland. The AppImage is
//! hit hardest because it bundles its own WebKitGTK. Tauri's Linux graphics
//! guide recommends disabling that renderer, and on Wayland also disabling
//! NVIDIA explicit sync. A variable the user already set is never touched, so
//! `WEBKIT_DISABLE_DMABUF_RENDERER=0` opts back in.

/// Environment variables to set before the webview starts.
pub fn workarounds(
    nvidia: bool,
    wayland: bool,
    is_set: impl Fn(&str) -> bool,
) -> Vec<(&'static str, &'static str)> {
    if !nvidia {
        return Vec::new();
    }
    let mut vars = Vec::new();
    if !is_set("WEBKIT_DISABLE_DMABUF_RENDERER") {
        vars.push(("WEBKIT_DISABLE_DMABUF_RENDERER", "1"));
    }
    if wayland && !is_set("__NV_DISABLE_EXPLICIT_SYNC") {
        vars.push(("__NV_DISABLE_EXPLICIT_SYNC", "1"));
    }
    vars
}

/// Applies the workarounds. Call first thing in `run`, before any thread
/// exists, because it mutates the process environment.
#[cfg(target_os = "linux")]
pub fn apply() {
    let nvidia = std::path::Path::new("/proc/driver/nvidia/version").exists();
    let wayland = std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE").is_ok_and(|session| session == "wayland");
    for (key, value) in workarounds(nvidia, wayland, |key| std::env::var_os(key).is_some()) {
        std::env::set_var(key, value);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leaves_non_nvidia_systems_alone() {
        assert!(workarounds(false, true, |_| false).is_empty());
    }

    #[test]
    fn disables_dmabuf_on_nvidia_x11() {
        assert_eq!(
            workarounds(true, false, |_| false),
            vec![("WEBKIT_DISABLE_DMABUF_RENDERER", "1")]
        );
    }

    #[test]
    fn also_disables_explicit_sync_on_nvidia_wayland() {
        assert_eq!(
            workarounds(true, true, |_| false),
            vec![
                ("WEBKIT_DISABLE_DMABUF_RENDERER", "1"),
                ("__NV_DISABLE_EXPLICIT_SYNC", "1")
            ]
        );
    }

    #[test]
    fn respects_values_the_user_already_set() {
        let user_set = |key: &str| key == "WEBKIT_DISABLE_DMABUF_RENDERER";
        assert_eq!(
            workarounds(true, true, user_set),
            vec![("__NV_DISABLE_EXPLICIT_SYNC", "1")]
        );
    }
}
