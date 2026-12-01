import React, { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  LuCopy,
  LuDownload,
  LuFolderInput,
  LuKeyRound,
  LuLock,
  LuPlus,
  LuTrash2,
  LuUpload,
} from 'react-icons/lu';
import { invoke } from '@tauri-apps/api/core';
import { ask, open, save } from '@tauri-apps/plugin-dialog';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { useSessionStore } from '../store/useSessionStore';
import { useTranslation } from '../store/useLocaleStore';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  Row,
  Spinner,
  Text,
  toaster,
  tweenFast,
} from '../ui';
import SshKeyGenerateModal from './SshKeyGenerateModal';
import { SettingsNote, SettingsSection } from './settings/SettingsLayout';
import type { SshKeyMetadata } from '../types/sshKeys';
import styles from './SshKeyManager.module.css';

const formatDate = (seconds: number): string => {
  if (!seconds) return '-';
  return new Date(seconds * 1000).toLocaleDateString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
};

const SshKeyManager: React.FC = () => {
  const { t } = useTranslation();
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const activeSession = useSessionStore((state) =>
    state.sessions.find((session) => session.id === state.activeSessionId),
  );
  const [keys, setKeys] = useState<SshKeyMetadata[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);

  useEffect(() => {
    let disposed = false;
    void invoke<SshKeyMetadata[]>('ssh_key_list')
      .then((entries) => {
        if (!disposed) setKeys(entries);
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

  const canDeploy =
    Boolean(activeSessionId) &&
    activeSession?.type === 'ssh' &&
    activeSession.status === 'connected';

  const copyPublicKey = async (key: SshKeyMetadata) => {
    try {
      await writeText(key.publicKey);
      toaster.create({ title: t('sshKeys.copied'), type: 'success' });
    } catch (err) {
      toaster.create({
        title: t('sshKeys.copyFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const registerExisting = async () => {
    const picked = await open({ multiple: false, directory: false });
    if (!picked || Array.isArray(picked)) return;
    const name =
      picked
        .replace(/[\\/]+$/, '')
        .split(/[\\/]/)
        .pop() ?? 'SSH Key';
    try {
      const key = await invoke<SshKeyMetadata>('ssh_key_register', { name, path: picked });
      setKeys((entries) => [...entries, key]);
      toaster.create({
        title: t('sshKeys.registered'),
        description: key.fingerprint,
        type: 'success',
      });
    } catch (err) {
      toaster.create({
        title: t('sshKeys.registerFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const exportKey = async (key: SshKeyMetadata) => {
    const destination = await save({ defaultPath: key.name });
    if (!destination) return;
    try {
      await invoke('ssh_key_export', { id: key.id, destination });
      toaster.create({ title: t('sshKeys.exported'), type: 'success' });
    } catch (err) {
      toaster.create({
        title: t('sshKeys.exportFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const removeKey = async (key: SshKeyMetadata) => {
    const confirmed = await ask(t('sshKeys.removeConfirm', { name: key.name }), {
      title: t('sshKeys.removeTitle'),
      kind: 'warning',
      okLabel: t('sshKeys.remove'),
      cancelLabel: t('common.cancel'),
    });
    if (!confirmed) return;
    try {
      await invoke('ssh_key_remove', { id: key.id });
      setKeys((entries) => entries.filter((entry) => entry.id !== key.id));
      toaster.create({ title: t('sshKeys.removed'), type: 'success' });
    } catch (err) {
      toaster.create({
        title: t('sshKeys.removeFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const deployKey = async (key: SshKeyMetadata) => {
    if (!activeSessionId) return;
    try {
      await invoke('ssh_key_deploy', { sessionId: activeSessionId, keyId: key.id });
      toaster.create({ title: t('sshKeys.deployed'), type: 'success' });
    } catch (err) {
      toaster.create({
        title: t('sshKeys.deployFailed'),
        description: String(err),
        type: 'error',
      });
    }
  };

  const openGenerate = () => setGenerateOpen(true);

  return (
    <SettingsSection title={t('sshKeys.heading')} description={t('sshKeys.helper')}>
      <Row justify="end" gap={2}>
        <Button variant="secondary" icon={LuFolderInput} onClick={() => void registerExisting()}>
          {t('sshKeys.register')}
        </Button>
        <Button variant="primary" icon={LuPlus} onClick={openGenerate}>
          {t('sshKeys.generate')}
        </Button>
      </Row>

      {isLoading ? (
        <Row gap={2}>
          <Spinner size="sm" />
          <SettingsNote>{t('sshKeys.loading')}</SettingsNote>
        </Row>
      ) : error ? (
        <SettingsNote tone="danger" role="alert">
          {t('sshKeys.loadFailed')}: {error}
        </SettingsNote>
      ) : keys.length === 0 ? (
        <Card padding={2}>
          <EmptyState icon={LuKeyRound} title={t('sshKeys.empty')} />
        </Card>
      ) : (
        <div className={styles.list} role="list" aria-label={t('sshKeys.heading')}>
          <AnimatePresence initial={false}>
            {keys.map((key) => (
              <Card
                key={key.id}
                role="listitem"
                padding={4}
                className={styles.key}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: tweenFast }}
              >
                <KeyCardBody
                  keyMeta={key}
                  canDeploy={canDeploy}
                  onCopy={() => void copyPublicKey(key)}
                  onDeploy={() => void deployKey(key)}
                  onExport={() => void exportKey(key)}
                  onRemove={() => void removeKey(key)}
                />
              </Card>
            ))}
          </AnimatePresence>
        </div>
      )}

      <SshKeyGenerateModal
        isOpen={generateOpen}
        onClose={() => setGenerateOpen(false)}
        onGenerated={(key) => setKeys((entries) => [...entries, key])}
      />
    </SettingsSection>
  );
};

interface KeyCardBodyProps {
  keyMeta: SshKeyMetadata;
  canDeploy: boolean;
  onCopy: () => void;
  onDeploy: () => void;
  onExport: () => void;
  onRemove: () => void;
}

function KeyCardBody({
  keyMeta: key,
  canDeploy,
  onCopy,
  onDeploy,
  onExport,
  onRemove,
}: KeyCardBodyProps) {
  const { t } = useTranslation();
  return (
    <>
      <div className={styles.header}>
        <div className={styles.titles}>
          <Text size="lg" weight="semibold" truncate>
            {key.name}
          </Text>
          <Row gap={1.5} wrap>
            <Badge>{key.keyType}</Badge>
            {key.encrypted && (
              <Badge tone="warning" icon={LuLock}>
                {t('sshKeys.encrypted')}
              </Badge>
            )}
            <Badge>{key.managed ? t('sshKeys.managed') : t('sshKeys.external')}</Badge>
          </Row>
        </div>
        <Row gap={0.5} className={styles.actions}>
          <IconButton
            icon={LuCopy}
            size="sm"
            label={t('sshKeys.copyPublic', { name: key.name })}
            onClick={onCopy}
          />
          <IconButton
            icon={LuUpload}
            size="sm"
            label={t('sshKeys.deploy', { name: key.name })}
            tooltipContent={canDeploy ? t('sshKeys.deployHint') : t('sshKeys.deployUnavailable')}
            disabled={!canDeploy}
            onClick={onDeploy}
          />
          <IconButton
            icon={LuDownload}
            size="sm"
            label={t('sshKeys.export', { name: key.name })}
            onClick={onExport}
          />
          <IconButton
            icon={LuTrash2}
            size="sm"
            variant="danger"
            label={t('sshKeys.removeKey', { name: key.name })}
            onClick={onRemove}
          />
        </Row>
      </div>
      <Text size="sm" tone="muted" mono className={styles.fingerprint}>
        {key.fingerprint}
      </Text>
      <div className={styles.meta}>
        <Text size="xs" tone="subtle" mono className={styles.path}>
          {key.path}
        </Text>
        <Text size="xs" tone="subtle">
          {t('sshKeys.created')}: {formatDate(key.createdAt)}
        </Text>
      </div>
    </>
  );
}

export default SshKeyManager;
