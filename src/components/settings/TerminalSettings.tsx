import { useEffect, useState } from 'react';
import { useTerminalAppearanceStore } from '../../store/useTerminalAppearanceStore';
import { useTranslation } from '../../store/useLocaleStore';
import type { TerminalFontWeight } from '../../types/terminalTheme';
import { Field, Input, SegmentedControl, Select, Text } from '../../ui';
import { SettingsCard, SettingsNote, SettingsSection } from './SettingsLayout';
import styles from './settings.module.css';

export default function TerminalSettings() {
  const { t } = useTranslation();
  const themes = useTerminalAppearanceStore((state) => state.themes);
  const isLoadingThemes = useTerminalAppearanceStore((state) => state.isLoadingThemes);
  const selectedThemeId = useTerminalAppearanceStore((state) => state.selectedThemeId);
  const fetchThemes = useTerminalAppearanceStore((state) => state.fetchThemes);
  const selectTheme = useTerminalAppearanceStore((state) => state.selectTheme);

  useEffect(() => {
    void fetchThemes();
  }, [fetchThemes]);

  return (
    <SettingsSection title={t('terminal.heading')} description={t('settings.terminal.description')}>
      <SettingsCard rows>
        <Field orientation="horizontal" label={t('terminal.theme.label')}>
          <Select
            className={styles.controlLg}
            aria-label={t('settings.terminal.colorThemeAria')}
            value={selectedThemeId ?? ''}
            onChange={(value) => selectTheme(value || null)}
            disabled={isLoadingThemes && themes.length === 0}
            options={[
              { value: '', label: t('terminal.theme.matchApp') },
              ...themes.map((theme) => ({ value: theme.id, label: theme.name })),
            ]}
          />
        </Field>
      </SettingsCard>
      <TerminalFontSettings />
      <SettingsNote>{t('terminal.applyNote')}</SettingsNote>
    </SettingsSection>
  );
}

function TerminalFontSettings() {
  const { t } = useTranslation();
  const fontPreferences = useTerminalAppearanceStore((state) => state.fontPreferences);
  const updateFontPreferences = useTerminalAppearanceStore((state) => state.updateFontPreferences);
  const [scrollback, setScrollback] = useState(
    () => localStorage.getItem('terminal-scrollback') || '10000',
  );

  const saveScrollback = (value: string) => {
    setScrollback(value);
    localStorage.setItem('terminal-scrollback', value);
  };

  return (
    <SettingsCard title={t('terminal.font.heading')} rows>
      <Field orientation="horizontal" label={t('terminal.fontFamily')}>
        <Input
          className={styles.controlLg}
          mono
          value={fontPreferences.family}
          onChange={(event) => updateFontPreferences({ family: event.target.value })}
          placeholder={t('settings.terminal.fontFamilyPlaceholder')}
        />
      </Field>
      <Field orientation="horizontal" label={t('terminal.fontSize')}>
        <Input
          className={styles.controlSm}
          type="number"
          min={8}
          max={32}
          value={fontPreferences.size}
          onChange={(event) => updateFontPreferences({ size: Number(event.target.value) })}
          trailing={<Text tone="subtle">px</Text>}
        />
      </Field>
      <Field orientation="horizontal" label={t('terminal.lineHeight')}>
        <Input
          className={styles.controlSm}
          type="number"
          min={1}
          max={2}
          step={0.1}
          value={fontPreferences.lineHeight}
          onChange={(event) => updateFontPreferences({ lineHeight: Number(event.target.value) })}
        />
      </Field>
      <Field orientation="horizontal" label={t('terminal.weight')}>
        <SegmentedControl<TerminalFontWeight>
          aria-label={t('settings.terminal.fontWeightAria')}
          size="sm"
          value={fontPreferences.weight}
          onChange={(weight) => updateFontPreferences({ weight })}
          options={[
            { value: 'normal', label: t('terminal.weight.normal') },
            { value: 'bold', label: t('terminal.weight.bold') },
          ]}
        />
      </Field>
      <Field orientation="horizontal" label={t('terminal.scrollback')}>
        <Input
          className={styles.controlMd}
          type="number"
          min={1000}
          max={200000}
          step={1000}
          value={scrollback}
          onChange={(event) => saveScrollback(event.target.value)}
          trailing={<Text tone="subtle">{t('settings.terminal.lines')}</Text>}
        />
      </Field>
    </SettingsCard>
  );
}
