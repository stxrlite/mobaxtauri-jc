import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { UiPalette, UiPrimaryStyle, UiThemePreset } from '../../types/uiTheme';
import {
  DEFAULT_APPEARANCE,
  sanitizePalette,
  toPaletteRequest,
  type ResolvedColorMode,
} from '../../utils/appearance';

/** A resolved palette, `'error'` when it could not be resolved, or absent while loading. */
export type PresetPaletteState = UiPalette | 'error';

/** Waits for slider drags to settle before resolving every preset again. */
const REFRESH_DELAY_MS = 120;

/**
 * Resolves each preset's palette in the current mode and contrast, without
 * the user's accent and tint overrides, for the theme preview cards. Earlier
 * results stay visible until newer ones arrive, so previews never flash.
 */
export function usePresetPalettes(
  presets: UiThemePreset[],
  mode: ResolvedColorMode,
  contrast: number,
  primary: UiPrimaryStyle,
): Record<string, PresetPaletteState> {
  const [palettes, setPalettes] = useState<Record<string, PresetPaletteState>>({});

  useEffect(() => {
    if (presets.length === 0) return;
    let disposed = false;
    const base = toPaletteRequest({ ...DEFAULT_APPEARANCE, contrast, primary }, mode);
    const store = (id: string, state: PresetPaletteState) => {
      if (!disposed) setPalettes((current) => ({ ...current, [id]: state }));
    };

    const timer = setTimeout(() => {
      for (const preset of presets) {
        const request = { ...base, presetId: preset.id, accent: null, hue: null, tint: null };
        invoke<UiPalette>('ui_theme_palette', { request })
          .then((palette) => {
            const safe = sanitizePalette(palette);
            store(preset.id, Object.keys(safe).length > 0 ? safe : 'error');
          })
          .catch(() => store(preset.id, 'error'));
      }
    }, REFRESH_DELAY_MS);

    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [presets, mode, contrast, primary]);

  return palettes;
}
