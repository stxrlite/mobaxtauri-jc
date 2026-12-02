import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotionConfig,
} from 'motion/react';
import {
  LuChevronRight,
  LuCode,
  LuDownload,
  LuFolder,
  LuFolderOpen,
  LuFolderPlus,
  LuGripVertical,
  LuFolderTree,
  LuLayers,
  LuListTree,
  LuNetwork,
  LuPanelLeftClose,
  LuPanelLeftOpen,
  LuPlus,
  LuSave,
  LuSearch,
  LuTrash2,
  LuUpload,
  LuX,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import type { TranslationKey } from '../i18n/en';
import {
  Session,
  Folder,
  Snippet,
  sessionConfigId,
  useSessionStore,
} from '../store/useSessionStore';
import { useExportImport } from '../hooks/useExportImport';
import SftpSidebar from './SftpSidebar';
import ForwardSidebar from './ForwardSidebar';
import OSIcon from './OSIcon';
import { useSessionDrag } from './useSessionDrag';
import { useTranslation } from '../store/useLocaleStore';
import {
  Badge,
  Divider,
  EmptyState,
  IconButton,
  Input,
  Portal,
  Spinner,
  StatusDot,
  Tabs,
  cx,
  springSnappy,
  springSoft,
  tweenFast,
  type BadgeTone,
  type StatusDotState,
} from '../ui';
import styles from './Sidebar.module.css';

type SidebarMenuType = 'folder' | 'session' | 'empty' | 'snippet' | 'input' | 'import';

export type SidebarTabId = 'sessions' | 'sftp' | 'snippets' | 'tunnels';

const SIDEBAR_TABS: { id: SidebarTabId; label: TranslationKey; icon: IconType }[] = [
  { id: 'sessions', label: 'sidebar.tab.sessions', icon: LuListTree },
  { id: 'sftp', label: 'sidebar.tab.sftp', icon: LuFolderTree },
  { id: 'snippets', label: 'sidebar.tab.snippets', icon: LuCode },
  { id: 'tunnels', label: 'sidebar.tab.tunnels', icon: LuNetwork },
];

/** Prefix for the panel tab and tabpanel ids (one sidebar per window). */
const TABS_ID = 'sidebar';

type EnvironmentTag = 'prod' | 'staging' | 'dev';

const TAG_BADGES: Record<
  EnvironmentTag,
  { tone: BadgeTone; label: TranslationKey; title: TranslationKey }
> = {
  prod: { tone: 'danger', label: 'sidebar.tag.prod', title: 'session.tag.prod' },
  staging: { tone: 'warning', label: 'sidebar.tag.staging', title: 'session.tag.staging' },
  dev: { tone: 'success', label: 'sidebar.tag.dev', title: 'session.tag.dev' },
};

const isEnvironmentTag = (tag: Session['tag']): tag is EnvironmentTag =>
  tag === 'prod' || tag === 'staging' || tag === 'dev';

/** Strongest state wins when one saved session is open in several tabs. */
const STATUS_PRIORITY: StatusDotState[] = ['connected', 'connecting', 'error', 'idle'];

const TAB_STATUS: Record<Session['status'], StatusDotState> = {
  connected: 'connected',
  connecting: 'connecting',
  error: 'error',
  disconnected: 'idle',
};

/** New rows rise in; removed rows fade out. */
const rowMotion = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: springSoft },
  exit: { opacity: 0, transition: tweenFast },
} as const;

// ── Sub-component: SessionItem ──────────────────────────────────────
interface SessionItemProps {
  session: Session;
  isActive: boolean;
  /** Connection state of the session's open tabs; undefined when not open. */
  status: StatusDotState | undefined;
  /** Effective folder (null at the root), read by the drop logic. */
  folderId: string | null;
  /** Role in a drag in progress: the dragged row, or where the drop lands. */
  dragRole?: 'source' | 'before' | 'after';
  onPointerDown: (e: React.PointerEvent<HTMLElement>, sessionId: string, label: string) => void;
  onContextMenu: (e: React.MouseEvent, id: string, name: string) => void;
  onOpen: () => void;
  onOpenNew: () => void;
}

const SessionItem: React.FC<SessionItemProps> = ({
  session,
  isActive,
  status,
  folderId,
  dragRole,
  onPointerDown,
  onContextMenu,
  onOpen,
  onOpenNew,
}) => {
  const { t } = useTranslation();
  const isOpen = status !== undefined;
  const tag = isEnvironmentTag(session.tag) ? TAG_BADGES[session.tag] : null;
  const address =
    session.type === 'ssh' && session.host
      ? session.user
        ? `${session.user}@${session.host}`
        : session.host
      : null;

  return (
    <motion.div role="listitem" {...rowMotion}>
      <div
        className={cx(
          styles.session,
          isActive && styles.active,
          dragRole === 'source' && styles.dragSource,
          dragRole === 'before' && styles.dropBefore,
          dragRole === 'after' && styles.dropAfter,
        )}
        data-session-id={session.id}
        data-session-folder={folderId ?? ''}
        onContextMenu={(e) => onContextMenu(e, session.id, session.name)}
        onPointerDown={(e) => onPointerDown(e, session.id, session.name)}
        // A click switches to the session's open tab; a double-click always
        // opens one more.
        onClick={() => {
          if (isOpen) onOpen();
        }}
        onDoubleClick={onOpenNew}
        tabIndex={0}
        role="button"
        aria-label={`${isOpen ? t('sidebar.activateSession', { name: session.name }) : t('sidebar.connectSession', { name: session.name })} (${t('sidebar.newConnectionHint')})`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onOpenNew();
        }}
      >
        <span className={styles.osIcon}>
          <OSIcon os={session.type === 'ssh' ? session.os : 'local'} boxSize={3.5} />
        </span>
        <span className={styles.sessionName}>{session.name}</span>
        <span className={styles.sessionAddress}>{address}</span>
        {tag && (
          <Badge tone={tag.tone} title={t(tag.title)}>
            {t(tag.label)}
          </Badge>
        )}
        {session.tag === 'custom' && session.tagColor && (
          <span className={styles.tagSwatch} style={{ background: session.tagColor }} aria-hidden />
        )}
        {status && <StatusDot status={status} />}
      </div>
    </motion.div>
  );
};

// ── Sub-component: SectionHeader ────────────────────────────────────
function SectionHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className={styles.sectionHeader}>
      <span className={styles.sectionTitle}>{title}</span>
      {children && <div className={styles.sectionActions}>{children}</div>}
    </div>
  );
}

// ── Sub-component: SessionsTab ──────────────────────────────────────
interface SessionsTabProps {
  sessions: Session[];
  folders: Folder[];
  isLoading: boolean;
  activeSessionId: string | null;
  openTabs: string[];
  onNewSession: () => void;
  onAddFolder: () => void;
  onSaveWorkspace: () => void;
  onRestoreWorkspace: (workspaceId: string) => void;
  onContextMenu: (e: React.MouseEvent, type: SidebarMenuType, id?: string, name?: string) => void;
  handleExport: () => void;
  toggleFolderCollapse: (id: string) => void;
  openConfig: (id: string) => void;
  openNewInstance: (id: string) => void;
}

const SessionsTab: React.FC<SessionsTabProps> = ({
  sessions,
  folders,
  isLoading,
  activeSessionId,
  openTabs,
  onNewSession,
  onAddFolder,
  onSaveWorkspace,
  onRestoreWorkspace,
  onContextMenu,
  handleExport,
  toggleFolderCollapse,
  openConfig,
  openNewInstance,
}) => {
  const { t } = useTranslation();
  const treeRef = useRef<HTMLDivElement>(null);
  const { drag, startDrag } = useSessionDrag({
    containerRef: treeRef,
    onDrop: (sessionId, folderId, beforeId) =>
      useSessionStore.getState().placeSession(sessionId, folderId, beforeId),
    onOpenFolder: (folderId) => {
      if (folders.find((folder) => folder.id === folderId)?.isCollapsed) {
        toggleFolderCollapse(folderId);
      }
    },
  });
  const dropTarget = drag?.target ?? null;
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  const visibleSessions = sessions.filter((session) => !session.ephemeral);
  const filteredSessions = normalizedQuery
    ? visibleSessions.filter((session) =>
        [session.name, session.host, session.tag].some((value) =>
          value?.toLocaleLowerCase().includes(normalizedQuery),
        ),
      )
    : visibleSessions;
  const localSession = filteredSessions.find((s) => s.id === 'local');
  const hasResults = filteredSessions.length > 0;
  const workspaces = useSessionStore((state) => state.workspaces);
  const deleteWorkspace = useSessionStore((state) => state.deleteWorkspace);
  const openStatuses = new Map<string, StatusDotState>();
  for (const tabId of openTabs) {
    const session = sessions.find((entry) => entry.id === tabId);
    if (!session) continue;
    const configId = sessionConfigId(session);
    const status = TAB_STATUS[session.status];
    const current = openStatuses.get(configId);
    if (!current || STATUS_PRIORITY.indexOf(status) < STATUS_PRIORITY.indexOf(current)) {
      openStatuses.set(configId, status);
    }
  }
  const activeSession = sessions.find((session) => session.id === activeSessionId);
  const activeConfigId = activeSession ? sessionConfigId(activeSession) : null;

  useEffect(() => {
    const focusSearch = () => searchInputRef.current?.focus();
    window.addEventListener('focus-session-search', focusSearch);
    return () => window.removeEventListener('focus-session-search', focusSearch);
  }, []);

  const dragRoleFor = (sessionId: string) => {
    if (drag?.sessionId === sessionId) return 'source' as const;
    if (dropTarget?.kind === 'row' && dropTarget.sessionId === sessionId) return dropTarget.edge;
    return undefined;
  };

  const renderSession = (session: Session, folderId: string | null = null) => (
    <SessionItem
      key={session.id}
      session={session}
      isActive={activeConfigId === session.id}
      status={openStatuses.get(session.id)}
      folderId={folderId}
      dragRole={dragRoleFor(session.id)}
      onPointerDown={startDrag}
      onContextMenu={(e, id, name) => onContextMenu(e, 'session', id, name)}
      onOpen={() => openConfig(session.id)}
      onOpenNew={() => openNewInstance(session.id)}
    />
  );

  return (
    <div className={styles.tabBody}>
      <div className={styles.search}>
        <Input
          ref={searchInputRef}
          size="sm"
          icon={LuSearch}
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder={t('sidebar.searchPlaceholder')}
          aria-label={t('sidebar.searchAria')}
          trailing={
            searchQuery ? (
              <IconButton
                icon={LuX}
                label={t('sidebar.clearSearch')}
                size="xs"
                onClick={() => setSearchQuery('')}
              />
            ) : undefined
          }
        />
      </div>

      {!normalizedQuery && (
        <section className={styles.workspaces}>
          <SectionHeader title={t('sidebar.workspaces')}>
            <IconButton
              icon={LuSave}
              label={t('sidebar.saveWorkspace')}
              size="xs"
              onClick={onSaveWorkspace}
            />
          </SectionHeader>
          {workspaces.length === 0 ? (
            <p className={styles.hint}>{t('sidebar.saveWorkspaceHint')}</p>
          ) : (
            <ul className={styles.workspaceList}>
              <AnimatePresence initial={false}>
                {workspaces.map((workspace) => (
                  <motion.li key={workspace.id} className={styles.workspace} {...rowMotion}>
                    <button
                      type="button"
                      className={styles.workspaceButton}
                      onClick={() => onRestoreWorkspace(workspace.id)}
                    >
                      <LuLayers className={styles.workspaceIcon} aria-hidden />
                      <span className={styles.workspaceName}>{workspace.name}</span>
                      <span className={styles.count}>{workspace.configIds.length}</span>
                    </button>
                    <IconButton
                      icon={LuTrash2}
                      label={t('sidebar.deleteWorkspace', { name: workspace.name })}
                      variant="danger"
                      size="xs"
                      className={styles.workspaceDelete}
                      onClick={() => deleteWorkspace(workspace.id)}
                    />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>
      )}

      <SectionHeader title={t('sidebar.list')}>
        <IconButton
          icon={LuUpload}
          label={t('sidebar.importBookmarks')}
          size="xs"
          onClick={(e) => onContextMenu(e, 'import')}
        />
        <IconButton
          icon={LuDownload}
          label={t('sidebar.exportBookmarks')}
          size="xs"
          onClick={handleExport}
        />
        <IconButton
          icon={LuPlus}
          label={t('sidebar.newSession')}
          size="xs"
          onClick={onNewSession}
        />
        <IconButton
          icon={LuFolderPlus}
          label={t('sidebar.newFolder')}
          size="xs"
          onClick={onAddFolder}
        />
      </SectionHeader>

      <div
        ref={treeRef}
        className={cx(styles.tree, dropTarget?.kind === 'root' && styles.dropRoot)}
        role="list"
        onKeyDown={(event) => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          const rows = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>('[role="button"]'),
          );
          if (!rows.length) return;
          const current = rows.indexOf(document.activeElement as HTMLElement);
          const next =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? rows.length - 1
                : event.key === 'ArrowDown'
                  ? Math.min(current + 1, rows.length - 1)
                  : Math.max(current - 1, 0);
          event.preventDefault();
          rows[next]?.focus();
        }}
        onContextMenu={(e) => onContextMenu(e, 'empty')}
      >
        {isLoading ? (
          <div className={styles.loading}>
            <Spinner size="sm" />
          </div>
        ) : (
          <>
            <AnimatePresence initial={false}>
              {folders.map((folder) => {
                const folderSessions = filteredSessions.filter((s) => s.folderId === folder.id);
                if (normalizedQuery && folderSessions.length === 0) return null;
                const expanded = !folder.isCollapsed || Boolean(normalizedQuery);
                const FolderIcon = expanded ? LuFolderOpen : LuFolder;
                return (
                  <motion.div
                    key={folder.id}
                    role="listitem"
                    className={cx(
                      styles.folder,
                      dropTarget?.kind === 'folder' &&
                        dropTarget.folderId === folder.id &&
                        styles.dropInto,
                    )}
                    data-drop-folder={folder.id}
                    {...rowMotion}
                    onContextMenu={(e) => onContextMenu(e, 'folder', folder.id, folder.name)}
                  >
                    <button
                      type="button"
                      className={styles.folderRow}
                      aria-expanded={expanded}
                      onClick={() => toggleFolderCollapse(folder.id)}
                    >
                      <motion.span
                        className={styles.chevron}
                        initial={false}
                        animate={{ rotate: expanded ? 90 : 0 }}
                        transition={springSnappy}
                      >
                        <LuChevronRight aria-hidden />
                      </motion.span>
                      <FolderIcon className={styles.folderIcon} aria-hidden />
                      <span className={styles.folderName}>{folder.name}</span>
                      <span className={styles.count}>{folderSessions.length}</span>
                    </button>
                    <AnimatePresence initial={false}>
                      {expanded && (
                        <motion.div
                          key="children"
                          className={styles.folderChildren}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ height: springSnappy, opacity: tweenFast }}
                        >
                          <div className={styles.folderSessions} role="list">
                            <AnimatePresence initial={false}>
                              {folderSessions.map((session) => renderSession(session, folder.id))}
                            </AnimatePresence>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
              {filteredSessions
                .filter(
                  (s) =>
                    s.id !== 'local' && (!s.folderId || !folders.some((f) => f.id === s.folderId)),
                )
                .map((session) => renderSession(session))}
              {localSession && renderSession(localSession)}
            </AnimatePresence>
            {!hasResults && (
              <EmptyState
                compact
                icon={LuSearch}
                title={t('sidebar.noMatches', { query: searchQuery.trim() })}
              />
            )}
          </>
        )}
      </div>
      {drag?.target && (
        <Portal>
          <motion.div
            className={styles.dragGhost}
            style={{ left: drag.x + 14, top: drag.y + 10 }}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={springSnappy}
            aria-hidden
          >
            <LuGripVertical className={styles.dragGhostIcon} />
            {drag.label}
          </motion.div>
        </Portal>
      )}
    </div>
  );
};

// ── Sub-component: SnippetsTab ──────────────────────────────────────
interface SnippetsTabProps {
  snippets: Snippet[];
  onAddSnippet: () => void;
  onExecuteSnippet: (command: string) => void;
  onContextMenu: (
    e: React.MouseEvent,
    type: SidebarMenuType,
    id?: string,
    name?: string,
    command?: string,
  ) => void;
}

const SnippetsTab: React.FC<SnippetsTabProps> = ({
  snippets,
  onAddSnippet,
  onExecuteSnippet,
  onContextMenu,
}) => {
  const { t } = useTranslation();
  return (
    <div className={styles.tabBody}>
      <div className={styles.snippetsHeader}>
        <SectionHeader title={t('sidebar.quickCommands')}>
          <IconButton
            icon={LuPlus}
            label={t('sidebar.newSnippet')}
            size="xs"
            onClick={onAddSnippet}
          />
        </SectionHeader>
      </div>
      <div className={styles.snippets} onContextMenu={(e) => onContextMenu(e, 'empty')}>
        {snippets.length === 0 ? (
          <EmptyState compact icon={LuCode} title={t('sidebar.noSnippets')} />
        ) : (
          <AnimatePresence initial={false}>
            {snippets.map((snippet) => (
              <motion.button
                key={snippet.id}
                type="button"
                className={styles.snippet}
                {...rowMotion}
                onClick={() => onExecuteSnippet(snippet.command)}
                onContextMenu={(e) =>
                  onContextMenu(e, 'snippet', snippet.id, snippet.name, snippet.command)
                }
              >
                <span className={styles.snippetTitle}>
                  <LuCode className={styles.snippetIcon} aria-hidden />
                  <span className={styles.snippetName}>{snippet.name}</span>
                </span>
                <code className={styles.snippetCommand}>{snippet.command}</code>
              </motion.button>
            ))}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
};

// ── Main Component: Sidebar ──────────────────────────────────────────
interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  sidebarTab: SidebarTabId;
  setSidebarTab: (tab: SidebarTabId) => void;
  onNewSession: () => void;
  onAddFolder: () => void;
  onSaveWorkspace: () => void;
  onRestoreWorkspace: (workspaceId: string) => void;
  onAddSnippet: () => void;
  onExecuteSnippet: (command: string) => void;
  onContextMenu: (
    e: React.MouseEvent,
    type: SidebarMenuType,
    id?: string,
    name?: string,
    command?: string,
  ) => void;
}

const SIDEBAR_MIN_WIDTH = 100;
const SIDEBAR_MAX_WIDTH = 500;
const SIDEBAR_WIDTH_KEY = 'sidebar-width';
/** Width of the collapsed icon strip, border included. */
const SIDEBAR_COLLAPSED_WIDTH = 50;
/** Show the tab labels once the sidebar is wide enough for them. */
const TAB_LABEL_MIN_WIDTH = 360;

const clampSidebarWidth = (value: number): number =>
  Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, value));

interface SidebarPanelTabsProps {
  active: SidebarTabId;
  onSelect: (tab: SidebarTabId) => void;
  showLabels: boolean;
}

export const SidebarPanelTabs: React.FC<SidebarPanelTabsProps> = ({
  active,
  onSelect,
  showLabels,
}) => {
  const { t } = useTranslation();
  return (
    <Tabs
      aria-label={t('sidebar.panels')}
      idPrefix={TABS_ID}
      value={active}
      onChange={onSelect}
      items={SIDEBAR_TABS.map((tab) => ({ value: tab.id, label: t(tab.label), icon: tab.icon }))}
      iconOnly={!showLabels}
      fullWidth
    />
  );
};

const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  sidebarTab,
  setSidebarTab,
  onNewSession,
  onAddFolder,
  onSaveWorkspace,
  onRestoreWorkspace,
  onAddSnippet,
  onExecuteSnippet,
  onContextMenu,
}) => {
  const sessions = useSessionStore((state) => state.sessions);
  const folders = useSessionStore((state) => state.folders);
  const snippets = useSessionStore((state) => state.snippets);
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const openTabs = useSessionStore((state) => state.openTabs);
  const isLoading = useSessionStore((state) => state.isLoading);
  const toggleFolderCollapse = useSessionStore((state) => state.toggleFolderCollapse);
  const openConfig = useSessionStore((state) => state.openConfig);
  const openNewInstance = useSessionStore((state) => state.openNewInstance);
  const { t } = useTranslation();
  const { handleExport } = useExportImport();
  const reduceMotion = useReducedMotionConfig();

  // ── Resize logic ────────────────────────────────────────────
  const [width, setWidth] = useState(() => {
    const stored = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    return Number.isFinite(stored) && stored > 0 ? clampSidebarWidth(stored) : 240;
  });
  const widthRef = useRef(width);
  const resizing = useRef(false);
  /** Rendered width: follows the pointer while resizing, springs on collapse. */
  const renderedWidth = useMotionValue(collapsed ? SIDEBAR_COLLAPSED_WIDTH : width);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    resizing.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!resizing.current) return;
      const newWidth = clampSidebarWidth(e.clientX - 60);
      widthRef.current = newWidth;
      renderedWidth.set(newWidth);
      setWidth(newWidth);
    };

    const handleMouseUp = () => {
      if (resizing.current) {
        resizing.current = false;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        localStorage.setItem(SIDEBAR_WIDTH_KEY, String(widthRef.current));
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [renderedWidth]);

  useEffect(() => {
    const target = collapsed ? SIDEBAR_COLLAPSED_WIDTH : widthRef.current;
    if (reduceMotion) {
      renderedWidth.set(target);
      return undefined;
    }
    const controls = animate(renderedWidth, target, springSnappy);
    return () => controls.stop();
  }, [collapsed, reduceMotion, renderedWidth]);

  return (
    <div className={styles.root}>
      <motion.aside className={styles.sidebar} style={{ width: renderedWidth }}>
        <AnimatePresence initial={false}>
          {collapsed ? (
            // Collapsed: a thin strip with the expand button and panel shortcuts.
            <motion.div
              key="rail"
              className={styles.rail}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tweenFast}
            >
              <IconButton
                icon={LuPanelLeftOpen}
                label={t('sidebar.expand')}
                tooltip="right"
                onClick={onToggleCollapse}
              />
              <Divider className={styles.railDivider} />
              {SIDEBAR_TABS.map((tab) => (
                <IconButton
                  key={tab.id}
                  icon={tab.icon}
                  label={t(tab.label)}
                  tooltip="right"
                  active={sidebarTab === tab.id}
                  onClick={() => {
                    setSidebarTab(tab.id);
                    onToggleCollapse();
                  }}
                />
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="panel"
              className={styles.panel}
              style={{ width: `calc(${width}px - var(--border-width))` }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tweenFast}
            >
              {/* Tab switcher with collapse button */}
              <div className={styles.header}>
                <SidebarPanelTabs
                  active={sidebarTab}
                  onSelect={setSidebarTab}
                  showLabels={width >= TAB_LABEL_MIN_WIDTH}
                />
                <div className={styles.headerAction}>
                  <IconButton
                    icon={LuPanelLeftClose}
                    label={t('sidebar.collapse')}
                    size="sm"
                    onClick={onToggleCollapse}
                  />
                </div>
              </div>

              <motion.div
                key={sidebarTab}
                id={`${TABS_ID}-panel-${sidebarTab}`}
                role="tabpanel"
                aria-labelledby={`${TABS_ID}-tab-${sidebarTab}`}
                className={styles.tabPanel}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={tweenFast}
              >
                {sidebarTab === 'sessions' && (
                  <SessionsTab
                    sessions={sessions}
                    folders={folders}
                    isLoading={isLoading}
                    activeSessionId={activeSessionId}
                    openTabs={openTabs}
                    onNewSession={onNewSession}
                    onAddFolder={onAddFolder}
                    onSaveWorkspace={onSaveWorkspace}
                    onRestoreWorkspace={onRestoreWorkspace}
                    onContextMenu={onContextMenu}
                    handleExport={handleExport}
                    toggleFolderCollapse={toggleFolderCollapse}
                    openConfig={openConfig}
                    openNewInstance={openNewInstance}
                  />
                )}
                {sidebarTab === 'sftp' && <SftpSidebar />}
                {sidebarTab === 'tunnels' && <ForwardSidebar />}
                {sidebarTab === 'snippets' && (
                  <SnippetsTab
                    snippets={snippets}
                    onAddSnippet={onAddSnippet}
                    onExecuteSnippet={onExecuteSnippet}
                    onContextMenu={onContextMenu}
                  />
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>

      {/* Resize handle */}
      {!collapsed && <div className={styles.resizeHandle} onMouseDown={handleMouseDown} />}
    </div>
  );
};

export default Sidebar;
