import { useTranslation } from '../../store/useLocaleStore';
import { Heading, Logo, Stack, Text } from '../../ui';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import styles from './AboutSettings.module.css';

interface AboutSettingsProps {
  /** Version label such as `v1.2.3`, owned by SettingsModal for the release script. */
  version: string;
}

export default function AboutSettings({ version }: AboutSettingsProps) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t('settings.tab.about')} description={t('settings.about.description')}>
      <SettingsCard className={styles.card}>
        <Stack gap={4} align="center" className={styles.body}>
          <Logo size={48} />
          <Stack gap={1} align="center">
            <Heading level={3} size="2xl">
              MobaXTauri
            </Heading>
            <Text tone="muted" mono tabular>
              {version}
            </Text>
          </Stack>
          <Text size="sm" tone="subtle">
            {t('settings.about.madeWith')}
          </Text>
        </Stack>
      </SettingsCard>
    </SettingsSection>
  );
}
