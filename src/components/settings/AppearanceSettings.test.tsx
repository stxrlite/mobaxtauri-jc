import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AppearanceSettings from './AppearanceSettings';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useLocaleStore } from '../../store/useLocaleStore';
import type { UiPaletteRequest, UiThemeCatalogue } from '../../types/uiTheme';
import { DEFAULT_APPEARANCE, type AppearancePreferences } from '../../utils/appearance';

const catalogue: UiThemeCatalogue = {
  presets: [
    { id: 'graphite', name: 'Graphite', hue: 270, tint: 0, accent: '#38bdf8' },
    { id: 'moss', name: 'Moss', hue: 150, tint: 30, accent: '#22c55e' },
    { id: 'ember', name: 'Ember', hue: 25, tint: 26, accent: '#f43f5e' },
  ],
  accents: [
    { id: 'sky', name: 'Sky', color: '#38bdf8' },
    { id: 'blue', name: 'Blue', color: '#3b82f6' },
  ],
};

const palette = {
  'bg-app': '#101010',
  'bg-surface': '#161616',
  border: '#282828',
  text: '#f2f2f2',
  'text-muted': '#bababa',
  'text-subtle': '#959595',
  primary: '#f2f2f2',
  brand: '#38bdf8',
};

const tauriInvoke = () =>
  vi.mocked(
    (window as unknown as { __TAURI_INTERNALS__: { invoke: ReturnType<typeof vi.fn> } })
      .__TAURI_INTERNALS__.invoke,
  );

const initialAppearance = useAppearanceStore.getState();
const initialLocale = useLocaleStore.getState().locale;

const seed = (preferences: Partial<AppearancePreferences> = {}) => {
  const update = vi.fn();
  const reset = vi.fn();
  useAppearanceStore.setState({
    catalogue,
    preferences: { ...DEFAULT_APPEARANCE, ...preferences },
    resolvedMode: 'dark',
    update,
    reset,
  });
  return { update, reset };
};

const paletteRequests = () =>
  tauriInvoke()
    .mock.calls.filter(([command]) => command === 'ui_theme_palette')
    .map(([, args]) => (args as { request: UiPaletteRequest }).request);

describe('AppearanceSettings', () => {
  beforeEach(() => {
    tauriInvoke().mockImplementation(async (command: string, args?: unknown) => {
      if (command !== 'ui_theme_palette') return [];
      const { request } = args as { request: UiPaletteRequest };
      if (request.presetId === 'ember') throw new Error('palette unavailable');
      return palette;
    });
  });

  afterEach(() => {
    cleanup();
    tauriInvoke().mockReset();
    tauriInvoke().mockImplementation(async () => []);
    useAppearanceStore.setState(initialAppearance, true);
    useLocaleStore.getState().setLocale(initialLocale);
  });

  it('previews each preset without overrides and survives a failed palette', async () => {
    const { update } = seed({ accent: '#ff0000', hue: 10, tint: 80, contrast: 70 });
    render(<AppearanceSettings />);

    const themes = screen.getByRole('radiogroup', { name: 'Theme' });
    expect(within(themes).getAllByRole('radio')).toHaveLength(3);
    expect(within(themes).getByRole('radio', { name: 'Graphite' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await waitFor(() => expect(within(themes).getAllByTestId('preset-preview')).toHaveLength(2));
    expect(within(themes).getByRole('radio', { name: 'Ember' })).toBeInTheDocument();
    expect(paletteRequests()).toContainEqual({
      presetId: 'moss',
      dark: true,
      accent: null,
      contrast: 70,
      hue: null,
      tint: null,
      primary: 'mono',
    });

    fireEvent.click(within(themes).getByRole('radio', { name: 'Moss' }));
    expect(update).toHaveBeenCalledWith({ presetId: 'moss' });
  });

  it('shows a loading line until the catalogue arrives', () => {
    seed();
    useAppearanceStore.setState({ catalogue: null });
    render(<AppearanceSettings />);
    expect(screen.getByText('Loading themes…')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup', { name: 'Theme' })).not.toBeInTheDocument();
  });

  it('switches color mode and primary style', () => {
    const { update } = seed();
    render(<AppearanceSettings />);

    const mode = screen.getByRole('radiogroup', { name: 'Color mode' });
    fireEvent.click(within(mode).getByRole('radio', { name: 'Light' }));
    expect(update).toHaveBeenCalledWith({ mode: 'light' });

    const primary = screen.getByRole('radiogroup', { name: 'Primary actions' });
    fireEvent.click(within(primary).getByRole('radio', { name: 'Accent' }));
    expect(update).toHaveBeenCalledWith({ primary: 'accent' });
  });

  it('picks accents from swatches, the preset default, or a valid hex', () => {
    const { update } = seed({ accent: '#3b82f6' });
    render(<AppearanceSettings />);

    const accents = screen.getByRole('radiogroup', { name: 'Accent' });
    expect(within(accents).getByRole('radio', { name: 'Blue' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.click(within(accents).getByRole('radio', { name: 'Sky' }));
    expect(update).toHaveBeenLastCalledWith({ accent: '#38bdf8' });
    fireEvent.click(within(accents).getByRole('radio', { name: 'Preset default' }));
    expect(update).toHaveBeenLastCalledWith({ accent: null });

    update.mockClear();
    const hex = screen.getByLabelText('Custom accent color');
    fireEvent.change(hex, { target: { value: '#12ab' } });
    expect(hex).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Use a hex color such as #3b82f6.')).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();

    fireEvent.change(hex, { target: { value: '#12ABEF' } });
    expect(hex).not.toHaveAttribute('aria-invalid');
    expect(update).toHaveBeenCalledWith({ accent: '#12abef' });
  });

  it('adjusts contrast and reveals tint sliders only with a custom tint', async () => {
    const { update } = seed();
    const { unmount } = render(<AppearanceSettings />);

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Contrast' }), { key: 'ArrowRight' });
    expect(update).toHaveBeenCalledWith({ contrast: 51 });

    expect(screen.queryByRole('slider', { name: 'Hue' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Custom tint' }));
    expect(update).toHaveBeenCalledWith({ hue: 270, tint: 30 });
    unmount();

    const tinted = seed({ hue: 200, tint: 40 });
    render(<AppearanceSettings />);
    expect(screen.getByRole('switch', { name: 'Custom tint' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Hue' }), { key: 'End' });
    expect(tinted.update).toHaveBeenCalledWith({ hue: 359, tint: 40 });
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Tint strength' }), { key: 'Home' });
    expect(tinted.update).toHaveBeenCalledWith({ hue: 200, tint: 0 });

    fireEvent.click(screen.getByRole('switch', { name: 'Custom tint' }));
    expect(tinted.update).toHaveBeenCalledWith({ hue: null, tint: null });
    act(() => useAppearanceStore.setState({ preferences: { ...DEFAULT_APPEARANCE } }));
    await waitFor(() =>
      expect(screen.queryByRole('slider', { name: 'Hue' })).not.toBeInTheDocument(),
    );
  });

  it('updates radius, density, font size, interface font, and motion', () => {
    const { update } = seed();
    render(<AppearanceSettings />);

    const pick = (group: string, option: string) =>
      fireEvent.click(
        within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', {
          name: option,
        }),
      );

    pick('Corner radius', 'Large');
    expect(update).toHaveBeenCalledWith({ radius: 'large' });
    pick('Density', 'Compact');
    expect(update).toHaveBeenCalledWith({ density: 'compact' });
    pick('Font size', 'Extra large');
    expect(update).toHaveBeenCalledWith({ fontScale: 1.16 });
    pick('Interface font', 'System');
    expect(update).toHaveBeenCalledWith({ uiFont: 'system' });
    pick('Motion', 'Reduced');
    expect(update).toHaveBeenCalledWith({ motion: 'reduced' });
  });

  it('changes the language and resets appearance to defaults', async () => {
    const { reset } = seed();
    render(<AppearanceSettings />);

    fireEvent.click(screen.getByRole('combobox', { name: 'Language' }));
    fireEvent.click(screen.getByRole('option', { name: 'Bahasa Indonesia' }));
    expect(useLocaleStore.getState().locale).toBe('id');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Kembalikan ke bawaan' }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
