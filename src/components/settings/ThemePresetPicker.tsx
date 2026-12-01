import type { UiPalette, UiThemePreset } from '../../types/uiTheme';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useTranslation } from '../../store/useLocaleStore';
import { Row, Spinner } from '../../ui';
import { ChoiceGrid } from './ChoiceGrid';
import { SettingsNote } from './SettingsLayout';
import { usePresetPalettes, type PresetPaletteState } from './usePresetPalettes';
import styles from './ThemePresetPicker.module.css';

const NO_PRESETS: UiThemePreset[] = [];

/** Grid of interface theme presets, each previewed in the current mode. */
export function ThemePresetPicker() {
  const { t } = useTranslation();
  const catalogue = useAppearanceStore((state) => state.catalogue);
  const presetId = useAppearanceStore((state) => state.preferences.presetId);
  const contrast = useAppearanceStore((state) => state.preferences.contrast);
  const primary = useAppearanceStore((state) => state.preferences.primary);
  const resolvedMode = useAppearanceStore((state) => state.resolvedMode);
  const update = useAppearanceStore((state) => state.update);
  const presets = catalogue?.presets ?? NO_PRESETS;
  const palettes = usePresetPalettes(presets, resolvedMode, contrast, primary);

  if (!catalogue) {
    return (
      <Row gap={2}>
        <Spinner size="sm" />
        <SettingsNote>{t('appearance.theme.loading')}</SettingsNote>
      </Row>
    );
  }

  return (
    <ChoiceGrid
      aria-label={t('appearance.theme.label')}
      value={presetId}
      onChange={(next) => update({ presetId: next })}
      options={presets.map((preset) => ({
        value: preset.id,
        label: preset.name,
        preview: <PresetPreview state={palettes[preset.id]} />,
      }))}
    />
  );
}

/** Tiny window drawn from a preset's tokens; empty while loading or on failure. */
function PresetPreview({ state }: { state: PresetPaletteState | undefined }) {
  if (!state || state === 'error') return null;
  const palette: UiPalette = state;
  const color = (token: string): string | undefined => palette[token];
  return (
    <span
      className={styles.window}
      data-testid="preset-preview"
      style={{ background: color('bg-app') }}
    >
      <span
        className={styles.sidebar}
        style={{ background: color('bg-surface'), borderColor: color('border') }}
      >
        <span className={styles.navLine} style={{ background: color('text-muted') }} />
        <span className={styles.navLine} style={{ background: color('text-subtle') }} />
        <span className={styles.navLine} style={{ background: color('text-subtle') }} />
      </span>
      <span className={styles.main}>
        <span className={styles.title} style={{ background: color('text') }} />
        <span className={styles.line} style={{ background: color('text-muted') }} />
        <span className={styles.lineShort} style={{ background: color('text-muted') }} />
        <span className={styles.actions}>
          <span className={styles.button} style={{ background: color('primary') }} />
          <span className={styles.accent} style={{ background: color('brand') }} />
        </span>
      </span>
    </span>
  );
}
