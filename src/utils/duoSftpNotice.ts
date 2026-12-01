import { translate } from '../i18n';
import type { TranslationKey } from '../i18n/en';
import { useLocaleStore } from '../store/useLocaleStore';
import { useSessionStore } from '../store/useSessionStore';
import { toaster } from '../ui';

/** Sessions whose SFTP channel was already approved on this connection. */
const approved = new Set<string>();

const t = (key: TranslationKey) => translate(useLocaleStore.getState().locale, key);

/** Forget an approval when the session connects again. */
export const resetDuoSftpNotice = (sessionId: string): void => {
  approved.delete(sessionId);
};

/**
 * Runs a session's first SFTP request with a toast asking for the Duo
 * approval its new SFTP channel needs. Only sessions on servers that run
 * Duo inside every session (see the backend side-channel policy) get it.
 */
export const withDuoSftpNotice = async <T>(
  sessionId: string,
  request: () => Promise<T>,
): Promise<T> => {
  const session = useSessionStore.getState().sessions.find((entry) => entry.id === sessionId);
  if (!session?.singleChannel || approved.has(sessionId)) return request();
  const toastId = toaster.create({
    type: 'loading',
    title: t('sftp.duo.waiting'),
    description: t('sftp.duo.waitingDetail'),
  });
  try {
    const result = await request();
    approved.add(sessionId);
    toaster.update(toastId, { type: 'success', title: t('sftp.duo.ready'), description: '' });
    return result;
  } catch (error) {
    toaster.dismiss(toastId);
    throw error;
  }
};
