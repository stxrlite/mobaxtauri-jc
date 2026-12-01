import type { Session } from '../store/useSessionStore';

/**
 * Moves a saved session into `folderId` (null for no folder) and places it
 * before `beforeId`, or at the end of that folder's sessions when
 * `beforeId` is null or not in the folder. The array order is the order
 * the sidebar shows within each folder. Returns the same array when the
 * session is unknown or would not move.
 */
export const placeSession = (
  sessions: Session[],
  sessionId: string,
  folderId: string | null,
  beforeId: string | null,
): Session[] => {
  const index = sessions.findIndex((session) => session.id === sessionId);
  if (index < 0 || sessionId === beforeId) return sessions;
  const moved = { ...sessions[index], folderId };
  const rest = sessions.filter((session) => session.id !== sessionId);
  const inFolder = (session: Session) => (session.folderId ?? null) === folderId;

  let insertAt = beforeId
    ? rest.findIndex((session) => session.id === beforeId && inFolder(session))
    : -1;
  if (insertAt < 0) {
    const lastInFolder = rest.reduce(
      (last, session, position) => (inFolder(session) && session.id !== 'local' ? position : last),
      -1,
    );
    insertAt = lastInFolder >= 0 ? lastInFolder + 1 : rest.length;
  }

  const next = [...rest.slice(0, insertAt), moved, ...rest.slice(insertAt)];
  const unchanged =
    next.every((session, position) => session.id === sessions[position].id) &&
    (sessions[index].folderId ?? null) === folderId;
  return unchanged ? sessions : next;
};
