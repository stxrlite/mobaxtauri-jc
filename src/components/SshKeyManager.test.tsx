import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SshKeyManager from './SshKeyManager';
import { useSessionStore } from '../store/useSessionStore';
import type { SshKeyMetadata } from '../types/sshKeys';

const key: SshKeyMetadata = {
  id: 'key-1',
  name: 'Deploy key',
  path: '/home/me/.local/share/mobaxtauri/keys/key-1',
  keyType: 'ssh-ed25519',
  fingerprint: 'SHA256:test',
  publicKey: 'ssh-ed25519 AAAA test',
  comment: 'deploy',
  encrypted: false,
  managed: true,
  createdAt: 1_700_000_000,
};

const tauriInvoke = () =>
  vi.mocked(
    (window as unknown as { __TAURI_INTERNALS__: { invoke: ReturnType<typeof vi.fn> } })
      .__TAURI_INTERNALS__.invoke,
  );

describe('SshKeyManager', () => {
  beforeEach(() => {
    useSessionStore.setState({
      sessions: [],
      openTabs: [],
      activeSessionId: null,
    });
  });

  afterEach(() => {
    tauriInvoke().mockReset();
    tauriInvoke().mockImplementation(async () => []);
  });

  it('lists keys returned by the backend', async () => {
    const invoke = tauriInvoke();
    invoke.mockResolvedValueOnce([key]);

    render(<SshKeyManager />);

    await waitFor(() => expect(screen.getByText('Deploy key')).toBeInTheDocument());
    expect(screen.getByText(/SHA256:test/)).toBeInTheDocument();
    expect(invoke.mock.calls[0][0]).toBe('ssh_key_list');

    const card = screen.getByRole('listitem');
    expect(within(card).getByText('ssh-ed25519')).toBeInTheDocument();
    expect(within(card).getByText('Managed')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Deploy Deploy key' })).toBeDisabled();
  });

  it('enables deploy while an SSH session is connected', async () => {
    tauriInvoke().mockResolvedValueOnce([key]);
    useSessionStore.setState({
      sessions: [
        {
          id: 'ssh-1',
          name: 'Prod',
          type: 'ssh',
          host: 'prod.example.test',
          user: 'deploy',
          port: 22,
          status: 'connected',
        },
      ],
      activeSessionId: 'ssh-1',
    });

    render(<SshKeyManager />);

    expect(await screen.findByRole('button', { name: 'Deploy Deploy key' })).toBeEnabled();
  });

  it('generates a key from the dialog and adds it to the list', async () => {
    const generated: SshKeyMetadata = { ...key, id: 'key-2', name: 'Laptop' };
    tauriInvoke().mockImplementation(async (command: string) =>
      command === 'ssh_key_generate' ? generated : [],
    );

    render(<SshKeyManager />);
    expect(await screen.findByText('No SSH keys registered yet.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Generate key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Generate SSH key' });
    const submit = within(dialog).getByRole('button', { name: 'Generate key' });
    expect(submit).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Key name/), { target: { value: ' Laptop ' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'RSA' }));
    fireEvent.click(submit);

    await waitFor(() =>
      expect(tauriInvoke()).toHaveBeenCalledWith(
        'ssh_key_generate',
        { name: 'Laptop', algorithm: 'rsa', comment: '', passphrase: null },
        undefined,
      ),
    );
    expect(await screen.findByText('Laptop')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
