/** Mirrors Rust `ui_theme::UiThemePreset` (serde camelCase). */
export interface UiThemePreset {
  id: string;
  name: string;
  /** Hue in degrees of the neutral surfaces. */
  hue: number;
  /** Strength of the neutral tint, 0 to 100. */
  tint: number;
  accent: string;
}

/** Mirrors Rust `ui_theme::UiAccentSwatch`. */
export interface UiAccentSwatch {
  id: string;
  name: string;
  color: string;
}

/** Mirrors Rust `ui_theme::UiThemeCatalogue`. */
export interface UiThemeCatalogue {
  presets: UiThemePreset[];
  accents: UiAccentSwatch[];
}

export type UiPrimaryStyle = 'mono' | 'accent';

/** Mirrors Rust `ui_theme::UiPaletteRequest`. */
export interface UiPaletteRequest {
  presetId: string;
  dark: boolean;
  accent: string | null;
  contrast: number;
  hue: number | null;
  tint: number | null;
  primary: UiPrimaryStyle;
}

/** Design token name (without the `--color-` prefix) to CSS color. */
export type UiPalette = Record<string, string>;
