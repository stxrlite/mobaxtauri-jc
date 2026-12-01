import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LuArrowUp,
  LuCode,
  LuCopy,
  LuDownload,
  LuExternalLink,
  LuFile,
  LuFileArchive,
  LuFileCode2,
  LuFileCog,
  LuFileImage,
  LuFileJson,
  LuFileKey,
  LuFileMusic,
  LuFilePlus,
  LuFileSpreadsheet,
  LuFileTerminal,
  LuFileText,
  LuFileVideo,
  LuFolder,
  LuFolderInput,
  LuFolderOpen,
  LuFolderPlus,
  LuInfo,
  LuLink,
  LuLink2,
  LuPencil,
  LuRefreshCw,
  LuSearch,
  LuTrash2,
  LuUnplug,
  LuUpload,
  LuX,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { ask } from '@tauri-apps/plugin-dialog';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { useSftpStore } from '../store/useSftpStore';
import { useSessionStore } from '../store/useSessionStore';
import { SSH_SESSION_STATE_EVENT, type SshSessionStateEvent } from '../types/ssh';
import type { SftpPathVariantsPayload } from '../types/sftp';
import { type SftpFile } from '../store/useSftpStore';
import { formatFileSize } from '../utils/formatFileSize';
import {
  ContextMenu,
  EmptyState,
  IconButton,
  Input,
  MenuItem,
  MenuSeparator,
  Spinner,
  Text,
  cx,
  toaster,
  tweenFast,
} from '../ui';
import SftpEditorModal from './SftpEditorModal';
import SftpConflictModal from './SftpConflictModal';
import SftpPropertiesModal from './SftpPropertiesModal';
import PromptModal from './PromptModal';
import TransferQueue from './TransferQueue';
import { useTranslation } from '../store/useLocaleStore';
import styles from './SftpSidebar.module.css';

const formatMtime = (secs: number | null): string => {
  if (!secs) return '';
  const d = new Date(secs * 1000);
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatMetaDetails = (file: SftpFile): string => {
  const parts: string[] = [];
  if (file.permissions) parts.push(file.permissions);
  if (file.uid !== null && file.uid !== undefined) {
    parts.push(
      file.gid !== null && file.gid !== undefined ? `${file.uid}:${file.gid}` : `${file.uid}`,
    );
  }
  if (file.modified) {
    parts.push(formatMtime(file.modified));
  }
  return parts.join('  ');
};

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
      'scala',
    ],
  },
  { icon: LuCode, extensions: ['html', 'htm', 'xml', 'vue', 'svelte'] },
  { icon: LuFileTerminal, extensions: ['sh', 'bash', 'zsh', 'fish', 'ps1'] },
  { icon: LuFileJson, extensions: ['json'] },
  { icon: LuFileCog, extensions: ['yaml', 'yml', 'toml', 'ini', 'conf', 'cfg', 'env'] },
  { icon: LuFileText, extensions: ['txt', 'md', 'rtf', 'log', 'properties'] },
  { icon: LuFileImage, extensions: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'ico', 'bmp'] },
  { icon: LuFileVideo, extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm'] },
  { icon: LuFileMusic, extensions: ['mp3', 'wav', 'flac', 'ogg', 'm4a'] },
  { icon: LuFileSpreadsheet, extensions: ['csv', 'xls', 'xlsx', 'ods', 'sql'] },
  { icon: LuFileArchive, extensions: ['zip', 'rar', 'tar', 'gz', 'bz2', 'xz', '7z', 'iso'] },
  { icon: LuFileKey, extensions: ['pem', 'key', 'crt', 'ppk', 'pub'] },
];

const getFileIcon = (file: SftpFile): IconType => {
  if (file.is_dir) return LuFolder;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return FILE_ICONS.find((entry) => entry.extensions.includes(ext))?.icon ?? LuFile;
};

/** Stands in for the refresh icon while a listing loads. */
const LoadingIcon: IconType = () => <Spinner size="sm" />;

const SftpSidebar: React.FC = () => {
  const { t } = useTranslation();
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const activeSession = useSessionStore((state) =>
    state.sessions.find((s) => s.id === activeSessionId),
  );
  const {
    currentPath,
    files,
    fetchDirectory,
    cd,
    isLoading,
    error,
    refresh,
    uploadFile,
    uploadFolder,
    uploadPaths,
    downloadFile,
    downloadSelected,
    copyFile,
    openFile,
    renameFile,
    deleteFile,
    deleteFiles,
    createDir,
    createFile,
    downloadFolder,
    reset,
    conflictPrompt,
    resolveConflict,
    dismissConflict,
  } = useSftpStore();

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    file: SftpFile | null;
  } | null>(null);
  const [renamingFile, setRenamingFile] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [editorFile, setEditorFile] = useState<{ path: string; name: string } | null>(null);
  const [propertiesFile, setPropertiesFile] = useState<SftpFile | null>(null);
  const [createPrompt, setCreatePrompt] = useState<'folder' | 'file' | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [selectedNames, setSelectedNames] = useState<Set<string>>(() => new Set());
  const [filterQuery, setFilterQuery] = useState('');
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pathRef = useRef<HTMLElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const lastSelectedIndexRef = useRef<number | null>(null);

  const selectedFiles = files.filter((file) => selectedNames.has(file.name));
  const normalizedFilter = filterQuery.trim().toLocaleLowerCase();
  const visibleFiles = normalizedFilter
    ? files.filter((file) => file.name.toLocaleLowerCase().includes(normalizedFilter))
    : files;

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const clearSelection = () => {
    setSelectedNames(new Set());
    lastSelectedIndexRef.current = null;
  };

  const handleSelect = (
    file: SftpFile,
    index: number,
    event: React.MouseEvent | React.KeyboardEvent,
  ) => {
    const additive = event.ctrlKey || event.metaKey;
    if (event.shiftKey && lastSelectedIndexRef.current !== null) {
      const start = Math.min(lastSelectedIndexRef.current, index);
      const end = Math.max(lastSelectedIndexRef.current, index);
      const range = files.slice(start, end + 1).map((entry) => entry.name);
      setSelectedNames((previous) => new Set(additive ? [...previous, ...range] : range));
    } else if (additive) {
      setSelectedNames((previous) => {
        const next = new Set(previous);
        if (next.has(file.name)) next.delete(file.name);
        else next.add(file.name);
        return next;
      });
    } else {
      setSelectedNames(new Set([file.name]));
    }
    lastSelectedIndexRef.current = index;
  };

  const handleCreatePromptConfirm = (values: Record<string, string>) => {
    const name = (values.name ?? '').trim();
    if (!name || !activeSessionId) return;
    if (createPrompt === 'file') {
      void createFile(activeSessionId, name);
    } else {
      void createDir(activeSessionId, name);
    }
  };

  const copyPathVariant = async (file: SftpFile, variant: 'full' | 'relative' | 'name') => {
    if (!activeSessionId) return;
    const path = currentPath.endsWith('/')
      ? `${currentPath}${file.name}`
      : `${currentPath}/${file.name}`;
    try {
      const variants = await invoke<SftpPathVariantsPayload>('sftp_path_variants', {
        sessionId: activeSessionId,
        remotePath: path,
      });
      const value =
        variant === 'full'
          ? variants.fullPath
          : variant === 'relative'
            ? variants.relativeToHome
            : variants.name;
      await writeText(value);
      toaster.create({ title: t('sftp.copied'), description: value, type: 'success' });
    } catch (err) {
      console.error('Failed to copy path', err);
      toaster.create({ title: t('sftp.copyFailed'), description: String(err), type: 'error' });
    }
  };

  const renderCopyPathItems = (file: SftpFile) => (
    <>
      <MenuItem
        icon={LuLink}
        label={t('sftp.menu.copyFullPath')}
        onSelect={() => {
          setContextMenu(null);
          void copyPathVariant(file, 'full');
        }}
      />
      <MenuItem
        icon={LuLink2}
        label={t('sftp.menu.copyRelativePath')}
        onSelect={() => {
          setContextMenu(null);
          void copyPathVariant(file, 'relative');
        }}
      />
      <MenuItem
        icon={LuFile}
        label={t('sftp.menu.copyName')}
        onSelect={() => {
          setContextMenu(null);
          void copyPathVariant(file, 'name');
        }}
      />
    </>
  );

  // Sync SFTP disconnect with SSH session disconnect
  useEffect(() => {
    if (!activeSessionId) return;

    let unlisten: UnlistenFn | null = null;

    const setupListener = async () => {
      unlisten = await listen<SshSessionStateEvent>(SSH_SESSION_STATE_EVENT, ({ payload }) => {
        if (payload.sessionId !== activeSessionId || payload.status !== 'disconnected') return;
        console.log('[SFTP] Disconnected event received - resetting store');
        reset();
      });
    };

    setupListener();
    return () => {
      if (unlisten) unlisten();
    };
  }, [activeSessionId, reset]);

  // OS-level drag & drop: route drops landing on this panel to uploads.
  // The Tauri drag event position is physical pixels, so it is converted
  // with the window scale factor before the bounding-rect hit test.
  useEffect(() => {
    if (!activeSessionId || activeSessionId === 'local') return;

    let disposed = false;
    let unlisten: UnlistenFn | null = null;

    const isOverPanel = async (position: { x: number; y: number }): Promise<boolean> => {
      const el = panelRef.current;
      if (!el) return false;
      const scaleFactor = await getCurrentWindow().scaleFactor();
      const rect = el.getBoundingClientRect();
      const x = position.x / scaleFactor;
      const y = position.y / scaleFactor;
      return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    };

    const startDropUpload = (paths: string[]) => {
      void uploadPaths(activeSessionId, paths);
    };

    const setupListener = async () => {
      try {
        const dispose = await getCurrentWebview().onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === 'leave') {
            setDragActive(false);
            return;
          }
          void (async () => {
            const inside = await isOverPanel(payload.position);
            if (payload.type === 'drop') {
              setDragActive(false);
              if (inside && payload.paths.length) startDropUpload(payload.paths);
            } else {
              setDragActive(inside);
            }
          })();
        });
        if (disposed) dispose();
        else unlisten = dispose;
      } catch (error) {
        // Outside a Tauri webview (tests, plain browser preview) the
        // drag-drop API is unavailable; uploads still work from the menu.
        console.error('Failed to set up SFTP drag & drop listener', error);
      }
    };

    setupListener();
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [activeSessionId, uploadPaths]);

  useEffect(() => {
    if (activeSessionId && activeSessionId !== 'local' && activeSession?.status === 'connected') {
      fetchDirectory(activeSessionId, '/');
    }
  }, [activeSessionId, activeSession?.status, fetchDirectory]);

  // Keep the deepest folder of a long path in view.
  useEffect(() => {
    const path = pathRef.current;
    if (path) path.scrollLeft = path.scrollWidth;
  }, [currentPath]);

  // Focus the inline rename field a frame after it mounts, once the context
  // menu that started the rename has closed and handed focus back.
  useEffect(() => {
    if (!renamingFile) return;
    const frame = requestAnimationFrame(() => renameInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [renamingFile]);

  if (!activeSessionId || activeSessionId === 'local') {
    return (
      <div className={styles.panel}>
        <EmptyState
          compact
          icon={LuFolder}
          title={t('sidebar.noSshSession')}
          description={t('sftp.terminalOnly')}
        />
      </div>
    );
  }

  if (activeSession?.status === 'disconnected' || activeSession?.status === 'error') {
    return (
      <div className={styles.panel}>
        <EmptyState
          compact
          icon={LuUnplug}
          title={t('sftp.disconnected')}
          description={t('sftp.disconnectedHint')}
        />
      </div>
    );
  }

  const handleFileClick = (file: SftpFile) => {
    if (file.is_dir) {
      clearSelection();
      cd(activeSessionId, file.name);
    }
  };

  const handleRename = async () => {
    if (renamingFile && renameValue && renameValue !== renamingFile) {
      await renameFile(activeSessionId, renamingFile, renameValue);
    }
    setRenamingFile(null);
  };

  const startRename = (file: SftpFile) => {
    setRenamingFile(file.name);
    setRenameValue(file.name);
    setContextMenu(null);
  };

  const handleDelete = async (file: SftpFile) => {
    try {
      const confirmed = await ask(t('sftp.deleteConfirm', { name: file.name }), {
        title: t('sftp.deleteTitle'),
        kind: 'warning',
        okLabel: t('sftp.delete'),
        cancelLabel: t('common.cancel'),
      });

      if (confirmed) {
        await deleteFile(activeSessionId, file.name, file.is_dir);
      }
    } catch (err) {
      console.error('Delete dialog error:', err);
    }
    setContextMenu(null);
  };

  const handleDeleteSelected = async () => {
    if (!activeSessionId || selectedFiles.length === 0) return;
    setContextMenu(null);

    try {
      const confirmed = await ask(t('sftp.deleteManyConfirm', { count: selectedFiles.length }), {
        title: t('sftp.deleteManyTitle'),
        kind: 'warning',
        okLabel: t('sftp.delete'),
        cancelLabel: t('common.cancel'),
      });
      if (!confirmed) return;

      const result = await deleteFiles(
        activeSessionId,
        selectedFiles.map((file) => file.name),
      );
      clearSelection();

      if (result.failures.length === 0) {
        toaster.create({
          title: t('sftp.deleteManyResult', { removed: result.removed.length }),
          type: 'success',
        });
      } else {
        toaster.create({
          title: t('sftp.deleteManyFailed'),
          description: result.failures
            .slice(0, 3)
            .map((failure) => `${failure.path}: ${failure.message}`)
            .join('\n'),
          type: 'error',
        });
      }
    } catch (err) {
      toaster.create({
        title: t('sftp.deleteManyFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const handleDownloadSelected = async () => {
    if (!activeSessionId || selectedFiles.length === 0) return;
    setContextMenu(null);

    try {
      const result = await downloadSelected(activeSessionId, selectedFiles);
      if (!result) return;
      clearSelection();

      if (result.failures.length === 0) {
        toaster.create({
          title: t('sftp.downloadManyResult', { downloaded: result.downloaded }),
          type: 'success',
        });
      } else {
        toaster.create({
          title: t('sftp.downloadManyFailed'),
          description: result.failures
            .slice(0, 3)
            .map((failure) => `${failure.name}: ${failure.message}`)
            .join('\n'),
          type: 'error',
        });
      }
    } catch (err) {
      toaster.create({
        title: t('sftp.downloadManyFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const isBatchSelection = (file: SftpFile) =>
    selectedFiles.length > 1 && selectedNames.has(file.name);

  const renderBreadcrumbs = () => {
    const parts = currentPath.split('/').filter((p) => p !== '');
    const breadcrumbs = [{ name: t('sftp.breadcrumb.root'), path: '/' }];

    let current = '';
    parts.forEach((p) => {
      current += '/' + p;
      breadcrumbs.push({ name: p, path: current });
    });

    return (
      <nav ref={pathRef} className={styles.path} aria-label={t('sftp.path')}>
        {breadcrumbs.map((crumb, idx) => {
          const isCurrent = idx === breadcrumbs.length - 1;
          return (
            <React.Fragment key={crumb.path}>
              {idx > 0 && (
                <span className={styles.separator} aria-hidden>
                  /
                </span>
              )}
              <button
                type="button"
                className={cx(styles.crumb, isCurrent && styles.currentCrumb)}
                aria-current={isCurrent ? 'location' : undefined}
                onClick={() => cd(activeSessionId, crumb.path)}
              >
                {crumb.name}
              </button>
            </React.Fragment>
          );
        })}
      </nav>
    );
  };

  const renderDeleteItem = (file: SftpFile) => (
    <MenuItem
      icon={LuTrash2}
      tone="danger"
      label={
        isBatchSelection(file)
          ? t('sftp.deleteSelected', { count: selectedFiles.length })
          : t('sftp.delete')
      }
      onSelect={() => {
        if (isBatchSelection(file)) {
          void handleDeleteSelected();
        } else {
          setContextMenu(null);
          handleDelete(file);
        }
      }}
    />
  );

  const renderDownloadSelectedItem = (file: SftpFile) =>
    isBatchSelection(file) && (
      <MenuItem
        icon={LuDownload}
        label={t('sftp.downloadSelected', { count: selectedFiles.length })}
        onSelect={() => void handleDownloadSelected()}
      />
    );

  const renderBlankMenuItems = () => (
    <>
      <MenuItem
        icon={LuFolderPlus}
        label={t('sftp.menu.newFolder')}
        onSelect={() => {
          setContextMenu(null);
          setCreatePrompt('folder');
        }}
      />
      <MenuItem
        icon={LuFilePlus}
        label={t('sftp.menu.newFile')}
        onSelect={() => {
          setContextMenu(null);
          setCreatePrompt('file');
        }}
      />
      <MenuItem
        icon={LuUpload}
        label={t('sftp.menu.uploadFile')}
        onSelect={() => {
          setContextMenu(null);
          uploadFile(activeSessionId);
        }}
      />
      <MenuItem
        icon={LuFolderInput}
        label={t('sftp.menu.uploadFolder')}
        onSelect={() => {
          setContextMenu(null);
          void uploadFolder(activeSessionId);
        }}
      />
      <MenuItem
        icon={LuRefreshCw}
        label={t('sftp.menu.refresh')}
        onSelect={() => {
          setContextMenu(null);
          refresh(activeSessionId);
        }}
      />
    </>
  );

  const renderFolderMenuItems = (file: SftpFile) => (
    <>
      {renderDownloadSelectedItem(file)}
      <MenuItem
        icon={LuFolderOpen}
        label={t('sftp.menu.openFolder')}
        onSelect={() => {
          setContextMenu(null);
          cd(activeSessionId, file.name);
        }}
      />
      <MenuItem
        icon={LuDownload}
        label={t('sftp.menu.downloadFolder')}
        onSelect={() => {
          setContextMenu(null);
          void downloadFolder(activeSessionId, file.name);
        }}
      />
      <MenuSeparator />
      {renderCopyPathItems(file)}
      <MenuSeparator />
      <MenuItem
        icon={LuInfo}
        label={t('sftp.menu.properties')}
        onSelect={() => {
          setContextMenu(null);
          setPropertiesFile(file);
        }}
      />
      <MenuItem icon={LuPencil} label={t('sftp.menu.rename')} onSelect={() => startRename(file)} />
      {renderDeleteItem(file)}
    </>
  );

  const renderFileMenuItems = (file: SftpFile) => (
    <>
      {renderDownloadSelectedItem(file)}
      <MenuItem
        icon={LuExternalLink}
        label={t('sftp.menu.openFile')}
        onSelect={() => {
          setContextMenu(null);
          openFile(activeSessionId, file.name);
        }}
      />
      <MenuItem
        icon={LuCode}
        label={t('sftp.menu.editFile')}
        onSelect={() => {
          const path = currentPath.endsWith('/')
            ? `${currentPath}${file.name}`
            : `${currentPath}/${file.name}`;
          setEditorFile({ path, name: file.name });
          setContextMenu(null);
        }}
      />
      <MenuItem
        icon={LuDownload}
        label={t('sftp.menu.download')}
        onSelect={() => {
          setContextMenu(null);
          downloadFile(activeSessionId, file.name);
        }}
      />
      <MenuItem
        icon={LuCopy}
        label={t('sftp.menu.duplicate')}
        onSelect={() => {
          setContextMenu(null);
          copyFile(activeSessionId, file.name, `copy_${file.name}`);
        }}
      />
      <MenuSeparator />
      {renderCopyPathItems(file)}
      <MenuSeparator />
      <MenuItem
        icon={LuInfo}
        label={t('sftp.menu.properties')}
        onSelect={() => {
          setContextMenu(null);
          setPropertiesFile(file);
        }}
      />
      <MenuItem icon={LuPencil} label={t('sftp.menu.rename')} onSelect={() => startRename(file)} />
      {renderDeleteItem(file)}
    </>
  );

  const renderFileList = () => {
    if (isLoading && files.length === 0) {
      return (
        <div className={styles.loading}>
          <Spinner size="sm" />
        </div>
      );
    }
    if (error) {
      return (
        <Text as="p" size="xs" tone="danger" className={styles.error}>
          {t('sftp.errorPrefix', { message: error })}
        </Text>
      );
    }
    if (visibleFiles.length === 0) {
      return files.length > 0 ? (
        <EmptyState
          compact
          icon={LuSearch}
          title={t('sftp.noMatches', { query: filterQuery.trim() })}
        />
      ) : (
        <EmptyState compact icon={LuFolderOpen} title={t('files.empty')} />
      );
    }
    return visibleFiles.map((file, index) => {
      const isSelected = selectedNames.has(file.name);
      const FileIcon = getFileIcon(file);
      return (
        <div
          key={`${file.name}-${file.is_dir}`}
          data-sftp-row
          role="option"
          aria-label={file.name}
          aria-selected={isSelected}
          tabIndex={0}
          className={cx(styles.row, isSelected && styles.selected)}
          onClick={(event) => handleSelect(file, index, event)}
          onDoubleClick={() => handleFileClick(file)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              handleFileClick(file);
            } else if (event.key === ' ') {
              event.preventDefault();
              handleSelect(file, index, event);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!selectedNames.has(file.name)) {
              setSelectedNames(new Set([file.name]));
              lastSelectedIndexRef.current = index;
            }
            setContextMenu({ x: e.clientX, y: e.clientY, file });
          }}
        >
          <FileIcon className={cx(styles.fileIcon, file.is_dir && styles.folderIcon)} aria-hidden />
          <div className={styles.fileText}>
            {renamingFile === file.name ? (
              <Input
                ref={renameInputRef}
                size="sm"
                aria-label={t('sftp.menu.rename')}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={handleRename}
                onKeyDown={(e) => {
                  // Keep typing keys (Space, Home, End, Enter) away from the
                  // row and list keyboard handlers.
                  e.stopPropagation();
                  if (e.key === 'Enter') handleRename();
                  if (e.key === 'Escape') setRenamingFile(null);
                }}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
              />
            ) : (
              <>
                <span className={cx(styles.fileName, file.is_dir && styles.folderName)}>
                  {file.name}
                </span>
                <span className={styles.fileMeta}>
                  {!file.is_dir ? `${formatFileSize(file.size)}  ` : ''}
                  {formatMetaDetails(file)}
                </span>
              </>
            )}
          </div>
        </div>
      );
    });
  };

  return (
    <div className={styles.panel} ref={panelRef}>
      <AnimatePresence>
        {dragActive && (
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

      <div className={styles.toolbar}>
        <div className={styles.tools}>
          <IconButton
            icon={LuUpload}
            label={t('sftp.toolbar.upload')}
            tooltipContent={t('sftp.toolbar.uploadFile')}
            size="sm"
            onClick={() => uploadFile(activeSessionId)}
          />
          <IconButton
            icon={LuFolderPlus}
            label={t('sftp.toolbar.newFolder')}
            size="sm"
            onClick={() => setCreatePrompt('folder')}
          />
          <IconButton
            icon={LuFilePlus}
            label={t('sftp.toolbar.newFile')}
            size="sm"
            onClick={() => setCreatePrompt('file')}
          />
          <IconButton
            icon={LuArrowUp}
            label={t('sftp.toolbar.up')}
            size="sm"
            onClick={() => cd(activeSessionId, '..')}
          />
          <IconButton
            icon={isLoading ? LoadingIcon : LuRefreshCw}
            label={t('sftp.toolbar.refresh')}
            size="sm"
            disabled={isLoading}
            aria-busy={isLoading || undefined}
            onClick={() => refresh(activeSessionId)}
          />
        </div>
        <Text size="sm" tone="muted" weight="medium" truncate>
          {t('sftp.title')}
        </Text>
      </div>

      {renderBreadcrumbs()}

      <div className={styles.filter}>
        <Input
          size="sm"
          icon={LuSearch}
          value={filterQuery}
          placeholder={t('sftp.filterPlaceholder')}
          aria-label={t('sftp.filter')}
          onChange={(event) => {
            setFilterQuery(event.target.value);
            clearSelection();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setFilterQuery('');
          }}
          trailing={
            filterQuery ? (
              <IconButton
                icon={LuX}
                label={t('sftp.clearFilter')}
                size="xs"
                tooltip={false}
                onClick={() => {
                  setFilterQuery('');
                  clearSelection();
                }}
              />
            ) : undefined
          }
        />
      </div>

      <TransferQueue />

      <div
        className={styles.list}
        role="listbox"
        aria-multiselectable="true"
        aria-label={t('sftp.files')}
        tabIndex={0}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest('[data-sftp-row]')) clearSelection();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            clearSelection();
            return;
          }
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          const rows = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>('[data-sftp-row]'),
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
        onContextMenu={(e) => {
          e.preventDefault();
          setContextMenu({ x: e.clientX, y: e.clientY, file: null });
        }}
      >
        {renderFileList()}
      </div>

      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} onClose={closeContextMenu}>
          {contextMenu.file === null
            ? renderBlankMenuItems()
            : contextMenu.file.is_dir
              ? renderFolderMenuItems(contextMenu.file)
              : renderFileMenuItems(contextMenu.file)}
        </ContextMenu>
      )}

      <SftpEditorModal
        isOpen={!!editorFile}
        onClose={() => setEditorFile(null)}
        sessionId={activeSessionId}
        filePath={editorFile?.path || ''}
        fileName={editorFile?.name || ''}
      />

      {propertiesFile && (
        <SftpPropertiesModal
          isOpen
          onClose={() => setPropertiesFile(null)}
          sessionId={activeSessionId}
          filePath={
            currentPath.endsWith('/')
              ? `${currentPath}${propertiesFile.name}`
              : `${currentPath}/${propertiesFile.name}`
          }
          file={propertiesFile}
          onSaved={() => {
            void refresh(activeSessionId);
          }}
        />
      )}

      <SftpConflictModal
        isOpen={!!conflictPrompt}
        destName={conflictPrompt?.destName ?? ''}
        onResolve={resolveConflict}
        onClose={dismissConflict}
      />

      <PromptModal
        isOpen={!!createPrompt}
        title={createPrompt === 'file' ? t('sftp.newFile') : t('sftp.newFolder')}
        fields={[
          {
            key: 'name',
            label: createPrompt === 'file' ? t('sftp.fileName') : t('sftp.folderName'),
            placeholder:
              createPrompt === 'file'
                ? t('sftp.fileNamePlaceholder')
                : t('sftp.folderNamePlaceholder'),
          },
        ]}
        onConfirm={handleCreatePromptConfirm}
        onClose={() => setCreatePrompt(null)}
      />
    </div>
  );
};

export default SftpSidebar;
