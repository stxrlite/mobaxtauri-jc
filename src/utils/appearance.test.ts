import { beforeEach, describe, expect, it } from 'vitest';
import {
  APPEARANCE_STORAGE_KEY,
  applyAppearanceAttributes,
  applyPalette,
  DEFAULT_APPEARANCE,
  loadAppearance,
  loadCachedPalette,
  normalizeAppearance,
  resolveColorMode,
  sanitizePalette,
  saveCachedPalette,
  toPaletteRequest,
} from './appearance';

describe('appearance preferences', () => {
  beforeEach(() => localStorage.clear());

  it('keeps valid preferences and repairs invalid fields individually', () => {
    const normalized = normalizeAppearance({
      mode: 'system',
      presetId: 'moss',
      accent: '#ABCDEF',
      contrast: 140,
      hue: 400,
      tint: -5,
      primary: 'accent',
      radius: 'huge',
      density: 'compact',
      fontScale: 1.1,
      uiFont: 'comic',
      motion: 'off',
    });
    expect(normalized).toEqual({
      mode: 'system',
      presetId: 'moss',
      accent: '#abcdef',
      contrast: 100,
      hue: 359,
      tint: 0,
      primary: 'accent',
      radius: DEFAULT_APPEARANCE.radius,
      density: 'compact',
      fontScale: 1.08,
      uiFont: DEFAULT_APPEARANCE.uiFont,
      motion: 'off',
    });
  });

  it('rejects malformed accents and preset ids', () => {
    const normalized = normalizeAppearance({ accent: 'red;}', presetId: '../evil' });
    expect(normalized.accent).toBeNull();
    expect(normalized.presetId).toBe(DEFAULT_APPEARANCE.presetId);
  });

  it('returns defaults for non-object input', () => {
    expect(normalizeAppearance('nope')).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(null)).toEqual(DEFAULT_APPEARANCE);
  });

  it('migrates the legacy light/dark choice when nothing new is stored', () => {
    localStorage.setItem('mobaxtauri-theme', 'light');
    expect(loadAppearance().mode).toBe('light');
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify({ mode: 'dark' }));
    expect(loadAppearance().mode).toBe('dark');
  });

  it('survives corrupt stored JSON', () => {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, '{broken');
    expect(loadAppearance()).toEqual(DEFAULT_APPEARANCE);
  });

  it('resolves system mode from the OS preference', () => {
    expect(resolveColorMode('system', true)).toBe('dark');
    expect(resolveColorMode('system', false)).toBe('light');
    expect(resolveColorMode('light', true)).toBe('light');
  });
});

describe('palette cache and application', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  it('only serves a cached palette for the exact same request', () => {
    const request = toPaletteRequest(DEFAULT_APPEARANCE, 'dark');
    saveCachedPalette(request, { text: '#ffffff' });
    expect(loadCachedPalette(request)).toEqual({ text: '#ffffff' });
    expect(loadCachedPalette({ ...request, dark: false })).toBeNull();
  });

  it('drops tokens that are not plain hex or rgba colors', () => {
    expect(
      sanitizePalette({
        text: '#ffffff',
        backdrop: 'rgba(0, 0, 0, 0.60)',
        evil: 'url(https://example.com)',
        'bad name': '#000000',
      }),
    ).toEqual({ text: '#ffffff', backdrop: 'rgba(0, 0, 0, 0.60)' });
  });

  it('writes tokens as custom properties and clears stale ones', () => {
    const root = document.documentElement;
    applyPalette(root, { text: '#ffffff', 'bg-app': '#000000' });
    expect(root.style.getPropertyValue('--color-text')).toBe('#ffffff');
    applyPalette(root, { text: '#eeeeee' });
    expect(root.style.getPropertyValue('--color-bg-app')).toBe('');
    applyPalette(root, null);
    expect(root.style.getPropertyValue('--color-text')).toBe('');
  });

  it('applies mode, density, radius, and type attributes', () => {
    const root = document.documentElement;
    applyAppearanceAttributes(
      root,
      { ...DEFAULT_APPEARANCE, density: 'compact', radius: 'none', fontScale: 1.16 },
      'light',
    );
    expect(root.dataset.theme).toBe('light');
    expect(root.dataset.density).toBe('compact');
    expect(root.classList.contains('light')).toBe(true);
    expect(root.style.getPropertyValue('--radius-scale')).toBe('0');
    expect(root.style.getPropertyValue('--font-scale')).toBe('1.16');
  });
});
