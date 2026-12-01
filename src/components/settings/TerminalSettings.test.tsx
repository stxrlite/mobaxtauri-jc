import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TerminalSettings from './TerminalSettings';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useTerminalAppearanceStore } from '../../store/useTerminalAppearanceStore';
import type { TerminalTheme } from '../../types/terminalTheme';

const theme = (id: string, name: string, dark: boolean): TerminalTheme => ({
  id,
  name,
  dark,
  background: dark ? '#101010' : '#fafafa',
  foreground: dark ? '#f2f2f2' : '#1a1a1a',
  cursor: '#38bdf8',
  cursorAccent: '#101010',
  selection: '#264f78',
  black: '#000000',
  red: '#cd3131',
  green: '#0dbc79',
  yellow: '#e5e510',
  blue: '#2472c8',
  magenta: '#bc3fbc',
  cyan: '#11a8cd',
  white: '#e5e5e5',
  brightBlack: '#666666',
  brightRed: '#f14c4c',
  brightGreen: '#23d18b',
  brightYellow: '#f5f543',
  brightBlue: '#3b8eea',
  brightMagenta: '#d670d6',
  brightCyan: '#29b8db',
  brightWhite: '#ffffff',
});

const initialTerminal = useTerminalAppearanceStore.getState();
const initialAppearance = useAppearanceStore.getState();

describe('TerminalSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppearanceStore.setState({ resolvedMode: 'dark' });
    useTerminalAppearanceStore.setState({
      themes: [theme('mobaxtauri-dark', 'MobaXTauri Dark', true), theme('paper', 'Paper', false)],
      selectedThemeId: null,
      isLoadingThemes: false,
      fetchThemes: vi.fn(async () => undefined),
    });
  });

  afterEach(() => {
    cleanup();
    useTerminalAppearanceStore.setState(initialTerminal, true);
    useAppearanceStore.setState(initialAppearance, true);
  });

  it('shows every scheme as a selectable swatch card', () => {
    render(<TerminalSettings />);

    const group = screen.getByRole('radiogroup', { name: 'Terminal color theme' });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Match app appearance' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Paper' }));
    expect(useTerminalAppearanceStore.getState().selectedThemeId).toBe('paper');
    expect(screen.getByRole('radio', { name: 'Paper' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.keyDown(screen.getByRole('radio', { name: 'Paper' }), { key: 'Home' });
    expect(useTerminalAppearanceStore.getState().selectedThemeId).toBeNull();
  });

  it('updates the terminal font through the store', () => {
    render(<TerminalSettings />);

    fireEvent.change(screen.getByLabelText('Font size'), { target: { value: '18' } });
    expect(useTerminalAppearanceStore.getState().fontPreferences.size).toBe(18);

    fireEvent.click(screen.getByRole('radio', { name: 'Bold' }));
    expect(useTerminalAppearanceStore.getState().fontPreferences.weight).toBe('bold');
  });
});
