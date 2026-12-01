import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import ForwardSidebar from './ForwardSidebar';
import { useForwardStore } from '../store/useForwardStore';
import { useSessionStore } from '../store/useSessionStore';

vi.mock('../store/useSessionStore', () => ({
  useSessionStore: vi.fn(),
}));

vi.mock('../store/useForwardStore', () => ({
  useForwardStore: vi.fn(),
}));

const mockedUseSessionStore = useSessionStore as unknown as Mock;
const mockedUseForwardStore = useForwardStore as unknown as Mock;

const withSelector =
  (state: Record<string, unknown>) => (selector: (store: Record<string, unknown>) => unknown) =>
    selector(state);

const setSession = (status: string) => {
  mockedUseSessionStore.mockImplementation(
    withSelector({
      activeSessionId: 'session-1',
      sessions: [{ id: 'session-1', name: 'web', type: 'ssh', status }],
    }),
  );
};

const forwardActions = {
  fetchForwards: vi.fn(),
  addLocal: vi.fn(),
  addDynamic: vi.fn(),
  addRemote: vi.fn(),
  removeForward: vi.fn(),
};

const setForwards = (forwards: unknown[]) => {
  mockedUseForwardStore.mockImplementation(
    withSelector({ forwards, isLoading: false, error: null, ...forwardActions }),
  );
};

describe('ForwardSidebar', () => {
  beforeEach(() => vi.clearAllMocks());

  it('asks for an SSH session while disconnected', () => {
    setSession('disconnected');
    setForwards([]);
    render(<ForwardSidebar />);

    expect(screen.getByText('No SSH session')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add local forward' })).not.toBeInTheDocument();
  });

  it('lists the session tunnels and removes one', () => {
    setSession('connected');
    setForwards([
      {
        id: 'fwd-1',
        sessionId: 'session-1',
        kind: 'local',
        bindHost: '127.0.0.1',
        bindPort: 8080,
        targetHost: 'db.internal',
        targetPort: 5432,
      },
      {
        id: 'fwd-2',
        sessionId: 'other-session',
        kind: 'dynamic',
        bindHost: '127.0.0.1',
        bindPort: 1080,
        targetHost: '',
        targetPort: 0,
      },
    ]);
    render(<ForwardSidebar />);

    expect(forwardActions.fetchForwards).toHaveBeenCalled();
    expect(screen.getByText('127.0.0.1:8080')).toBeInTheDocument();
    expect(screen.getByText('db.internal:5432')).toBeInTheDocument();
    expect(screen.queryByText('socks5://127.0.0.1:1080')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Remove tunnel' }));
    expect(forwardActions.removeForward).toHaveBeenCalledWith('fwd-1');
  });

  it('rejects an out-of-range bind port before adding a tunnel', () => {
    setSession('connected');
    setForwards([]);
    render(<ForwardSidebar />);

    expect(screen.getByText('No tunnels for this session')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Port'), { target: { value: '70000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add local forward' }));
    expect(forwardActions.addLocal).not.toHaveBeenCalled();
  });
});
