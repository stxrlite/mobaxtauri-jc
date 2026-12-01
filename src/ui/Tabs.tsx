import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import { springSnappy } from './motion';
import styles from './Tabs.module.css';

export interface TabItem<T extends string> {
  value: T;
  label: ReactNode;
  icon?: IconType;
  /** Small trailing count or status. */
  badge?: ReactNode;
  /** Accessible name when the label is hidden. */
  ariaLabel?: string;
}

export interface TabsProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  items: TabItem<T>[];
  /** `underline` for horizontal bars; `list` for vertical navigation. */
  variant?: 'underline' | 'list';
  /** Hide labels and show icons only (labels stay as accessible names). */
  iconOnly?: boolean;
  fullWidth?: boolean;
  className?: string;
  'aria-label': string;
  /** Prefix for tab and panel ids: `${idPrefix}-tab-${value}`. */
  idPrefix?: string;
}

/** Accessible tablist with an animated selection indicator. */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  variant = 'underline',
  iconOnly,
  fullWidth,
  className,
  'aria-label': ariaLabel,
  idPrefix,
}: TabsProps<T>) {
  const generated = useId();
  const prefix = idPrefix ?? generated;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const vertical = variant === 'list';

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const keys: Record<string, number> = vertical
      ? { ArrowDown: 1, ArrowUp: -1 }
      : { ArrowRight: 1, ArrowLeft: -1 };
    let next: number | null = null;
    if (event.key in keys) next = (index + keys[event.key] + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(items[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={cx(styles.tabs, styles[variant], fullWidth && styles.fullWidth, className)}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        const Icon = item.icon;
        return (
          <button
            key={item.value}
            ref={(element) => {
              refs.current[index] = element;
            }}
            id={`${prefix}-tab-${item.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${prefix}-panel-${item.value}`}
            aria-label={iconOnly ? (item.ariaLabel ?? String(item.label)) : item.ariaLabel}
            tabIndex={selected ? 0 : -1}
            className={cx(styles.tab, selected && styles.selected)}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {selected && (
              <motion.span
                layoutId={`${prefix}-indicator`}
                className={styles.indicator}
                transition={springSnappy}
              />
            )}
            {Icon && <Icon className={styles.icon} aria-hidden />}
            {!iconOnly && <span className={styles.label}>{item.label}</span>}
            {!iconOnly && item.badge !== undefined && (
              <span className={styles.badge}>{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
