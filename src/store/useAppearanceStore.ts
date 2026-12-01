import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { MotionGlobalConfig } from 'motion/react';
import type { UiPalette, UiThemeCatalogue } from '../types/uiTheme';
import {
  APPEARANCE_STORAGE_KEY,
  applyAppearanceAttributes,
  applyPalette,
  DEFAULT_APPEARANCE,
  loadAppearance,
  loadCachedPalette,
  normalizeAppearance,
  resolveColorMode,
  saveAppearance,
  saveCachedPalette,
  toPaletteRequest,
  type AppearancePreferences,
  type ResolvedColorMode,
} from '../utils/appearance';

const DARK_QUERY = '(prefers-color-scheme: dark)';
const THEME_FADE_MS = 320;

const systemPrefersDark = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;

interface AppearanceState {
  preferences: AppearancePreferences;
  resolvedMode: ResolvedColorMode;
  catalogue: UiThemeCatalogue | null;
  palette: UiPalette | null;

  update: (changes: Partial<AppearancePreferences>) => void;
  reset: () => void;
  fetchCatalogue: () => Promise<void>;
  refreshPalette: () => Promise<void>;
  /** Re-reads preferences another window saved. */
  reload: () => void;
  setSystemDark: (dark: boolean) => void;
}

/** `off` skips JavaScript-driven animation entirely; tests always skip. */
const syncMotion = (preferences: AppearancePreferences) => {
  MotionGlobalConfig.skipAnimations =
    preferences.motion === 'off' || import.meta.env.MODE === 'test';
};

let paletteRequestSerial = 0;
let fadeTimer: ReturnType<typeof setTimeout> | undefined;

/** Cross-fades colors for a moment so a theme switch does not flash. */
const fadeThemeChange = (preferences: AppearancePreferences) => {
  const root = document.documentElement;
  if (preferences.motion === 'off' || preferences.motion === 'reduced') return;
  root.dataset.themeFade = '';
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => delete root.dataset.themeFade, THEME_FADE_MS);
};

export const useAppearanceStore = create<AppearanceState>((set, get) => {
  const initial = loadAppearance();
  const commit = (preferences: AppearancePreferences, systemDark = systemPrefersDark()) => {
    const resolvedMode = resolveColorMode(preferences.mode, systemDark);
    applyAppearanceAttributes(document.documentElement, preferences, resolvedMode);
    syncMotion(preferences);
    set({ preferences, resolvedMode });
    void get().refreshPalette();
  };

  return {
    preferences: initial,
    resolvedMode: resolveColorMode(initial.mode, systemPrefersDark()),
    catalogue: null,
    palette: null,

    update: (changes) => {
      const preferences = normalizeAppearance({ ...get().preferences, ...changes });
      saveAppearance(preferences);
      fadeThemeChange(preferences);
      commit(preferences);
    },

    reset: () => {
      saveAppearance(DEFAULT_APPEARANCE);
      fadeThemeChange(DEFAULT_APPEARANCE);
      commit(DEFAULT_APPEARANCE);
    },

    fetchCatalogue: async () => {
      try {
        const catalogue = await invoke<UiThemeCatalogue>('ui_theme_catalogue');
        if (!catalogue?.presets?.length) return;
        set({ catalogue });
        // A preset removed in a newer build falls back to the default.
        const { preferences } = get();
        if (!catalogue.presets.some((preset) => preset.id === preferences.presetId)) {
          get().update({ presetId: DEFAULT_APPEARANCE.presetId });
        }
      } catch (error) {
        console.error('Failed to load interface themes', error);
      }
    },

    refreshPalette: async () => {
      const { preferences, resolvedMode } = get();
      const request = toPaletteRequest(preferences, resolvedMode);
      const serial = ++paletteRequestSerial;
      const cached = loadCachedPalette(request);
      if (cached) {
        applyPalette(document.documentElement, cached);
        set({ palette: cached });
      }
      try {
        const palette = await invoke<UiPalette>('ui_theme_palette', { request });
        // A newer request superseded this one while it was in flight.
        if (serial !== paletteRequestSerial || !palette || typeof palette !== 'object') return;
        applyPalette(document.documentElement, palette);
        saveCachedPalette(request, palette);
        set({ palette });
      } catch (error) {
        if (serial !== paletteRequestSerial) return;
        console.error('Failed to resolve interface palette', error);
        if (!cached) {
          // Fall back to the stylesheet defaults for the current mode.
          applyPalette(document.documentElement, null);
          set({ palette: null });
        }
      }
    },

    reload: () => commit(loadAppearance()),

    setSystemDark: (dark) => commit(get().preferences, dark),
  };
});

/**
 * Applies stored appearance before React renders, then keeps it in sync with
 * the OS color scheme and with changes saved by other windows.
 */
export const bootstrapAppearance = (): void => {
  const store = useAppearanceStore.getState();
  const { preferences, resolvedMode } = store;
  const root = document.documentElement;
  applyAppearanceAttributes(root, preferences, resolvedMode);
  syncMotion(preferences);
  applyPalette(root, loadCachedPalette(toPaletteRequest(preferences, resolvedMode)));
  void store.refreshPalette();
  void store.fetchCatalogue();

  if (typeof window.matchMedia === 'function') {
    window
      .matchMedia(DARK_QUERY)
      .addEventListener('change', (event) =>
        useAppearanceStore.getState().setSystemDark(event.matches),
      );
  }
  window.addEventListener('storage', (event) => {
    if (event.key === APPEARANCE_STORAGE_KEY) useAppearanceStore.getState().reload();
  });
};
