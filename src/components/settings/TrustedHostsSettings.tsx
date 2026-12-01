import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { LuImport, LuShare, LuShieldCheck, LuTrash2 } from 'react-icons/lu';
import type { KnownHost } from '../../types/ssh';
import { useTranslation } from '../../store/useLocaleStore';
import { Button, EmptyState, IconButton, Text } from '../../ui';
import { SettingsCard, SettingsNote } from './SettingsLayout';
import styles from './settings.module.css';

const formatFirstSeen = (seconds: number): string => {
  if (!seconds) return '-';
  return new Date(seconds * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

export default function TrustedHostsSettings() {
  const { t } = useTranslation();
  const [hosts, setHosts] = useState<KnownHost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let disposed = false;
    void invoke<KnownHost[]>('known_hosts_list')
      .then((entries) => {
        if (!disposed) setHosts(entries);
      })
      .catch((loadError) => {
        if (!disposed) setError(String(loadError));
      })
      .finally(() => {
        if (!disposed) setIsLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);

  const exportHosts = async () => {
    const path = await save({
      defaultPath: 'mobaxtauri-known-hosts.json',
      filters: [{ name: t('ssh.trustedHosts.importFilter'), extensions: ['json'] }],
    });
    if (!path) return;
    try {
      const count = await invoke<number>('known_hosts_export', { path });
      setNotice(t('ssh.trustedHosts.exported', { count }));
      setError(null);
    } catch (exportError) {
      setError(String(exportError));
    }
  };

  const importHosts = async () => {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: t('ssh.trustedHosts.importFilter'), extensions: ['json'] }],
    });
    if (!path || Array.isArray(path)) return;
    const confirmed = await ask(t('ssh.trustedHosts.importConfirm'), {
      title: t('ssh.trustedHosts.importTitle'),
      kind: 'warning',
      okLabel: t('ssh.trustedHosts.import'),
      cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;
    try {
      const count = await invoke<number>('known_hosts_import', { path });
      const entries = await invoke<KnownHost[]>('known_hosts_list');
      setHosts(entries);
      setNotice(t('ssh.trustedHosts.imported', { count }));
      setError(null);
    } catch (importError) {
      setError(String(importError));
    }
  };

  const remove = async (host: KnownHost) => {
    const confirmed = await ask(
      t('ssh.trustedHosts.removeConfirm', { host: host.host, port: host.port }),
      {
        title: t('ssh.trustedHosts.removeTitle'),
        kind: 'warning',
        okLabel: t('ssh.trustedHosts.remove'),
        cancelLabel: t('common.cancel'),
      },
    );
    if (!confirmed) return;
    try {
      await invoke('known_hosts_remove', { host: host.host, port: host.port });
      setHosts((entries) =>
        entries.filter((entry) => !(entry.host === host.host && entry.port === host.port)),
      );
    } catch (removeError) {
      setError(String(removeError));
    }
  };

  return (
    <SettingsCard
      title={t('ssh.trustedHosts.heading')}
      description={t('ssh.trustedHosts.helper')}
      actions={
        <>
          <Button size="sm" variant="ghost" icon={LuShare} onClick={() => void exportHosts()}>
            {t('ssh.trustedHosts.export')}
          </Button>
          <Button size="sm" variant="ghost" icon={LuImport} onClick={() => void importHosts()}>
            {t('ssh.trustedHosts.import')}
          </Button>
        </>
      }
    >
      {notice && (
        <SettingsNote tone="success" role="status">
          {notice}
        </SettingsNote>
      )}
      {isLoading ? (
        <SettingsNote>{t('ssh.trustedHosts.loading')}</SettingsNote>
      ) : error ? (
        <SettingsNote tone="danger" role="alert">
          {t('ssh.trustedHosts.loadFailed')}: {error}
        </SettingsNote>
      ) : hosts.length === 0 ? (
        <EmptyState compact icon={LuShieldCheck} title={t('ssh.trustedHosts.empty')} />
      ) : (
        <ul className={styles.list}>
          {hosts.map((host) => (
            <li key={`${host.host}-${host.port}-${host.keyType}`} className={styles.listItem}>
              <div className={styles.listText}>
                <Text weight="medium" truncate>
                  {host.host}:{host.port}
                </Text>
                <Text size="xs" tone="muted" mono className={styles.breakAll}>
                  {host.keyType} · {host.fingerprint}
                </Text>
                <Text size="xs" tone="subtle">
                  {t('ssh.trustedHosts.firstSeen')}: {formatFirstSeen(host.firstSeen)}
                </Text>
              </div>
              <IconButton
                icon={LuTrash2}
                size="sm"
                variant="danger"
                label={t('ssh.trustedHosts.removeHost', { host: host.host })}
                onClick={() => void remove(host)}
              />
            </li>
          ))}
        </ul>
      )}
    </SettingsCard>
  );
}
