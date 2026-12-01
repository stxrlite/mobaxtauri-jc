import { useState } from 'react';
import { LuRotateCcw } from 'react-icons/lu';
import type { TranslationKey } from '../../i18n/en';
import { useTranslation } from '../../store/useLocaleStore';
import { Button, Field, Input, Row, Spacer, cx } from '../../ui';
import {
  DEFAULT_SHORTCUTS,
  loadKeyboardShortcuts,
  saveKeyboardShortcuts,
  shortcutFromEvent,
  type KeyboardShortcuts,
  type ShortcutAction,
} from '../../utils/keyboardShortcuts';
import { SettingsCard, SettingsNote, SettingsSection } from './SettingsLayout';
import styles from './settings.module.css';
import shortcutStyles from './ShortcutSettings.module.css';

const SHORTCUT_NAMES: Record<ShortcutAction, TranslationKey> = {
  newSession: 'shortcut.newSession',
  closeTab: 'shortcut.closeTab',
  nextTab: 'shortcut.nextTab',
  previousTab: 'shortcut.previousTab',
  sessionSearch: 'shortcut.sessionSearch',
  commandPalette: 'shortcut.commandPalette',
  settings: 'shortcut.settings',
};

const ACTIONS = Object.keys(SHORTCUT_NAMES) as ShortcutAction[];

export default function ShortcutSettings() {
  const { t } = useTranslation();
  const [shortcuts, setShortcuts] = useState<KeyboardShortcuts>(loadKeyboardShortcuts);
  const [recording, setRecording] = useState<ShortcutAction | null>(null);

  const updateShortcut = (action: ShortcutAction, shortcut: string) => {
    const updated = { ...shortcuts, [action]: shortcut };
    setShortcuts(updated);
    saveKeyboardShortcuts(updated);
    setRecording(null);
  };

  const resetShortcuts = () => {
    setShortcuts(DEFAULT_SHORTCUTS);
    saveKeyboardShortcuts(DEFAULT_SHORTCUTS);
    setRecording(null);
  };

  const hasDuplicates = new Set(Object.values(shortcuts)).size !== Object.keys(shortcuts).length;

  return (
    <SettingsSection
      title={t('settings.shortcuts.heading')}
      description={t('settings.shortcuts.hint')}
    >
      <SettingsCard rows>
        {ACTIONS.map((action) => {
          const duplicate = Object.entries(shortcuts).some(
            ([otherAction, value]) => otherAction !== action && value === shortcuts[action],
          );
          return (
            <Field key={action} orientation="horizontal" label={t(SHORTCUT_NAMES[action])}>
              <Input
                size="sm"
                mono
                readOnly
                className={cx(
                  styles.controlMd,
                  shortcutStyles.recorder,
                  duplicate && shortcutStyles.duplicate,
                  recording === action && shortcutStyles.recording,
                )}
                value={recording === action ? t('settings.shortcuts.pressKeys') : shortcuts[action]}
                onClick={() => setRecording(action)}
                onBlur={() => setRecording(null)}
                onKeyDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.key === 'Escape') {
                    setRecording(null);
                    return;
                  }
                  const shortcut = shortcutFromEvent(event);
                  if (shortcut) updateShortcut(action, shortcut);
                }}
              />
            </Field>
          );
        })}
      </SettingsCard>
      <Row justify="between" align="start" gap={4}>
        {hasDuplicates ? (
          <SettingsNote tone="warning">{t('settings.shortcuts.duplicate')}</SettingsNote>
        ) : (
          <Spacer />
        )}
        <Button size="sm" variant="secondary" icon={LuRotateCcw} onClick={resetShortcuts}>
          {t('settings.shortcuts.reset')}
        </Button>
      </Row>
    </SettingsSection>
  );
}
