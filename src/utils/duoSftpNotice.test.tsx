import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useSessionStore, type Session } from '../store/useSessionStore';
import { toaster, Toaster } from '../ui';
import { resetDuoSftpNotice, withDuoSftpNotice } from './duoSftpNotice';

const initialState = useSessionStore.getState();

const session = (singleChannel: boolean): Session => ({
  id: 'ssh-duo',
  name: 'Duo box',
  type: 'ssh',
  host: 'duo.example.test',
  user: 'admin',
  status: 'connected',
  singleChannel,
});

describe('withDuoSftpNotice', () => {
  afterEach(() => {
    act(() => toaster.dismiss());
    resetDuoSftpNotice('ssh-duo');
    useSessionStore.setState(initialState, true);
  });

  it('asks for Duo approval on the first SFTP request of such a session', async () => {
    useSessionStore.setState({ sessions: [session(true)] });
    render(<Toaster />);
    let finish: (files: string[]) => void = () => undefined;
    const pending = withDuoSftpNotice(
      'ssh-duo',
      () => new Promise<string[]>((resolve) => (finish = resolve)),
    );
    expect(await screen.findByText('Approve Duo to open files')).toBeInTheDocument();

    await act(async () => {
      finish(['notes.txt']);
      await expect(pending).resolves.toEqual(['notes.txt']);
    });
    expect(await screen.findByText('Files are ready')).toBeInTheDocument();

    act(() => toaster.dismiss());
    await withDuoSftpNotice('ssh-duo', async () => []);
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it('stays quiet for ordinary sessions', async () => {
    useSessionStore.setState({ sessions: [session(false)] });
    render(<Toaster />);
    await withDuoSftpNotice('ssh-duo', async () => []);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
