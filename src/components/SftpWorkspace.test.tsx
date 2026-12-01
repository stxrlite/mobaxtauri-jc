import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SftpWorkspace from './SftpWorkspace';
import { useLocalFilesStore } from '../store/useLocalFilesStore';
import { useSessionStore, type Session } from '../store/useSessionStore';
import { useSftpStore, type SftpBatchDownloadResult, type SftpFile } from '../store/useSftpStore';
import { Toaster, toaster } from '../ui';

const initialSessions = useSessionStore.getState();
const initialSftp = useSftpStore.getState();
const initialLocal = useLocalFilesStore.getState();

const session: Session = { id: 'ssh-1', name: 'web-01', type: 'ssh', status: 'connected' };

const remoteFile = (name: string, overrides: Partial<SftpFile> = {}): SftpFile => ({
  name,
  is_dir: false,
  is_file: true,
  size: 100,
  modified: 1_700_000_000,
  uid: 0,
  gid: 0,
  permissions: '-rw-r--r--',
  mode: 0o100644,
  ...overrides,
});

const sftp = {
  fetchDirectory: vi.fn(async () => undefined),
  cd: vi.fn(async () => undefined),
  openFile: vi.fn(async () => undefined),
  reset: vi.fn(),
  uploadPaths: vi.fn(async () => undefined),
  downloadEntriesTo: vi.fn(
    async (): Promise<SftpBatchDownloadResult> => ({ downloaded: 1, failures: [] }),
  ),
};

const local = {
  fetchDirectory: vi.fn(async () => undefined),
  refresh: vi.fn(async () => undefined),
};

const setUp = ({
  status = 'connected' as Session['status'],
  remoteError = null as string | null,
} = {}) => {
  useSessionStore.setState({
    sessions: [{ ...session, status }],
    openTabs: ['ssh-1'],
    activeSessionId: 'ssh-1',
  });
  useSftpStore.setState({
    ...sftp,
    currentPath: '/srv',
    files: [remoteFile('app', { is_dir: true, is_file: false }), remoteFile('notes.txt')],
    isLoading: false,
    error: remoteError,
    transfers: [],
  });
  useLocalFilesStore.setState({
    ...local,
    currentPath: '/home/me',
    parent: '/home',
    entries: [
      {
        name: 'small.txt',
        path: '/home/me/small.txt',
        isDir: false,
        isFile: true,
        isSymlink: false,
        size: 10,
        modified: 1_700_000_000,
      },
      {
        name: 'big.iso',
        path: '/home/me/big.iso',
        isDir: false,
        isFile: true,
        isSymlink: false,
        size: 10_000,
        modified: 1_600_000_000,
      },
    ],
    isLoading: false,
    error: null,
  });
};

const pane = (name: string) => screen.getByRole('region', { name });

describe('SftpWorkspace', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useSessionStore.setState(initialSessions, true);
    useSftpStore.setState(initialSftp, true);
    useLocalFilesStore.setState(initialLocal, true);
    act(() => toaster.dismiss());
  });

  it('asks for an SSH session when none is open', () => {
    setUp();
    useSessionStore.setState({ openTabs: [], activeSessionId: null });
    render(<SftpWorkspace />);

    expect(screen.getByText('Open an SSH session to browse remote files.')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'SSH session' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Directory sync' })).toBeDisabled();
  });

  it('explains when the session is not connected', () => {
    setUp({ status: 'disconnected' });
    render(<SftpWorkspace />);

    expect(screen.getByText('This session is not connected')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Local' })).not.toBeInTheDocument();
  });

  it('lists both panes with sortable columns', () => {
    setUp();
    render(<SftpWorkspace />);

    const localList = within(pane('Local')).getByRole('listbox', { name: 'Local' });
    const names = () =>
      within(localList)
        .getAllByRole('option')
        .map((row) => row.textContent);
    expect(names()[0]).toContain('big.iso');

    fireEvent.click(within(pane('Local')).getByRole('button', { name: 'Sort by size' }));
    expect(names()[0]).toContain('small.txt');

    const remote = pane('Remote');
    expect(within(remote).getAllByText('-rw-r--r--')).toHaveLength(2);
    expect(within(remote).getByText('Permissions')).toBeInTheDocument();
    expect(within(remote).getByLabelText('Path')).toHaveValue('/srv');
  });

  it('uploads the local selection to the remote folder', () => {
    setUp();
    render(<SftpWorkspace />);
    const localPane = pane('Local');

    fireEvent.click(within(localPane).getByRole('option', { name: /small\.txt/ }));
    expect(within(localPane).getByText('1 selected')).toBeInTheDocument();
    fireEvent.click(within(localPane).getByRole('button', { name: 'Upload (1)' }));

    expect(sftp.uploadPaths).toHaveBeenCalledWith('ssh-1', ['/home/me/small.txt']);
  });

  it('reports downloads the backend rejected', async () => {
    sftp.downloadEntriesTo.mockResolvedValueOnce({
      downloaded: 0,
      failures: [{ name: 'notes.txt', message: 'Destination path must not contain ..' }],
    });
    setUp();
    render(
      <>
        <SftpWorkspace />
        <Toaster />
      </>,
    );
    const remotePane = pane('Remote');

    fireEvent.click(within(remotePane).getByRole('option', { name: /notes\.txt/ }));
    fireEvent.click(within(remotePane).getByRole('button', { name: 'Download (1)' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('notes.txt: Destination path must not contain ..');
    expect(sftp.downloadEntriesTo).toHaveBeenCalledWith(
      'ssh-1',
      [{ name: 'notes.txt', isDir: false }],
      '/home/me',
    );
    expect(local.refresh).toHaveBeenCalled();
  });

  it('shows remote errors in the pane with a way to refresh', async () => {
    setUp({ remoteError: 'Refusing to open executable file types' });
    render(<SftpWorkspace />);
    const remotePane = pane('Remote');

    expect(within(remotePane).getByRole('alert')).toHaveTextContent(
      'Refusing to open executable file types',
    );
    sftp.fetchDirectory.mockClear();
    fireEvent.click(within(remotePane).getAllByRole('button', { name: 'Refresh' })[1]);
    await waitFor(() => expect(sftp.fetchDirectory).toHaveBeenCalledWith('ssh-1'));
  });

  it('opens remote files by name and folders by path', () => {
    setUp();
    render(<SftpWorkspace />);
    const remotePane = pane('Remote');

    fireEvent.doubleClick(within(remotePane).getByRole('option', { name: /notes\.txt/ }));
    fireEvent.doubleClick(within(remotePane).getByRole('option', { name: /app/ }));

    expect(sftp.openFile).toHaveBeenCalledWith('ssh-1', 'notes.txt');
    expect(sftp.cd).toHaveBeenCalledWith('ssh-1', '/srv/app');
  });
});
