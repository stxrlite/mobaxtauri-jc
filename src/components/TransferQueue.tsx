import React, { useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import {
  LuChevronDown,
  LuCopy,
  LuDownload,
  LuFolderDown,
  LuFolderUp,
  LuPause,
  LuPlay,
  LuRotateCw,
  LuUpload,
  LuX,
} from 'react-icons/lu';
import type { TranslationKey } from '../i18n/en';
import { useSftpStore } from '../store/useSftpStore';
import { useTranslation } from '../store/useLocaleStore';
import type { SftpTransferEvent, SftpTransferKind, SftpTransferStatus } from '../types/sftp';
import { formatFileSize } from '../utils/formatFileSize';
import { formatEta, formatTransferSpeed } from '../utils/transferMetrics';
import {
  Badge,
  IconButton,
  cx,
  springSnappy,
  springSoft,
  tweenBase,
  tweenFast,
  type BadgeTone,
} from '../ui';
import styles from './TransferQueue.module.css';

interface TransferQueueProps {
  maxHeight?: string;
}

const KINDS: Record<SftpTransferKind, { icon: IconType; label: TranslationKey }> = {
  upload: { icon: LuUpload, label: 'sftp.transfer.kind.upload' },
  download: { icon: LuDownload, label: 'sftp.transfer.kind.download' },
  copy: { icon: LuCopy, label: 'sftp.transfer.kind.copy' },
  folder_upload: { icon: LuFolderUp, label: 'sftp.transfer.kind.folderUpload' },
  folder_download: { icon: LuFolderDown, label: 'sftp.transfer.kind.folderDownload' },
};

const STATUSES: Record<SftpTransferStatus, { tone: BadgeTone; label: TranslationKey }> = {
  queued: { tone: 'neutral', label: 'sftp.transfer.status.queued' },
  running: { tone: 'info', label: 'sftp.transfer.status.running' },
  paused: { tone: 'warning', label: 'sftp.transfer.paused' },
  completed: { tone: 'success', label: 'sftp.transfer.status.completed' },
  cancelled: { tone: 'neutral', label: 'sftp.transfer.status.cancelled' },
  failed: { tone: 'danger', label: 'sftp.transfer.status.failed' },
};

const isActive = (status: SftpTransferStatus) =>
  status === 'running' || status === 'queued' || status === 'paused';

/** Known progress in percent, or null while the total size is unknown. */
const progressOf = (entry: SftpTransferEvent): number | null => {
  if (entry.percent !== undefined && entry.percent !== null) return Math.min(100, entry.percent);
  if (entry.total) return Math.min(100, (entry.transferred / entry.total) * 100);
  return null;
};

/** Share of the bar filled while the size is unknown. */
const UNKNOWN_PROGRESS = 25;

function TransferItem({ entry }: { entry: SftpTransferEvent }) {
  const { t } = useTranslation();
  const cancelTransfer = useSftpStore((state) => state.cancelTransfer);
  const pauseTransfer = useSftpStore((state) => state.pauseTransfer);
  const resumeTransfer = useSftpStore((state) => state.resumeTransfer);
  const retryTransfer = useSftpStore((state) => state.retryTransfer);
  const dismissTransfer = useSftpStore((state) => state.dismissTransfer);

  const kind = KINDS[entry.kind];
  const status = STATUSES[entry.status];
  const progress = progressOf(entry);
  const running = entry.status === 'running';
  const speed = running ? formatTransferSpeed(entry.bytesPerSec) : null;
  const eta = running ? formatEta(entry.etaSeconds) : null;
  const size = `${formatFileSize(entry.transferred)}${
    entry.total ? ` / ${formatFileSize(entry.total)}` : ''
  }`;

  return (
    <motion.li
      layout="position"
      className={styles.item}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: springSoft }}
      exit={{ opacity: 0, transition: tweenFast }}
    >
      <div className={styles.itemHeader}>
        <kind.icon className={styles.kindIcon} role="img" aria-label={t(kind.label)} />
        <span className={styles.name} title={entry.label}>
          {entry.label}
        </span>
        <Badge tone={status.tone}>{t(status.label)}</Badge>
        <div className={styles.actions}>
          {running && (
            <IconButton
              icon={LuPause}
              label={t('sftp.transfer.pause')}
              size="xs"
              onClick={() => void pauseTransfer(entry.transferId)}
            />
          )}
          {entry.status === 'paused' && (
            <IconButton
              icon={LuPlay}
              label={t('sftp.transfer.resume')}
              size="xs"
              onClick={() => void resumeTransfer(entry.transferId)}
            />
          )}
          {isActive(entry.status) && (
            <IconButton
              icon={LuX}
              label={t('sftp.transfer.cancel')}
              size="xs"
              onClick={() => void cancelTransfer(entry.transferId)}
            />
          )}
          {entry.status === 'failed' && (
            <>
              <IconButton
                icon={LuRotateCw}
                label={t('sftp.transfer.retry')}
                size="xs"
                onClick={() => void retryTransfer(entry.transferId)}
              />
              <IconButton
                icon={LuX}
                label={t('sftp.transfer.dismiss')}
                size="xs"
                onClick={() => dismissTransfer(entry.transferId)}
              />
            </>
          )}
        </div>
      </div>
      <div
        className={styles.track}
        role="progressbar"
        aria-label={entry.label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress === null ? undefined : Math.round(progress)}
      >
        <motion.div
          className={cx(styles.fill, styles[entry.status])}
          initial={false}
          animate={{ scaleX: (progress ?? UNKNOWN_PROGRESS) / 100 }}
          transition={springSoft}
        />
      </div>
      <div className={styles.meta}>
        <span>
          {size}
          {entry.percent !== undefined && entry.percent !== null ? ` (${entry.percent}%)` : ''}
        </span>
        {entry.resumed && <span>{t('sftp.transfer.resumed')}</span>}
        {entry.status === 'failed' && entry.message && (
          <span className={styles.error} title={entry.message}>
            {entry.message}
          </span>
        )}
        {(speed || eta) && (
          <span className={styles.rate}>
            {speed && <span>{speed}</span>}
            {eta && <span>{t('sftp.eta', { eta })}</span>}
          </span>
        )}
      </div>
    </motion.li>
  );
}

/** Collapsible list of SFTP transfers with live progress and controls. */
const TransferQueue: React.FC<TransferQueueProps> = ({ maxHeight = '160px' }) => {
  const { t } = useTranslation();
  const transfers = useSftpStore((state) => state.transfers);
  const [expanded, setExpanded] = useState(true);
  const listId = useId();
  const heading = t('sftp.transfersHeading', {
    active: transfers.filter((entry) => isActive(entry.status)).length,
  });

  return (
    <AnimatePresence initial={false}>
      {transfers.length > 0 && (
        <motion.section
          key="transfers"
          className={styles.panel}
          aria-label={heading}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={tweenBase}
        >
          <button
            type="button"
            className={styles.header}
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={() => setExpanded((open) => !open)}
          >
            <motion.span
              className={styles.chevron}
              animate={{ rotate: expanded ? 0 : -90 }}
              transition={springSnappy}
            >
              <LuChevronDown aria-hidden />
            </motion.span>
            <span className={styles.heading}>{heading}</span>
          </button>
          <AnimatePresence initial={false}>
            {expanded && (
              <motion.div
                key="list"
                className={styles.reveal}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={tweenBase}
              >
                <ul id={listId} className={styles.list} style={{ maxHeight }}>
                  <AnimatePresence initial={false}>
                    {transfers.map((entry) => (
                      <TransferItem key={entry.transferId} entry={entry} />
                    ))}
                  </AnimatePresence>
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.section>
      )}
    </AnimatePresence>
  );
};

export default TransferQueue;
