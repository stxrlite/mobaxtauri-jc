/**
 * Per-window bookkeeping for sessions whose terminal lives in a detached
 * window. Everything here is intentionally module-local: each WebView has
 * its own copy, so the main window and a detached window never share state.
 */

const detachedSessions = new Set<string>();
const pendingAttach = new Set<string>();

/** Mark a session as living in a detached window so unmounting its tab in
 * the main window skips the disconnect. */
export const markDetached = (sessionId: string): void => {
  detachedSessions.add(sessionId);
};

/** True when the session was detached; consumes the mark so a later tab
 * open/close cycle disconnects normally again. */
export const consumeDetached = (sessionId: string): boolean => detachedSessions.delete(sessionId);

/** Flag the next mount of `sessionId` to attach instead of connecting. */
export const markPendingAttach = (sessionId: string): void => {
  pendingAttach.add(sessionId);
};

/** True once per pending attach; consumes the flag. */
export const consumePendingAttach = (sessionId: string): boolean => pendingAttach.delete(sessionId);

const scheduledDisconnects = new Map<string, ReturnType<typeof setTimeout>>();

/** Run `disconnect` once the current task ends, unless the same session
 * mounts again first. React remounts every effect once in development, and
 * that remount must keep the live session instead of dropping it. */
export const scheduleDisconnect = (sessionId: string, disconnect: () => void): void => {
  cancelScheduledDisconnect(sessionId);
  scheduledDisconnects.set(
    sessionId,
    setTimeout(() => {
      scheduledDisconnects.delete(sessionId);
      disconnect();
    }, 0),
  );
};

/** True when a disconnect was pending and is now cancelled: the session
 * just unmounted in this window and is still live. */
export const cancelScheduledDisconnect = (sessionId: string): boolean => {
  const timer = scheduledDisconnects.get(sessionId);
  if (timer === undefined) return false;
  clearTimeout(timer);
  scheduledDisconnects.delete(sessionId);
  return true;
};
