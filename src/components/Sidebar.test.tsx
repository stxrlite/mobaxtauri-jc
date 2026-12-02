import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { beforeEach, describe, it, expect, vi, type Mock } from 'vitest';
import Sidebar, { SidebarPanelTabs } from './Sidebar';
import { useSessionStore } from '../store/useSessionStore';

vi.mock('../store/useSessionStore', () => ({
  useSessionStore: Object.assign(vi.fn(), { getState: vi.fn() }),
  sessionConfigId: (session: { id: string; configId?: string }) => session.configId ?? session.id,
}));

vi.mock('../hooks/useExportImport', () => ({
  useExportImport: () => ({ handleExport: vi.fn() }),
}));

const mockedUseSessionStore = useSessionStore as unknown as Mock & { getState: Mock };

const sessions = [
  { id: 'local', name: 'Local Terminal', type: 'local', status: 'connected' },
  {
    id: 'web',
    name: 'web-01',
    type: 'ssh',
    host: '10.0.0.5',
    user: 'deploy',
    status: 'connected',
    folderId: 'servers',
    tag: 'prod',
  },
  { id: 'db', name: 'db-01', type: 'ssh', host: '10.0.0.6', status: 'disconnected' },
];

const storeActions = {
  toggleFolderCollapse: vi.fn(),
  openConfig: vi.fn(),
  openNewInstance: vi.fn(),
  deleteWorkspace: vi.fn(),
  moveSessionToFolder: vi.fn(),
  placeSession: vi.fn(),
};

const setStore = (overrides: Record<string, unknown> = {}) => {
  const state = {
    sessions,
    folders: [{ id: 'servers', name: 'Servers', isCollapsed: false }],
    snippets: [],
    workspaces: [],
    activeSessionId: 'web',
    openTabs: ['web'],
    isLoading: false,
    ...storeActions,
    ...overrides,
  };
  mockedUseSessionStore.mockImplementation((selector: (store: typeof state) => unknown) =>
    selector(state),
  );
  mockedUseSessionStore.getState.mockReturnValue(state);
};

const sidebarProps = () => ({
  collapsed: false,
  onToggleCollapse: vi.fn(),
  sidebarTab: 'sessions' as const,
  setSidebarTab: vi.fn(),
  onNewSession: vi.fn(),
  onAddFolder: vi.fn(),
  onSaveWorkspace: vi.fn(),
  onRestoreWorkspace: vi.fn(),
  onAddSnippet: vi.fn(),
  onExecuteSnippet: vi.fn(),
  onContextMenu: vi.fn(),
});

describe('SidebarPanelTabs', () => {
  it('renders all four panels with accessible names', () => {
    render(<SidebarPanelTabs active="sessions" onSelect={vi.fn()} showLabels />);

    expect(screen.getByRole('tablist', { name: 'Sidebar panels' })).toBeInTheDocument();
    for (const name of ['Sessions', 'SFTP', 'Snippets', 'Tunnels']) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    }
    expect(screen.getByRole('tab', { name: 'Sessions' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Tunnels' })).toHaveAttribute('aria-selected', 'false');
  });

  it('selects the clicked panel', () => {
    const onSelect = vi.fn();
    render(<SidebarPanelTabs active="sessions" onSelect={onSelect} showLabels />);

    fireEvent.click(screen.getByRole('tab', { name: 'Tunnels' }));
    expect(onSelect).toHaveBeenCalledWith('tunnels');
  });

  it('keeps accessible names when labels are hidden in a narrow sidebar', () => {
    render(<SidebarPanelTabs active="sftp" onSelect={vi.fn()} showLabels={false} />);

    expect(screen.queryByText('Sessions')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sessions' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'SFTP' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Sidebar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setStore();
  });

  it('lists sessions with their address, tag, and open state', () => {
    render(<Sidebar {...sidebarProps()} />);

    const web = screen.getByRole('button', { name: /^Activate session web-01/ });
    expect(web).toHaveTextContent('deploy@10.0.0.5');
    expect(web).toHaveTextContent('Prod');
    expect(screen.getByRole('button', { name: /^Connect session db-01/ })).toBeInTheDocument();
    expect(screen.getByRole('tabpanel', { name: 'Sessions' })).toBeInTheDocument();
  });

  it('switches to an open session on click and opens a new tab on double-click', () => {
    render(<Sidebar {...sidebarProps()} />);

    const web = screen.getByRole('button', { name: /^Activate session web-01/ });
    fireEvent.click(web);
    expect(storeActions.openConfig).toHaveBeenCalledWith('web');

    fireEvent.doubleClick(web);
    expect(storeActions.openNewInstance).toHaveBeenCalledWith('web');
  });

  it('leaves a closed session alone on a single click', () => {
    render(<Sidebar {...sidebarProps()} />);

    const db = screen.getByRole('button', { name: /^Connect session db-01/ });
    fireEvent.click(db);
    expect(storeActions.openConfig).not.toHaveBeenCalled();

    fireEvent.keyDown(db, { key: 'Enter' });
    expect(storeActions.openNewInstance).toHaveBeenCalledWith('db');
  });

  it('toggles a folder and animates its sessions out when collapsed', async () => {
    const props = sidebarProps();
    const { rerender } = render(<Sidebar {...props} />);

    const folder = screen.getByRole('button', { name: /Servers/ });
    expect(folder).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(folder);
    expect(storeActions.toggleFolderCollapse).toHaveBeenCalledWith('servers');

    setStore({ folders: [{ id: 'servers', name: 'Servers', isCollapsed: true }] });
    rerender(<Sidebar {...props} />);

    expect(screen.getByRole('button', { name: /Servers/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /session web-01/ })).not.toBeInTheDocument(),
    );
  });

  it('moves a session into a folder by dragging it there', () => {
    setStore();
    render(<Sidebar {...sidebarProps()} />);
    const row = screen.getByText('db-01').closest<HTMLElement>('[data-session-id]')!;
    const folder = screen.getByRole('button', { name: /Servers/ });
    const elementFromPoint = vi.fn(() => folder);
    Object.defineProperty(document, 'elementFromPoint', {
      value: elementFromPoint,
      configurable: true,
    });

    fireEvent.pointerDown(row, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 60 });
    expect(document.body.dataset.sessionDragging).toBe('');
    fireEvent.pointerUp(window);

    expect(storeActions.placeSession).toHaveBeenCalledWith('db', 'servers', null);
    expect(document.body.dataset.sessionDragging).toBeUndefined();
  });

  it('cancels a drag with Escape and ignores small pointer jitters', () => {
    setStore();
    storeActions.placeSession.mockClear();
    render(<Sidebar {...sidebarProps()} />);
    const row = screen.getByText('db-01').closest<HTMLElement>('[data-session-id]')!;
    const folder = screen.getByRole('button', { name: /Servers/ });
    Object.defineProperty(document, 'elementFromPoint', {
      value: vi.fn(() => folder),
      configurable: true,
    });

    fireEvent.pointerDown(row, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 12, clientY: 11 });
    fireEvent.pointerUp(window);
    expect(storeActions.placeSession).not.toHaveBeenCalled();

    fireEvent.pointerDown(row, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 40, clientY: 60 });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.pointerUp(window);
    expect(storeActions.placeSession).not.toHaveBeenCalled();
  });

  it('filters sessions and reports when nothing matches', async () => {
    render(<Sidebar {...sidebarProps()} />);
    const search = screen.getByLabelText('Search sessions by name, host, or tag');

    fireEvent.change(search, { target: { value: '10.0.0.6' } });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /session web-01/ })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: /session db-01/ })).toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'nothing-here' } });
    expect(await screen.findByText('No sessions match “nothing-here”')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
  });

  it('focuses the search field on the focus-session-search event', () => {
    render(<Sidebar {...sidebarProps()} />);

    act(() => {
      window.dispatchEvent(new Event('focus-session-search'));
    });
    expect(screen.getByLabelText('Search sessions by name, host, or tag')).toHaveFocus();
  });

  it('opens a panel from the collapsed strip', () => {
    const props = { ...sidebarProps(), collapsed: true };
    render(<Sidebar {...props} />);

    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Snippets' }));
    expect(props.setSidebarTab).toHaveBeenCalledWith('snippets');
    expect(props.onToggleCollapse).toHaveBeenCalled();
  });
});
