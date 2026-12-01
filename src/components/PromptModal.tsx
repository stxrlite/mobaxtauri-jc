import React, { useId, useState } from 'react';
import { useTranslation } from '../store/useLocaleStore';
import { Button, Dialog, Field, Input } from '../ui';
import styles from './PromptModal.module.css';

interface PromptField {
  key: string;
  label: string;
  placeholder?: string;
  /** Render as a masked input (passwords, secrets). */
  type?: 'text' | 'password';
}

interface PromptModalProps {
  isOpen: boolean;
  title: string;
  fields: PromptField[];
  onConfirm: (values: Record<string, string>) => void;
  onClose: () => void;
}

/**
 * A prompt dialog that replaces `window.prompt`. Supports one or more
 * labelled fields, submits on Enter, and calls `onConfirm` with their values.
 */
const PromptModal: React.FC<PromptModalProps> = ({ isOpen, title, fields, onConfirm, onClose }) => {
  const { t } = useTranslation();
  const formId = useId();
  const [values, setValues] = useState<Record<string, string>>({});

  // Reset state during render when opening, the recognized alternative
  // to state-syncing effects.
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (prevIsOpen !== isOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      const empty: Record<string, string> = {};
      fields.forEach((f) => (empty[f.key] = ''));
      setValues(empty);
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const allFilled = fields.every((f) => values[f.key]?.trim());
    if (!allFilled) return;
    onConfirm(values);
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={formId}>
            {t('common.ok')}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={handleSubmit}>
        {fields.map((field, index) => (
          <Field key={field.key} label={field.label}>
            <Input
              type={field.type ?? 'text'}
              data-autofocus={index === 0 ? true : undefined}
              value={values[field.key] ?? ''}
              placeholder={field.placeholder ?? field.label}
              onChange={(e) => setValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
            />
          </Field>
        ))}
      </form>
    </Dialog>
  );
};

export default PromptModal;
