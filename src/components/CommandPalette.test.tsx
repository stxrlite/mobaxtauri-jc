import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import CommandPalette from './CommandPalette';
import type { Session, Snippet } from '../store/useSessionStore';

const sessions: Session[] = [
  {
    id: 'ssh-web',
    name: 'Web server',
    type: 'ssh',
    host: 'web.example.test',
    user: 'deploy',
    status: 'disconnected',
  },
];

const snippets: Snippet[] = [{ id: 'disk', name: 'Disk usage', command: 'df -h' }];

const renderPalette = (overrides: Partial<Parameters<typeof CommandPalette>[0]> = {}) => {
  const props = {
    isOpen: true,
    sessions,
    snippets,
    canExecuteSnippet: true,
    onClose: vi.fn(),
    onOpenSession: vi.fn(),
    onExecuteSnippet: vi.fn(),
    onNewSession: vi.fn(),
    onOpenSettings: vi.fn(),
    onShowDashboard: vi.fn(),
    onShowTerminals: vi.fn(),
    ...overrides,
  };
  render(<CommandPalette {...props} />);
  return props;
};

describe('CommandPalette', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('groups results and moves the selection with the arrow keys', () => {
    const props = renderPalette();
    const input = screen.getByRole('combobox', { name: 'Command palette search' });

    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument();
    const sessionsGroup = screen.getByRole('group', { name: 'Sessions' });
    expect(within(sessionsGroup).getByRole('option', { name: /Web server/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('group', { name: 'Actions' })).toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const snippet = screen.getByRole('option', { name: /Disk usage/ });
    expect(snippet).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', snippet.id);

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(props.onExecuteSnippet).toHaveBeenCalledWith('df -h');
  });

  it('filters by every search term and shows an empty state', () => {
    renderPalette({ canExecuteSnippet: false });
    const input = screen.getByRole('combobox', { name: 'Command palette search' });

    expect(screen.queryByRole('option', { name: /Disk usage/ })).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'web deploy' } });
    expect(screen.getAllByRole('option')).toHaveLength(1);

    fireEvent.change(input, { target: { value: 'nothing matches this' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByText('No commands found')).toBeInTheDocument();
  });

  it('closes on Escape', () => {
    const props = renderPalette();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Command palette search' }), {
      key: 'Escape',
    });
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
