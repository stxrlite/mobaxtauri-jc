import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { motion } from 'motion/react';
import { LuCheck } from 'react-icons/lu';
import { useTranslation } from '../../store/useLocaleStore';
import type { UiAccentSwatch } from '../../types/uiTheme';
import { Input, Tooltip, cx, springSnappy } from '../../ui';
import type { ResolvedColorMode } from '../../utils/appearance';
import { SettingsNote } from './SettingsLayout';
import styles from './AccentPicker.module.css';

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** WCAG relative luminance of a `#rrggbb` color. */
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * Check mark ink for a swatch: the neutral token that is dark on light
 * swatches and light on dark ones, whichever the current mode makes it.
 */
const checkInk = (hex: string, mode: ResolvedColorMode): string => {
  const wantsDarkInk = luminance(hex) > 0.179;
  return wantsDarkInk === (mode === 'light') ? 'var(--color-text)' : 'var(--color-bg-app)';
};

interface AccentPickerProps {
  /** Current override as `#rrggbb`, or null for the preset's own accent. */
  accent: string | null;
  presetAccent: string | undefined;
  swatches: UiAccentSwatch[];
  mode: ResolvedColorMode;
  onChange: (accent: string | null) => void;
}

interface SwatchOption {
  value: string | null;
  label: string;
  color: string | undefined;
}

/** Accent swatches, a preset-default option, and a custom hex field. */
export function AccentPicker({
  accent,
  presetAccent,
  swatches,
  mode,
  onChange,
}: AccentPickerProps) {
  const { t } = useTranslation();
  const errorId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const [draft, setDraft] = useState(accent ?? '');
  const [syncedAccent, setSyncedAccent] = useState(accent);
  if (syncedAccent !== accent) {
    setSyncedAccent(accent);
    setDraft(accent ?? '');
  }

  const current = accent?.toLowerCase() ?? null;
  const options: SwatchOption[] = [
    { value: null, label: t('appearance.accent.default'), color: presetAccent },
    ...swatches.map((swatch) => ({
      value: swatch.color.toLowerCase(),
      label: swatch.name,
      color: swatch.color,
    })),
  ];
  const selectedIndex = options.findIndex((option) => option.value === current);
  const draftInvalid = draft.trim() !== '' && !HEX_COLOR.test(draft.trim());

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    const trimmed = value.trim();
    if (HEX_COLOR.test(trimmed)) onChange(trimmed.toLowerCase());
  };

  return (
    <div className={styles.picker}>
      <div role="radiogroup" aria-label={t('appearance.accent.label')} className={styles.swatches}>
        {options.map((option, index) => {
          const selected = index === selectedIndex;
          const isDefault = option.value === null;
          const swatchStyle: CSSProperties | undefined =
            !isDefault && option.color
              ? { background: option.color, color: checkInk(option.color, mode) }
              : undefined;
          return (
            <Tooltip key={option.value ?? 'preset'} content={option.label}>
              <button
                ref={(element) => {
                  refs.current[index] = element;
                }}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={option.label}
                tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
                className={cx(
                  styles.swatch,
                  isDefault && styles.presetSwatch,
                  selected && styles.selected,
                )}
                style={swatchStyle}
                onClick={() => onChange(option.value)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                {selected ? (
                  <motion.span
                    className={styles.check}
                    initial={{ scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={springSnappy}
                  >
                    <LuCheck aria-hidden />
                  </motion.span>
                ) : (
                  isDefault && (
                    <span className={styles.presetDot} style={{ background: option.color }} />
                  )
                )}
              </button>
            </Tooltip>
          );
        })}
      </div>
      <div className={styles.custom}>
        <Input
          size="sm"
          mono
          className={styles.hex}
          aria-label={t('appearance.accent.custom')}
          aria-describedby={draftInvalid ? errorId : undefined}
          placeholder="#rrggbb"
          maxLength={7}
          invalid={draftInvalid}
          value={draft}
          onChange={(event) => onDraftChange(event.target.value)}
          trailing={
            // Always rendered: toggling the slot would remount the input mid-typing.
            <span
              className={styles.hexDot}
              style={HEX_COLOR.test(draft.trim()) ? { background: draft.trim() } : undefined}
            />
          }
        />
        {draftInvalid && (
          <SettingsNote tone="danger" id={errorId}>
            {t('appearance.accent.invalid')}
          </SettingsNote>
        )}
      </div>
    </div>
  );
}
