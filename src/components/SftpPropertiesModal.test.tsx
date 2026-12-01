import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import SftpPropertiesModal from './SftpPropertiesModal';
import { ContextMenu, MenuItem } from '../ui';
import type { SftpFile } from '../store/useSftpStore';

const file: SftpFile = {
  name: 'deploy.sh',
  is_dir: false,
  is_file: true,
  size: 2048,
  modified: 1_700_000_000,
  uid: 1000,
  gid: 1000,
  permissions: '-rw-r--r--',
  mode: 0o100644,
};

const renderModal = (onClose = vi.fn(), onSaved = vi.fn()) =>
  render(
    <SftpPropertiesModal
      isOpen
      onClose={onClose}
      sessionId="ssh-test"
      filePath="/srv/deploy.sh"
      file={file}
      onSaved={onSaved}
    />,
  );

describe('SftpPropertiesModal', () => {
  it('shows the current metadata and permission checkboxes', () => {
    renderModal();

    expect(screen.getByText('deploy.sh')).toBeInTheDocument();
    expect(screen.getByText('/srv/deploy.sh')).toBeInTheDocument();
    expect(screen.getByText('-rw-r--r--')).toBeInTheDocument();
    expect(screen.getByText('1000:1000')).toBeInTheDocument();
    expect(screen.getByLabelText('Octal')).toHaveValue('644');
    expect(screen.getAllByRole('checkbox')).toHaveLength(9);
    expect(screen.getByRole('checkbox', { name: 'Write for Owner' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Write for Group' })).not.toBeChecked();
  });

  it('keeps the checkboxes and the octal value in step', () => {
    renderModal();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Execute for Owner' }));
    expect(screen.getByLabelText('Octal')).toHaveValue('744');

    fireEvent.change(screen.getByLabelText('Octal'), { target: { value: '600' } });
    expect(screen.getByRole('checkbox', { name: 'Read for Group' })).not.toBeChecked();
  });

  it('saves the edited octal mode', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    const invoke = vi.mocked(
      (window as unknown as { __TAURI_INTERNALS__: { invoke: ReturnType<typeof vi.fn> } })
        .__TAURI_INTERNALS__.invoke,
    );
    invoke.mockClear();
    renderModal(onClose, onSaved);

    const octal = screen.getByLabelText('Octal');
    fireEvent.change(octal, { target: { value: '640' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }));

    await waitFor(() => expect(invoke).toHaveBeenCalled());
    expect(invoke.mock.calls[0][0]).toBe('sftp_set_permissions');
    expect(invoke.mock.calls[0][1]).toEqual({
      sessionId: 'ssh-test',
      path: '/srv/deploy.sh',
      mode: 0o640,
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
  });

  it('rejects an invalid octal value', () => {
    renderModal();
    fireEvent.change(screen.getByLabelText('Octal'), { target: { value: '999' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save permissions' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Use an octal value between 0000 and 7777.',
    );
  });

  it('takes focus when opened from a context menu item', async () => {
    // Mirrors SftpSidebar: the menu closes and the dialog mounts in one
    // update, so the menu hands focus back to the row before the dialog
    // claims it on its next frame.
    function MenuHarness() {
      const [menu, setMenu] = useState(false);
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onContextMenu={(event) => {
              event.preventDefault();
              setMenu(true);
            }}
          >
            Row
          </button>
          {menu && (
            <ContextMenu x={10} y={10} onClose={() => setMenu(false)}>
              <MenuItem
                label="Properties"
                onSelect={() => {
                  setMenu(false);
                  setOpen(true);
                }}
              />
            </ContextMenu>
          )}
          {open && (
            <SftpPropertiesModal
              isOpen
              onClose={() => setOpen(false)}
              sessionId="ssh-test"
              filePath="/srv/deploy.sh"
              file={file}
              onSaved={vi.fn()}
            />
          )}
        </>
      );
    }
    render(<MenuHarness />);
    const row = screen.getByRole('button', { name: 'Row' });
    row.focus();

    fireEvent.contextMenu(row);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Properties' }));

    const dialog = screen.getByRole('dialog', { name: 'Properties' });
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(row).toHaveFocus());
  });
});
