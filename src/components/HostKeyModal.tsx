import React, { useState } from 'react';
import { LuShieldAlert, LuTriangleAlert } from 'react-icons/lu';
import type { SshHostKeyEvent } from '../types/ssh';
import { useTranslation } from '../store/useLocaleStore';
import { Button, Dialog, Text } from '../ui';
import styles from './HostKeyModal.module.css';

interface HostKeyModalProps {
  prompt: SshHostKeyEvent | null;
  onAccept: (prompt: SshHostKeyEvent) => void;
  onReject: () => void;
}

/**
 * Shown when a server presents a host key that is not in the known-hosts
 * store. For a known host presenting a different key (mismatch) the copy
 * and styling escalate to a man-in-the-middle warning. The dialog needs an
 * explicit answer: Escape and backdrop clicks do nothing.
 */
const HostKeyModal: React.FC<HostKeyModalProps> = ({ prompt, onAccept, onReject }) => {
  const { t } = useTranslation();

  // Keep the last prompt so the exit animation does not blank the details.
  const [lastPrompt, setLastPrompt] = useState(prompt);
  if (prompt && prompt !== lastPrompt) setLastPrompt(prompt);
  const shown = prompt ?? lastPrompt;
  const mismatch = shown?.mismatch ?? false;

  const title = mismatch ? (
    <span className={styles.dangerTitle}>
      <LuShieldAlert className={styles.titleIcon} aria-hidden />
      {t('hostKey.mismatch')}
    </span>
  ) : (
    t('hostKey.unknown')
  );

  return (
    <Dialog
      open={prompt !== null}
      onClose={onReject}
      dismissible={false}
      size="md"
      title={title}
      description={t('hostKey.verify')}
      footer={
        <>
          <Button variant="secondary" data-autofocus onClick={onReject}>
            {t('hostKey.reject')}
          </Button>
          <Button
            variant={mismatch ? 'danger' : 'primary'}
            onClick={() => prompt && onAccept(prompt)}
          >
            {mismatch ? t('hostKey.replace') : t('hostKey.trust')}
          </Button>
        </>
      }
    >
      {mismatch && (
        <div role="alert" className={styles.callout}>
          <LuTriangleAlert className={styles.calloutIcon} aria-hidden />
          <Text size="sm" tone="inherit">
            {t('hostKey.mismatchWarning')}
          </Text>
        </div>
      )}
      <dl className={styles.facts}>
        <div className={styles.fact}>
          <dt className={styles.label}>{t('hostKey.host')}</dt>
          <dd className={styles.value}>
            {shown?.host}:{shown?.port}
          </dd>
        </div>
        <div className={styles.fact}>
          <dt className={styles.label}>{t('hostKey.keyType')}</dt>
          <dd className={styles.value}>{shown?.keyType}</dd>
        </div>
        <div className={styles.fingerprintFact}>
          <dt className={styles.label}>{t('hostKey.fingerprint')}</dt>
          <dd className={styles.fingerprint}>{shown?.fingerprint}</dd>
        </div>
      </dl>
    </Dialog>
  );
};

export default HostKeyModal;
