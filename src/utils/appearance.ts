import type { UiPalette, UiPaletteRequest, UiPrimaryStyle } from '../types/uiTheme';

export type ColorModePreference = 'system' | 'light' | 'dark';
export type ResolvedColorMode = 'light' | 'dark';
export type RadiusPreference = 'none' | 'small' | 'medium' | 'large';
export type DensityPreference = 'compact' | 'comfortable' | 'spacious';
export type MotionPreference = 'system' | 'full' | 'reduced' | 'off';
export type UiFontPreference = 'inter' | 'system';

export interface AppearancePreferences {
  mode: ColorModePreference;
  presetId: string;
  /** Accent override as `#rrggbb`, or null for the preset's accent. */
  accent: string | null;
  /** 0 (soft) to 100 (sharp). */
  contrast: number;
  /** Neutral hue override in degrees, or null for the preset's hue. */
  hue: number | null;
  /** Neutral tint override 0 to 100, or null for the preset's tint. */
  tint: number | null;
  primary: UiPrimaryStyle;
  radius: RadiusPreference;
  density: DensityPreference;
  fontScale: number;
  uiFont: UiFontPreference;
  motion: MotionPreference;
}

export const DEFAULT_APPEARANCE: AppearancePreferences = {
  mode: 'dark',
  presetId: 'graphite',
  accent: null,
  contrast: 50,
  hue: null,
  tint: null,
  primary: 'mono',
  radius: 'medium',
  density: 'comfortable',
  fontScale: 1,
  uiFont: 'inter',
  motion: 'system',
};

export const FONT_SCALES = [0.92, 1, 1.08, 1.16] as const;

export const RADIUS_SCALES: Record<RadiusPreference, number> = {
  none: 0,
  small: 0.5,
  medium: 1,
  large: 1.5,
};

export const APPEARANCE_STORAGE_KEY = 'ui-appearance';
const PALETTE_CACHE_KEY = 'ui-palette-cache';
/** Pre-redesign light/dark choice, migrated on first load. */
const LEGACY_MODE_KEY = 'mobaxtauri-theme';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const TOKEN_NAME = /^[a-z][a-z-]*$/;
const TOKEN_VALUE = /^(#[0-9a-f]{6}|rgba\(\d{1,3}, \d{1,3}, \d{1,3}, [01](\.\d+)?\))$/i;

const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;

const clampInt = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : null;

const nearestFontScale = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_APPEARANCE.fontScale;
  return FONT_SCALES.reduce((best, scale) =>
    Math.abs(scale - value) < Math.abs(best - value) ? scale : best,
  );
};

/** Coerces untrusted stored data into valid preferences, field by field. */
export const normalizeAppearance = (raw: unknown): AppearancePreferences => {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_APPEARANCE;
  return {
    mode: oneOf(input.mode, ['system', 'light', 'dark'], d.mode),
    presetId:
      typeof input.presetId === 'string' && /^[a-z0-9-]{1,32}$/.test(input.presetId)
        ? input.presetId
        : d.presetId,
    accent:
      typeof input.accent === 'string' && HEX_COLOR.test(input.accent)
        ? input.accent.toLowerCase()
        : null,
    contrast: clampInt(input.contrast, 0, 100) ?? d.contrast,
    hue: input.hue === null ? null : clampInt(input.hue, 0, 359),
    tint: input.tint === null ? null : clampInt(input.tint, 0, 100),
    primary: oneOf(input.primary, ['mono', 'accent'], d.primary),
    radius: oneOf(input.radius, ['none', 'small', 'medium', 'large'], d.radius),
    density: oneOf(input.density, ['compact', 'comfortable', 'spacious'], d.density),
    fontScale: nearestFontScale(input.fontScale),
    uiFont: oneOf(input.uiFont, ['inter', 'system'], d.uiFont),
    motion: oneOf(input.motion, ['system', 'full', 'reduced', 'off'], d.motion),
  };
};

export const loadAppearance = (): AppearancePreferences => {
  try {
    const stored = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (stored) return normalizeAppearance(JSON.parse(stored));
  } catch {
    // Corrupt JSON falls through to the defaults.
  }
  const legacy = localStorage.getItem(LEGACY_MODE_KEY);
  return {
    ...DEFAULT_APPEARANCE,
    mode: legacy === 'light' || legacy === 'dark' ? legacy : DEFAULT_APPEARANCE.mode,
  };
};

export const saveAppearance = (preferences: AppearancePreferences): void => {
  localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(preferences));
};

export const resolveColorMode = (
  mode: ColorModePreference,
  systemPrefersDark: boolean,
): ResolvedColorMode => (mode === 'system' ? (systemPrefersDark ? 'dark' : 'light') : mode);

export const toPaletteRequest = (
  preferences: AppearancePreferences,
  mode: ResolvedColorMode,
): UiPaletteRequest => ({
  presetId: preferences.presetId,
  dark: mode === 'dark',
  accent: preferences.accent,
  contrast: preferences.contrast,
  hue: preferences.hue,
  tint: preferences.tint,
  primary: preferences.primary,
});

/** Keeps only well-formed token entries, so a tampered cache cannot inject CSS. */
export const sanitizePalette = (palette: unknown): UiPalette => {
  if (!palette || typeof palette !== 'object') return {};
  return Object.fromEntries(
    Object.entries(palette as Record<string, unknown>).filter(
      (entry): entry is [string, string] =>
        TOKEN_NAME.test(entry[0]) && typeof entry[1] === 'string' && TOKEN_VALUE.test(entry[1]),
    ),
  );
};

const cacheKey = (request: UiPaletteRequest) => JSON.stringify(request);

export const loadCachedPalette = (request: UiPaletteRequest): UiPalette | null => {
  try {
    const cached = JSON.parse(localStorage.getItem(PALETTE_CACHE_KEY) ?? 'null') as {
      key?: string;
      palette?: unknown;
    } | null;
    if (!cached || cached.key !== cacheKey(request)) return null;
    const palette = sanitizePalette(cached.palette);
    return Object.keys(palette).length ? palette : null;
  } catch {
    return null;
  }
};

export const saveCachedPalette = (request: UiPaletteRequest, palette: UiPalette): void => {
  localStorage.setItem(PALETTE_CACHE_KEY, JSON.stringify({ key: cacheKey(request), palette }));
};

/** Writes palette tokens as `--color-*` custom properties, or clears them. */
export const applyPalette = (root: HTMLElement, palette: UiPalette | null): void => {
  for (let index = root.style.length - 1; index >= 0; index -= 1) {
    const property = root.style.item(index);
    if (property.startsWith('--color-')) root.style.removeProperty(property);
  }
  if (!palette) return;
  for (const [name, value] of Object.entries(sanitizePalette(palette))) {
    root.style.setProperty(`--color-${name}`, value);
  }
};

/** Applies everything except colors: mode, density, radius, type, motion. */
export const applyAppearanceAttributes = (
  root: HTMLElement,
  preferences: AppearancePreferences,
  mode: ResolvedColorMode,
): void => {
  root.dataset.theme = mode;
  root.dataset.density = preferences.density;
  root.dataset.font = preferences.uiFont;
  root.dataset.motion = preferences.motion;
  root.classList.toggle('dark', mode === 'dark');
  root.classList.toggle('light', mode === 'light');
  root.style.colorScheme = mode;
  root.style.setProperty('--radius-scale', String(RADIUS_SCALES[preferences.radius]));
  root.style.setProperty('--font-scale', String(preferences.fontScale));
};
