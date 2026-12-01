import { useEffect, useState } from 'react';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useTerminalAppearanceStore } from '../../store/useTerminalAppearanceStore';
import { useTranslation } from '../../store/useLocaleStore';
import type { TerminalCursorStyle, TerminalFontWeight } from '../../types/terminalTheme';
import { Field, Input, Row, SegmentedControl, Spinner, Switch, Text } from '../../ui';
import { resolveTerminalTheme } from '../../utils/terminalAppearance';
import { ChoiceGrid, type ChoiceOption } from './ChoiceGrid';
import { SettingsCard, SettingsNote, SettingsSection } from './SettingsLayout';
import { TerminalThemePreview } from './TerminalThemePreview';
import styles from './settings.module.css';

/** Radio value for following the app's light or dark mode. */
const MATCH_APP = '';

export default function TerminalSettings() {
  const { t } = useTranslation();
  const themes = useTerminalAppearanceStore((state) => state.themes);
  const isLoadingThemes = useTerminalAppearanceStore((state) => state.isLoadingThemes);
  const selectedThemeId = useTerminalAppearanceStore((state) => state.selectedThemeId);
  const fetchThemes = useTerminalAppearanceStore((state) => state.fetchThemes);
  const selectTheme = useTerminalAppearanceStore((state) => state.selectTheme);
  const resolvedMode = useAppearanceStore((state) => state.resolvedMode);

  useEffect(() => {
    void fetchThemes();
  }, [fetchThemes]);

  const options: ChoiceOption<string>[] = [
    {
      value: MATCH_APP,
      label: t('terminal.theme.matchApp'),
      preview: <TerminalThemePreview theme={resolveTerminalTheme(themes, null, resolvedMode)} />,
    },
    ...themes.map((theme) => ({
      value: theme.id,
      label: theme.name,
      preview: <TerminalThemePreview theme={theme} />,
    })),
  ];

  return (
    <SettingsSection title={t('terminal.heading')} description={t('settings.terminal.description')}>
      <SettingsCard title={t('terminal.theme.label')}>
        {isLoadingThemes && themes.length === 0 ? (
          <Row gap={2}>
            <Spinner size="sm" />
            <SettingsNote>{t('terminal.theme.loading')}</SettingsNote>
          </Row>
        ) : (
          <ChoiceGrid
            aria-label={t('settings.terminal.colorThemeAria')}
            minItemWidth="150px"
            value={selectedThemeId ?? MATCH_APP}
            onChange={(value) => selectTheme(value || null)}
            options={options}
          />
        )}
      </SettingsCard>
      <TerminalFontSettings />
      <TerminalCursorSettings />
      <SettingsNote>{t('terminal.applyNote')}</SettingsNote>
    </SettingsSection>
  );
}

function TerminalCursorSettings() {
  const { t } = useTranslation();
  const cursor = useTerminalAppearanceStore((state) => state.cursorPreferences);
  const update = useTerminalAppearanceStore((state) => state.updateCursorPreferences);

  return (
    <SettingsCard title={t('terminal.cursor.heading')} rows>
      <Field orientation="horizontal" label={t('terminal.cursor.style')}>
        <SegmentedControl<TerminalCursorStyle>
          aria-label={t('terminal.cursor.style')}
          size="sm"
          value={cursor.style}
          onChange={(style) => update({ style })}
          options={[
            { value: 'block', label: t('terminal.cursor.block') },
            { value: 'bar', label: t('terminal.cursor.bar') },
            { value: 'underline', label: t('terminal.cursor.underline') },
          ]}
        />
      </Field>
      <Field orientation="horizontal" label={t('terminal.cursor.blink')}>
        <Switch checked={cursor.blink} onCheckedChange={(blink) => update({ blink })} />
      </Field>
      <Field
        orientation="horizontal"
        label={t('terminal.cursor.trail')}
        helper={t('terminal.cursor.trailHelper')}
      >
        <Switch checked={cursor.trail} onCheckedChange={(trail) => update({ trail })} />
      </Field>
      <Field
        orientation="horizontal"
        label={t('terminal.cursor.smoothScroll')}
        helper={t('terminal.cursor.smoothScrollHelper')}
      >
        <Switch
          checked={cursor.smoothScroll}
          onCheckedChange={(smoothScroll) => update({ smoothScroll })}
        />
      </Field>
    </SettingsCard>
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
