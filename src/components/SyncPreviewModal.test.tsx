import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SyncPreviewModal from './SyncPreviewModal';
import { useSyncStore } from '../store/useSyncStore';
import { Toaster, toaster } from '../ui';
import type { SyncEntry, SyncPlan } from '../types/sync';

const entry = (relativePath: string, action: SyncEntry['action'], kind: SyncEntry['kind']) => ({
  relativePath,
  action,
  kind,
  sourceSize: null,
  sourceModified: null,
  targetSize: null,
  targetModified: null,
});

const plan: SyncPlan = {
  direction: 'pull',
  localRoot: '/home/me/site',
  remoteRoot: '/srv/site',
  conflictPolicy: 'overwrite',
  deleteTargetOnly: true,
  entries: [
    entry('index.html', 'create', 'file'),
    entry('assets', 'update', 'directory'),
    entry('old.txt', 'delete', 'file'),
  ],
  createCount: 1,
  updateCount: 1,
  deleteCount: 1,
};

const renderModal = (overrides: { onApplied?: () => void; onClose?: () => void } = {}) =>
  render(
    <SyncPreviewModal
      isOpen
      sessionId="ssh-1"
      sessionName="web-01"
      localPath="/home/me/site"
      remotePath="/srv/site"
      onClose={overrides.onClose ?? vi.fn()}
      onApplied={overrides.onApplied ?? vi.fn()}
    />,
  );

const initialState = useSyncStore.getState();

describe('SyncPreviewModal', () => {
  beforeEach(() => {
    useSyncStore.setState(initialState, true);
    act(() => toaster.dismiss());
  });

  it('previews with the chosen options and lists the plan', async () => {
    const preview = vi.fn(async () => {
      useSyncStore.setState({ plan });
      return plan;
    });
    useSyncStore.setState({ preview });
    renderModal();

    expect(screen.getByRole('dialog', { name: 'Directory sync' })).toHaveAccessibleDescription(
      'web-01',
    );
    expect(screen.getByLabelText('Local path')).toHaveValue('/home/me/site');
    expect(screen.getByLabelText('Remote path')).toHaveValue('/srv/site');

    fireEvent.click(screen.getByRole('combobox', { name: 'Direction' }));
    fireEvent.click(screen.getByRole('option', { name: 'Pull remote → local' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Delete target-only entries' }));
    expect(screen.getByText(/removes remote entries/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(preview).toHaveBeenCalledWith({
      sessionId: 'ssh-1',
      localPath: '/home/me/site',
      remotePath: '/srv/site',
      direction: 'pull',
      conflictPolicy: 'overwrite',
      deleteTargetOnly: true,
    });
    const changes = await screen.findByRole('list', { name: 'Planned changes' });
    expect(changes).toHaveTextContent('index.html');
    expect(screen.getByText('To create')).toBeInTheDocument();
    for (const action of ['Create', 'Update', 'Delete']) {
      expect(screen.getByText(action)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Local path')).toBeDisabled();
  });

  it('applies the plan, then refreshes and closes', async () => {
    const onApplied = vi.fn();
    const onClose = vi.fn();
    const apply = vi.fn(async () => ({
      appliedCreate: 1,
      appliedUpdate: 1,
      appliedDelete: 1,
      failures: [],
    }));
    useSyncStore.setState({ apply });
    renderModal({ onApplied, onClose });
    act(() => useSyncStore.setState({ plan }));

    fireEvent.click(screen.getByRole('button', { name: 'Apply sync' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(apply).toHaveBeenCalledWith('ssh-1', plan);
    expect(onApplied).toHaveBeenCalled();
  });

  it('goes back to the options from a plan', () => {
    const clear = vi.fn(() => useSyncStore.setState({ plan: null }));
    useSyncStore.setState({ clear });
    renderModal();
    act(() => useSyncStore.setState({ plan }));

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    expect(screen.getByRole('button', { name: 'Preview' })).toBeEnabled();
    expect(screen.getByLabelText('Local path')).toBeEnabled();
  });

  it('shows the backend reason when the preview fails', async () => {
    const preview = vi.fn(async () => {
      useSyncStore.setState({ error: 'Local path must not contain ..' });
      return null;
    });
    useSyncStore.setState({ preview });
    renderModal();
    render(<Toaster />);

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Local path must not contain ..');
  });

  it('shows the backend reason when applying fails', async () => {
    const apply = vi.fn(async () => {
      useSyncStore.setState({ error: 'SFTP session closed' });
      return null;
    });
    useSyncStore.setState({ apply });
    renderModal();
    render(<Toaster />);
    act(() => useSyncStore.setState({ plan }));

    fireEvent.click(screen.getByRole('button', { name: 'Apply sync' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('SFTP session closed');
  });
});
