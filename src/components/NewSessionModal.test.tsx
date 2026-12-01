import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewSessionModal from './NewSessionModal';
import { useSessionStore, type Session } from '../store/useSessionStore';

const initialState = useSessionStore.getState();

const edited: Session = {
  id: 'ssh-edit',
  name: 'Bastion',
  type: 'ssh',
  host: 'bastion.example.test',
  user: 'ops',
  port: 2222,
  status: 'disconnected',
  privateKeyPath: '/keys/id_ed25519',
  tag: 'prod',
};

describe('NewSessionModal', () => {
  const addSession = vi.fn();
  const updateSession = vi.fn();

  beforeEach(() => {
    addSession.mockClear();
    updateSession.mockClear();
    useSessionStore.setState({ sessions: [], folders: [], addSession, updateSession });
  });

  afterEach(() => {
    // Unmount before restoring the store so the reset is not a stray update.
    cleanup();
    useSessionStore.setState(initialState, true);
  });

  it('creates an agent session from the form', async () => {
    const onClose = vi.fn();
    render(<NewSessionModal isOpen onClose={onClose} />);

    expect(screen.getByRole('dialog', { name: 'New SSH session' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Remote host/), {
      target: { value: 'db.example.test' },
    });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'admin' } });

    fireEvent.click(screen.getByRole('radio', { name: 'SSH agent' }));
    await waitFor(() => expect(screen.queryByLabelText(/Password/)).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(addSession).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'db.example.test',
        user: 'admin',
        name: 'admin@db.example.test',
        useAgent: true,
        privateKeyPath: undefined,
      }),
    );
  });

  it('saves the terminal-only setting for servers with Duo on every channel', async () => {
    const onClose = vi.fn();
    render(<NewSessionModal isOpen onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Remote host/), {
      target: { value: 'duo.example.test' },
    });
    fireEvent.change(screen.getByLabelText(/Username/), { target: { value: 'admin' } });
    fireEvent.click(screen.getByRole('radio', { name: 'SSH agent' }));

    const toggle = screen.getByRole('switch', { name: /Use only the terminal channel/ });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(addSession).toHaveBeenCalledWith(expect.objectContaining({ singleChannel: true }));
  });

  it('loads an edited session with its private key selected', () => {
    // The form loads its source when the dialog opens, as it does in the app.
    const { rerender } = render(
      <NewSessionModal isOpen={false} onClose={vi.fn()} editingSession={edited} />,
    );
    rerender(<NewSessionModal isOpen onClose={vi.fn()} editingSession={edited} />);

    expect(screen.getByRole('dialog', { name: 'Edit SSH session' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Private key' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByLabelText(/Private key path/)).toHaveValue('/keys/id_ed25519');
    expect(screen.getByLabelText(/Remote host/)).toHaveValue('bastion.example.test');
    expect(screen.getByRole('combobox', { name: 'Tag' })).toHaveTextContent('Production');
  });

  it('keeps the jump host of an edited session and clears it for a new one', async () => {
    const jumpBox: Session = {
      id: 'ssh-jump',
      name: 'Jump box',
      type: 'ssh',
      host: 'jump.example.test',
      user: 'ops',
      status: 'disconnected',
    };
    const viaJump: Session = { ...edited, jumpSessionId: 'ssh-jump' };
    useSessionStore.setState({ sessions: [jumpBox, viaJump] });

    const onClose = vi.fn();
    const { rerender } = render(
      <NewSessionModal isOpen={false} onClose={onClose} editingSession={viaJump} />,
    );
    rerender(<NewSessionModal isOpen onClose={onClose} editingSession={viaJump} />);
    const jump = () => screen.getByRole('combobox', { name: 'Jump host session' });
    expect(jump()).toHaveTextContent('Jump box');

    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateSession).toHaveBeenCalledWith(
        'ssh-edit',
        expect.objectContaining({ jumpSessionId: 'ssh-jump' }),
      ),
    );

    rerender(<NewSessionModal isOpen={false} onClose={onClose} />);
    rerender(<NewSessionModal isOpen onClose={onClose} />);
    expect(jump()).toHaveTextContent('Direct connection');
  });
});
