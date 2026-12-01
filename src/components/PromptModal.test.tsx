import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PromptModal from './PromptModal';

const fields = [
  { key: 'name', label: 'Folder name' },
  { key: 'secret', label: 'Master password', type: 'password' as const },
];

describe('PromptModal', () => {
  it('submits every value from the form and closes', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <PromptModal
        isOpen
        title="New folder"
        fields={fields}
        onConfirm={onConfirm}
        onClose={onClose}
      />,
    );

    expect(screen.getByRole('dialog', { name: 'New folder' })).toBeInTheDocument();
    expect(screen.getByLabelText('Master password')).toHaveAttribute('type', 'password');

    fireEvent.change(screen.getByLabelText('Folder name'), { target: { value: 'Production' } });
    fireEvent.change(screen.getByLabelText('Master password'), { target: { value: 'dummy' } });
    fireEvent.click(screen.getByRole('button', { name: 'OK' }));

    expect(onConfirm).toHaveBeenCalledWith({ name: 'Production', secret: 'dummy' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not confirm while a field is empty', () => {
    const onConfirm = vi.fn();
    render(
      <PromptModal
        isOpen
        title="New folder"
        fields={fields}
        onConfirm={onConfirm}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText('Folder name'), { target: { value: 'Production' } });
    fireEvent.submit(screen.getByLabelText('Folder name').closest('form') as HTMLFormElement);

    expect(onConfirm).not.toHaveBeenCalled();
  });
});
