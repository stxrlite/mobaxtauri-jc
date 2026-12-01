import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

/**
 * Pointer-driven drag and drop for saved sessions in the sidebar. HTML5
 * drag events are unreliable inside Tauri webviews (the native file-drop
 * handler intercepts them, always on Windows), so this tracks the pointer
 * itself and reads drop targets from data attributes:
 *
 * - `data-session-id` and `data-session-folder` on each session row,
 * - `data-drop-folder` on a folder (header and body),
 * - anything else inside the container drops into no folder.
 */

export type SessionDropTarget =
  | { kind: 'folder'; folderId: string }
  | { kind: 'row'; sessionId: string; edge: 'before' | 'after'; folderId: string | null }
  | { kind: 'root' };

export interface SessionDrag {
  sessionId: string;
  label: string;
  x: number;
  y: number;
  target: SessionDropTarget | null;
}

interface Options {
  containerRef: RefObject<HTMLElement | null>;
  /** Commit a drop: folder for the session and the session to place it before. */
  onDrop: (sessionId: string, folderId: string | null, beforeId: string | null) => void;
  /** A collapsed folder hovered for a moment springs open. */
  onOpenFolder: (folderId: string) => void;
}

const DRAG_THRESHOLD = 5;
const EDGE_ZONE = 40;
const MAX_SCROLL_STEP = 14;
const FOLDER_OPEN_DELAY = 550;

/** The row that should follow the dropped session, or null for the end. */
const beforeIdFor = (container: HTMLElement, target: SessionDropTarget): string | null => {
  if (target.kind !== 'row') return null;
  if (target.edge === 'before') return target.sessionId;
  const rows = Array.from(container.querySelectorAll<HTMLElement>('[data-session-id]')).filter(
    (row) =>
      (row.dataset.sessionFolder || null) === target.folderId && row.dataset.sessionId !== 'local',
  );
  const index = rows.findIndex((row) => row.dataset.sessionId === target.sessionId);
  return rows[index + 1]?.dataset.sessionId ?? null;
};

export function useSessionDrag({ containerRef, onDrop, onOpenFolder }: Options) {
  const [drag, setDrag] = useState<SessionDrag | null>(null);
  const dragRef = useRef<SessionDrag | null>(null);
  const callbacks = useRef({ onDrop, onOpenFolder });
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    callbacks.current = { onDrop, onOpenFolder };
  });

  useEffect(() => () => cleanupRef.current?.(), []);

  const resolveTarget = useCallback(
    (x: number, y: number, sessionId: string): SessionDropTarget | null => {
      const container = containerRef.current;
      const element = document.elementFromPoint(x, y);
      if (!container || !(element instanceof HTMLElement) || !container.contains(element)) {
        return null;
      }
      const row = element.closest<HTMLElement>('[data-session-id]');
      if (row?.dataset.sessionId) {
        if (row.dataset.sessionId === sessionId) return null;
        const rect = row.getBoundingClientRect();
        if (row.dataset.sessionId === 'local') return { kind: 'root' };
        return {
          kind: 'row',
          sessionId: row.dataset.sessionId,
          edge: y < rect.top + rect.height / 2 ? 'before' : 'after',
          folderId: row.dataset.sessionFolder || null,
        };
      }
      const folder = element.closest<HTMLElement>('[data-drop-folder]');
      if (folder?.dataset.dropFolder)
        return { kind: 'folder', folderId: folder.dataset.dropFolder };
      return { kind: 'root' };
    },
    [containerRef],
  );

  const startDrag = useCallback(
    (event: PointerEvent<HTMLElement>, sessionId: string, label: string) => {
      if (event.button !== 0 || sessionId === 'local') return;
      cleanupRef.current?.();
      const origin = { x: event.clientX, y: event.clientY };
      let pointer = origin;
      let started = false;
      let frame: number | null = null;
      let folderTimer: ReturnType<typeof setTimeout> | undefined;
      let hoveredFolder: string | null = null;

      const update = (next: SessionDrag | null) => {
        dragRef.current = next;
        setDrag(next);
      };

      const hoverFolder = (target: SessionDropTarget | null) => {
        const folderId = target?.kind === 'folder' ? target.folderId : null;
        if (folderId === hoveredFolder) return;
        hoveredFolder = folderId;
        clearTimeout(folderTimer);
        if (folderId) {
          folderTimer = setTimeout(
            () => callbacks.current.onOpenFolder(folderId),
            FOLDER_OPEN_DELAY,
          );
        }
      };

      // Scroll while the pointer rests near the top or bottom edge.
      const autoScroll = () => {
        frame = requestAnimationFrame(autoScroll);
        const container = containerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const fromTop = pointer.y - rect.top;
        const fromBottom = rect.bottom - pointer.y;
        if (fromTop < EDGE_ZONE) {
          container.scrollTop -= Math.ceil(((EDGE_ZONE - fromTop) / EDGE_ZONE) * MAX_SCROLL_STEP);
        } else if (fromBottom < EDGE_ZONE) {
          container.scrollTop += Math.ceil(
            ((EDGE_ZONE - fromBottom) / EDGE_ZONE) * MAX_SCROLL_STEP,
          );
        }
      };

      const onMove = (move: globalThis.PointerEvent) => {
        pointer = { x: move.clientX, y: move.clientY };
        if (!started) {
          if (Math.hypot(pointer.x - origin.x, pointer.y - origin.y) < DRAG_THRESHOLD) return;
          started = true;
          document.body.dataset.sessionDragging = '';
          frame = requestAnimationFrame(autoScroll);
        }
        const target = resolveTarget(pointer.x, pointer.y, sessionId);
        hoverFolder(target);
        update({ sessionId, label, x: pointer.x, y: pointer.y, target });
      };

      const finish = (commit: boolean) => {
        const current = dragRef.current;
        const container = containerRef.current;
        cleanup();
        if (!commit || !current?.target || !container) return;
        const { target } = current;
        const folderId =
          target.kind === 'folder'
            ? target.folderId
            : target.kind === 'row'
              ? target.folderId
              : null;
        callbacks.current.onDrop(sessionId, folderId, beforeIdFor(container, target));
      };

      const onUp = () => {
        if (started) {
          // The release would also click the row under the pointer.
          window.addEventListener('click', swallowClick, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', swallowClick, true), 0);
        }
        finish(started);
      };
      const onKeyDown = (key: KeyboardEvent) => {
        if (key.key === 'Escape') {
          key.preventDefault();
          finish(false);
        }
      };
      const onCancel = () => finish(false);
      const swallowClick = (click: MouseEvent) => {
        click.stopPropagation();
        click.preventDefault();
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('blur', onCancel);
        if (frame !== null) cancelAnimationFrame(frame);
        clearTimeout(folderTimer);
        delete document.body.dataset.sessionDragging;
        cleanupRef.current = null;
        update(null);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('blur', onCancel);
      cleanupRef.current = cleanup;
    },
    [containerRef, resolveTarget],
  );

  return { drag, startDrag };
}
