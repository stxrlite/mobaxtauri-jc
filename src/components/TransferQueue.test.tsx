import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import TransferQueue from './TransferQueue';
import { useSftpStore } from '../store/useSftpStore';
import type { SftpTransferEvent } from '../types/sftp';

vi.mock('../store/useSftpStore', () => ({
  useSftpStore: vi.fn(),
}));

const mockedUseSftpStore = useSftpStore as unknown as Mock;

const actions = {
  cancelTransfer: vi.fn(),
  pauseTransfer: vi.fn(),
  resumeTransfer: vi.fn(),
  retryTransfer: vi.fn(),
  dismissTransfer: vi.fn(),
};

const setTransfers = (transfers: SftpTransferEvent[]) => {
  const state = { transfers, ...actions };
  mockedUseSftpStore.mockImplementation((selector: (store: typeof state) => unknown) =>
    selector(state),
  );
};

const transfer = (overrides: Partial<SftpTransferEvent>): SftpTransferEvent => ({
  transferId: 'upload-1',
  sessionId: 'ssh-1',
  kind: 'upload',
  label: 'backup.tar.gz',
  status: 'running',
  transferred: 512,
  total: 1024,
  percent: 50,
  bytesPerSec: 2048,
  etaSeconds: 12,
  message: null,
  ...overrides,
});

describe('TransferQueue', () => {
  beforeEach(() => vi.clearAllMocks());

  it('renders nothing without transfers', () => {
    setTransfers([]);
    const { container } = render(<TransferQueue />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows a running transfer with its progress, rate, and controls', () => {
    setTransfers([transfer({})]);
    render(<TransferQueue />);

    expect(screen.getByRole('button', { name: 'Transfers (1 active)' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(screen.getByRole('img', { name: 'Upload' })).toBeInTheDocument();
    expect(screen.getByText('Running')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'backup.tar.gz' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByText('512 B / 1 KB (50%)')).toBeInTheDocument();
    expect(screen.getByText('2 KB/s')).toBeInTheDocument();
    expect(screen.getByText('ETA 12s')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(actions.pauseTransfer).toHaveBeenCalledWith('upload-1');
    expect(actions.cancelTransfer).toHaveBeenCalledWith('upload-1');
  });

  it('offers retry and dismiss for a failed transfer and shows why it failed', () => {
    setTransfers([
      transfer({
        kind: 'download',
        status: 'failed',
        message: 'Destination path must not contain ..',
      }),
    ]);
    render(<TransferQueue />);

    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByText('Destination path must not contain ..')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(actions.retryTransfer).toHaveBeenCalledWith('upload-1');
    expect(actions.dismissTransfer).toHaveBeenCalledWith('upload-1');
  });

  it('resumes a paused transfer', () => {
    setTransfers([transfer({ status: 'paused' })]);
    render(<TransferQueue />);

    expect(screen.getByText('Paused')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(actions.resumeTransfer).toHaveBeenCalledWith('upload-1');
  });

  it('collapses and expands the list', async () => {
    setTransfers([transfer({})]);
    render(<TransferQueue />);
    const toggle = screen.getByRole('button', { name: 'Transfers (1 active)' });

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(screen.queryByText('backup.tar.gz')).not.toBeInTheDocument());

    fireEvent.click(toggle);
    expect(screen.getByText('backup.tar.gz')).toBeInTheDocument();
  });

  it('removes a dismissed transfer', async () => {
    setTransfers([transfer({ status: 'completed' })]);
    const { rerender } = render(<TransferQueue />);
    expect(screen.getByText('Completed')).toBeInTheDocument();

    setTransfers([]);
    rerender(<TransferQueue />);
    await waitFor(() => expect(screen.queryByText('backup.tar.gz')).not.toBeInTheDocument());
  });
});
