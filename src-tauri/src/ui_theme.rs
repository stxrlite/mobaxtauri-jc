//! Interface (application chrome) color themes.
//!
//! Like the terminal schemes, the preset catalogue lives in the backend and
//! the webview keeps only the user's picks. Unlike terminal schemes, an
//! interface palette is generated rather than listed: a preset contributes a
//! neutral tint and a default accent, and the resolver derives every surface,
//! text, border, accent, and status token in OKLCH so text contrast holds for
//! any accent, tint, or contrast level the user chooses.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiThemePreset {
    pub id: &'static str,
    pub name: &'static str,
    /// Hue in degrees of the neutral surfaces.
    pub hue: f64,
    /// Strength of the neutral tint, 0 (pure gray) to 100.
    pub tint: u8,
    /// Default accent as `#rrggbb`.
    pub accent: &'static str,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiAccentSwatch {
    pub id: &'static str,
    pub name: &'static str,
    pub color: &'static str,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UiThemeCatalogue {
    pub presets: Vec<UiThemePreset>,
    pub accents: Vec<UiAccentSwatch>,
}

/// How primary actions are filled: plain light/dark ink, or the accent.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum UiPrimaryStyle {
    #[default]
    Mono,
    Accent,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UiPaletteRequest {
    pub preset_id: String,
    pub dark: bool,
    /// Accent override as `#rrggbb`; the preset's accent when absent.
    pub accent: Option<String>,
    /// 0 (soft) to 100 (maximum separation between layers and text).
    pub contrast: u8,
    /// Neutral hue override in degrees.
    pub hue: Option<f64>,
    /// Neutral tint override, 0 to 100.
    pub tint: Option<u8>,
    #[serde(default)]
    pub primary: UiPrimaryStyle,
}

pub type UiPalette = BTreeMap<&'static str, String>;

pub const DEFAULT_PRESET_ID: &str = "graphite";

pub fn builtin_presets() -> Vec<UiThemePreset> {
    let preset = |id, name, hue, tint, accent| UiThemePreset {
        id,
        name,
        hue,
        tint,
        accent,
    };
    vec![
        preset(DEFAULT_PRESET_ID, "Graphite", 270.0, 0, "#38bdf8"),
        preset("slate", "Slate", 255.0, 28, "#3b82f6"),
        preset("ink", "Ink", 268.0, 55, "#818cf8"),
        preset("stone", "Stone", 70.0, 22, "#f97316"),
        preset("moss", "Moss", 150.0, 30, "#22c55e"),
        preset("dusk", "Dusk", 310.0, 34, "#a855f7"),
        preset("ember", "Ember", 25.0, 26, "#f43f5e"),
    ]
}

pub fn builtin_accents() -> Vec<UiAccentSwatch> {
    let swatch = |id, name, color| UiAccentSwatch { id, name, color };
    vec![
        swatch("sky", "Sky", "#38bdf8"),
        swatch("blue", "Blue", "#3b82f6"),
        swatch("indigo", "Indigo", "#6366f1"),
        swatch("violet", "Violet", "#8b5cf6"),
        swatch("pink", "Pink", "#ec4899"),
        swatch("rose", "Rose", "#f43f5e"),
        swatch("orange", "Orange", "#f97316"),
        swatch("amber", "Amber", "#f59e0b"),
        swatch("green", "Green", "#22c55e"),
        swatch("teal", "Teal", "#14b8a6"),
    ]
}

pub fn catalogue() -> UiThemeCatalogue {
    UiThemeCatalogue {
        presets: builtin_presets(),
        accents: builtin_accents(),
    }
}

/// Minimum WCAG contrast for body text and text on filled controls.
const TEXT_CONTRAST: f64 = 4.5;
/// Headroom over each target so rounding to 8-bit channels cannot dip below.
const ROUNDING_MARGIN: f64 = 0.08;
/// Largest neutral chroma, reached at tint 100.
const MAX_NEUTRAL_CHROMA: f64 = 0.032;

#[derive(Clone, Copy, Debug, PartialEq)]
struct Oklch {
    l: f64,
    c: f64,
    h: f64,
}

/// An sRGB color with channels in 0..=1 and straight alpha.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Rgba {
    r: f64,
    g: f64,
    b: f64,
    a: f64,
}

impl Oklch {
    const fn new(l: f64, c: f64, h: f64) -> Self {
        Self { l, c, h }
    }

    fn with_l(self, l: f64) -> Self {
        Self {
            l: l.clamp(0.0, 1.0),
            ..self
        }
    }

    /// Converts to sRGB, lowering chroma until the color is displayable.
    fn to_rgb(self) -> Rgba {
        let raw = oklch_to_linear(self);
        if in_gamut(raw) {
            return encode(raw);
        }
        let (mut low, mut high) = (0.0, self.c);
        for _ in 0..24 {
            let mid = (low + high) / 2.0;
            if in_gamut(oklch_to_linear(Self { c: mid, ..self })) {
                low = mid;
            } else {
                high = mid;
            }
        }
        encode(oklch_to_linear(Self { c: low, ..self }))
    }
}

fn oklch_to_linear(color: Oklch) -> [f64; 3] {
    let (sin, cos) = color.h.to_radians().sin_cos();
    let (l, a, b) = (color.l, color.c * cos, color.c * sin);
    let l_ = l + 0.396_337_777_4 * a + 0.215_803_757_3 * b;
    let m_ = l - 0.105_561_345_8 * a - 0.063_854_172_8 * b;
    let s_ = l - 0.089_484_177_5 * a - 1.291_485_548_0 * b;
    let (l3, m3, s3) = (l_.powi(3), m_.powi(3), s_.powi(3));
    [
        4.076_741_662_1 * l3 - 3.307_711_591_3 * m3 + 0.230_969_929_2 * s3,
        -1.268_438_004_6 * l3 + 2.609_757_401_1 * m3 - 0.341_319_396_5 * s3,
        -0.004_196_086_3 * l3 - 0.703_418_614_7 * m3 + 1.707_614_701_0 * s3,
    ]
}

fn in_gamut(linear: [f64; 3]) -> bool {
    linear
        .iter()
        .all(|channel| (-1e-4..=1.0 + 1e-4).contains(channel))
}

fn encode(linear: [f64; 3]) -> Rgba {
    let gamma = |c: f64| {
        let c = c.clamp(0.0, 1.0);
        if c <= 0.003_130_8 {
            12.92 * c
        } else {
            1.055 * c.powf(1.0 / 2.4) - 0.055
        }
    };
    Rgba {
        r: gamma(linear[0]),
        g: gamma(linear[1]),
        b: gamma(linear[2]),
        a: 1.0,
    }
}

fn decode(channel: f64) -> f64 {
    if channel <= 0.040_45 {
        channel / 12.92
    } else {
        ((channel + 0.055) / 1.055).powf(2.4)
    }
}

impl Rgba {
    fn parse_hex(value: &str) -> Option<Self> {
        let hex = value.strip_prefix('#')?;
        if hex.len() != 6 || !hex.chars().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        let channel = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).ok();
        Some(Self {
            r: f64::from(channel(0)?) / 255.0,
            g: f64::from(channel(2)?) / 255.0,
            b: f64::from(channel(4)?) / 255.0,
            a: 1.0,
        })
    }

    fn to_oklch(self) -> Oklch {
        let (r, g, b) = (decode(self.r), decode(self.g), decode(self.b));
        let l = (0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b).cbrt();
        let m = (0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b).cbrt();
        let s = (0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b).cbrt();
        let lightness = 0.210_454_255_3 * l + 0.793_617_785_0 * m - 0.004_072_046_8 * s;
        let a = 1.977_998_495_1 * l - 2.428_592_205_0 * m + 0.450_593_709_9 * s;
        let b = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766_0 * s;
        Oklch::new(
            lightness,
            a.hypot(b),
            b.atan2(a).to_degrees().rem_euclid(360.0),
        )
    }

    fn with_alpha(self, a: f64) -> Self {
        Self { a, ..self }
    }

    fn luminance(self) -> f64 {
        0.2126 * decode(self.r) + 0.7152 * decode(self.g) + 0.0722 * decode(self.b)
    }

    /// Composites a translucent color over an opaque backdrop.
    #[cfg(test)]
    fn over(self, backdrop: Self) -> Self {
        let mix = |top: f64, bottom: f64| top * self.a + bottom * (1.0 - self.a);
        Self {
            r: mix(self.r, backdrop.r),
            g: mix(self.g, backdrop.g),
            b: mix(self.b, backdrop.b),
            a: 1.0,
        }
    }

    fn css(self) -> String {
        let byte = |c: f64| (c.clamp(0.0, 1.0) * 255.0).round() as u8;
        if self.a >= 1.0 {
            format!(
                "#{:02x}{:02x}{:02x}",
                byte(self.r),
                byte(self.g),
                byte(self.b)
            )
        } else {
            format!(
                "rgba({}, {}, {}, {:.2})",
                byte(self.r),
                byte(self.g),
                byte(self.b),
                self.a
            )
        }
    }
}

fn contrast(a: Rgba, b: Rgba) -> f64 {
    let (la, lb) = (a.luminance(), b.luminance());
    (la.max(lb) + 0.05) / (la.min(lb) + 0.05)
}

/// Moves `color` lighter (`step > 0`) or darker until it reaches `target`
/// contrast against every backdrop, or lightness runs out.
fn reach_contrast(color: Oklch, backdrops: &[Rgba], target: f64, step: f64) -> Oklch {
    let mut current = color;
    for _ in 0..100 {
        let rgb = current.to_rgb();
        if backdrops
            .iter()
            .all(|bg| contrast(rgb, *bg) >= target + ROUNDING_MARGIN)
        {
            break;
        }
        let next = current.l + step;
        if !(0.0..=1.0).contains(&next) {
            break;
        }
        current = current.with_l(next);
    }
    current
}

/// A fill color plus the ink that reads on it, at `TEXT_CONTRAST` or better.
struct Fill {
    fill: Oklch,
    ink: Rgba,
}

fn fill_with_ink(fill: Oklch, dark_ink: Rgba, prefer_white: bool) -> Fill {
    let white = Oklch::new(1.0, 0.0, 0.0).to_rgb();
    let target = TEXT_CONTRAST + ROUNDING_MARGIN;
    if prefer_white {
        // Darken toward a fill that carries white ink, within reason.
        let mut candidate = fill;
        while candidate.l > 0.35 {
            if contrast(candidate.to_rgb(), white) >= target {
                return Fill {
                    fill: candidate,
                    ink: white,
                };
            }
            candidate = candidate.with_l(candidate.l - 0.01);
        }
    }
    let mut fill = fill;
    for _ in 0..60 {
        let rgb = fill.to_rgb();
        let (on_white, on_dark) = (contrast(rgb, white), contrast(rgb, dark_ink));
        let ink = if on_white >= on_dark { white } else { dark_ink };
        if on_white.max(on_dark) >= target {
            return Fill { fill, ink };
        }
        // Push the fill away from the ink so the pair separates.
        let step = if on_white >= on_dark { -0.01 } else { 0.01 };
        fill = fill.with_l(fill.l + step);
    }
    Fill {
        fill,
        ink: dark_ink,
    }
}

struct Neutrals {
    app: Oklch,
    inset: Oklch,
    surface: Oklch,
    raised: Oklch,
    overlay: Oklch,
    hover: Oklch,
    active: Oklch,
    border: Oklch,
    border_strong: Oklch,
    text: Oklch,
    text_muted: Oklch,
    text_subtle: Oklch,
    text_disabled: Oklch,
}

fn neutrals(dark: bool, hue: f64, tint: u8, k: f64) -> Neutrals {
    let chroma = f64::from(tint.min(100)) / 100.0 * MAX_NEUTRAL_CHROMA;
    let gray = |l: f64| Oklch::new(l, chroma, hue).with_l(l);
    let ink = |l: f64| Oklch::new(l, chroma * 0.35, hue).with_l(l);
    // Higher contrast spreads the layers further apart.
    let spread = 0.8 + 0.4 * k;
    if dark {
        let base = 0.195 - 0.04 * k;
        let layer = |offset: f64| gray(base + offset * spread);
        Neutrals {
            app: gray(base),
            inset: layer(-0.03),
            surface: layer(0.025),
            raised: layer(0.05),
            overlay: layer(0.065),
            hover: layer(0.085),
            active: layer(0.115),
            border: layer(0.1),
            border_strong: layer(0.18),
            text: ink(0.93 + 0.06 * k),
            text_muted: ink(0.75 + 0.08 * k),
            text_subtle: ink(0.63 + 0.08 * k),
            text_disabled: ink(0.48 + 0.04 * k),
        }
    } else {
        let base = 0.972 - 0.012 * k;
        let layer = |offset: f64| gray(base + offset * spread);
        Neutrals {
            app: gray(base),
            inset: layer(-0.018),
            surface: gray(1.0),
            raised: gray(1.0),
            overlay: gray(1.0),
            hover: layer(-0.035),
            active: layer(-0.06),
            border: layer(-0.085),
            border_strong: layer(-0.17),
            text: ink(0.22 - 0.07 * k),
            text_muted: ink(0.46 - 0.06 * k),
            text_subtle: ink(0.54 - 0.06 * k),
            text_disabled: ink(0.72 - 0.04 * k),
        }
    }
}

/// Status hues and chroma: danger, warning, success, info.
const STATUS: [(&str, f64, f64); 4] = [
    ("danger", 25.0, 0.19),
    ("warning", 70.0, 0.16),
    ("success", 150.0, 0.16),
    ("info", 245.0, 0.15),
];

pub fn resolve_palette(request: &UiPaletteRequest) -> Result<UiPalette, String> {
    let presets = builtin_presets();
    let preset = presets
        .iter()
        .find(|preset| preset.id == request.preset_id)
        .ok_or_else(|| format!("Unknown interface theme: {}", request.preset_id))?;
    if request.contrast > 100 {
        return Err("Contrast must be between 0 and 100".into());
    }
    let hue = match request.hue {
        Some(hue) if hue.is_finite() => hue.rem_euclid(360.0),
        Some(_) => return Err("Hue must be a finite number of degrees".into()),
        None => preset.hue,
    };
    let tint = match request.tint {
        Some(tint) if tint <= 100 => tint,
        Some(_) => return Err("Tint must be between 0 and 100".into()),
        None => preset.tint,
    };
    let accent_hex = request.accent.as_deref().unwrap_or(preset.accent);
    let accent = Rgba::parse_hex(accent_hex)
        .ok_or_else(|| format!("Accent must be a #rrggbb color: {accent_hex}"))?
        .to_oklch();

    let dark = request.dark;
    let k = f64::from(request.contrast) / 100.0;
    let n = neutrals(dark, hue, tint, k);
    let app = n.app.to_rgb();
    let surface = n.surface.to_rgb();
    let raised = n.raised.to_rgb();
    let overlay = n.overlay.to_rgb();
    let hover = n.hover.to_rgb();
    // Text sits on every layer; check it against the extremes.
    let text_backdrops = [app, surface, raised, overlay];
    let lighter = if dark { 0.01 } else { -0.01 };

    let mut palette = UiPalette::new();
    let mut put = |name: &'static str, color: Rgba| {
        palette.insert(name, color.css());
    };

    put("bg-app", app);
    put("bg-inset", n.inset.to_rgb());
    put("bg-surface", surface);
    put("bg-raised", raised);
    put("bg-overlay", overlay);
    put("bg-hover", hover);
    put("bg-active", n.active.to_rgb());
    put("border", n.border.to_rgb());
    put("border-strong", n.border_strong.to_rgb());

    let text = reach_contrast(n.text, &text_backdrops, 7.0, lighter).to_rgb();
    put("text", text);
    put(
        "text-muted",
        reach_contrast(n.text_muted, &text_backdrops, TEXT_CONTRAST, lighter).to_rgb(),
    );
    put(
        "text-subtle",
        reach_contrast(n.text_subtle, &text_backdrops, TEXT_CONTRAST, lighter).to_rgb(),
    );
    put("text-disabled", n.text_disabled.to_rgb());

    // Brand accent: a fill for small indicators, plus a text-safe variant.
    let near_black = Oklch::new(0.16, 0.0, 0.0).to_rgb();
    let brand_seed = if dark {
        accent.with_l(accent.l.clamp(0.64, 0.84))
    } else {
        accent.with_l(accent.l.clamp(0.5, 0.62))
    };
    let brand = fill_with_ink(brand_seed, near_black, !dark);
    let brand_rgb = brand.fill.to_rgb();
    put("brand", brand_rgb);
    put(
        "brand-hover",
        brand.fill.with_l(brand.fill.l + lighter * 5.0).to_rgb(),
    );
    put("brand-fg", brand.ink);
    let brand_text_seed = if dark {
        accent.with_l(accent.l.max(0.72))
    } else {
        accent.with_l(accent.l.min(0.55))
    };
    let brand_text = reach_contrast(brand_text_seed, &text_backdrops, TEXT_CONTRAST, lighter);
    put("brand-text", brand_text.to_rgb());
    put("focus", brand_text.to_rgb());
    put(
        "brand-subtle",
        brand_rgb.with_alpha(if dark { 0.16 } else { 0.12 }),
    );
    put(
        "selection",
        brand_rgb.with_alpha(if dark { 0.32 } else { 0.24 }),
    );

    // Primary actions use plain ink by default and the accent on request.
    match request.primary {
        UiPrimaryStyle::Mono => {
            let ink = reach_contrast(n.text, &text_backdrops, 7.0, lighter);
            put("primary", ink.to_rgb());
            put("primary-hover", ink.with_l(ink.l - lighter * 8.0).to_rgb());
            put("primary-fg", if dark { app } else { surface });
        }
        UiPrimaryStyle::Accent => {
            put("primary", brand_rgb);
            put(
                "primary-hover",
                brand.fill.with_l(brand.fill.l + lighter * 5.0).to_rgb(),
            );
            put("primary-fg", brand.ink);
        }
    }

    for (name, status_hue, chroma) in STATUS {
        let seed = Oklch::new(if dark { 0.74 } else { 0.52 }, chroma, status_hue);
        let ink = reach_contrast(seed, &text_backdrops, TEXT_CONTRAST, lighter).to_rgb();
        let solid = fill_with_ink(
            Oklch::new(if dark { 0.64 } else { 0.55 }, chroma, status_hue),
            near_black,
            !dark,
        );
        let solid_rgb = solid.fill.to_rgb();
        let (text_key, solid_key, hover_key, fg_key, subtle_key) = status_keys(name);
        palette.insert(text_key, ink.css());
        palette.insert(solid_key, solid_rgb.css());
        palette.insert(
            hover_key,
            solid
                .fill
                .with_l(solid.fill.l + lighter * 5.0)
                .to_rgb()
                .css(),
        );
        palette.insert(fg_key, solid.ink.css());
        palette.insert(
            subtle_key,
            solid_rgb.with_alpha(if dark { 0.16 } else { 0.12 }).css(),
        );
    }

    let shade = Oklch::new(if dark { 0.0 } else { 0.2 }, 0.0, hue).to_rgb();
    palette.insert(
        "backdrop",
        shade.with_alpha(if dark { 0.6 } else { 0.32 }).css(),
    );
    palette.insert(
        "shadow",
        shade.with_alpha(if dark { 0.45 } else { 0.1 }).css(),
    );
    palette.insert("scrollbar", text.with_alpha(0.16).css());
    palette.insert("scrollbar-hover", text.with_alpha(0.3).css());
    Ok(palette)
}

fn status_keys(
    name: &str,
) -> (
    &'static str,
    &'static str,
    &'static str,
    &'static str,
    &'static str,
) {
    match name {
        "danger" => (
            "danger",
            "danger-solid",
            "danger-hover",
            "danger-fg",
            "danger-subtle",
        ),
        "warning" => (
            "warning",
            "warning-solid",
            "warning-hover",
            "warning-fg",
            "warning-subtle",
        ),
        "success" => (
            "success",
            "success-solid",
            "success-hover",
            "success-fg",
            "success-subtle",
        ),
        _ => ("info", "info-solid", "info-hover", "info-fg", "info-subtle"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(preset_id: &str, dark: bool, contrast: u8) -> UiPaletteRequest {
        UiPaletteRequest {
            preset_id: preset_id.to_string(),
            dark,
            accent: None,
            contrast,
            hue: None,
            tint: None,
            primary: UiPrimaryStyle::Mono,
        }
    }

    fn color(palette: &UiPalette, key: &str) -> Rgba {
        let value = palette
            .get(key)
            .unwrap_or_else(|| panic!("missing token {key}"));
        if let Some(rgb) = Rgba::parse_hex(value) {
            return rgb;
        }
        let inner = value
            .strip_prefix("rgba(")
            .and_then(|rest| rest.strip_suffix(')'))
            .unwrap_or_else(|| panic!("unparseable token {key}: {value}"));
        let parts: Vec<f64> = inner
            .split(',')
            .map(|part| part.trim().parse().expect("numeric channel"))
            .collect();
        Rgba {
            r: parts[0] / 255.0,
            g: parts[1] / 255.0,
            b: parts[2] / 255.0,
            a: parts[3],
        }
    }

    /// Every combination a user can reach through presets and the extremes
    /// of the contrast slider, with and without each swatch as the accent.
    fn every_palette() -> Vec<(String, UiPalette)> {
        let mut palettes = Vec::new();
        for preset in builtin_presets() {
            for dark in [true, false] {
                for contrast in [0, 50, 100] {
                    for accent in builtin_accents()
                        .iter()
                        .map(|swatch| Some(swatch.color.to_string()))
                        .chain([None])
                    {
                        for primary in [UiPrimaryStyle::Mono, UiPrimaryStyle::Accent] {
                            let label = format!(
                                "{} dark={dark} contrast={contrast} accent={accent:?} primary={primary:?}",
                                preset.id
                            );
                            let req = UiPaletteRequest {
                                accent: accent.clone(),
                                primary,
                                ..request(preset.id, dark, contrast)
                            };
                            palettes.push((label, resolve_palette(&req).expect("palette")));
                        }
                    }
                }
            }
        }
        palettes
    }

    #[test]
    fn preset_and_accent_ids_are_unique_with_valid_colors() {
        let presets = builtin_presets();
        let mut ids: Vec<_> = presets.iter().map(|p| p.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), presets.len());
        assert!(presets.iter().any(|p| p.id == DEFAULT_PRESET_ID));
        for preset in &presets {
            assert!(Rgba::parse_hex(preset.accent).is_some(), "{}", preset.id);
            assert!(preset.tint <= 100, "{}", preset.id);
        }
        let accents = builtin_accents();
        let mut accent_ids: Vec<_> = accents.iter().map(|a| a.id).collect();
        accent_ids.sort_unstable();
        accent_ids.dedup();
        assert_eq!(accent_ids.len(), accents.len());
        assert!(accents.iter().all(|a| Rgba::parse_hex(a.color).is_some()));
    }

    #[test]
    fn hex_round_trips_through_oklch() {
        for hex in [
            "#38bdf8", "#000000", "#ffffff", "#f43f5e", "#22c55e", "#808080",
        ] {
            let rgb = Rgba::parse_hex(hex).unwrap();
            assert_eq!(rgb.to_oklch().to_rgb().css(), hex);
        }
    }

    #[test]
    fn text_tokens_meet_wcag_contrast_on_every_layer() {
        for (label, palette) in every_palette() {
            for layer in ["bg-app", "bg-surface", "bg-raised", "bg-overlay"] {
                let bg = color(&palette, layer);
                let text = contrast(color(&palette, "text"), bg);
                assert!(text >= 7.0, "{label}: text on {layer} = {text:.2}");
                for key in ["text-muted", "text-subtle", "brand-text"] {
                    let ratio = contrast(color(&palette, key), bg);
                    assert!(
                        ratio >= TEXT_CONTRAST,
                        "{label}: {key} on {layer} = {ratio:.2}"
                    );
                }
                for status in ["danger", "warning", "success", "info"] {
                    let ratio = contrast(color(&palette, status), bg);
                    assert!(
                        ratio >= TEXT_CONTRAST,
                        "{label}: {status} on {layer} = {ratio:.2}"
                    );
                }
            }
        }
    }

    #[test]
    fn filled_controls_keep_readable_ink() {
        let pairs = [
            ("primary", "primary-fg"),
            ("brand", "brand-fg"),
            ("danger-solid", "danger-fg"),
            ("warning-solid", "warning-fg"),
            ("success-solid", "success-fg"),
            ("info-solid", "info-fg"),
        ];
        for (label, palette) in every_palette() {
            for (fill, ink) in pairs {
                let ratio = contrast(color(&palette, fill), color(&palette, ink));
                assert!(
                    ratio >= TEXT_CONTRAST,
                    "{label}: {ink} on {fill} = {ratio:.2}"
                );
            }
        }
    }

    #[test]
    fn text_stays_readable_on_subtle_status_backgrounds() {
        for (label, palette) in every_palette() {
            let app = color(&palette, "bg-app");
            for status in ["danger", "warning", "success", "info"] {
                let subtle = color(&palette, &format!("{status}-subtle")).over(app);
                let ratio = contrast(color(&palette, "text"), subtle);
                assert!(
                    ratio >= TEXT_CONTRAST,
                    "{label}: text on {status}-subtle = {ratio:.2}"
                );
            }
        }
    }

    #[test]
    fn layers_are_ordered_by_mode() {
        for preset in builtin_presets() {
            let dark = resolve_palette(&request(preset.id, true, 50)).unwrap();
            let lum = |p: &UiPalette, key| color(p, key).luminance();
            assert!(
                lum(&dark, "bg-app") < lum(&dark, "bg-raised"),
                "{}",
                preset.id
            );
            assert!(
                lum(&dark, "bg-raised") < lum(&dark, "border-strong"),
                "{}",
                preset.id
            );
            let light = resolve_palette(&request(preset.id, false, 50)).unwrap();
            assert!(
                lum(&light, "bg-app") > lum(&light, "border"),
                "{}",
                preset.id
            );
            assert!(
                lum(&light, "text") < lum(&light, "text-muted"),
                "{}",
                preset.id
            );
        }
    }

    #[test]
    fn higher_contrast_separates_text_further() {
        for dark in [true, false] {
            let soft = resolve_palette(&request(DEFAULT_PRESET_ID, dark, 0)).unwrap();
            let sharp = resolve_palette(&request(DEFAULT_PRESET_ID, dark, 100)).unwrap();
            let ratio = |p: &UiPalette| contrast(color(p, "text"), color(p, "bg-app"));
            assert!(ratio(&sharp) > ratio(&soft), "dark={dark}");
        }
    }

    #[test]
    fn mono_primary_uses_ink_and_accent_primary_uses_brand() {
        let mono = resolve_palette(&request(DEFAULT_PRESET_ID, true, 50)).unwrap();
        assert_ne!(mono["primary"], mono["brand"]);
        let accent = resolve_palette(&UiPaletteRequest {
            primary: UiPrimaryStyle::Accent,
            ..request(DEFAULT_PRESET_ID, true, 50)
        })
        .unwrap();
        assert_eq!(accent["primary"], accent["brand"]);
        assert_eq!(accent["primary-fg"], accent["brand-fg"]);
    }

    #[test]
    fn custom_hue_and_tint_change_the_neutrals() {
        let gray = resolve_palette(&request(DEFAULT_PRESET_ID, true, 50)).unwrap();
        let tinted = resolve_palette(&UiPaletteRequest {
            hue: Some(150.0),
            tint: Some(100),
            ..request(DEFAULT_PRESET_ID, true, 50)
        })
        .unwrap();
        assert_ne!(gray["bg-app"], tinted["bg-app"]);
        let tinted_bg = color(&tinted, "bg-surface");
        assert!(tinted_bg.g > tinted_bg.r, "a green hue should lean green");
    }

    #[test]
    fn rejects_invalid_requests() {
        let unknown = request("missing", true, 50);
        assert!(resolve_palette(&unknown).is_err());
        let too_much = request(DEFAULT_PRESET_ID, true, 101);
        assert!(resolve_palette(&too_much).is_err());
        for accent in ["38bdf8", "#38bdf", "#38bdfz", "red", "#38bdf8ff"] {
            let req = UiPaletteRequest {
                accent: Some(accent.to_string()),
                ..request(DEFAULT_PRESET_ID, true, 50)
            };
            assert!(resolve_palette(&req).is_err(), "{accent}");
        }
        let bad_tint = UiPaletteRequest {
            tint: Some(101),
            ..request(DEFAULT_PRESET_ID, true, 50)
        };
        assert!(resolve_palette(&bad_tint).is_err());
        let bad_hue = UiPaletteRequest {
            hue: Some(f64::NAN),
            ..request(DEFAULT_PRESET_ID, true, 50)
        };
        assert!(resolve_palette(&bad_hue).is_err());
    }

    #[test]
    fn every_palette_has_the_same_token_set() {
        let palettes = every_palette();
        let keys: Vec<_> = palettes[0].1.keys().collect();
        assert!(keys.len() >= 40);
        for (label, palette) in &palettes {
            assert_eq!(palette.keys().collect::<Vec<_>>(), keys, "{label}");
        }
    }
}
