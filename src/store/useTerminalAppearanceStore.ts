import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import type {
  TerminalCursorPreferences,
  TerminalFontPreferences,
  TerminalTheme,
} from '../types/terminalTheme';
import {
  clampFontSize,
  clampLineHeight,
  isTerminalAppearanceKey,
  loadCursorPreferences,
  loadFontPreferences,
  normalizeCursorPreferences,
  saveCursorPreferences,
  loadSelectedThemeId,
  saveFontPreferences,
  saveSelectedThemeId,
} from '../utils/terminalAppearance';

interface TerminalAppearanceState {
  /** Scheme catalogue from the backend; empty until fetched. */
  themes: TerminalTheme[];
  /** Explicit user choice, or null to follow the light/dark UI mode. */
  selectedThemeId: string | null;
  fontPreferences: TerminalFontPreferences;
  cursorPreferences: TerminalCursorPreferences;
  isLoadingThemes: boolean;

  fetchThemes: () => Promise<void>;
  /** Re-read the saved settings, after another window changed them. */
  reload: () => void;
  selectTheme: (themeId: string | null) => void;
  updateFontPreferences: (changes: Partial<TerminalFontPreferences>) => void;
  updateCursorPreferences: (changes: Partial<TerminalCursorPreferences>) => void;
}

export const useTerminalAppearanceStore = create<TerminalAppearanceState>((set, get) => ({
  themes: [],
  selectedThemeId: loadSelectedThemeId(),
  fontPreferences: loadFontPreferences(),
  cursorPreferences: loadCursorPreferences(),
  isLoadingThemes: false,

  fetchThemes: async () => {
    if (get().isLoadingThemes) return;
    set({ isLoadingThemes: true });
    try {
      const themes = await invoke<TerminalTheme[]>('terminal_themes');
      set({ themes, isLoadingThemes: false });
    } catch (error) {
      console.error('Failed to load terminal themes', error);
      set({ isLoadingThemes: false });
    }
  },

  reload: () =>
    set({
      selectedThemeId: loadSelectedThemeId(),
      fontPreferences: loadFontPreferences(),
      cursorPreferences: loadCursorPreferences(),
    }),

  selectTheme: (themeId) => {
    saveSelectedThemeId(themeId);
    set({ selectedThemeId: themeId });
  },

  updateFontPreferences: (changes) => {
    const current = get().fontPreferences;
    const next: TerminalFontPreferences = {
      ...current,
      ...changes,
      size: clampFontSize(changes.size ?? current.size),
      lineHeight: clampLineHeight(changes.lineHeight ?? current.lineHeight),
    };
    saveFontPreferences(next);
    set({ fontPreferences: next });
  },

  updateCursorPreferences: (changes) => {
    const next = normalizeCursorPreferences({ ...get().cursorPreferences, ...changes });
    saveCursorPreferences(next);
    set({ cursorPreferences: next });
  },
}));

// Pop-out windows share these settings with the main window; follow changes
// made there so every terminal keeps the same theme, font, and cursor.
window.addEventListener('storage', (event) => {
  if (isTerminalAppearanceKey(event.key)) useTerminalAppearanceStore.getState().reload();
});
