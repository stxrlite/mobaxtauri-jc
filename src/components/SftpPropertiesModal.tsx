import React, { useState } from 'react';
import { motion } from 'motion/react';
import { LuFile, LuFolder } from 'react-icons/lu';
import { invoke } from '@tauri-apps/api/core';
import type { TranslationKey } from '../i18n/en';
import { useTranslation } from '../store/useLocaleStore';
import type { SftpFile } from '../store/useSftpStore';
import { formatFileSize } from '../utils/formatFileSize';
import {
  BentoCard,
  BentoGrid,
  Button,
  Checkbox,
  Dialog,
  Field,
  Input,
  Text,
  staggerOnMount,
  staggerVariants,
  toaster,
} from '../ui';
import {
  formatOctalMode,
  modeToPermissions,
  parseOctalMode,
  permissionsToMode,
  type PermissionKey,
} from '../utils/sftpPermissions';
import styles from './SftpPropertiesModal.module.css';

interface SftpPropertiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionId: string;
  filePath: string;
  file: SftpFile;
  onSaved: () => void;
}

/** Placeholder for values the listing does not have. */
const EMPTY = '-';

const formatMtime = (secs: number | null): string => {
  if (!secs) return EMPTY;
  return new Date(secs * 1000).toLocaleString(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const PERMISSION_COLUMNS: TranslationKey[] = [
  'sftp.permissions.read',
  'sftp.permissions.write',
  'sftp.permissions.execute',
];

const PERMISSION_ROWS: { group: TranslationKey; keys: PermissionKey[] }[] = [
  {
    group: 'sftp.permissions.owner',
    keys: ['ownerRead', 'ownerWrite', 'ownerExecute'],
  },
  {
    group: 'sftp.permissions.group',
    keys: ['groupRead', 'groupWrite', 'groupExecute'],
  },
  {
    group: 'sftp.permissions.other',
    keys: ['otherRead', 'otherWrite', 'otherExecute'],
  },
];

const SftpPropertiesModal: React.FC<SftpPropertiesModalProps> = ({
  isOpen,
  onClose,
  sessionId,
  filePath,
  file,
  onSaved,
}) => {
  const { t } = useTranslation();
  const initialMode = file.mode ?? (file.is_dir ? 0o755 : 0o644);
  const [mode, setMode] = useState(initialMode);
  const [octal, setOctal] = useState(() => formatOctalMode(initialMode));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [prevPath, setPrevPath] = useState(filePath);
  if (prevOpen !== isOpen || prevPath !== filePath) {
    setPrevOpen(isOpen);
    setPrevPath(filePath);
    if (isOpen) {
      const nextMode = file.mode ?? (file.is_dir ? 0o755 : 0o644);
      setMode(nextMode);
      setOctal(formatOctalMode(nextMode));
      setError(null);
      setIsSaving(false);
    }
  }

  const checks = modeToPermissions(mode);

  const togglePermission = (key: PermissionKey, checked: boolean) => {
    const nextMode = permissionsToMode({ ...checks, [key]: checked });
    setMode(nextMode);
    setOctal(formatOctalMode(nextMode));
    setError(null);
  };

  const changeOctal = (value: string) => {
    setOctal(value);
    const parsed = parseOctalMode(value);
    if (parsed !== null) setMode(parsed);
    setError(null);
  };

  const save = async () => {
    const parsed = parseOctalMode(octal);
    if (parsed === null) {
      setError(t('sftp.properties.invalidMode'));
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await invoke('sftp_set_permissions', {
        sessionId,
        path: filePath,
        mode: parsed,
      });
      toaster.create({
        title: t('sftp.properties.saved'),
        description: `${file.name}: ${t('sftp.properties.octal')} ${formatOctalMode(parsed)}`,
        type: 'success',
      });
      onSaved();
      onClose();
    } catch (err) {
      const message = String(err);
      setError(message);
      toaster.create({
        title: t('sftp.properties.saveFailed'),
        description: message,
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const owner = file.uid === null ? EMPTY : `${file.uid}${file.gid === null ? '' : `:${file.gid}`}`;
  const factSpan = file.is_dir ? 6 : 4;

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="md"
      title={t('sftp.properties.title')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" loading={isSaving} onClick={() => void save()}>
            {t('sftp.properties.save')}
          </Button>
        </>
      }
    >
      <div className={styles.identity}>
        {file.is_dir ? (
          <LuFolder className={styles.entryIcon} aria-hidden />
        ) : (
          <LuFile className={styles.entryIcon} aria-hidden />
        )}
        <div className={styles.identityText}>
          <Text weight="semibold" className={styles.wrap}>
            {file.name}
          </Text>
          <Text size="xs" tone="subtle" mono className={styles.wrap}>
            {filePath}
          </Text>
        </div>
      </div>

      <motion.div variants={staggerVariants(0.04)} {...staggerOnMount}>
        <BentoGrid gap={3}>
          <BentoCard colSpan={factSpan} padding={3} title={t('sftp.properties.type')}>
            <Text size="sm">
              {file.is_dir ? t('sftp.properties.type.folder') : t('sftp.properties.type.file')}
            </Text>
          </BentoCard>
          {!file.is_dir && (
            <BentoCard colSpan={4} padding={3} title={t('sftp.properties.size')}>
              <Text size="sm" tabular>
                {formatFileSize(file.size)}
              </Text>
            </BentoCard>
          )}
          <BentoCard colSpan={factSpan} padding={3} title={t('sftp.properties.owner')}>
            <Text size="sm" mono>
              {owner}
            </Text>
          </BentoCard>
          <BentoCard colSpan={6} padding={3} title={t('sftp.properties.modified')}>
            <Text size="sm" tabular>
              {formatMtime(file.modified)}
            </Text>
          </BentoCard>
          <BentoCard colSpan={6} padding={3} title={t('sftp.properties.currentPermissions')}>
            <Text size="sm" mono>
              {file.permissions}
            </Text>
          </BentoCard>
        </BentoGrid>
      </motion.div>

      <section className={styles.permissions}>
        <Text as="h3" size="sm" weight="semibold" className={styles.heading}>
          {t('sftp.properties.permissions')}
        </Text>
        <div className={styles.editor}>
          <table className={styles.matrix}>
            <thead>
              <tr>
                <td />
                {PERMISSION_COLUMNS.map((column) => (
                  <th key={column} scope="col" className={styles.columnHeader}>
                    {t(column)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_ROWS.map((row) => (
                <tr key={row.group}>
                  <th scope="row" className={styles.rowHeader}>
                    {t(row.group)}
                  </th>
                  {row.keys.map((key, index) => (
                    <td key={key} className={styles.cell}>
                      <Checkbox
                        checked={checks[key]}
                        onCheckedChange={(checked) => togglePermission(key, checked)}
                        aria-label={t('sftp.permissions.cell', {
                          permission: t(PERMISSION_COLUMNS[index]),
                          group: t(row.group),
                        })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <Field label={t('sftp.properties.octal')} className={styles.octal}>
            <Input
              mono
              value={octal}
              invalid={Boolean(error)}
              onChange={(event) => changeOctal(event.target.value)}
            />
          </Field>
        </div>
        {error && (
          <Text as="p" size="xs" tone="danger" role="alert" className={styles.error}>
            {error}
          </Text>
        )}
      </section>
    </Dialog>
  );
};

export default SftpPropertiesModal;
