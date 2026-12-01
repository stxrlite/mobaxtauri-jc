import { LuMonitor, LuMoon, LuSun } from 'react-icons/lu';
import { LOCALES, type Locale } from '../../i18n';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useTranslation } from '../../store/useLocaleStore';
import { Field, SegmentedControl, Select } from '../../ui';
import type { ColorModePreference } from '../../utils/appearance';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import styles from './settings.module.css';

export default function AppearanceSettings() {
  const { t, locale, setLocale } = useTranslation();
  const mode = useAppearanceStore((state) => state.preferences.mode);
  const update = useAppearanceStore((state) => state.update);

  return (
    <SettingsSection title={t('appearance.heading')} description={t('appearance.description')}>
      <SettingsCard rows>
        <Field orientation="horizontal" label={t('appearance.mode.label')}>
          <SegmentedControl<ColorModePreference>
            aria-label={t('appearance.mode.label')}
            size="sm"
            value={mode}
            onChange={(next) => update({ mode: next })}
            options={[
              { value: 'system', label: t('appearance.mode.system'), icon: LuMonitor },
              { value: 'light', label: t('appearance.mode.light'), icon: LuSun },
              { value: 'dark', label: t('appearance.mode.dark'), icon: LuMoon },
            ]}
          />
        </Field>
        <Field
          orientation="horizontal"
          label={t('appearance.language.label')}
          helper={t('appearance.language.helper')}
        >
          <Select<Locale>
            className={styles.controlMd}
            value={locale}
            onChange={setLocale}
            options={LOCALES.map((option) => ({ value: option.id, label: option.label }))}
          />
        </Field>
      </SettingsCard>
    </SettingsSection>
  );
}
