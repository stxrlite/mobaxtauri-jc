import React, { useId, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LuFolderOpen } from 'react-icons/lu';
import { open } from '@tauri-apps/plugin-dialog';
import type { TranslationKey } from '../i18n/en';
import { Session, useSessionStore } from '../store/useSessionStore';
import { useCredentialStore, VAULT_MASTER_PASSWORD_REQUIRED } from '../store/useCredentialStore';
import PromptModal from './PromptModal';
import { useTranslation } from '../store/useLocaleStore';
import {
  Button,
  Checkbox,
  Dialog,
  Field,
  Heading,
  Input,
  Row,
  SegmentedControl,
  Select,
  Switch,
  Text,
  cx,
  riseVariants,
  tweenFast,
  type SegmentOption,
  type SelectOption,
} from '../ui';
import styles from './NewSessionModal.module.css';

/** The backend needs the vault master password (no OS keychain). */
const isMasterPasswordRequired = (error: unknown): boolean =>
  String(error).includes(VAULT_MASTER_PASSWORD_REQUIRED);

type AuthMethod = 'password' | 'key' | 'agent';
type TagValue = NonNullable<Session['tag']> | '';
type EnvironmentTag = 'prod' | 'staging' | 'dev';

const ENVIRONMENT_TAGS: EnvironmentTag[] = ['prod', 'staging', 'dev'];

const TAG_LABELS: Record<EnvironmentTag, TranslationKey> = {
  prod: 'session.tag.prod',
  staging: 'session.tag.staging',
  dev: 'session.tag.dev',
};

const TAG_DOTS: Record<EnvironmentTag, string> = {
  prod: styles.dotDanger,
  staging: styles.dotWarning,
  dev: styles.dotSuccess,
};

interface NewSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingSession?: Session;
  /** Pre-fills the form from this session but always creates a new one. */
  duplicateSource?: Session;
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <Heading level={3} size="md" id={headingId}>
        {title}
      </Heading>
      {children}
    </section>
  );
}

const NewSessionModal: React.FC<NewSessionModalProps> = ({
  isOpen,
  onClose,
  editingSession,
  duplicateSource,
}) => {
  const source = duplicateSource ?? editingSession;
  const { t } = useTranslation();
  const formId = useId();
  const [host, setHost] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [usePrivateKey, setUsePrivateKey] = useState(false);
  const [privateKeyPath, setPrivateKeyPath] = useState('');
  const [useAgent, setUseAgent] = useState(false);
  const [allowKeyboardInteractive, setAllowKeyboardInteractive] = useState(true);
  const [jumpSessionId, setJumpSessionId] = useState<string | null>(null);
  const [startupCommand, setStartupCommand] = useState('');
  const [logOutput, setLogOutput] = useState(false);
  const [singleChannel, setSingleChannel] = useState(false);
  const [port, setPort] = useState(() => {
    const saved = localStorage.getItem('ssh-default-port');
    return saved ? parseInt(saved, 10) : 22;
  });
  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [tag, setTag] = useState<'prod' | 'staging' | 'dev' | 'custom' | undefined>(undefined);
  const [savePassword, setSavePassword] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [masterPasswordPrompt, setMasterPasswordPrompt] = useState<{
    sessionId: string;
    secret: string;
  } | null>(null);

  const folders = useSessionStore((state) => state.folders);
  const sessions = useSessionStore((state) => state.sessions);
  const jumpCandidates = sessions.filter(
    (session) => session.type === 'ssh' && !session.ephemeral && session.id !== editingSession?.id,
  );
  const addSession = useSessionStore((state) => state.addSession);
  const updateSession = useSessionStore((state) => state.updateSession);

  // Reset the form during render whenever the dialog opens or the source
  // session (edited or duplicated) changes, the recognized alternative to
  // state-syncing effects.
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const [prevSource, setPrevSource] = useState(source);
  if (prevIsOpen !== isOpen || prevSource !== source) {
    setPrevIsOpen(isOpen);
    setPrevSource(source);
    if (isOpen) {
      setSaveError(null);
      if (source) {
        setHost(source.host || '');
        setUser(source.user || '');
        setPort(source.port || parseInt(localStorage.getItem('ssh-default-port') || '22', 10));
        setName(duplicateSource ? `${source.name} (copy)` : source.name);
        setFolderId(source.folderId || null);
        setTag(source.tag);
        setJumpSessionId(source.jumpSessionId ?? null);
        setUseAgent(source.useAgent ?? false);
        setAllowKeyboardInteractive(source.allowKeyboardInteractive ?? true);
        setUsePrivateKey(!!source.privateKeyPath);
        setPrivateKeyPath(source.privateKeyPath || '');
        setStartupCommand(source.startupCommand || '');
        setLogOutput(source.logOutput ?? false);
        setSingleChannel(source.singleChannel ?? false);
        setSavePassword(duplicateSource ? false : (source.savePassword ?? true));
        setPassword('');
      } else {
        setHost('');
        setUser('');
        setPassword('');
        setPort(parseInt(localStorage.getItem('ssh-default-port') || '22', 10));
        setName('');
        setFolderId(null);
        setTag(undefined);
        setJumpSessionId(null);
        setUseAgent(false);
        setAllowKeyboardInteractive(true);
        setUsePrivateKey(false);
        setPrivateKeyPath('');
        setStartupCommand('');
        setLogOutput(false);
        setSingleChannel(false);
        setSavePassword(true);
      }
    }
  }

  // The agent wins over a key path, matching how the form is submitted.
  const authMethod: AuthMethod = useAgent ? 'agent' : usePrivateKey ? 'key' : 'password';
  const selectAuthMethod = (method: AuthMethod) => {
    setUseAgent(method === 'agent');
    if (method !== 'agent') setUsePrivateKey(method === 'key');
  };

  // Saves the password and finishes the form. `masterPassword` is set when
  // the OS keychain is unavailable and the vault needs its master password;
  // `sessionIdOverride` keeps the generated id stable across the retry.
  const submitForm = async (masterPassword?: string, sessionIdOverride?: string) => {
    // Duplicates always take the create path below, even though the form
    // was pre-filled from the source session.
    if (editingSession && !duplicateSource) {
      let credentialError: string | null = null;
      const shouldSavePassword = savePassword && Boolean(password || editingSession.savePassword);
      try {
        if (savePassword && password) {
          await useCredentialStore
            .getState()
            .saveCredential(editingSession.id, password, masterPassword);
        } else if (!savePassword) {
          await useCredentialStore.getState().deleteCredential(editingSession.id, masterPassword);
        }
      } catch (error) {
        if (!masterPassword && isMasterPasswordRequired(error)) {
          setMasterPasswordPrompt({ sessionId: editingSession.id, secret: password });
          setIsConnecting(false);
          return;
        }
        credentialError = String(error);
      }

      updateSession(editingSession.id, {
        name: name || `${user}@${host}`,
        host,
        user,
        port,
        status: 'disconnected',
        folderId,
        tag,
        useAgent,
        jumpSessionId: jumpSessionId ?? undefined,
        allowKeyboardInteractive,
        privateKeyPath: !useAgent && usePrivateKey && privateKeyPath ? privateKeyPath : undefined,
        startupCommand: startupCommand.trim() || undefined,
        logOutput,
        singleChannel,
        savePassword: shouldSavePassword,
      });
      setIsConnecting(false);
      if (credentialError) {
        setSaveError(`Session details were saved, but the vault failed: ${credentialError}`);
      } else {
        onClose();
      }
      return;
    }

    const sessionId = sessionIdOverride ?? `ssh-${Date.now()}`;
    const shouldSavePassword = savePassword && Boolean(password);

    if (shouldSavePassword) {
      try {
        await useCredentialStore.getState().saveCredential(sessionId, password, masterPassword);
      } catch (error) {
        if (!masterPassword && isMasterPasswordRequired(error)) {
          setMasterPasswordPrompt({ sessionId, secret: password });
          setIsConnecting(false);
          return;
        }
        setSaveError(
          `Password was not saved: ${String(error)}. Retry or disable vault password saving.`,
        );
        setIsConnecting(false);
        return;
      }
    }

    addSession({
      id: sessionId,
      name: name || `${user}@${host}`,
      type: 'ssh',
      host,
      user,
      port,
      status: 'connecting',
      folderId,
      tag,
      useAgent,
      jumpSessionId: jumpSessionId ?? undefined,
      allowKeyboardInteractive,
      privateKeyPath: !useAgent && usePrivateKey && privateKeyPath ? privateKeyPath : undefined,
      startupCommand: startupCommand.trim() || undefined,
      logOutput,
      singleChannel,
      savePassword: shouldSavePassword,
      // Memory-only when the user declined vault saving (persisted stores
      // strip the password field); lets the terminal's own connect use it.
      password: shouldSavePassword ? undefined : password || undefined,
    });

    // The terminal tab owns the connect attempt: it registers its IPC
    // listeners before dialing, so host-key prompts and auth failures are
    // never raced by this modal's own direct ssh_connect (which used to
    // double-connect and lose first-connect host-key prompts).
    setIsConnecting(false);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsConnecting(true);
    setSaveError(null);
    void submitForm();
  };

  const handleMasterPasswordConfirm = (values: Record<string, string>) => {
    const pending = masterPasswordPrompt;
    if (!pending) return;
    setMasterPasswordPrompt(null);
    setIsConnecting(true);
    setSaveError(null);
    void submitForm(values.password, pending.sessionId);
  };

  const browseForKey = async () => {
    const selected = await open({
      multiple: false,
      directory: false,
    });
    if (selected && typeof selected === 'string') {
      setPrivateKeyPath(selected);
    }
  };

  const authOptions: SegmentOption<AuthMethod>[] = [
    { value: 'password', label: t('session.auth.password') },
    { value: 'key', label: t('session.auth.key') },
    { value: 'agent', label: t('session.auth.agent') },
  ];

  const folderOptions: SelectOption<string>[] = [
    { value: '', label: t('session.uncategorized') },
    ...folders.map((folder) => ({ value: folder.id, label: folder.name })),
  ];

  const tagOptions: SelectOption<TagValue>[] = [
    { value: '', label: t('session.tag.none') },
    ...ENVIRONMENT_TAGS.map((value) => ({
      value,
      textValue: t(TAG_LABELS[value]),
      label: (
        <span className={styles.tagOption}>
          <span className={cx(styles.dot, TAG_DOTS[value])} aria-hidden />
          {t(TAG_LABELS[value])}
        </span>
      ),
    })),
  ];

  const jumpOptions: SelectOption<string>[] = [
    { value: '', label: t('session.jumpDirect') },
    ...jumpCandidates.map((candidate) => ({
      value: candidate.id,
      label: candidate.name,
      description: `${candidate.user}@${candidate.host}`,
    })),
  ];

  const title = duplicateSource
    ? t('session.duplicate')
    : editingSession
      ? t('session.edit')
      : t('session.new');

  return (
    <>
      <Dialog
        open={isOpen}
        onClose={onClose}
        size="lg"
        title={title}
        footer={
          <>
            <Button variant="ghost" onClick={onClose} disabled={isConnecting}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" form={formId} loading={isConnecting}>
              {duplicateSource
                ? t('session.create')
                : editingSession
                  ? t('session.saveChanges')
                  : t('session.connect')}
            </Button>
          </>
        }
      >
        <form id={formId} className={styles.form} onSubmit={handleSubmit}>
          {saveError && (
            <div role="alert" className={styles.error}>
              {saveError}
            </div>
          )}

          <FormSection title={t('session.section.connection')}>
            <div className={styles.hostRow}>
              <Field label={t('session.host')} required>
                <Input
                  data-autofocus
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  placeholder={t('session.hostPlaceholder')}
                  required
                />
              </Field>
              <Field label={t('session.port')} required>
                <Input
                  type="number"
                  mono
                  value={port}
                  onChange={(e) => setPort(parseInt(e.target.value))}
                  required
                />
              </Field>
            </div>
            <div className={styles.grid}>
              <Field label={t('session.username')} required>
                <Input
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  placeholder="root"
                  required
                />
              </Field>
              <Field label={t('session.jump')} helper={t('session.jumpHelper')}>
                <Select
                  aria-label={t('session.jumpAria')}
                  value={jumpSessionId ?? ''}
                  onChange={(value) => setJumpSessionId(value || null)}
                  options={jumpOptions}
                />
              </Field>
            </div>
          </FormSection>

          <FormSection title={t('session.section.auth')}>
            <SegmentedControl
              aria-label={t('session.authMethod')}
              fullWidth
              value={authMethod}
              onChange={selectAuthMethod}
              options={authOptions}
            />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={authMethod}
                className={styles.authPanel}
                variants={riseVariants}
                initial="hidden"
                animate="visible"
                exit={{ opacity: 0, transition: tweenFast }}
              >
                {authMethod === 'agent' && (
                  <Text size="sm" tone="muted">
                    {t('session.agentHelper')}
                  </Text>
                )}
                {authMethod === 'key' && (
                  <Row gap={2} align="end">
                    <Field label={t('session.keyPath')} required className={styles.grow}>
                      <Input
                        mono
                        value={privateKeyPath}
                        onChange={(e) => setPrivateKeyPath(e.target.value)}
                        placeholder="/path/to/id_rsa"
                        required
                      />
                    </Field>
                    <Button variant="secondary" icon={LuFolderOpen} onClick={browseForKey}>
                      {t('session.browse')}
                    </Button>
                  </Row>
                )}
                {authMethod === 'password' && (
                  <>
                    <Field
                      label={t('session.password')}
                      helper={
                        editingSession?.savePassword
                          ? t('session.passwordKeep')
                          : t('session.passwordEmpty')
                      }
                    >
                      <Input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </Field>
                    <Checkbox
                      checked={savePassword}
                      onCheckedChange={setSavePassword}
                      label={t('session.savePassword')}
                    />
                  </>
                )}
              </motion.div>
            </AnimatePresence>
            <Switch
              checked={allowKeyboardInteractive}
              onCheckedChange={setAllowKeyboardInteractive}
              label={t('session.allowKbi')}
              description={t('session.allowKbiHelper')}
            />
          </FormSection>

          <FormSection title={t('session.section.organize')}>
            <Field label={t('session.name')}>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('session.namePlaceholder')}
              />
            </Field>
            <div className={styles.grid}>
              <Field label={t('session.folder')}>
                <Select
                  value={folderId ?? ''}
                  onChange={(value) => setFolderId(value || null)}
                  options={folderOptions}
                />
              </Field>
              <Field label={t('session.tag')}>
                <Select
                  value={tag ?? ''}
                  onChange={(value) => setTag(value || undefined)}
                  options={tagOptions}
                />
              </Field>
            </div>
          </FormSection>

          <FormSection title={t('session.section.advanced')}>
            <Field label={t('session.startup')} helper={t('session.startupHelper')}>
              <Input
                mono
                value={startupCommand}
                onChange={(e) => setStartupCommand(e.target.value)}
                placeholder={t('session.startupPlaceholder')}
              />
            </Field>
            <Switch
              checked={logOutput}
              onCheckedChange={setLogOutput}
              label={t('session.logOutput')}
              description={t('session.logOutputHelper')}
            />
            <Switch
              checked={singleChannel}
              onCheckedChange={setSingleChannel}
              label={t('session.singleChannel')}
              description={t('session.singleChannelHelper')}
            />
          </FormSection>
        </form>
      </Dialog>

      <PromptModal
        isOpen={masterPasswordPrompt !== null}
        title={t('session.unlockVault')}
        fields={[
          {
            key: 'password',
            label: t('session.vaultPassword'),
            type: 'password',
            placeholder: t('session.masterPasswordPlaceholder'),
          },
        ]}
        onConfirm={handleMasterPasswordConfirm}
        onClose={() => setMasterPasswordPrompt(null)}
      />
    </>
  );
};

export default NewSessionModal;
