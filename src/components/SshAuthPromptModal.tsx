import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { LuKeyRound, LuMessageSquare, LuPhone, LuSmartphone } from 'react-icons/lu';
import type { TranslationKey } from '../i18n/en';
import { useTranslation } from '../store/useLocaleStore';
import type { DuoChallenge, DuoFactorKind, SshAuthPromptEvent } from '../types/ssh';
import { Button, Dialog, Field, Input, Row, Spinner, Stack, Text, riseVariants } from '../ui';
import styles from './SshAuthPromptModal.module.css';

/** What the session is waiting on after a Duo answer was sent. */
export type AuthWaitKind = DuoFactorKind | 'passcode';

interface SshAuthPromptModalProps {
  prompt: SshAuthPromptEvent | null;
  /** Set while the server confirms a Duo factor; shows the waiting state. */
  waitingFor: AuthWaitKind | null;
  onSubmit: (responses: string[], waitFor?: AuthWaitKind) => void;
  onCancel: () => void;
}

const FACTOR_ICONS: Record<DuoFactorKind, IconType> = {
  push: LuSmartphone,
  phone: LuPhone,
  sms: LuMessageSquare,
  other: LuKeyRound,
};

const FACTOR_ORDER: DuoFactorKind[] = ['push', 'phone', 'sms', 'other'];

const FACTOR_TITLES: Record<Exclude<DuoFactorKind, 'other'>, TranslationKey> = {
  push: 'auth.duo.push',
  phone: 'auth.duo.phone',
  sms: 'auth.duo.sms',
};

const SshAuthPromptModal: React.FC<SshAuthPromptModalProps> = ({
  prompt,
  waitingFor,
  onSubmit,
  onCancel,
}) => {
  const { t } = useTranslation();
  const [values, setValues] = useState<string[]>(() => prompt?.prompts.map(() => '') ?? []);
  const [passcode, setPasscode] = useState('');

  const [prevPrompt, setPrevPrompt] = useState(prompt);
  if (prevPrompt !== prompt) {
    setPrevPrompt(prompt);
    setValues(prompt?.prompts.map(() => '') ?? []);
    setPasscode('');
  }

  const duo = prompt?.duo ?? null;
  const waiting = prompt === null && waitingFor !== null;
  const isDuo = duo !== null || waiting;

  const submitForm = (event: React.FormEvent) => {
    event.preventDefault();
    if (prompt) onSubmit(values);
  };

  const submitPasscode = (event: React.FormEvent) => {
    event.preventDefault();
    const code = passcode.trim();
    if (code) onSubmit([code], 'passcode');
  };

  const title = isDuo ? t('auth.duo.title') : prompt?.name?.trim() || t('auth.title');
  const description = waiting ? undefined : isDuo ? t('auth.duo.description') : undefined;

  const footer = waiting ? (
    <Button variant="secondary" onClick={onCancel}>
      {t('auth.cancelSignIn')}
    </Button>
  ) : isDuo ? (
    <Button variant="ghost" onClick={onCancel}>
      {t('common.cancel')}
    </Button>
  ) : (
    <>
      <Button variant="ghost" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
      <Button variant="primary" type="submit" form="auth-prompt-form">
        {t('auth.submit')}
      </Button>
    </>
  );

  return (
    <Dialog
      open={prompt !== null || waitingFor !== null}
      onClose={onCancel}
      size="sm"
      title={title}
      description={description}
      footer={footer}
    >
      <AnimatePresence mode="wait" initial={false}>
        {waiting && waitingFor ? (
          <DuoWaiting key="waiting" kind={waitingFor} />
        ) : duo && prompt ? (
          <DuoChooser
            key={`duo-${prompt.sessionId}`}
            duo={duo}
            passcode={passcode}
            onPasscodeChange={setPasscode}
            onChoose={(option, kind) => onSubmit([option], kind)}
            onSubmitPasscode={submitPasscode}
          />
        ) : prompt ? (
          <motion.form
            key="form"
            id="auth-prompt-form"
            className={styles.form}
            onSubmit={submitForm}
            variants={riseVariants}
            initial="hidden"
            animate="visible"
          >
            {prompt.instructions && (
              <Text size="sm" tone="muted" className={styles.instructions}>
                {prompt.instructions}
              </Text>
            )}
            {prompt.prompts.map((field, index) => (
              <Field key={`${field.prompt}-${index}`} label={field.prompt}>
                <Input
                  type={field.echo ? 'text' : 'password'}
                  data-autofocus={index === 0 ? true : undefined}
                  value={values[index] ?? ''}
                  onChange={(event) =>
                    setValues((previous) =>
                      previous.map((value, valueIndex) =>
                        valueIndex === index ? event.target.value : value,
                      ),
                    )
                  }
                />
              </Field>
            ))}
          </motion.form>
        ) : null}
      </AnimatePresence>
    </Dialog>
  );
};

interface DuoChooserProps {
  duo: DuoChallenge;
  passcode: string;
  onPasscodeChange: (value: string) => void;
  onChoose: (option: string, kind: DuoFactorKind) => void;
  onSubmitPasscode: (event: React.FormEvent) => void;
}

function DuoChooser({
  duo,
  passcode,
  onPasscodeChange,
  onChoose,
  onSubmitPasscode,
}: DuoChooserProps) {
  const { t } = useTranslation();
  const factors = [...duo.factors].sort(
    (a, b) => FACTOR_ORDER.indexOf(a.kind) - FACTOR_ORDER.indexOf(b.kind),
  );
  const factorTitle = (kind: DuoFactorKind, option: string) =>
    kind === 'other' ? t('auth.duo.other', { option }) : t(FACTOR_TITLES[kind]);

  return (
    <motion.div
      className={styles.duo}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
    >
      {factors.length > 0 && (
        <div className={styles.factors} role="group" aria-label={t('auth.duo.title')}>
          {factors.map((factor, index) => {
            const Icon = FACTOR_ICONS[factor.kind];
            return (
              <motion.button
                key={factor.option}
                type="button"
                className={styles.factor}
                data-autofocus={index === 0 ? true : undefined}
                onClick={() => onChoose(factor.option, factor.kind)}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0, transition: { delay: 0.05 * index } }}
                whileTap={{ scale: 0.98 }}
              >
                <Icon className={styles.factorIcon} aria-hidden />
                <span className={styles.factorText}>
                  <Text weight="medium">{factorTitle(factor.kind, factor.option)}</Text>
                  <Text size="xs" tone="subtle" truncate>
                    {factor.label}
                  </Text>
                </span>
              </motion.button>
            );
          })}
        </div>
      )}
      {duo.acceptsPasscode && (
        <form className={styles.passcode} onSubmit={onSubmitPasscode}>
          <Field
            label={t('auth.duo.passcode')}
            helper={factors.length > 0 ? t('auth.duo.orPasscode') : undefined}
          >
            <Input
              inputMode="numeric"
              mono
              placeholder={t('auth.duo.passcodePlaceholder')}
              data-autofocus={factors.length === 0 ? true : undefined}
              value={passcode}
              onChange={(event) => onPasscodeChange(event.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" disabled={!passcode.trim()}>
            {t('auth.duo.verify')}
          </Button>
        </form>
      )}
    </motion.div>
  );
}

const WAIT_COPY: Record<AuthWaitKind, TranslationKey> = {
  push: 'auth.duo.waitPush',
  phone: 'auth.duo.waitPhone',
  sms: 'auth.duo.waitSms',
  passcode: 'auth.duo.waitPasscode',
  other: 'auth.duo.waitOther',
};

function DuoWaiting({ kind }: { kind: AuthWaitKind }) {
  const { t } = useTranslation();
  const Icon = kind === 'passcode' ? LuKeyRound : FACTOR_ICONS[kind];
  return (
    <motion.div
      className={styles.waiting}
      role="status"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
    >
      <motion.span
        className={styles.waitingIcon}
        animate={{ y: [0, -4, 0] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <Icon aria-hidden />
      </motion.span>
      <Stack gap={1} align="center">
        <Text size="lg" weight="semibold">
          {t(WAIT_COPY[kind])}
        </Text>
        <Text size="sm" tone="subtle" className={styles.waitingHint}>
          {t('auth.duo.waitHint')}
        </Text>
      </Stack>
      <Row gap={2}>
        <Spinner size="sm" />
        <Text size="sm" tone="muted">
          {t('auth.duo.waiting')}
        </Text>
      </Row>
    </motion.div>
  );
}

export default SshAuthPromptModal;
