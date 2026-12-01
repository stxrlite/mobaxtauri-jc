import { useId, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { LuCheck } from 'react-icons/lu';
import { cx, springSnappy } from '../../ui';
import styles from './ChoiceGrid.module.css';

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Decorative swatch drawn above the label; hidden from assistive technology. */
  preview: ReactNode;
}

interface ChoiceGridProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ChoiceOption<T>[];
  /** Smallest card width before the grid wraps to fewer columns. */
  minItemWidth?: string;
  className?: string;
  'aria-label': string;
}

const STEPS: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Radio group drawn as a grid of preview cards. The selection outline slides
 * between cards, and arrow keys move the selection like native radios.
 */
export function ChoiceGrid<T extends string>({
  value,
  onChange,
  options,
  minItemWidth = '140px',
  className,
  'aria-label': ariaLabel,
}: ChoiceGridProps<T>) {
  const layoutId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    let next: number | null = null;
    if (event.key in STEPS) next = (index + STEPS[event.key] + options.length) % options.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx(styles.grid, className)}
      style={{ '--choice-min': minItemWidth } as CSSProperties}
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <motion.button
            key={option.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (selectedIndex < 0 && index === 0) ? 0 : -1}
            className={cx(styles.option, selected && styles.selected)}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            transition={springSnappy}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {selected && (
              <motion.span
                layoutId={layoutId}
                className={styles.outline}
                transition={springSnappy}
                aria-hidden
              />
            )}
            <span className={styles.preview} aria-hidden>
              {option.preview}
            </span>
            <span className={styles.footer}>
              <span className={styles.label}>{option.label}</span>
              {selected && <LuCheck className={styles.check} aria-hidden />}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
