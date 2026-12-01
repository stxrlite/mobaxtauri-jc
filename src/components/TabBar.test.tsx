import type { ComponentProps } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TabBar from './TabBar';
import { useSessionStore } from '../store/useSessionStore';

const renderTabBar = (overrides: Partial<ComponentProps<typeof TabBar>> = {}) => {
  const props: ComponentProps<typeof TabBar> = {
    onNewSession: vi.fn(),
    paneCount: 1,
    paneSessionIds: ['ssh-prod'],
    paneLayout: 'columns',
    broadcastInput: false,
    onSetPaneLayout: vi.fn(),
    onToggleBroadcast: vi.fn(),
    onActivateSession: vi.fn(),
    onDetachSession: vi.fn(),
    ...overrides,
  };
  render(<TabBar {...props} />);
  return props;
};

describe('TabBar accessibility', () => {
  beforeEach(() => {
    useSessionStore.setState({
      sessions: [
        {
          id: 'ssh-prod',
          name: 'Production',
          type: 'ssh',
          status: 'connected',
          host: 'prod.example',
          user: 'root',
        },
        {
          id: 'ssh-prod::1',
          configId: 'ssh-prod',
          name: 'Production',
          type: 'ssh',
          status: 'connected',
          host: 'prod.example',
          user: 'root',
          ephemeral: true,
        },
      ],
      openTabs: ['ssh-prod', 'ssh-prod::1'],
      activeSessionId: 'ssh-prod',
    });
  });

  it('offers pane layout choices and disables four-pane mode with too few tabs', () => {
    const { onSetPaneLayout } = renderTabBar();

    fireEvent.click(screen.getByRole('button', { name: 'Split panes side by side' }));
    expect(onSetPaneLayout).toHaveBeenCalledWith('columns');
    expect(screen.getByRole('button', { name: 'Four-pane grid' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Single pane' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('returns to a single pane when the active split is chosen again', () => {
    const { onSetPaneLayout } = renderTabBar({
      paneCount: 2,
      paneSessionIds: ['ssh-prod', 'ssh-prod::1'],
    });

    const columns = screen.getByRole('button', { name: 'Split panes side by side' });
    expect(columns).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(columns);
    expect(onSetPaneLayout).toHaveBeenCalledWith('single');
  });

  it('marks broadcast input as on and disables it for a single pane', () => {
    renderTabBar();
    expect(screen.getByRole('button', { name: 'Broadcast input to visible panes' })).toBeDisabled();

    renderTabBar({
      paneCount: 2,
      paneSessionIds: ['ssh-prod', 'ssh-prod::1'],
      broadcastInput: true,
    });
    const toggles = screen.getAllByRole('button', { name: 'Broadcast input to visible panes' });
    expect(toggles[1]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Broadcasting')).toBeInTheDocument();
  });

  it('opens a new session only from a double-click on empty bar space', () => {
    const props = renderTabBar({ paneCount: 2, paneSessionIds: ['ssh-prod', 'ssh-dev'] });
    fireEvent.doubleClick(screen.getByRole('button', { name: /broadcast/i }));
    expect(props.onNewSession).not.toHaveBeenCalled();

    const bar = screen.getByRole('tablist').parentElement as HTMLElement;
    fireEvent.doubleClick(bar);
    expect(props.onNewSession).toHaveBeenCalledTimes(1);
  });

  it('exposes a tablist with selected tabs and arrow navigation', () => {
    const { onActivateSession } = renderTabBar();

    expect(screen.getByRole('tablist', { name: 'Session tabs' })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(onActivateSession).toHaveBeenCalledWith('ssh-prod::1');
  });

  it('closes a disconnected tab without asking and animates it out', async () => {
    useSessionStore.setState((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === 'ssh-prod::1' ? { ...session, status: 'disconnected' } : session,
      ),
    }));
    renderTabBar();

    const closeButtons = screen.getAllByRole('button', { name: 'Close tab' });
    fireEvent.click(closeButtons[1]);

    expect(useSessionStore.getState().openTabs).toEqual(['ssh-prod']);
    await waitFor(() => expect(screen.getAllByRole('tab')).toHaveLength(1));
  });
});
