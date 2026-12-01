import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import SftpConflictModal from './SftpConflictModal';

const renderModal = (isOpen = true) => {
  const onResolve = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <SftpConflictModal
      isOpen={isOpen}
      destName="report.pdf"
      onResolve={onResolve}
      onClose={onClose}
    />,
  );
  return { ...view, onResolve, onClose };
};

describe('SftpConflictModal', () => {
  it('names the conflicting entry and focuses the safe choice', async () => {
    renderModal();

    expect(screen.getByRole('dialog', { name: 'Destination already exists' })).toBeInTheDocument();
    expect(screen.getByText('report.pdf already exists in the remote folder.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Rename copy' })).toHaveFocus());
  });

  it('resolves with the chosen policy', () => {
    const { onResolve } = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rename copy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Overwrite' }));

    expect(onResolve.mock.calls).toEqual([['skip'], ['rename'], ['overwrite']]);
  });

  it('closes on Escape without resolving', () => {
    const { onResolve, onClose } = renderModal();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onResolve).not.toHaveBeenCalled();
  });

  it('renders nothing while closed', () => {
    renderModal(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
