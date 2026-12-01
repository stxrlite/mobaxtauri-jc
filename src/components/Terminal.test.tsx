import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TerminalContainer from './Terminal';
import { useSessionStore } from '../store/useSessionStore';

// No tab is open in these tests, so xterm never mounts; stub it to keep jsdom
// from probing a canvas at import time.
vi.mock('@xterm/xterm', () => ({ Terminal: class {} }));
vi.mock('@xterm/addon-fit', () => ({ FitAddon: class {} }));
vi.mock('@xterm/addon-search', () => ({ SearchAddon: class {} }));
vi.mock('@xterm/addon-webgl', () => ({ WebglAddon: class {} }));
vi.mock('@xterm/addon-unicode11', () => ({ Unicode11Addon: class {} }));

describe('TerminalContainer', () => {
  beforeEach(() => {
    useSessionStore.setState({ sessions: [], openTabs: [], activeSessionId: null });
  });

  it('shows an empty state with a new session action when no tabs are open', () => {
    const onNewSession = vi.fn();
    render(
      <TerminalContainer
        paneSessionIds={[]}
        paneLayout="columns"
        onActivateSession={vi.fn()}
        onNewSession={onNewSession}
      />,
    );

    expect(screen.getByText('No open sessions')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New session' }));
    expect(onNewSession).toHaveBeenCalledTimes(1);
  });

  it('omits the action when no handler is given', () => {
    render(
      <TerminalContainer paneSessionIds={[]} paneLayout="columns" onActivateSession={vi.fn()} />,
    );

    expect(screen.getByText('No open sessions')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New session' })).not.toBeInTheDocument();
  });
});
