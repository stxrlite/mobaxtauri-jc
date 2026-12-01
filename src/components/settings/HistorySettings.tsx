import { LuHistory } from 'react-icons/lu';
import type { TranslationKey } from '../../i18n/en';
import { useSessionStore, type ConnectionHistoryEntry } from '../../store/useSessionStore';
import { useTranslation } from '../../store/useLocaleStore';
import { Badge, Button, EmptyState, Row, Text, type BadgeTone } from '../../ui';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import styles from './settings.module.css';

type HistoryStatus = ConnectionHistoryEntry['status'];

const STATUS_LABELS: Record<HistoryStatus, TranslationKey> = {
  connected: 'settings.history.connected',
  failed: 'settings.history.failed',
  disconnected: 'settings.history.disconnected',
};

const STATUS_TONES: Record<HistoryStatus, BadgeTone> = {
  connected: 'success',
  failed: 'danger',
  disconnected: 'warning',
};

export default function HistorySettings() {
  const { t } = useTranslation();
  const history = useSessionStore((state) => state.connectionHistory);
  const clearHistory = useSessionStore((state) => state.clearConnectionHistory);

  return (
    <SettingsSection
      title={t('settings.history.heading')}
      description={t('settings.history.description')}
    >
      <SettingsCard
        title={t('settings.history.recent')}
        actions={
          <Button size="sm" variant="ghost" onClick={clearHistory} disabled={!history.length}>
            {t('settings.history.clear')}
          </Button>
        }
      >
        {history.length === 0 ? (
          <EmptyState compact icon={LuHistory} title={t('settings.history.empty')} />
        ) : (
          <ul className={styles.list}>
            {history.map((entry) => (
              <li key={entry.id} className={styles.listItem}>
                <div className={styles.listText}>
                  <Row gap={2} justify="between">
                    <Text weight="medium" truncate>
                      {entry.sessionName}
                    </Text>
                    <Badge tone={STATUS_TONES[entry.status]}>
                      {t(STATUS_LABELS[entry.status])}
                    </Badge>
                  </Row>
                  <Text size="xs" tone="subtle">
                    {new Date(entry.timestamp).toLocaleString()}
                    {entry.host ? ` · ${entry.host}` : ''}
                  </Text>
                  {entry.message && (
                    <Text size="xs" tone="danger" className={styles.breakAll}>
                      {entry.message}
                    </Text>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsCard>
    </SettingsSection>
  );
}
