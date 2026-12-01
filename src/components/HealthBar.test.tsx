import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import HealthBar from './HealthBar';
import { useSessionStore, type Session } from '../store/useSessionStore';
import type { SshHealthSnapshot } from '../types/ssh';

const snapshot = (overrides: Partial<SshHealthSnapshot> = {}): SshHealthSnapshot => ({
  timestamp: Date.now(),
  cpu: 12.5,
  ram: 40,
  ram_used: 820,
  ram_total: 2048,
  swap: 5,
  swap_used: 51,
  swap_total: 1024,
  disk: 63,
  ...overrides,
});

const session = (overrides: Partial<Session> = {}): Session => ({
  id: 'ssh-lab',
  name: 'Lab',
  type: 'ssh',
  host: 'lab.example.test',
  user: 'root',
  status: 'connected',
  health: snapshot(),
  healthHistory: [snapshot({ cpu: 10 }), snapshot({ cpu: 95 })],
  ...overrides,
});

const setActive = (entry: Session) =>
  useSessionStore.setState({ sessions: [entry], openTabs: [entry.id], activeSessionId: entry.id });

describe('HealthBar', () => {
  beforeEach(() => {
    setActive(session());
  });

  it('shows usage for the active connected session and toggles details', async () => {
    render(<HealthBar />);

    const toggle = screen.getByRole('button', { name: /CPU/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('12.5')).toBeInTheDocument();
    expect(screen.getByText('63')).toBeInTheDocument();
    expect(screen.queryByText('820/2048 MB')).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('820/2048 MB')).toBeInTheDocument();

    fireEvent.click(toggle);
    await waitFor(() => expect(screen.queryByText('820/2048 MB')).not.toBeInTheDocument());
  });

  it('eases to the values of a new sample', async () => {
    render(<HealthBar />);
    expect(screen.getByText('12.5')).toBeInTheDocument();

    act(() => setActive(session({ health: snapshot({ cpu: 77.25 }) })));
    await waitFor(() => expect(screen.getByText('77.3')).toBeInTheDocument());
  });

  it('flags stale samples', () => {
    setActive(session({ health: snapshot({ timestamp: Date.now() - 20_000 }) }));
    render(<HealthBar />);
    expect(screen.getByText('Stale')).toBeInTheDocument();
  });

  it('renders nothing without a connected SSH session', () => {
    setActive(session({ status: 'disconnected' }));
    const { container } = render(<HealthBar />);
    expect(container).toBeEmptyDOMElement();
  });
});
