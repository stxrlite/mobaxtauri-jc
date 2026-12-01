import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dashboard from './Dashboard';
import { useSessionStore, type Session } from '../store/useSessionStore';

// OSIcon still draws through Chakra; the dashboard only needs a placeholder.
vi.mock('./OSIcon', () => ({ default: () => <span aria-hidden /> }));

const initialState = useSessionStore.getState();

const sessions: Session[] = [
  {
    id: 'ssh-api',
    name: 'API',
    type: 'ssh',
    host: 'api.example.test',
    user: 'deploy',
    port: 22,
    status: 'disconnected',
    tag: 'prod',
    folderId: 'infra',
  },
  {
    id: 'ssh-lab',
    name: 'Lab',
    type: 'ssh',
    host: 'lab.example.test',
    user: 'root',
    port: 2222,
    status: 'connected',
    tag: 'dev',
    isFavorite: true,
  },
];

const renderDashboard = () => {
  const onQuickConnect = vi.fn();
  const onConnectSession = vi.fn();
  const onNewSession = vi.fn();
  render(
    <Dashboard
      onQuickConnect={onQuickConnect}
      onConnectSession={onConnectSession}
      onNewSession={onNewSession}
    />,
  );
  return { onQuickConnect, onConnectSession, onNewSession };
};

/** The bento tile that owns the heading with this name. */
const tile = (name: string) =>
  screen.getByRole('heading', { name }).parentElement?.parentElement as HTMLElement;

describe('Dashboard', () => {
  beforeEach(() => {
    localStorage.clear();
    useSessionStore.setState({
      sessions,
      snippets: [{ id: 'disk', name: 'Disk usage', command: 'df -h' }],
      folders: [{ id: 'infra', name: 'Infra', isCollapsed: false }],
    });
  });

  afterEach(() => {
    cleanup();
    useSessionStore.setState(initialState, true);
  });

  it('counts hosts, active sessions, and environments', async () => {
    renderDashboard();

    expect(screen.getByRole('heading', { level: 1, name: 'Welcome back' })).toBeInTheDocument();
    await waitFor(() => expect(tile('Total hosts')).toHaveTextContent('2'));
    expect(tile('Active sessions')).toHaveTextContent('1');
    expect(tile('Saved snippets')).toHaveTextContent('1');
    expect(tile('Production')).toHaveTextContent('1');
    expect(tile('Staging')).toHaveTextContent('0');
  });

  it('submits a trimmed quick connect string and remembers it', () => {
    const { onQuickConnect } = renderDashboard();
    const input = screen.getByRole('combobox', { name: 'Quick connect' });

    fireEvent.change(input, { target: { value: '  ops@db.example.test:22 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(onQuickConnect).toHaveBeenCalledWith('ops@db.example.test:22');
    expect(input).toHaveValue('');
    const history = screen.getByRole('group', { name: 'Recent quick connections' });
    expect(
      within(history).getByRole('button', { name: 'ops@db.example.test:22' }),
    ).toBeInTheDocument();
  });

  it('lists favorites first and connects or toggles a favorite from a card', () => {
    const { onConnectSession } = renderDashboard();
    const recent = tile('Recent and favorites');
    const names = within(recent)
      .getAllByRole('button')
      .map((button) => button.textContent)
      .filter((text) => text?.includes('@'));
    expect(names[0]).toContain('root@lab.example.test');

    fireEvent.click(within(recent).getByRole('button', { name: /API/ }));
    expect(onConnectSession).toHaveBeenCalledWith(sessions[0]);

    const [labFavorite] = within(recent).getAllByRole('button', { name: 'Favorite' });
    expect(labFavorite).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(labFavorite);
    expect(
      useSessionStore.getState().sessions.find((session) => session.id === 'ssh-lab')?.isFavorite,
    ).toBe(false);
  });

  it('offers a new session when there are no recent sessions', () => {
    useSessionStore.setState({ sessions: [], folders: [] });
    const { onNewSession } = renderDashboard();
    expect(screen.getByText('No recent sessions yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New session' }));
    expect(onNewSession).toHaveBeenCalled();
  });

  it('shows the sessions of a chosen folder and goes back', async () => {
    renderDashboard();

    fireEvent.click(screen.getByRole('button', { name: 'Show sessions in folder Infra' }));
    const folderTile = await screen.findByRole('heading', { name: 'Infra' });
    expect(folderTile).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Lab/ })).not.toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Back to all folders' }));
    expect(await screen.findByRole('heading', { name: 'Recent and favorites' })).toBeVisible();
  });
});
