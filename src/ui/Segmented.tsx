import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import { springSnappy } from './motion';
import styles from './Segmented.module.css';

export interface SegmentOption<T extends string> {
  value: T;
  label?: ReactNode;
  icon?: IconType;
  /** Accessible name when the segment shows only an icon. */
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentOption<T>[];
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  className?: string;
  'aria-label': string;
}

/** Radio group drawn as a segmented bar with a sliding selection. */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  size = 'md',
  fullWidth,
  className,
  'aria-label': ariaLabel,
}: SegmentedControlProps<T>) {
  const layoutId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    for (let offset = 1; offset <= options.length; offset += 1) {
      const next = (index + step * offset + options.length) % options.length;
      if (!options[next].disabled) {
        onChange(options[next].value);
        refs.current[next]?.focus();
        return;
      }
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx(styles.group, styles[size], fullWidth && styles.fullWidth, className)}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={option.ariaLabel}
            tabIndex={selected ? 0 : -1}
            disabled={option.disabled}
            className={cx(styles.segment, selected && styles.selected)}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                className={styles.indicator}
                transition={springSnappy}
              />
            )}
            {Icon && <Icon className={styles.icon} aria-hidden />}
            {option.label !== undefined && <span className={styles.label}>{option.label}</span>}
          </button>
        );
      })}
    </div>
  );
}
