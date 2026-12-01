import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import type { TranslationKey } from '../../i18n/en';
import { useCredentialStore } from '../../store/useCredentialStore';
import { useSftpStore } from '../../store/useSftpStore';
import { useTranslation } from '../../store/useLocaleStore';
import { Button, Field, Input, Row, Select, StatusDot, Switch, Text } from '../../ui';
import { AUTO_LOCK_OPTIONS, loadAutoLockMinutes, saveAutoLockMinutes } from '../../utils/idleLock';
import { loadBandwidthLimitKbps } from '../../utils/bandwidthLimit';
import {
  loadReconnectSettings,
  saveReconnectSettings,
  type ReconnectSettings,
} from '../../utils/reconnectPolicy';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import SessionLogsSettings from './SessionLogsSettings';
import TrustedHostsSettings from './TrustedHostsSettings';
import styles from './settings.module.css';

const HEALTH_INTERVALS: { value: string; label: TranslationKey }[] = [
  { value: '0', label: 'ssh.health.off' },
  { value: '2', label: 'ssh.health.2' },
  { value: '5', label: 'ssh.health.5' },
  { value: '15', label: 'ssh.health.15' },
  { value: '60', label: 'ssh.health.60' },
];
const IDLE_CLOSE_MINUTES = ['0', '15', '30', '60'] as const;
const TRANSFER_LIMITS = ['1', '2', '3', '4'] as const;

export default function SshSettings() {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t('settings.tab.ssh')} description={t('settings.ssh.description')}>
      <ConnectionDefaults />
      <ReconnectSettingsCard />
      <TransferSettings />
      <VaultSettings />
      <TrustedHostsSettings />
      <SessionLogsSettings />
    </SettingsSection>
  );
}

function ConnectionDefaults() {
  const { t } = useTranslation();
  const [defaultPort, setDefaultPort] = useState(
    () => localStorage.getItem('ssh-default-port') || '22',
  );
  const [timeout, setTimeoutValue] = useState(() => localStorage.getItem('ssh-timeout') || '15');
  const [healthInterval, setHealthInterval] = useState(
    () => localStorage.getItem('health-interval') || '5',
  );
  const [idleTimeout, setIdleTimeout] = useState(
    () => localStorage.getItem('ssh-idle-timeout') || '0',
  );

  const saveDefaultPort = (value: string) => {
    setDefaultPort(value);
    localStorage.setItem('ssh-default-port', value);
  };

  const saveTimeout = (value: string) => {
    setTimeoutValue(value);
    localStorage.setItem('ssh-timeout', value);
  };

  const saveHealthInterval = (value: string) => {
    setHealthInterval(value);
    localStorage.setItem('health-interval', value);
    void invoke('set_health_interval', { seconds: Number(value) });
  };

  const saveIdleTimeout = (value: string) => {
    setIdleTimeout(value);
    localStorage.setItem('ssh-idle-timeout', value);
    void invoke('ssh_set_idle_timeout', { seconds: Number(value) * 60 });
  };

  return (
    <SettingsCard title={t('ssh.defaults')} rows>
      <Field orientation="horizontal" label={t('ssh.healthInterval')}>
        <Select
          className={styles.controlMd}
          value={healthInterval}
          onChange={saveHealthInterval}
          options={HEALTH_INTERVALS.map(({ value, label }) => ({ value, label: t(label) }))}
        />
      </Field>
      <Field orientation="horizontal" label={t('ssh.idleClose')} helper={t('ssh.idleCloseHelper')}>
        <Select
          className={styles.controlMd}
          value={idleTimeout}
          onChange={saveIdleTimeout}
          options={IDLE_CLOSE_MINUTES.map((value) => ({
            value,
            label:
              value === '0'
                ? t('ssh.idleClose.off')
                : t('ssh.idleClose.minutes', { minutes: value }),
          }))}
        />
      </Field>
      <Field orientation="horizontal" label={t('ssh.defaultPort')}>
        <Input
          className={styles.controlSm}
          type="number"
          min={1}
          max={65535}
          value={defaultPort}
          onChange={(event) => saveDefaultPort(event.target.value)}
        />
      </Field>
      <Field orientation="horizontal" label={t('ssh.connectionTimeout')}>
        <Input
          className={styles.controlMd}
          type="number"
          min={5}
          max={120}
          value={timeout}
          onChange={(event) => saveTimeout(event.target.value)}
          trailing={<Text tone="subtle">{t('ssh.seconds')}</Text>}
        />
      </Field>
    </SettingsCard>
  );
}

function ReconnectSettingsCard() {
  const { t } = useTranslation();
  const [reconnect, setReconnect] = useState<ReconnectSettings>(loadReconnectSettings);

  const updateReconnect = (next: ReconnectSettings) => {
    setReconnect(next);
    saveReconnectSettings(next);
  };

  return (
    <SettingsCard title={t('ssh.reconnect.heading')} rows>
      <Field
        orientation="horizontal"
        label={t('ssh.autoReconnect')}
        helper={t('ssh.autoReconnectHelper')}
      >
        <Switch
          checked={reconnect.enabled}
          onCheckedChange={(enabled) => updateReconnect({ ...reconnect, enabled })}
        />
      </Field>
      <Field
        orientation="horizontal"
        label={t('ssh.autoReconnectMax')}
        helper={t('ssh.autoReconnectMaxHelper')}
      >
        <Input
          className={styles.controlMd}
          type="number"
          min={5}
          max={300}
          value={reconnect.maxDelaySecs}
          disabled={!reconnect.enabled}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (Number.isInteger(value) && value >= 1 && value <= 300) {
              updateReconnect({ ...reconnect, maxDelaySecs: value });
            }
          }}
          trailing={<Text tone="subtle">{t('ssh.seconds')}</Text>}
        />
      </Field>
    </SettingsCard>
  );
}

function TransferSettings() {
  const { t } = useTranslation();
  const transferConcurrency = useSftpStore((state) => state.transferConcurrency);
  const setTransferConcurrency = useSftpStore((state) => state.setTransferConcurrency);
  const setBandwidthLimit = useSftpStore((state) => state.setBandwidthLimit);
  const [bandwidthDraft, setBandwidthDraft] = useState(() => String(loadBandwidthLimitKbps()));

  const commitBandwidth = () => {
    const value = Number(bandwidthDraft);
    if (bandwidthDraft.trim() === '' || !Number.isFinite(value)) {
      setBandwidthDraft(String(loadBandwidthLimitKbps()));
      return;
    }
    void setBandwidthLimit(value).then((applied) => setBandwidthDraft(String(applied)));
  };

  return (
    <SettingsCard title={t('ssh.transfers.heading')} rows>
      <Field
        orientation="horizontal"
        label={t('ssh.transferConcurrency')}
        helper={t('ssh.transferConcurrencyHelper')}
      >
        <Select
          className={styles.controlMd}
          value={String(transferConcurrency)}
          onChange={(value) => void setTransferConcurrency(Number(value))}
          options={TRANSFER_LIMITS.map((value) => ({
            value,
            label: t('ssh.transferConcurrencyValue', { count: value }),
          }))}
        />
      </Field>
      <Field
        orientation="horizontal"
        label={t('ssh.bandwidthLimit')}
        helper={t('ssh.bandwidthLimitHelper')}
      >
        <Input
          className={styles.controlSm}
          type="number"
          min={0}
          max={102400}
          value={bandwidthDraft}
          onChange={(event) => setBandwidthDraft(event.target.value)}
          onBlur={commitBandwidth}
          onKeyDown={(event) => {
            if (event.key === 'Enter') commitBandwidth();
          }}
        />
      </Field>
    </SettingsCard>
  );
}

function VaultSettings() {
  const { t } = useTranslation();
  const [autoLockMinutes, setAutoLockMinutes] = useState(loadAutoLockMinutes);
  const isVaultUnlocked = useCredentialStore((state) => state.isUnlocked);
  const lockVault = useCredentialStore((state) => state.lock);

  return (
    <SettingsCard title={t('ssh.vault.heading')} description={t('ssh.vault.helper')} rows>
      <Field orientation="horizontal" label={t('ssh.vault.autoLock')}>
        <Select
          className={styles.controlMd}
          value={String(autoLockMinutes)}
          onChange={(value) => setAutoLockMinutes(saveAutoLockMinutes(Number(value)))}
          options={AUTO_LOCK_OPTIONS.map((minutes) => ({
            value: String(minutes),
            label: minutes === 0 ? t('ssh.vault.never') : t('ssh.vault.minutes', { minutes }),
          }))}
        />
      </Field>
      <Row justify="between" gap={4}>
        <Row gap={2}>
          <StatusDot status={isVaultUnlocked ? 'connected' : 'idle'} />
          <Text tone={isVaultUnlocked ? 'default' : 'muted'}>
            {isVaultUnlocked ? t('ssh.vault.unlocked') : t('ssh.vault.locked')}
          </Text>
        </Row>
        <Button size="sm" variant="secondary" onClick={() => void lockVault()}>
          {t('ssh.vault.lockNow')}
        </Button>
      </Row>
    </SettingsCard>
  );
}
