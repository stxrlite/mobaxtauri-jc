import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsModal from '../SettingsModal';

const tauriInvoke = () =>
  vi.mocked(
    (window as unknown as { __TAURI_INTERNALS__: { invoke: ReturnType<typeof vi.fn> } })
      .__TAURI_INTERNALS__.invoke,
  );

describe('SettingsModal', () => {
  beforeEach(() => {
    localStorage.clear();
    tauriInvoke().mockClear();
  });

  it('opens on appearance and switches sections from the side navigation', async () => {
    render(<SettingsModal isOpen onClose={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Appearance' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Appearance' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'SSH' }));

    expect(await screen.findByRole('heading', { level: 2, name: 'SSH' })).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { level: 2, name: 'Appearance' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'settings-tab-ssh');
    await waitFor(() =>
      expect(tauriInvoke().mock.calls.map(([command]) => command)).toContain('known_hosts_list'),
    );
  });

  it('hosts the SSH key manager as its own section', async () => {
    render(<SettingsModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Keys' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'SSH keys' })).toBeInTheDocument();
    await waitFor(() =>
      expect(tauriInvoke().mock.calls.map(([command]) => command)).toContain('ssh_key_list'),
    );
  });

  it('shows the app version in About', async () => {
    render(<SettingsModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    expect(await screen.findByText(/^v\d+\.\d+\.\d+$/)).toBeInTheDocument();
  });

  it('saves SSH defaults as they change', async () => {
    render(<SettingsModal isOpen onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'SSH' }));

    const port = await screen.findByLabelText('Default port');
    fireEvent.change(port, { target: { value: '2222' } });
    expect(localStorage.getItem('ssh-default-port')).toBe('2222');

    fireEvent.click(screen.getByRole('switch', { name: 'Auto-reconnect dropped sessions' }));
    expect(localStorage.getItem('ssh-auto-reconnect')).toBe('false');
    expect(screen.getByLabelText('Maximum reconnect delay')).toBeDisabled();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<SettingsModal isOpen onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
