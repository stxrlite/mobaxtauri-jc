import React, { useEffect, useId, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LuBell,
  LuChevronLeft,
  LuChevronRight,
  LuColumns2,
  LuExternalLink,
  LuLayoutGrid,
  LuMegaphone,
  LuPlus,
  LuRows2,
  LuSquare,
  LuX,
} from 'react-icons/lu';
import { Session, useSessionStore } from '../store/useSessionStore';
import { buildTabDisplayNames } from '../utils/sessionTabs';
import { useTranslation } from '../store/useLocaleStore';
import {
  DEFAULT_PANE_SPLIT_RATIOS,
  SESSION_DRAG_MIME,
  tabStripGroups,
  type PaneSplitRatios,
  type WorkspacePaneLayout,
} from '../utils/workspacePanes';
import { ask } from '@tauri-apps/plugin-dialog';
import {
  Badge,
  IconButton,
  StatusDot,
  Text,
  cx,
  springSnappy,
  tweenFast,
  type StatusDotState,
} from '../ui';
import styles from './TabBar.module.css';

interface TabBarProps {
  onNewSession: () => void;
  paneCount: number;
  paneSessionIds: string[];
  paneLayout: WorkspacePaneLayout;
  splitRatios?: PaneSplitRatios;
  broadcastInput: boolean;
  onSetPaneLayout: (layout: WorkspacePaneLayout | 'single') => void;
  onToggleBroadcast: () => void;
  onActivateSession: (sessionId: string) => void;
  onDetachSession: (sessionId: string) => void;
}

const TAB_STATUS: Record<Session['status'], StatusDotState> = {
  connected: 'connected',
  connecting: 'connecting',
  error: 'error',
  disconnected: 'idle',
};

const TabBar: React.FC<TabBarProps> = ({
  onNewSession,
  paneCount,
  paneSessionIds,
  paneLayout,
  splitRatios = DEFAULT_PANE_SPLIT_RATIOS,
  broadcastInput,
  onSetPaneLayout,
  onToggleBroadcast,
  onActivateSession,
  onDetachSession,
}) => {
  const { t } = useTranslation();
  const { sessions, openTabs, activeSessionId, closeTab, reorderTabs } = useSessionStore();
  const [checkedTabs, setCheckedTabs] = useState<string[]>([]);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [toolbarWidth, setToolbarWidth] = useState(0);
  const indicatorId = useId();

  // The toolbar sits beside the strip, so pane-aligned tabs must offset by
  // the toolbar's width to land on the same boundary as the terminal panes.
  useEffect(() => {
    const node = toolbarRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setToolbarWidth(node.offsetWidth));
    observer.observe(node);
    setToolbarWidth(node.offsetWidth);
    return () => observer.disconnect();
  }, []);

  const selectedTabs = checkedTabs.filter((id) => openTabs.includes(id));

  const openSessions = openTabs
    .map((id) => sessions.find((s) => s.id === id))
    .filter(Boolean) as Session[];

  const displayNames = buildTabDisplayNames(openSessions, sessions);

  const handleClose = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const session = sessions.find((s) => s.id === id);
    // Show confirmation dialog only for SSH sessions to avoid accidental disconnect
    if (session?.type === 'ssh' && session.status === 'connected') {
      const confirmed = await ask(t('tabs.closeConfirm', { name: session.name }), {
        title: t('tabs.closeTitle'),
        kind: 'warning',
      });
      if (!confirmed) return;
    }
    closeTab(id);
  };

  const handleMiddleClick = async (e: React.MouseEvent, id: string) => {
    if (e.button === 1) {
      e.preventDefault();
      const session = sessions.find((s) => s.id === id);
      if (session?.type === 'ssh' && session.status === 'connected') {
        const confirmed = await ask(t('tabs.closeConfirm', { name: session.name }), {
          title: t('tabs.closeTitle'),
          kind: 'warning',
        });
        if (!confirmed) return;
      }
      closeTab(id);
    }
  };

  const handleDoubleClickBar = (e: React.MouseEvent) => {
    // Only a double-click on empty bar space opens a new session; tabs and
    // toolbar controls keep their own meaning.
    if ((e.target as HTMLElement).closest('[data-tab], button, [role="radio"]')) return;
    onNewSession();
  };

  const handleTabClick = (event: React.MouseEvent, sessionId: string) => {
    if (event.ctrlKey || event.metaKey) {
      setCheckedTabs((selected) =>
        selected.includes(sessionId)
          ? selected.filter((id) => id !== sessionId)
          : [...selected, sessionId],
      );
      return;
    }
    setCheckedTabs([]);
    onActivateSession(sessionId);
  };

  const closeSelectedTabs = async () => {
    const connectedCount = selectedTabs.filter((id) => {
      const session = sessions.find((item) => item.id === id);
      return session?.type === 'ssh' && session.status === 'connected';
    }).length;
    if (
      connectedCount > 0 &&
      !(await ask(t('tabs.closeSelectedConfirm', { count: selectedTabs.length }), {
        title: t('tabs.closeSelectedTitle'),
        kind: 'warning',
      }))
    )
      return;
    selectedTabs.forEach(closeTab);
    setCheckedTabs([]);
  };

  const moveSelectedTabs = (direction: -1 | 1) => {
    const reordered = [...openTabs];
    const selected = new Set(selectedTabs);
    const indices = reordered
      .map((id, index) => (selected.has(id) ? index : -1))
      .filter((index) => index >= 0);
    const orderedIndices = direction < 0 ? indices : indices.reverse();
    orderedIndices.forEach((index) => {
      const target = index + direction;
      if (target < 0 || target >= reordered.length || selected.has(reordered[target])) return;
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    });
    reorderTabs(reordered);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, sessionId: string) => {
    const ids = openSessions.map((entry) => entry.id);
    const index = ids.indexOf(sessionId);
    if (event.key === 'Delete') {
      event.preventDefault();
      closeTab(sessionId);
      return;
    }
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % ids.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + ids.length) % ids.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = ids.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextId = ids[nextIndex];
    onActivateSession(nextId);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-tab-id="${nextId}"]`)?.focus();
    });
  };

  // In a two-pane column split the strip mirrors the pane columns: each tab
  // starts at its pane's left edge so it sits directly above that terminal.
  const stripGroups = tabStripGroups(openTabs, paneSessionIds, paneLayout, splitRatios);
  const alignedColumns = stripGroups
    ? stripGroups
        .map((group, index) =>
          group.widthShare === null
            ? 'auto'
            : index === 0
              ? `minmax(0, calc((100% + ${toolbarWidth}px) * ${group.widthShare}))`
              : 'minmax(0, 1fr)',
        )
        .join(' ')
    : '';

  const renderTab = (session: Session) => {
    const isActive = session.id === activeSessionId;
    const isChecked = selectedTabs.includes(session.id);
    return (
      <motion.div
        key={session.id}
        layout="position"
        className={styles.slot}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0, transition: springSnappy }}
        exit={{ opacity: 0, scale: 0.96, transition: tweenFast }}
      >
        <div
          data-tab
          data-tab-id={session.id}
          role="tab"
          aria-selected={isActive}
          tabIndex={isActive ? 0 : -1}
          className={cx(styles.tab, isActive && styles.active, isChecked && styles.checked)}
          onKeyDown={(event) => handleTabKeyDown(event, session.id)}
          onClick={(event) => handleTabClick(event, session.id)}
          onMouseDown={(e) => handleMiddleClick(e, session.id)}
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(
              SESSION_DRAG_MIME,
              JSON.stringify({ sessionId: session.id }),
            );
            event.dataTransfer.effectAllowed = 'move';
          }}
          title={
            session.host
              ? `${session.user || ''}@${session.host}:${session.port || 22}`
              : session.name
          }
        >
          {isActive && (
            <>
              <motion.span
                layoutId={`${indicatorId}-fill`}
                className={styles.fill}
                transition={springSnappy}
              />
              <motion.span
                layoutId={`${indicatorId}-line`}
                className={styles.line}
                transition={springSnappy}
              />
            </>
          )}
          <StatusDot status={TAB_STATUS[session.status]} className={styles.dot} />
          <span className={styles.title}>{displayNames.get(session.id) ?? session.name}</span>
          {session.hasBell && (
            <LuBell className={styles.bell} role="img" aria-label={t('tabs.bell')} />
          )}
          {session.type === 'ssh' && session.status === 'connected' && (
            <IconButton
              icon={LuExternalLink}
              label={t('tabs.detach')}
              size="xs"
              className={cx(styles.action, styles.detach)}
              onClick={(e) => {
                e.stopPropagation();
                onDetachSession(session.id);
              }}
            />
          )}
          <IconButton
            icon={LuX}
            label={t('tabs.close')}
            size="xs"
            variant="danger"
            className={cx(styles.action, styles.close)}
            onClick={(e) => handleClose(e, session.id)}
          />
        </div>
      </motion.div>
    );
  };

  const columnsActive = paneCount === 2 && paneLayout === 'columns';
  const rowsActive = paneCount === 2 && paneLayout === 'rows';
  const gridActive = paneCount === 4 && paneLayout === 'grid';

  return (
    <div className={styles.bar} onDoubleClick={handleDoubleClickBar}>
      {stripGroups ? (
        <div
          role="tablist"
          aria-label={t('tabs.list')}
          className={cx(styles.strip, styles.aligned)}
          style={{ gridTemplateColumns: alignedColumns }}
        >
          {stripGroups.map((group, groupIndex) => (
            <div key={`strip-group-${groupIndex}`} className={styles.group}>
              <AnimatePresence initial={false} mode="popLayout">
                {group.tabIds.map((id) => {
                  const session = openSessions.find((entry) => entry.id === id);
                  return session ? renderTab(session) : null;
                })}
              </AnimatePresence>
            </div>
          ))}
        </div>
      ) : (
        <div role="tablist" aria-label={t('tabs.list')} className={styles.strip}>
          <AnimatePresence initial={false} mode="popLayout">
            {openSessions.map((session) => renderTab(session))}
          </AnimatePresence>
        </div>
      )}

      <div ref={toolbarRef} className={styles.toolbar}>
        <AnimatePresence initial={false}>
          {selectedTabs.length > 0 && (
            <motion.div
              className={styles.selection}
              initial={{ opacity: 0, x: 6 }}
              animate={{ opacity: 1, x: 0, transition: springSnappy }}
              exit={{ opacity: 0, transition: tweenFast }}
            >
              <Text size="xs" tone="muted" tabular className={styles.selectionCount}>
                {selectedTabs.length}
              </Text>
              <IconButton
                icon={LuChevronLeft}
                label={t('tabs.moveLeft')}
                size="sm"
                onClick={() => moveSelectedTabs(-1)}
              />
              <IconButton
                icon={LuChevronRight}
                label={t('tabs.moveRight')}
                size="sm"
                onClick={() => moveSelectedTabs(1)}
              />
              <IconButton
                icon={LuX}
                label={t('tabs.closeSelected')}
                size="sm"
                variant="danger"
                onClick={closeSelectedTabs}
              />
              <span className={styles.separator} aria-hidden />
            </motion.div>
          )}
        </AnimatePresence>
        {broadcastInput && paneCount > 1 && (
          <Badge tone="warning">{t('tabs.broadcastActive')}</Badge>
        )}
        <IconButton
          icon={LuMegaphone}
          label={t('tabs.broadcast')}
          size="sm"
          active={broadcastInput}
          className={cx(broadcastInput && styles.broadcastOn)}
          onClick={onToggleBroadcast}
          disabled={paneCount < 2}
        />
        <span className={styles.separator} aria-hidden />
        <div role="group" aria-label={t('tabs.paneLayout')} className={styles.layouts}>
          <IconButton
            icon={LuSquare}
            label={t('tabs.singlePane')}
            size="sm"
            active={paneCount < 2}
            onClick={() => onSetPaneLayout('single')}
          />
          <IconButton
            icon={LuColumns2}
            label={t('tabs.splitColumns')}
            size="sm"
            active={columnsActive}
            onClick={() => onSetPaneLayout(columnsActive ? 'single' : 'columns')}
            disabled={openTabs.length < 2}
          />
          <IconButton
            icon={LuRows2}
            label={t('tabs.splitRows')}
            size="sm"
            active={rowsActive}
            onClick={() => onSetPaneLayout(rowsActive ? 'single' : 'rows')}
            disabled={openTabs.length < 2}
          />
          <IconButton
            icon={LuLayoutGrid}
            label={t('tabs.splitGrid')}
            size="sm"
            active={gridActive}
            onClick={() => onSetPaneLayout(gridActive ? 'single' : 'grid')}
            disabled={openTabs.length < 4}
          />
        </div>
        <span className={styles.separator} aria-hidden />
        <IconButton icon={LuPlus} label={t('tabs.newSession')} size="sm" onClick={onNewSession} />
      </div>
    </div>
  );
};

export default TabBar;
