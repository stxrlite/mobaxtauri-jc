import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  LuCopy,
  LuDownload,
  LuFingerprint,
  LuKeyRound,
  LuServer,
  LuTerminal,
  LuTimer,
} from 'react-icons/lu';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import type { TranslationKey } from '../i18n/en';
import type { ConnectionDiagnostics, ConnectTimings } from '../types/diagnostics';
import { formatConnectionDiagnostics } from '../utils/diagnosticsReport';
import { useTranslation } from '../store/useLocaleStore';
import {
  Badge,
  BentoCard,
  BentoGrid,
  Button,
  Dialog,
  Row,
  Spinner,
  StatusDot,
  Text,
  staggerOnMount,
  staggerVariants,
  toaster,
} from '../ui';
import styles from './ConnectionDiagnosticsModal.module.css';

interface ConnectionDiagnosticsModalProps {
  isOpen: boolean;
  sessionId: string | null;
  sessionName: string;
  onClose: () => void;
}

/** Placeholder for values the report does not have. */
const EMPTY = '-';

const orEmpty = (value: string | null | undefined): string => (value ? value : EMPTY);

const ConnectionDiagnosticsModal: React.FC<ConnectionDiagnosticsModalProps> = ({
  isOpen,
  sessionId,
  sessionName,
  onClose,
}) => {
  const { t } = useTranslation();
  const [report, setReport] = useState<ConnectionDiagnostics | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const openKey = isOpen ? sessionId : null;

  if (loadedKey !== openKey) {
    setLoadedKey(openKey);
    setReport(null);
    setError(null);
    setIsLoading(openKey !== null);
  }

  useEffect(() => {
    if (!isOpen || !sessionId) return;
    let disposed = false;
    invoke<ConnectionDiagnostics>('ssh_diagnostics', { sessionId })
      .then((value) => {
        if (!disposed) setReport(value);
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
  }, [isOpen, sessionId]);

  const copyReport = async () => {
    if (!report) return;
    try {
      await writeText(formatConnectionDiagnostics(report));
      toaster.create({ title: t('diagnostics.copied'), type: 'success' });
    } catch (copyError) {
      toaster.create({
        title: t('diagnostics.copyFailed'),
        description: String(copyError),
        type: 'error',
      });
    }
  };

  const saveReport = async () => {
    if (!report) return;
    const path = await save({
      defaultPath: `${sessionName.replace(/[^a-z0-9_-]+/gi, '-')}-diagnostics.txt`,
      filters: [{ name: t('diagnostics.reportFilter'), extensions: ['txt'] }],
    });
    if (!path) return;
    try {
      await invoke('write_text_file', {
        path,
        content: formatConnectionDiagnostics(report),
      });
      toaster.create({ title: t('diagnostics.saved'), type: 'success' });
    } catch (saveError) {
      toaster.create({
        title: t('diagnostics.saveFailed'),
        description: String(saveError),
        type: 'error',
      });
    }
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="lg"
      title={t('diagnostics.title')}
      description={sessionName}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.close')}
          </Button>
          <Button
            variant="secondary"
            icon={LuCopy}
            onClick={() => void copyReport()}
            disabled={!report}
          >
            {t('diagnostics.copy')}
          </Button>
          <Button
            variant="primary"
            icon={LuDownload}
            onClick={() => void saveReport()}
            disabled={!report}
          >
            {t('diagnostics.save')}
          </Button>
        </>
      }
    >
      {isLoading ? (
        <Row justify="center" gap={2} className={styles.loading} role="status">
          <Spinner size="sm" />
          <Text size="sm" tone="muted">
            {t('diagnostics.loading')}
          </Text>
        </Row>
      ) : error ? (
        <div role="alert" className={styles.error}>
          {error}
        </div>
      ) : report ? (
        <DiagnosticsGrid report={report} />
      ) : (
        <Text tone="muted">{t('diagnostics.unavailable')}</Text>
      )}
    </Dialog>
  );
};

/** One label and value inside a bento card. */
function Fact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className={styles.fact}>
      <Text size="xs" tone="subtle">
        {label}
      </Text>
      <Text size="sm" mono={mono} className={styles.value}>
        {value}
      </Text>
    </div>
  );
}

const TIMING_PHASES: { key: Exclude<keyof ConnectTimings, 'totalMs'>; label: TranslationKey }[] = [
  { key: 'tcpMs', label: 'diagnostics.tcp' },
  { key: 'authMs', label: 'diagnostics.auth' },
  { key: 'shellMs', label: 'diagnostics.shell' },
  { key: 'sftpMs', label: 'diagnostics.sftp' },
];

function DiagnosticsGrid({ report }: { report: ConnectionDiagnostics }) {
  const { t } = useTranslation();
  const { timings } = report;

  return (
    <motion.div variants={staggerVariants(0.05)} {...staggerOnMount}>
      <BentoGrid gap={3}>
        <BentoCard colSpan={6} icon={LuServer} title={t('diagnostics.connection')}>
          <div className={styles.fact}>
            <Text size="xs" tone="subtle">
              {t('diagnostics.target')}
            </Text>
            <Text size="lg" weight="semibold" mono className={styles.value}>
              {report.user}@{report.host}:{report.port}
            </Text>
          </div>
          <Row gap={2}>
            <StatusDot status="connected" />
            <Text size="sm" tone="muted">
              {t('diagnostics.connectedAt')} {new Date(report.connectedAt * 1000).toLocaleString()}
            </Text>
          </Row>
          <Fact label={t('diagnostics.proxyJump')} value={orEmpty(report.jumpSessionId)} mono />
        </BentoCard>

        <BentoCard colSpan={6} icon={LuKeyRound} title={t('diagnostics.auth')}>
          <Fact label={t('diagnostics.authUsed')} value={orEmpty(report.authUsed)} />
          <div className={styles.fact}>
            <Text size="xs" tone="subtle">
              {t('diagnostics.authAttempted')}
            </Text>
            {report.authAttempted.length > 0 ? (
              <Row gap={1.5} wrap>
                {report.authAttempted.map((method) => (
                  <Badge key={method} tone={method === report.authUsed ? 'success' : 'neutral'}>
                    {method}
                  </Badge>
                ))}
              </Row>
            ) : (
              <Text size="sm">{EMPTY}</Text>
            )}
          </div>
        </BentoCard>

        <BentoCard
          colSpan={12}
          icon={LuTimer}
          title={t('diagnostics.timings')}
          action={
            <Text size="sm" weight="semibold" tabular>
              {t('diagnostics.total')} {timings.totalMs} ms
            </Text>
          }
        >
          <div className={styles.timeline} aria-hidden>
            {TIMING_PHASES.map(({ key }, index) => (
              <span
                key={key}
                className={styles.segment}
                style={{ flexGrow: timings[key] }}
                data-phase={index}
              />
            ))}
          </div>
          <div className={styles.phases}>
            {TIMING_PHASES.map(({ key, label }, index) => (
              <div key={key} className={styles.phase}>
                <Row gap={1.5}>
                  <span className={styles.swatch} data-phase={index} />
                  <Text size="xs" tone="subtle">
                    {t(label)}
                  </Text>
                </Row>
                <Text size="md" weight="medium" tabular>
                  {timings[key]} ms
                </Text>
              </div>
            ))}
          </div>
        </BentoCard>

        <BentoCard colSpan={6} icon={LuFingerprint} title={t('diagnostics.hostKey')}>
          <Fact label={t('diagnostics.hostKeyType')} value={orEmpty(report.hostKeyType)} mono />
          <Fact
            label={t('diagnostics.fingerprint')}
            value={orEmpty(report.hostKeyFingerprint)}
            mono
          />
        </BentoCard>

        <BentoCard colSpan={6} icon={LuTerminal} title={t('diagnostics.server')}>
          <Fact label={t('diagnostics.serverBanner')} value={orEmpty(report.serverBanner)} mono />
          <Fact label={t('diagnostics.sftpHome')} value={orEmpty(report.sftpHome)} mono />
        </BentoCard>
      </BentoGrid>
    </motion.div>
  );
}

export default ConnectionDiagnosticsModal;
