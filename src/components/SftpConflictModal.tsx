import React, { useState } from 'react';
import type { SftpConflictPolicy } from '../types/sftp';
import { useTranslation } from '../store/useLocaleStore';
import { Button, Dialog, Text } from '../ui';
import styles from './SftpConflictModal.module.css';

interface SftpConflictModalProps {
  isOpen: boolean;
  destName: string;
  onResolve: (policy: SftpConflictPolicy) => void;
  onClose: () => void;
}

/** Asks how to handle a transfer whose destination already exists. */
const SftpConflictModal: React.FC<SftpConflictModalProps> = ({
  isOpen,
  destName,
  onResolve,
  onClose,
}) => {
  const { t } = useTranslation();

  // Keep the last name while the dialog animates out after the prompt clears.
  const [shownName, setShownName] = useState(destName);
  if (isOpen && destName !== shownName) setShownName(destName);

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="sm"
      title={t('sftp.conflict.title')}
      footer={
        <>
          <Button variant="ghost" onClick={() => onResolve('skip')}>
            {t('sftp.conflict.skip')}
          </Button>
          <Button variant="danger" onClick={() => onResolve('overwrite')}>
            {t('sftp.conflict.overwrite')}
          </Button>
          <Button variant="primary" data-autofocus onClick={() => onResolve('rename')}>
            {t('sftp.conflict.rename')}
          </Button>
        </>
      }
    >
      <Text as="p" className={styles.body}>
        {t('sftp.conflict.body', { name: shownName })}
      </Text>
      <Text as="p" size="sm" tone="muted" className={styles.helper}>
        {t('sftp.conflict.helper')}
      </Text>
    </Dialog>
  );
};

export default SftpConflictModal;
