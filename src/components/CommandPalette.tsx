import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LuArrowDown,
  LuArrowUp,
  LuCode,
  LuCommand,
  LuCornerDownLeft,
  LuMonitor,
  LuPlus,
  LuSearch,
  LuSettings,
  LuTerminal,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import type { Session, Snippet } from '../store/useSessionStore';
import { useTranslation } from '../store/useLocaleStore';
import { EmptyState, Kbd, Portal, cx, fadeVariants, popVariants, springSnappy } from '../ui';
import { useFocusTrap } from '../ui/focus';
import styles from './CommandPalette.module.css';

interface CommandPaletteProps {
  isOpen: boolean;
  sessions: Session[];
  snippets: Snippet[];
  canExecuteSnippet: boolean;
  onClose: () => void;
  onOpenSession: (sessionId: string) => void;
  onExecuteSnippet: (command: string) => void;
  onNewSession: () => void;
  onOpenSettings: () => void;
  onShowDashboard: () => void;
  onShowTerminals: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  detail?: string;
  /** Show the detail in the mono face (hosts and commands). */
  mono?: boolean;
  category: string;
  icon: IconType;
  keywords: string;
  run: () => void;
}

interface PaletteGroup {
  category: string;
  entries: { item: PaletteItem; index: number }[];
}

/** Groups items by category in first-seen order, numbering them in display order. */
const groupItems = (items: PaletteItem[]): PaletteGroup[] => {
  const groups = new Map<string, PaletteItem[]>();
  for (const item of items) {
    const group = groups.get(item.category);
    if (group) group.push(item);
    else groups.set(item.category, [item]);
  }
  let index = 0;
  return Array.from(groups, ([category, members]) => ({
    category,
    entries: members.map((item) => ({ item, index: index++ })),
  }));
};

const CommandPalette = ({
  isOpen,
  sessions,
  snippets,
  canExecuteSnippet,
  onClose,
  onOpenSession,
  onExecuteSnippet,
  onNewSession,
  onOpenSettings,
  onShowDashboard,
  onShowTerminals,
}: CommandPaletteProps) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const highlightId = useId();

  // The focus trap re-runs when its Escape handler changes identity, and the
  // parent passes a fresh `onClose` on every render; a stable wrapper keeps
  // focus in the search field while the app re-renders underneath.
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });
  const close = useCallback(() => onCloseRef.current(), []);
  useFocusTrap(panelRef, isOpen, close, inputRef);

  const items = useMemo<PaletteItem[]>(
    () => [
      ...sessions.map((session) => ({
        id: `session-${session.id}`,
        label: session.name,
        detail: session.host ?? t('palette.localTerminal'),
        mono: Boolean(session.host),
        category: t('palette.category.sessions'),
        icon: LuTerminal,
        keywords: `${session.name} ${session.host ?? ''} ${session.user ?? ''} ${session.tag ?? ''}`,
        run: () => onOpenSession(session.id),
      })),
      ...(canExecuteSnippet
        ? snippets.map((snippet) => ({
            id: `snippet-${snippet.id}`,
            label: snippet.name,
            detail: snippet.command,
            mono: true,
            category: t('palette.category.snippets'),
            icon: LuCode,
            keywords: `${snippet.name} ${snippet.command}`,
            run: () => onExecuteSnippet(snippet.command),
          }))
        : []),
      {
        id: 'settings',
        label: t('palette.settings'),
        detail: t('palette.settingsDetail'),
        category: t('palette.category.settings'),
        icon: LuSettings,
        keywords: 'open settings preferences appearance theme terminal ssh',
        run: onOpenSettings,
      },
      {
        id: 'new-session',
        label: t('palette.newSession'),
        detail: t('palette.newSessionDetail'),
        category: t('palette.category.actions'),
        icon: LuPlus,
        keywords: 'new create session ssh connection',
        run: onNewSession,
      },
      {
        id: 'dashboard',
        label: t('palette.dashboard'),
        category: t('palette.category.actions'),
        icon: LuMonitor,
        keywords: 'show open dashboard home',
        run: onShowDashboard,
      },
      {
        id: 'terminals',
        label: t('palette.terminals'),
        category: t('palette.category.actions'),
        icon: LuCommand,
        keywords: 'show open terminals console',
        run: onShowTerminals,
      },
    ],
    [
      sessions,
      snippets,
      canExecuteSnippet,
      onOpenSession,
      onExecuteSnippet,
      onOpenSettings,
      onNewSession,
      onShowDashboard,
      onShowTerminals,
      t,
    ],
  );

  const groups = useMemo(() => {
    const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const matches = terms.length
      ? items.filter((item) => {
          const haystack = `${item.category} ${item.keywords}`.toLocaleLowerCase();
          return terms.every((term) => haystack.includes(term));
        })
      : items;
    return groupItems(matches);
  }, [items, query]);

  const orderedItems = useMemo(
    () => groups.flatMap((group) => group.entries.map((entry) => entry.item)),
    [groups],
  );

  // Reset query/selection during render when the palette opens or the
  // query changes, the recognized alternative to state-syncing effects.
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }

  const [prevQuery, setPrevQuery] = useState(query);
  if (query !== prevQuery) {
    setPrevQuery(query);
    setSelectedIndex(0);
  }

  useEffect(() => {
    resultsRef.current
      ?.querySelector<HTMLElement>(`[data-palette-index="${selectedIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  const runItem = (item: PaletteItem) => {
    onClose();
    item.run();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!orderedItems.length) return;
      setSelectedIndex((index) => (index + 1) % Math.max(orderedItems.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!orderedItems.length) return;
      setSelectedIndex(
        (index) => (index - 1 + orderedItems.length) % Math.max(orderedItems.length, 1),
      );
    } else if (event.key === 'Enter' && orderedItems[selectedIndex]) {
      event.preventDefault();
      runItem(orderedItems[selectedIndex]);
    }
  };

  const hasResults = orderedItems.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  return (
    <Portal>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            className={styles.backdrop}
            variants={fadeVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) onClose();
            }}
          >
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label={t('title.commandPalette')}
              tabIndex={-1}
              className={styles.panel}
              variants={popVariants}
            >
              <div className={styles.search}>
                <LuSearch className={styles.searchIcon} aria-hidden />
                <input
                  ref={inputRef}
                  className={styles.input}
                  role="combobox"
                  aria-label={t('palette.search')}
                  aria-expanded={hasResults}
                  aria-controls={hasResults ? listId : undefined}
                  aria-activedescendant={hasResults ? optionId(selectedIndex) : undefined}
                  aria-autocomplete="list"
                  placeholder={t('palette.placeholder')}
                  spellCheck={false}
                  autoComplete="off"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={handleKeyDown}
                />
                <Kbd>Esc</Kbd>
              </div>

              <div ref={resultsRef} className={styles.results}>
                {hasResults ? (
                  <div id={listId} role="listbox" aria-label={t('palette.search')}>
                    {groups.map((group) => (
                      <div
                        key={group.category}
                        role="group"
                        aria-label={group.category}
                        className={styles.group}
                      >
                        <div className={styles.groupLabel} aria-hidden>
                          {group.category}
                        </div>
                        {group.entries.map(({ item, index }) => {
                          const selected = index === selectedIndex;
                          const Icon = item.icon;
                          return (
                            <div
                              key={item.id}
                              id={optionId(index)}
                              data-palette-index={index}
                              role="option"
                              aria-selected={selected}
                              className={cx(styles.option, selected && styles.selected)}
                              onMouseMove={() => {
                                if (!selected) setSelectedIndex(index);
                              }}
                              onClick={() => runItem(item)}
                            >
                              {selected && (
                                <motion.span
                                  layoutId={highlightId}
                                  className={styles.highlight}
                                  transition={springSnappy}
                                />
                              )}
                              <Icon className={styles.optionIcon} aria-hidden />
                              <span className={styles.optionText}>
                                <span className={styles.optionLabel}>{item.label}</span>
                                {item.detail && (
                                  <span
                                    className={cx(styles.optionDetail, item.mono && styles.mono)}
                                  >
                                    {item.detail}
                                  </span>
                                )}
                              </span>
                              {selected && (
                                <LuCornerDownLeft className={styles.enterIcon} aria-hidden />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState compact icon={LuSearch} title={t('palette.noResults')} />
                )}
              </div>

              <footer className={styles.footer}>
                <span className={styles.hint}>
                  <Kbd>
                    <LuArrowUp aria-hidden />
                  </Kbd>
                  <Kbd>
                    <LuArrowDown aria-hidden />
                  </Kbd>
                  {t('palette.navigate')}
                </span>
                <span className={styles.hint}>
                  <Kbd>
                    <LuCornerDownLeft aria-hidden />
                  </Kbd>
                  {t('palette.select')}
                </span>
                <span className={styles.hint}>
                  <Kbd>Esc</Kbd>
                  {t('common.close')}
                </span>
              </footer>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Portal>
  );
};

export default CommandPalette;
