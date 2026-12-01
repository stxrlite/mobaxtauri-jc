import React, { useState } from 'react';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import {
  LuCircleCheck,
  LuDownload,
  LuFile,
  LuFilePlus,
  LuFolder,
  LuPencil,
  LuTrash2,
  LuUpload,
} from 'react-icons/lu';
import type { TranslationKey } from '../i18n/en';
import type {
  SyncAction,
  SyncConflictPolicy,
  SyncDirection,
  SyncEntry,
  SyncPlan,
} from '../types/sync';
import { useSyncStore } from '../store/useSyncStore';
import { useTranslation } from '../store/useLocaleStore';
import {
  Badge,
  BentoCard,
  BentoGrid,
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Field,
  Input,
  Row,
  Select,
  Spinner,
  Text,
  staggerOnMount,
  staggerVariants,
  toaster,
  type BadgeTone,
} from '../ui';
import styles from './SyncPreviewModal.module.css';

interface SyncPreviewModalProps {
  isOpen: boolean;
  sessionId: string | null;
  sessionName: string;
  localPath: string | null;
  remotePath: string | null;
  onClose: () => void;
  onApplied: () => Promise<void> | void;
}

const SUMMARY: {
  count: 'createCount' | 'updateCount' | 'deleteCount';
  label: TranslationKey;
  icon: IconType;
}[] = [
  { count: 'createCount', label: 'sync.summary.create', icon: LuFilePlus },
  { count: 'updateCount', label: 'sync.summary.update', icon: LuPencil },
  { count: 'deleteCount', label: 'sync.summary.delete', icon: LuTrash2 },
];

const ACTIONS: Record<SyncAction, { label: TranslationKey; tone: BadgeTone }> = {
  create: { label: 'sync.action.create', tone: 'success' },
  update: { label: 'sync.action.update', tone: 'warning' },
  delete: { label: 'sync.action.delete', tone: 'danger' },
};

/** Deletions remove from the target; other changes travel in the sync direction. */
const actionIcon = (action: SyncAction, direction: SyncDirection): IconType => {
  if (action === 'delete') return LuTrash2;
  return direction === 'push' ? LuUpload : LuDownload;
};

function PlanEntry({ entry, direction }: { entry: SyncEntry; direction: SyncDirection }) {
  const { t } = useTranslation();
  const action = ACTIONS[entry.action];
  return (
    <li className={styles.entry}>
      <Badge tone={action.tone} icon={actionIcon(entry.action, direction)} className={styles.badge}>
        {t(action.label)}
      </Badge>
      {entry.kind === 'directory' ? (
        <LuFolder className={styles.kindIcon} aria-hidden />
      ) : (
        <LuFile className={styles.kindIcon} aria-hidden />
      )}
      <span className={styles.entryPath} title={entry.relativePath}>
        {entry.relativePath}
      </span>
    </li>
  );
}

function PlanPreview({ plan }: { plan: SyncPlan }) {
  const { t } = useTranslation();
  return (
    <>
      <motion.div variants={staggerVariants(0.05)} {...staggerOnMount}>
        <BentoGrid gap={3}>
          {SUMMARY.map(({ count, label, icon }) => (
            <BentoCard key={count} colSpan={4} padding={3} icon={icon} title={t(label)}>
              <Text size="2xl" weight="semibold" tabular>
                {plan[count]}
              </Text>
            </BentoCard>
          ))}
        </BentoGrid>
      </motion.div>
      {plan.entries.length === 0 ? (
        <EmptyState compact icon={LuCircleCheck} title={t('sync.noChanges')} />
      ) : (
        <ul className={styles.entries} aria-label={t('sync.changes')}>
          {plan.entries.map((entry) => (
            <PlanEntry key={entry.relativePath} entry={entry} direction={plan.direction} />
          ))}
        </ul>
      )}
    </>
  );
}

const SyncPreviewModal: React.FC<SyncPreviewModalProps> = ({
  isOpen,
  sessionId,
  sessionName,
  localPath,
  remotePath,
  onClose,
  onApplied,
}) => {
  const { t } = useTranslation();
  const store = useSyncStore();
  const [direction, setDirection] = useState<SyncDirection>('push');
  const [conflictPolicy, setConflictPolicy] = useState<SyncConflictPolicy>('overwrite');
  const [deleteTargetOnly, setDeleteTargetOnly] = useState(false);
  const [editableLocalPath, setEditableLocalPath] = useState(localPath ?? '');
  const [editableRemotePath, setEditableRemotePath] = useState(remotePath ?? '');

  const openKey = isOpen ? sessionId : null;
  const [lastOpenKey, setLastOpenKey] = useState<string | null>(null);
  if (lastOpenKey !== openKey) {
    setLastOpenKey(openKey);
    setEditableLocalPath(localPath ?? '');
    setEditableRemotePath(remotePath ?? '');
    setDirection('push');
    setConflictPolicy('overwrite');
    setDeleteTargetOnly(false);
    store.clear();
  }

  const canPreview = Boolean(sessionId && editableLocalPath && editableRemotePath);
  const plan = store.plan;
  const locked = Boolean(plan);

  // Failure reasons are read from the live store: `store` is the snapshot
  // from the render that started the request, before the error was set.
  const handlePreview = async () => {
    if (!sessionId || !canPreview) return;
    const result = await store.preview({
      sessionId,
      localPath: editableLocalPath,
      remotePath: editableRemotePath,
      direction,
      conflictPolicy,
      deleteTargetOnly,
    });
    if (!result) {
      toaster.create({
        title: t('sync.previewFailed'),
        description: useSyncStore.getState().error ?? t('sync.previewFailedDetail'),
        type: 'error',
      });
    }
  };

  const handleApply = async () => {
    if (!sessionId || !plan) return;
    const result = await store.apply(sessionId, plan);
    if (!result) {
      toaster.create({
        title: t('sync.applyFailed'),
        description: useSyncStore.getState().error ?? t('sync.applyFailedDetail'),
        type: 'error',
      });
      return;
    }
    if (result.failures.length > 0) {
      toaster.create({
        title: t('sync.applyFailed'),
        description: result.failures
          .slice(0, 3)
          .map((failure) => `${failure.relativePath}: ${failure.message}`)
          .join('\n'),
        type: 'error',
      });
    } else {
      toaster.create({
        title: t('sync.applied', {
          create: result.appliedCreate,
          update: result.appliedUpdate,
          delete: result.appliedDelete,
        }),
        type: 'success',
      });
    }
    await onApplied();
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="lg"
      title={t('sync.title')}
      description={sessionName || undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={store.isApplying}>
            {t('common.close')}
          </Button>
          {!plan ? (
            <Button
              variant="primary"
              onClick={() => void handlePreview()}
              loading={store.isPlanning}
              disabled={!canPreview}
            >
              {t('sync.preview')}
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => store.clear()} disabled={store.isApplying}>
                {t('sync.back')}
              </Button>
              <Button
                variant="primary"
                onClick={() => void handleApply()}
                loading={store.isApplying}
                disabled={plan.entries.length === 0}
              >
                {t('sync.apply')}
              </Button>
            </>
          )}
        </>
      }
    >
      <div className={styles.grid}>
        <Field label={t('sync.localPath')}>
          <Input
            mono
            value={editableLocalPath}
            onChange={(event) => setEditableLocalPath(event.target.value)}
            disabled={locked}
          />
        </Field>
        <Field label={t('sync.remotePath')}>
          <Input
            mono
            value={editableRemotePath}
            onChange={(event) => setEditableRemotePath(event.target.value)}
            disabled={locked}
          />
        </Field>
        <Field label={t('sync.direction')}>
          <Select
            value={direction}
            onChange={setDirection}
            disabled={locked}
            options={[
              { value: 'push', label: t('sync.push') },
              { value: 'pull', label: t('sync.pull') },
            ]}
          />
        </Field>
        <Field label={t('sync.conflictPolicy')}>
          <Select
            value={conflictPolicy}
            onChange={setConflictPolicy}
            disabled={locked}
            options={[
              { value: 'overwrite', label: t('sync.overwrite') },
              { value: 'skip', label: t('sync.skip') },
              { value: 'rename', label: t('sync.rename') },
            ]}
          />
        </Field>
      </div>
      <Checkbox
        checked={deleteTargetOnly}
        onCheckedChange={setDeleteTargetOnly}
        disabled={locked}
        label={t('sync.deleteTargetOnly')}
      />
      {deleteTargetOnly && (
        <Text as="p" size="xs" tone="danger" className={styles.warning}>
          {t('sync.deleteWarning')}
        </Text>
      )}
      {store.isPlanning ? (
        <Row justify="center" className={styles.planning}>
          <Spinner size="sm" />
        </Row>
      ) : plan ? (
        <PlanPreview plan={plan} />
      ) : (
        <Text size="sm" tone="muted">
          {t('sync.previewHint')}
        </Text>
      )}
    </Dialog>
  );
};

export default SyncPreviewModal;
