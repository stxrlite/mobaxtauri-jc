import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import SftpEditorModal from './SftpEditorModal';

const invoke = (window as unknown as { __TAURI_INTERNALS__: { invoke: Mock } }).__TAURI_INTERNALS__
  .invoke;

const writeCalls = () =>
  invoke.mock.calls
    .filter(([command]) => command === 'sftp_write_file_content')
    .map(([, args]) => args);

const renderEditor = () =>
  render(
    <SftpEditorModal
      isOpen
      onClose={vi.fn()}
      sessionId="ssh-1"
      filePath="/srv/app/main.ts"
      fileName="main.ts"
    />,
  );

const findEditor = () => screen.findByRole('textbox', { name: 'Edit file: main.ts' });

describe('SftpEditorModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    invoke.mockReset();
    invoke.mockImplementation(async (command: string) =>
      command === 'sftp_read_file_content' ? { content: 'const answer = 42;', mtime: 1700 } : null,
    );
  });

  it('loads the file and shows its path and language', async () => {
    renderEditor();

    expect(await findEditor()).toHaveValue('const answer = 42;');
    expect(screen.getByText('/srv/app/main.ts')).toBeInTheDocument();
    expect(screen.getByText('TypeScript')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('saves edits with Ctrl+S against the loaded modification time', async () => {
    renderEditor();
    const editor = await findEditor();

    fireEvent.change(editor, { target: { value: 'const answer = 43;' } });
    expect(screen.getByText('Modified')).toBeInTheDocument();
    fireEvent.keyDown(editor, { key: 's', ctrlKey: true });

    await screen.findByText('Saved');
    expect(writeCalls()).toEqual([
      {
        sessionId: 'ssh-1',
        remotePath: '/srv/app/main.ts',
        content: 'const answer = 43;',
        expectedMtime: 1700,
      },
    ]);
  });

  it('offers an overwrite when the server copy changed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    invoke.mockImplementation(async (command: string, args?: { expectedMtime?: number | null }) => {
      if (command === 'sftp_read_file_content') return { content: 'old', mtime: 1700 };
      if (args?.expectedMtime) throw 'SFTP FILE CHANGED: remote copy is newer';
      return null;
    });
    renderEditor();
    const editor = await findEditor();

    fireEvent.change(editor, { target: { value: 'new' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The file changed on the server');

    fireEvent.click(screen.getByRole('button', { name: 'Overwrite anyway' }));
    await screen.findByText('Saved');
    expect(
      writeCalls().map((args) => (args as { expectedMtime: number | null }).expectedMtime),
    ).toEqual([1700, null]);
  });
});
