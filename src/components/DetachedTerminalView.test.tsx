import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DetachedTerminalView from './DetachedTerminalView';
import { useSessionStore } from '../store/useSessionStore';

const windowApi = vi.hoisted(() => ({
  close: vi.fn(() => Promise.resolve()),
  onCloseRequested: vi.fn(() => Promise.resolve(() => {})),
  emit: vi.fn(() => Promise.resolve()),
}));

vi.mock('@tauri-apps/api/webviewWindow', () => ({
  getCurrentWebviewWindow: () => ({
    close: windowApi.close,
    onCloseRequested: windowApi.onCloseRequested,
  }),
}));

vi.mock('@tauri-apps/api/event', () => ({ emit: windowApi.emit }));

// The real terminal needs xterm and a canvas; the view only hosts it.
vi.mock('./Terminal', () => ({
  TerminalInstance: ({ sessionId }: { sessionId: string }) => (
    <div data-testid="terminal">{sessionId}</div>
  ),
}));

describe('DetachedTerminalView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.setState({
      sessions: [
        {
          id: 'ssh-lab',
          name: 'Lab',
          type: 'ssh',
          host: 'lab.example.test',
          user: 'root',
          status: 'disconnected',
        },
      ],
      loadSessions: () => Promise.resolve(),
    });
  });

  it('rebuilds the instance and shows a header over the attached terminal', async () => {
    render(<DetachedTerminalView sessionId="ssh-lab::1" />);

    expect(await screen.findByTestId('terminal')).toHaveTextContent('ssh-lab::1');
    expect(screen.getByText('Lab')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Connected' })).toBeInTheDocument();
  });

  it('docks back by handing the session to the main window', async () => {
    render(<DetachedTerminalView sessionId="ssh-lab::1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Dock back' }));
    await waitFor(() => expect(windowApi.close).toHaveBeenCalled());
    expect(windowApi.emit).toHaveBeenCalledWith('detached-dock', 'ssh-lab::1');
  });
});
