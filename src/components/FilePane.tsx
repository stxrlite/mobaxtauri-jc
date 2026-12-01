import React, { createElement, Fragment, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import {
  LuArrowUp,
  LuChevronUp,
  LuCircleAlert,
  LuFile,
  LuFileArchive,
  LuFileCode2,
  LuFileCog,
  LuFileImage,
  LuFileJson,
  LuFileKey,
  LuFileMusic,
  LuFileSpreadsheet,
  LuFileTerminal,
  LuFileText,
  LuFileVideo,
  LuFolder,
  LuFolderOpen,
  LuLink,
  LuRefreshCw,
} from 'react-icons/lu';
import { useTranslation } from '../store/useLocaleStore';
import { formatFileSize } from '../utils/formatFileSize';
import type { FileSort, FileSortField } from '../utils/filePaneSort';
import { toggleFileSort } from '../utils/filePaneSort';
import {
  Button,
  EmptyState,
  IconButton,
  Input,
  Spacer,
  Spinner,
  Text,
  cx,
  springSnappy,
  tweenBase,
  tweenFast,
} from '../ui';
import styles from './FilePane.module.css';

export interface PaneEntry {
  key: string;
  name: string;
  path: string;
  isDir: boolean;
  isFile: boolean;
  isSymlink?: boolean;
  size: number;
  modified: number | null;
  permissions?: string;
}

interface FilePaneSortProps {
  sort: FileSort;
  onSortChange: (sort: FileSort) => void;
  labels: Record<FileSortField, string>;
  /** Accessible labels, one per sort field ("Sort by name ascending"). */
  ariaLabels: Record<FileSortField, string>;
}

interface FilePaneProps {
  title: string;
  path: string | null;
  parent: string | null;
  entries: PaneEntry[];
  isLoading: boolean;
  error: string | null;
  emptyLabel: string;
  pathPlaceholder: string;
  upLabel: string;
  refreshLabel: string;
  onOpen: (entry: PaneEntry) => void;
  onUp: () => void;
  onRefresh: () => void;
  onPathSubmit: (path: string) => void;
  dragMime?: string;
  acceptMime?: string;
  onDropEntries?: (entries: PaneEntry[]) => void;
  toolbar?: React.ReactNode;
  actions?: (selected: PaneEntry[]) => React.ReactNode;
  sortProps?: FilePaneSortProps;
}

/** Placeholder for values a listing does not have. */
const EMPTY = '-';

/** Only the first rows of a fresh listing animate in; the rest just appear. */
const STAGGER_ROWS = 30;
const ROW_STAGGER = 0.012;
const ROW_HIDDEN = { opacity: 0, y: 6 };
const ROW_VISIBLE = { opacity: 1, y: 0 };

const formatModified = (seconds: number | null): string =>
  seconds
    ? new Date(seconds * 1000).toLocaleString(undefined, {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : EMPTY;

const FILE_ICONS: { icon: IconType; extensions: string[] }[] = [
  {
    icon: LuFileCode2,
    extensions: [
      'js',
      'jsx',
      'mjs',
      'cjs',
      'ts',
      'tsx',
      'rs',
      'go',
      'py',
      'java',
      'kt',
      'swift',
      'c',
      'cpp',
      'h',
      'hpp',
      'cs',
      'php',
      'rb',
      'html',
      'htm',
      'xml',
      'vue',
      'svelte',
    ],
  },
  { icon: LuFileTerminal, extensions: ['sh', 'bash', 'zsh', 'fish', 'ps1'] },
  { icon: LuFileJson, extensions: ['json'] },
  { icon: LuFileCog, extensions: ['yaml', 'yml', 'toml', 'ini', 'conf', 'cfg', 'env'] },
  { icon: LuFileText, extensions: ['txt', 'md', 'rtf', 'log'] },
  { icon: LuFileImage, extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp'] },
  { icon: LuFileVideo, extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm'] },
  { icon: LuFileMusic, extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a'] },
  { icon: LuFileSpreadsheet, extensions: ['csv', 'xls', 'xlsx', 'ods'] },
  { icon: LuFileArchive, extensions: ['zip', 'rar', 'tar', 'gz', 'bz2', 'xz', '7z', 'iso'] },
  { icon: LuFileKey, extensions: ['pem', 'key', 'crt', 'ppk', 'pub'] },
];

const iconFor = (entry: PaneEntry): IconType => {
  if (entry.isSymlink) return LuLink;
  if (entry.isDir) return LuFolder;
  const extension = entry.name.includes('.') ? entry.name.split('.').pop()?.toLowerCase() : '';
  return FILE_ICONS.find(({ extensions }) => extensions.includes(extension ?? ''))?.icon ?? LuFile;
};

const SORT_FIELDS: FileSortField[] = ['name', 'size', 'modified'];

interface PaneSortHeaderProps extends FilePaneSortProps {
  /** Shown as a fourth, unsortable column when the listing has permissions. */
  permissionsLabel?: string;
}

const PaneSortHeader: React.FC<PaneSortHeaderProps> = ({
  sort,
  onSortChange,
  labels,
  ariaLabels,
  permissionsLabel,
}) => (
  <div
    className={cx(styles.columns, styles.sortHeader, permissionsLabel && styles.withPermissions)}
  >
    {SORT_FIELDS.map((field) => {
      const active = sort.field === field;
      return (
        <button
          key={field}
          type="button"
          className={cx(
            styles.sortButton,
            field !== 'name' && styles.alignEnd,
            field === 'modified' && styles.optional,
            active && styles.sortActive,
          )}
          aria-label={ariaLabels[field]}
          onClick={() => onSortChange(toggleFileSort(sort, field))}
        >
          <span className={styles.sortLabel}>{labels[field]}</span>
          <motion.span
            className={styles.sortChevron}
            initial={false}
            animate={{ opacity: active ? 1 : 0, rotate: active && sort.descending ? 180 : 0 }}
            transition={springSnappy}
          >
            <LuChevronUp aria-hidden />
          </motion.span>
        </button>
      );
    })}
    {permissionsLabel && (
      <span className={cx(styles.columnLabel, styles.optional)}>{permissionsLabel}</span>
    )}
  </div>
);

interface PaneRowsProps extends React.HTMLAttributes<HTMLDivElement> {
  entries: PaneEntry[];
  renderRow: (entry: PaneEntry, index: number) => React.ReactNode;
}

/**
 * The listbox of rows. Which rows animate in is decided once, when a fresh
 * listing mounts, so re-sorting keeps every row in place instead of
 * replaying the entrance.
 */
function PaneRows({ entries, renderRow, ...listProps }: PaneRowsProps) {
  const [entering] = useState(
    () => new Set(entries.slice(0, STAGGER_ROWS).map((entry) => entry.key)),
  );
  return (
    <div {...listProps}>
      {entries.map((entry, index) =>
        entering.has(entry.key) ? (
          // Rows stay plain elements: motion components consume onDragStart,
          // which the native drag and drop between panes relies on.
          <motion.div
            key={entry.key}
            initial={ROW_HIDDEN}
            animate={ROW_VISIBLE}
            transition={{ ...tweenBase, delay: index * ROW_STAGGER }}
          >
            {renderRow(entry, index)}
          </motion.div>
        ) : (
          <Fragment key={entry.key}>{renderRow(entry, index)}</Fragment>
        ),
      )}
    </div>
  );
}

const FilePane: React.FC<FilePaneProps> = ({
  title,
  path,
  parent,
  entries,
  isLoading,
  error,
  emptyLabel,
  pathPlaceholder,
  upLabel,
  refreshLabel,
  onOpen,
  onUp,
  onRefresh,
  onPathSubmit,
  dragMime,
  acceptMime,
  onDropEntries,
  toolbar,
  actions,
  sortProps,
}) => {
  const { t } = useTranslation();
  const [pathDraft, setPathDraft] = useState(path ?? '');
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());
  const [dragOver, setDragOver] = useState(false);
  const lastIndexRef = useRef<number | null>(null);

  const selectedEntries = entries.filter((entry) => selectedPaths.has(entry.path));
  const showPermissions = entries.some((entry) => entry.permissions);

  const selectEntry = (entry: PaneEntry, index: number, event: React.MouseEvent) => {
    setSelectedPaths((current) => {
      let next: Set<string>;
      if (event.shiftKey && lastIndexRef.current !== null) {
        const start = Math.min(lastIndexRef.current, index);
        const end = Math.max(lastIndexRef.current, index);
        next = new Set(current);
        for (let cursor = start; cursor <= end; cursor += 1) {
          next.add(entries[cursor].path);
        }
      } else if (event.ctrlKey || event.metaKey) {
        next = new Set(current);
        if (next.has(entry.path)) next.delete(entry.path);
        else next.add(entry.path);
      } else {
        next = new Set([entry.path]);
      }
      lastIndexRef.current = index;
      return next;
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (entries.length === 0) return;
    const currentIndex = entries.findIndex((entry) => selectedPaths.has(entry.path));
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = Math.min(currentIndex + 1, entries.length - 1);
    else if (event.key === 'ArrowUp') nextIndex = Math.max(currentIndex - 1, 0);
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = entries.length - 1;
    else if (event.key === 'Enter' && currentIndex >= 0) {
      event.preventDefault();
      onOpen(entries[currentIndex]);
      return;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    const next = entries[nextIndex];
    setSelectedPaths(new Set([next.path]));
    lastIndexRef.current = nextIndex;
  };

  const renderRow = (entry: PaneEntry, index: number) => {
    const selected = selectedPaths.has(entry.path);
    return (
      <div
        data-pane-row
        role="option"
        aria-selected={selected}
        className={cx(
          styles.columns,
          styles.row,
          showPermissions && styles.withPermissions,
          selected && styles.selected,
        )}
        onClick={(event) => selectEntry(entry, index, event)}
        onDoubleClick={() => onOpen(entry)}
        draggable={Boolean(dragMime)}
        onDragStart={(event) => {
          if (!dragMime) return;
          const dragged = selectedPaths.has(entry.path) ? selectedEntries : [entry];
          event.dataTransfer.setData(dragMime, JSON.stringify(dragged));
          event.dataTransfer.effectAllowed = 'copy';
        }}
      >
        <span className={styles.nameCell}>
          {createElement(iconFor(entry), {
            className: cx(styles.fileIcon, entry.isDir && styles.folderIcon),
            'aria-hidden': true,
          })}
          <span className={cx(styles.fileName, entry.isDir && styles.folderName)}>
            {entry.name}
          </span>
        </span>
        <span className={cx(styles.cell, styles.numeric)}>
          {entry.isDir ? EMPTY : formatFileSize(entry.size)}
        </span>
        <span className={cx(styles.cell, styles.numeric, styles.optional)}>
          {formatModified(entry.modified)}
        </span>
        {showPermissions && (
          <span className={cx(styles.cell, styles.mono, styles.optional)}>
            {entry.permissions ?? EMPTY}
          </span>
        )}
      </div>
    );
  };

  const renderContent = () => {
    if (isLoading) {
      return (
        <div className={styles.loading}>
          <Spinner size="sm" label={t('files.loading')} />
        </div>
      );
    }
    if (error) {
      return (
        <div role="alert">
          <EmptyState
            compact
            icon={LuCircleAlert}
            title={t('files.errorTitle')}
            description={<span className={styles.errorText}>{error}</span>}
            action={
              <Button size="sm" variant="secondary" icon={LuRefreshCw} onClick={onRefresh}>
                {refreshLabel}
              </Button>
            }
          />
        </div>
      );
    }
    if (entries.length === 0) {
      return <EmptyState compact icon={LuFolderOpen} title={emptyLabel} />;
    }
    return (
      <PaneRows
        entries={entries}
        renderRow={renderRow}
        className={styles.list}
        role="listbox"
        aria-label={title}
        aria-multiselectable="true"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('[data-pane-row]')) {
            setSelectedPaths(new Set());
          }
        }}
      />
    );
  };

  return (
    <section className={styles.pane} aria-label={title}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <Text size="sm" weight="semibold" truncate>
            {title}
          </Text>
          {selectedEntries.length > 0 && (
            <Text size="xs" tone="subtle" tabular truncate>
              {t('files.selected', { count: selectedEntries.length })}
            </Text>
          )}
          <Spacer />
          <div className={styles.tools}>
            <AnimatePresence initial={false}>
              {actions && selectedEntries.length > 0 && (
                <motion.div
                  key="actions"
                  className={styles.actions}
                  initial={{ opacity: 0, x: 6 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 6 }}
                  transition={tweenFast}
                >
                  {actions(selectedEntries)}
                </motion.div>
              )}
            </AnimatePresence>
            {toolbar}
            <IconButton
              icon={LuArrowUp}
              label={upLabel}
              size="sm"
              onClick={onUp}
              disabled={!parent}
            />
            <IconButton icon={LuRefreshCw} label={refreshLabel} size="sm" onClick={onRefresh} />
          </div>
        </div>
        <Input
          size="sm"
          mono
          value={pathDraft}
          onChange={(event) => setPathDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onPathSubmit(pathDraft.trim());
          }}
          placeholder={pathPlaceholder}
          aria-label={pathPlaceholder}
        />
      </header>

      <div
        className={styles.body}
        onDragOver={(event) => {
          if (!acceptMime || !event.dataTransfer.types.includes(acceptMime)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = 'copy';
          setDragOver(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragOver(false);
          }
        }}
        onDrop={(event) => {
          setDragOver(false);
          if (!acceptMime || !onDropEntries) return;
          const raw = event.dataTransfer.getData(acceptMime);
          if (!raw) return;
          event.preventDefault();
          try {
            const dropped = JSON.parse(raw) as PaneEntry[];
            if (Array.isArray(dropped)) onDropEntries(dropped);
          } catch {
            // Ignore malformed drag payloads from other applications.
          }
        }}
      >
        <div className={styles.scroll}>
          {sortProps && (
            <PaneSortHeader
              {...sortProps}
              permissionsLabel={showPermissions ? t('files.sort.permissions') : undefined}
            />
          )}
          {renderContent()}
        </div>
        <AnimatePresence>
          {dragOver && (
            <motion.div
              className={styles.dropZone}
              aria-hidden
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={tweenFast}
            />
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};

export default FilePane;
