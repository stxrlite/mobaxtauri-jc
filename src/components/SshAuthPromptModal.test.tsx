import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SshAuthPromptModal from './SshAuthPromptModal';
import type { SshAuthPromptEvent } from '../types/ssh';

const prompt: SshAuthPromptEvent = {
  sessionId: 'ssh-test',
  name: 'MFA',
  instructions: 'Enter the code from your authenticator.',
  prompts: [
    { prompt: 'Verification code', echo: false },
    { prompt: 'Account', echo: true },
  ],
  duo: null,
};

const duoPrompt: SshAuthPromptEvent = {
  sessionId: 'ssh-test',
  name: '',
  instructions: 'Duo two-factor login for jdoe',
  prompts: [{ prompt: 'Passcode or option (1-3): ', echo: true }],
  duo: {
    acceptsPasscode: true,
    factors: [
      { option: '3', kind: 'sms', label: 'SMS passcodes to XXX-XXX-1234' },
      { option: '1', kind: 'push', label: 'Duo Push to XXX-XXX-1234' },
      { option: '2', kind: 'phone', label: 'Phone call to XXX-XXX-1234' },
    ],
  },
};

describe('SshAuthPromptModal', () => {
  it('renders server instructions and submits every response', () => {
    const onSubmit = vi.fn();
    render(
      <SshAuthPromptModal
        prompt={prompt}
        waitingFor={null}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'MFA' })).toBeInTheDocument();
    expect(screen.getByText('Enter the code from your authenticator.')).toBeInTheDocument();
    expect(screen.getByLabelText('Verification code')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Account')).toHaveAttribute('type', 'text');

    fireEvent.change(screen.getByLabelText('Verification code'), {
      target: { value: '123456' },
    });
    fireEvent.change(screen.getByLabelText('Account'), { target: { value: 'root' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(onSubmit).toHaveBeenCalledWith(['123456', 'root']);
  });

  it('cancels the pending prompt', () => {
    const onCancel = vi.fn();
    render(
      <SshAuthPromptModal
        prompt={prompt}
        waitingFor={null}
        onSubmit={vi.fn()}
        onCancel={onCancel}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('offers Duo factors with push first and answers with the chosen option', () => {
    const onSubmit = vi.fn();
    render(
      <SshAuthPromptModal
        prompt={duoPrompt}
        waitingFor={null}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'Duo verification' })).toBeInTheDocument();
    const factors = screen.getAllByRole('button', { name: /Send a push|Call me|Text me/ });
    expect(factors.map((button) => button.textContent)).toEqual([
      'Send a pushDuo Push to XXX-XXX-1234',
      'Call mePhone call to XXX-XXX-1234',
      'Text me passcodesSMS passcodes to XXX-XXX-1234',
    ]);

    fireEvent.click(screen.getByRole('button', { name: /Send a push/ }));
    expect(onSubmit).toHaveBeenCalledWith(['1'], 'push');
  });

  it('submits a typed Duo passcode', () => {
    const onSubmit = vi.fn();
    render(
      <SshAuthPromptModal
        prompt={duoPrompt}
        waitingFor={null}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    const verify = screen.getByRole('button', { name: 'Verify' });
    expect(verify).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Passcode'), { target: { value: ' 482913 ' } });
    fireEvent.click(verify);
    expect(onSubmit).toHaveBeenCalledWith(['482913'], 'passcode');
  });

  it('shows the waiting state after a push and lets the user cancel sign-in', () => {
    const onCancel = vi.fn();
    render(
      <SshAuthPromptModal prompt={null} waitingFor="push" onSubmit={vi.fn()} onCancel={onCancel} />,
    );

    expect(screen.getByText('Approve the request in Duo Mobile')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel sign-in' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('renders nothing without a prompt or a pending approval', () => {
    render(
      <SshAuthPromptModal prompt={null} waitingFor={null} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
