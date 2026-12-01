import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LuMonitor, LuMoon, LuRotateCcw, LuSun } from 'react-icons/lu';
import { LOCALES, type Locale } from '../../i18n';
import type { TranslationKey } from '../../i18n/en';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useTranslation } from '../../store/useLocaleStore';
import type { UiPrimaryStyle } from '../../types/uiTheme';
import {
  Button,
  Field,
  Row,
  SegmentedControl,
  Select,
  Slider,
  Switch,
  Text,
  tweenBase,
  type SegmentOption,
} from '../../ui';
import {
  FONT_SCALES,
  type ColorModePreference,
  type DensityPreference,
  type MotionPreference,
  type RadiusPreference,
  type UiFontPreference,
} from '../../utils/appearance';
import { AccentPicker } from './AccentPicker';
import { AppearancePreview } from './AppearancePreview';
import { SettingsCard, SettingsSection } from './SettingsLayout';
import { ThemePresetPicker } from './ThemePresetPicker';
import settingsStyles from './settings.module.css';
import styles from './AppearanceSettings.module.css';

type FontStep = 's' | 'm' | 'l' | 'xl';

/** Same order as FONT_SCALES. */
const FONT_STEPS: { value: FontStep; label: TranslationKey; name: TranslationKey }[] = [
  { value: 's', label: 'appearance.fontSize.s', name: 'appearance.fontSize.small' },
  { value: 'm', label: 'appearance.fontSize.m', name: 'appearance.fontSize.medium' },
  { value: 'l', label: 'appearance.fontSize.l', name: 'appearance.fontSize.large' },
  { value: 'xl', label: 'appearance.fontSize.xl', name: 'appearance.fontSize.extraLarge' },
];

const RADIUS_OPTIONS: { value: RadiusPreference; label: TranslationKey }[] = [
  { value: 'none', label: 'appearance.radius.none' },
  { value: 'small', label: 'appearance.radius.small' },
  { value: 'medium', label: 'appearance.radius.medium' },
  { value: 'large', label: 'appearance.radius.large' },
];

const DENSITY_OPTIONS: { value: DensityPreference; label: TranslationKey }[] = [
  { value: 'compact', label: 'appearance.density.compact' },
  { value: 'comfortable', label: 'appearance.density.comfortable' },
  { value: 'spacious', label: 'appearance.density.spacious' },
];

const MOTION_OPTIONS: { value: MotionPreference; label: TranslationKey }[] = [
  { value: 'system', label: 'appearance.motion.system' },
  { value: 'full', label: 'appearance.motion.full' },
  { value: 'reduced', label: 'appearance.motion.reduced' },
  { value: 'off', label: 'appearance.motion.off' },
];

/** Tint applied when custom tint starts from an untinted preset, so the hue shows. */
const STARTING_TINT = 30;

const HUE_TRACK = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
  .map((hue) => `hsl(${hue} 70% 55%)`)
  .join(', ')})`;

export default function AppearanceSettings() {
  const { t } = useTranslation();
  const reset = useAppearanceStore((state) => state.reset);
  return (
    <SettingsSection title={t('appearance.heading')} description={t('appearance.description')}>
      <AppearancePreview />
      <ColorSettings />
      <SurfaceSettings />
      <LayoutSettings />
      <BehaviorSettings />
      <Row justify="end">
        <Button variant="secondary" icon={LuRotateCcw} onClick={reset}>
          {t('appearance.reset')}
        </Button>
      </Row>
    </SettingsSection>
  );
}

/** A labelled block for controls too wide for a horizontal row. */
function SettingBlock({
  label,
  helper,
  children,
}: {
  label: string;
  helper?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.block}>
      <div className={styles.blockText}>
        <Text weight="medium">{label}</Text>
        {helper && (
          <Text size="xs" tone="subtle">
            {helper}
          </Text>
        )}
      </div>
      {children}
    </div>
  );
}

function ColorSettings() {
  const { t } = useTranslation();
  const preferences = useAppearanceStore((state) => state.preferences);
  const catalogue = useAppearanceStore((state) => state.catalogue);
  const resolvedMode = useAppearanceStore((state) => state.resolvedMode);
  const update = useAppearanceStore((state) => state.update);
  const preset = catalogue?.presets.find((entry) => entry.id === preferences.presetId);

  const modeOptions: SegmentOption<ColorModePreference>[] = [
    { value: 'system', label: t('appearance.mode.system'), icon: LuMonitor },
    { value: 'light', label: t('appearance.mode.light'), icon: LuSun },
    { value: 'dark', label: t('appearance.mode.dark'), icon: LuMoon },
  ];

  return (
    <SettingsCard title={t('appearance.group.color')} rows>
      <Field orientation="horizontal" label={t('appearance.mode.label')}>
        <SegmentedControl
          aria-label={t('appearance.mode.label')}
          size="sm"
          value={preferences.mode}
          onChange={(mode) => update({ mode })}
          options={modeOptions}
        />
      </Field>
      <SettingBlock label={t('appearance.theme.label')} helper={t('appearance.theme.helper')}>
        <ThemePresetPicker />
      </SettingBlock>
      <SettingBlock label={t('appearance.accent.label')} helper={t('appearance.accent.helper')}>
        <AccentPicker
          accent={preferences.accent}
          presetAccent={preset?.accent}
          swatches={catalogue?.accents ?? []}
          mode={resolvedMode}
          onChange={(accent) => update({ accent })}
        />
      </SettingBlock>
      <Field
        orientation="horizontal"
        label={t('appearance.primary.label')}
        helper={t('appearance.primary.helper')}
      >
        <SegmentedControl<UiPrimaryStyle>
          aria-label={t('appearance.primary.label')}
          size="sm"
          value={preferences.primary}
          onChange={(primary) => update({ primary })}
          options={[
            { value: 'mono', label: t('appearance.primary.mono') },
            { value: 'accent', label: t('appearance.primary.accent') },
          ]}
        />
      </Field>
    </SettingsCard>
  );
}

function SliderRow({
  label,
  helper,
  value,
  min,
  max,
  unit = '',
  trackBackground,
  onChange,
}: {
  label: string;
  helper?: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  trackBackground?: string;
  onChange: (value: number) => void;
}) {
  return (
    <Field orientation="horizontal" label={label} helper={helper}>
      <div className={styles.sliderControl}>
        <Slider
          aria-label={label}
          className={styles.slider}
          value={value}
          min={min}
          max={max}
          trackBackground={trackBackground}
          formatValue={(next) => `${next}${unit}`}
          onChange={onChange}
        />
        <Text size="sm" tone="muted" tabular className={styles.readout}>
          {value}
          {unit}
        </Text>
      </div>
    </Field>
  );
}

function SurfaceSettings() {
  const { t } = useTranslation();
  const preferences = useAppearanceStore((state) => state.preferences);
  const catalogue = useAppearanceStore((state) => state.catalogue);
  const update = useAppearanceStore((state) => state.update);
  const preset = catalogue?.presets.find((entry) => entry.id === preferences.presetId);
  const customTint = preferences.hue !== null || preferences.tint !== null;
  const hue = preferences.hue ?? Math.round(preset?.hue ?? 0);
  const tint = preferences.tint ?? preset?.tint ?? 0;

  const toggleTint = (enabled: boolean) => {
    if (!enabled) {
      update({ hue: null, tint: null });
      return;
    }
    const presetTint = preset?.tint ?? 0;
    update({ hue, tint: presetTint > 0 ? presetTint : STARTING_TINT });
  };

  return (
    <SettingsCard title={t('appearance.group.surfaces')} rows>
      <SliderRow
        label={t('appearance.contrast.label')}
        helper={t('appearance.contrast.helper')}
        value={preferences.contrast}
        min={0}
        max={100}
        onChange={(contrast) => update({ contrast })}
      />
      <Field
        orientation="horizontal"
        label={t('appearance.tint.label')}
        helper={t('appearance.tint.helper')}
      >
        <Switch checked={customTint} onCheckedChange={toggleTint} />
      </Field>
      <AnimatePresence initial={false}>
        {customTint && (
          <motion.div
            key="tint"
            data-reveal
            className={styles.reveal}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={tweenBase}
          >
            <div className={styles.revealBody}>
              <SliderRow
                label={t('appearance.tint.hue')}
                value={hue}
                min={0}
                max={359}
                unit="°"
                trackBackground={HUE_TRACK}
                onChange={(next) => update({ hue: next, tint })}
              />
              <SliderRow
                label={t('appearance.tint.strength')}
                value={tint}
                min={0}
                max={100}
                onChange={(next) => update({ hue, tint: next })}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </SettingsCard>
  );
}

function LayoutSettings() {
  const { t } = useTranslation();
  const preferences = useAppearanceStore((state) => state.preferences);
  const update = useAppearanceStore((state) => state.update);
  const fontIndex = FONT_SCALES.findIndex((scale) => scale === preferences.fontScale);
  const fontStep = FONT_STEPS[fontIndex >= 0 ? fontIndex : 1].value;

  return (
    <SettingsCard title={t('appearance.group.layout')} rows>
      <Field orientation="horizontal" label={t('appearance.radius.label')}>
        <SegmentedControl<RadiusPreference>
          aria-label={t('appearance.radius.label')}
          size="sm"
          value={preferences.radius}
          onChange={(radius) => update({ radius })}
          options={RADIUS_OPTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
        />
      </Field>
      <Field
        orientation="horizontal"
        label={t('appearance.density.label')}
        helper={t('appearance.density.helper')}
      >
        <SegmentedControl<DensityPreference>
          aria-label={t('appearance.density.label')}
          size="sm"
          value={preferences.density}
          onChange={(density) => update({ density })}
          options={DENSITY_OPTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
        />
      </Field>
      <Field
        orientation="horizontal"
        label={t('appearance.fontSize.label')}
        helper={t('appearance.fontSize.helper')}
      >
        <SegmentedControl<FontStep>
          aria-label={t('appearance.fontSize.label')}
          size="sm"
          value={fontStep}
          onChange={(step) =>
            update({ fontScale: FONT_SCALES[FONT_STEPS.findIndex((s) => s.value === step)] })
          }
          options={FONT_STEPS.map(({ value, label, name }) => ({
            value,
            label: t(label),
            ariaLabel: t(name),
          }))}
        />
      </Field>
      <Field orientation="horizontal" label={t('appearance.uiFont.label')}>
        <SegmentedControl<UiFontPreference>
          aria-label={t('appearance.uiFont.label')}
          size="sm"
          value={preferences.uiFont}
          onChange={(uiFont) => update({ uiFont })}
          options={[
            { value: 'inter', label: t('appearance.uiFont.inter') },
            { value: 'system', label: t('appearance.uiFont.system') },
          ]}
        />
      </Field>
    </SettingsCard>
  );
}

function BehaviorSettings() {
  const { t, locale, setLocale } = useTranslation();
  const motionPreference = useAppearanceStore((state) => state.preferences.motion);
  const update = useAppearanceStore((state) => state.update);

  return (
    <SettingsCard title={t('appearance.group.behavior')} rows>
      <Field
        orientation="horizontal"
        label={t('appearance.motion.label')}
        helper={t('appearance.motion.helper')}
      >
        <SegmentedControl<MotionPreference>
          aria-label={t('appearance.motion.label')}
          size="sm"
          value={motionPreference}
          onChange={(motion) => update({ motion })}
          options={MOTION_OPTIONS.map(({ value, label }) => ({ value, label: t(label) }))}
        />
      </Field>
      <Field
        orientation="horizontal"
        label={t('appearance.language.label')}
        helper={t('appearance.language.helper')}
      >
        <Select<Locale>
          className={settingsStyles.controlMd}
          value={locale}
          onChange={setLocale}
          options={LOCALES.map((option) => ({ value: option.id, label: option.label }))}
        />
      </Field>
    </SettingsCard>
  );
}
