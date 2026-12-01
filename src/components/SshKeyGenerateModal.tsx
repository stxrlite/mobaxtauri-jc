import React, { useId, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useTranslation } from '../store/useLocaleStore';
import { Button, Dialog, Field, Input, SegmentedControl, toaster } from '../ui';
import type { SshKeyMetadata } from '../types/sshKeys';
import styles from './SshKeyGenerateModal.module.css';

type KeyAlgorithm = 'ed25519' | 'rsa';

interface SshKeyGenerateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGenerated: (key: SshKeyMetadata) => void;
}

const SshKeyGenerateModal: React.FC<SshKeyGenerateModalProps> = ({
  isOpen,
  onClose,
  onGenerated,
}) => {
  const { t } = useTranslation();
  const formId = useId();
  const [name, setName] = useState('');
  const [algorithm, setAlgorithm] = useState<KeyAlgorithm>('ed25519');
  const [comment, setComment] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prevOpen, setPrevOpen] = useState(isOpen);
  if (prevOpen !== isOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setName('');
      setAlgorithm('ed25519');
      setComment('');
      setPassphrase('');
      setError(null);
      setIsSaving(false);
    }
  }

  const generate = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const key = await invoke<SshKeyMetadata>('ssh_key_generate', {
        name: name.trim(),
        algorithm,
        comment: comment.trim(),
        passphrase: passphrase ? passphrase : null,
      });
      // The backend owns the passphrase from here on; drop the typed copy.
      setPassphrase('');
      toaster.create({
        title: t('sshKeys.generated'),
        description: key.fingerprint,
        type: 'success',
      });
      onGenerated(key);
      onClose();
    } catch (err) {
      const message = String(err);
      setError(message);
      toaster.create({
        title: t('sshKeys.generateFailed'),
        description: message,
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (name.trim() && !isSaving) void generate();
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="sm"
      title={t('sshKeys.generateTitle')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            loading={isSaving}
            disabled={!name.trim()}
          >
            {t('sshKeys.generate')}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={submit}>
        <Field label={t('sshKeys.name')} required>
          <Input
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('sshKeys.namePlaceholder')}
          />
        </Field>
        <Field label={t('sshKeys.algorithm')}>
          <SegmentedControl<KeyAlgorithm>
            aria-label={t('sshKeys.algorithm')}
            fullWidth
            value={algorithm}
            onChange={setAlgorithm}
            options={[
              { value: 'ed25519', label: 'Ed25519' },
              { value: 'rsa', label: 'RSA' },
            ]}
          />
        </Field>
        <Field label={t('sshKeys.comment')}>
          <Input
            mono
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            placeholder={t('sshKeys.commentPlaceholder')}
          />
        </Field>
        <Field label={t('sshKeys.passphrase')} helper={t('sshKeys.passphraseHelper')}>
          <Input
            type="password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            placeholder={t('sshKeys.passphrasePlaceholder')}
          />
        </Field>
        {error && (
          <div role="alert" className={styles.error}>
            {error}
          </div>
        )}
      </form>
    </Dialog>
  );
};

export default SshKeyGenerateModal;
