import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import HostKeyModal from './HostKeyModal';
import type { SshHostKeyEvent } from '../types/ssh';

const prompt: SshHostKeyEvent = {
  sessionId: 'ssh-test',
  host: 'example.test',
  port: 22,
  keyType: 'ssh-ed25519',
  fingerprint: 'SHA256:dummyfingerprintforthetestsuiteonly0000000',
  mismatch: false,
};

describe('HostKeyModal', () => {
  it('shows the full fingerprint and trusts only on an explicit choice', () => {
    const onAccept = vi.fn();
    const onReject = vi.fn();
    render(<HostKeyModal prompt={prompt} onAccept={onAccept} onReject={onReject} />);

    expect(screen.getByRole('dialog', { name: 'Unknown host key' })).toBeInTheDocument();
    expect(screen.getByText(prompt.fingerprint)).toBeInTheDocument();
    expect(screen.getByText('example.test:22')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onReject).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Trust and connect' }));
    expect(onAccept).toHaveBeenCalledWith(prompt);
  });

  it('escalates a changed key to a danger warning', () => {
    const onReject = vi.fn();
    render(
      <HostKeyModal
        prompt={{ ...prompt, mismatch: true }}
        onAccept={vi.fn()}
        onReject={onReject}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Host key mismatch' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('man-in-the-middle');
    expect(screen.getByRole('button', { name: 'Replace key and connect' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onReject).toHaveBeenCalledTimes(1);
  });
});
