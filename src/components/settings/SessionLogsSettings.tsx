import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ask } from '@tauri-apps/plugin-dialog';
import { LuFolderOpen, LuTrash2 } from 'react-icons/lu';
import type { SessionLogEntry } from '../../types/sessionLogs';
import { useTranslation } from '../../store/useLocaleStore';
import { formatFileSize } from '../../utils/formatFileSize';
import { Button } from '../../ui';
import { SettingsCard, SettingsNote } from './SettingsLayout';

export default function SessionLogsSettings() {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<SessionLogEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void invoke<SessionLogEntry[]>('session_logs_list')
      .then((entries) => setLogs(entries))
      .catch((loadError) => setError(String(loadError)))
      .finally(() => setIsLoading(false));
  }, []);

  const openFolder = async () => {
    try {
      await invoke('session_logs_open_folder');
      setError(null);
    } catch (openError) {
      setError(String(openError));
    }
  };

  const clear = async () => {
    const confirmed = await ask(t('ssh.sessionLogs.clearConfirm', { count: logs.length }), {
      title: t('ssh.sessionLogs.clearTitle'),
      kind: 'warning',
      okLabel: t('ssh.sessionLogs.clear'),
      cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;
    try {
      const removed = await invoke<number>('session_logs_clear');
      setLogs([]);
      setNotice(t('ssh.sessionLogs.cleared', { count: removed }));
      setError(null);
    } catch (clearError) {
      setError(String(clearError));
    }
  };

  const totalBytes = logs.reduce((total, entry) => total + entry.size, 0);

  return (
    <SettingsCard
      title={t('ssh.sessionLogs.heading')}
      description={t('ssh.sessionLogs.helper')}
      actions={
        <>
          <Button size="sm" variant="ghost" icon={LuFolderOpen} onClick={() => void openFolder()}>
            {t('ssh.sessionLogs.openFolder')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            icon={LuTrash2}
            disabled={logs.length === 0}
            onClick={() => void clear()}
          >
            {t('ssh.sessionLogs.clear')}
          </Button>
        </>
      }
    >
      {notice && (
        <SettingsNote tone="success" role="status">
          {notice}
        </SettingsNote>
      )}
      {error && (
        <SettingsNote tone="danger" role="alert">
          {t('ssh.sessionLogs.loadFailed')}: {error}
        </SettingsNote>
      )}
      <SettingsNote>
        {isLoading
          ? t('ssh.sessionLogs.loading')
          : logs.length === 0
            ? t('ssh.sessionLogs.empty')
            : t('ssh.sessionLogs.summary', {
                count: logs.length,
                size: formatFileSize(totalBytes),
              })}
      </SettingsNote>
    </SettingsCard>
  );
}
