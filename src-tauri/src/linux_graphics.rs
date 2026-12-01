//! WebKitGTK rendering workarounds for the Linux AppImage.
//!
//! The AppImage bundles its own WebKitGTK, which can paint an all-white
//! window on X11 or abort at startup on Wayland when it meets the host's
//! proprietary NVIDIA driver. Tauri's Linux graphics guide recommends
//! disabling WebKitGTK's DMA-BUF renderer, and on Wayland also NVIDIA
//! explicit sync. The workaround is costly (every frame is copied through
//! the CPU, which makes typing and animation feel sluggish), so it applies
//! only to the AppImage on NVIDIA; native packages and `tauri dev` use the
//! system WebKitGTK, which works with the fast path. A variable the user
//! already set is never touched, so `WEBKIT_DISABLE_DMABUF_RENDERER=0` opts
//! back in and `=1` forces the workaround anywhere.

/// What the workaround decision depends on.
#[derive(Clone, Copy, Debug, Default)]
pub struct GraphicsEnvironment {
    pub nvidia: bool,
    pub wayland: bool,
    /// Running from an AppImage (the runtime sets `APPIMAGE`).
    pub appimage: bool,
}

/// Environment variables to set before the webview starts.
pub fn workarounds(
    env: GraphicsEnvironment,
    is_set: impl Fn(&str) -> bool,
) -> Vec<(&'static str, &'static str)> {
    if !env.nvidia || !env.appimage {
        return Vec::new();
    }
    let mut vars = Vec::new();
    if !is_set("WEBKIT_DISABLE_DMABUF_RENDERER") {
        vars.push(("WEBKIT_DISABLE_DMABUF_RENDERER", "1"));
    }
    if env.wayland && !is_set("__NV_DISABLE_EXPLICIT_SYNC") {
        vars.push(("__NV_DISABLE_EXPLICIT_SYNC", "1"));
    }
    vars
}

/// Applies the workarounds. Call first thing in `run`, before any thread
/// exists, because it mutates the process environment.
#[cfg(target_os = "linux")]
pub fn apply() {
    let env = GraphicsEnvironment {
        nvidia: std::path::Path::new("/proc/driver/nvidia/version").exists(),
        wayland: std::env::var_os("WAYLAND_DISPLAY").is_some()
            || std::env::var("XDG_SESSION_TYPE").is_ok_and(|session| session == "wayland"),
        appimage: std::env::var_os("APPIMAGE").is_some(),
    };
    for (key, value) in workarounds(env, |key| std::env::var_os(key).is_some()) {
        std::env::set_var(key, value);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NVIDIA_APPIMAGE: GraphicsEnvironment = GraphicsEnvironment {
        nvidia: true,
        wayland: false,
        appimage: true,
    };

    #[test]
    fn leaves_non_nvidia_systems_alone() {
        let env = GraphicsEnvironment {
            nvidia: false,
            ..NVIDIA_APPIMAGE
        };
        assert!(workarounds(env, |_| false).is_empty());
    }

    #[test]
    fn leaves_native_packages_and_dev_builds_on_the_fast_path() {
        let env = GraphicsEnvironment {
            appimage: false,
            wayland: true,
            ..NVIDIA_APPIMAGE
        };
        assert!(workarounds(env, |_| false).is_empty());
    }

    #[test]
    fn disables_dmabuf_for_the_appimage_on_nvidia_x11() {
        assert_eq!(
            workarounds(NVIDIA_APPIMAGE, |_| false),
            vec![("WEBKIT_DISABLE_DMABUF_RENDERER", "1")]
        );
    }

    #[test]
    fn also_disables_explicit_sync_on_wayland() {
        let env = GraphicsEnvironment {
            wayland: true,
            ..NVIDIA_APPIMAGE
        };
        assert_eq!(
            workarounds(env, |_| false),
            vec![
                ("WEBKIT_DISABLE_DMABUF_RENDERER", "1"),
                ("__NV_DISABLE_EXPLICIT_SYNC", "1")
            ]
        );
    }

    #[test]
    fn respects_values_the_user_already_set() {
        let env = GraphicsEnvironment {
            wayland: true,
            ..NVIDIA_APPIMAGE
        };
        let user_set = |key: &str| key == "WEBKIT_DISABLE_DMABUF_RENDERER";
        assert_eq!(
            workarounds(env, user_set),
            vec![("__NV_DISABLE_EXPLICIT_SYNC", "1")]
        );
    }
}
