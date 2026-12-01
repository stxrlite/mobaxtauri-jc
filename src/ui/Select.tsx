import { useCallback, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { LuCheck, LuChevronsUpDown } from 'react-icons/lu';
import { cx } from './cx';
import { useFloatingPosition } from './floating';
import { Portal } from './Portal';
import { popVariants } from './motion';
import styles from './Select.module.css';

export interface SelectOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Plain-text label for type-ahead when `label` is not a string. */
  textValue?: string;
  description?: ReactNode;
  icon?: IconType;
  disabled?: boolean;
}

export interface SelectProps<T extends string> {
  value: T | null;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: ReactNode;
  size?: 'sm' | 'md';
  disabled?: boolean;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

/** Listbox select with keyboard navigation, type-ahead, and a motion popover. */
export function Select<T extends string>({
  value,
  onChange,
  options,
  placeholder = 'Select',
  size = 'md',
  disabled,
  id,
  className,
  ...aria
}: SelectProps<T>) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [triggerWidth, setTriggerWidth] = useState(0);
  const position = useFloatingPosition(open, triggerRef, listRef, 'bottom-start', 4);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : null;

  const openList = useCallback(() => {
    if (disabled) return;
    setHighlight(selectedIndex >= 0 ? selectedIndex : options.findIndex((o) => !o.disabled));
    setTriggerWidth(triggerRef.current?.offsetWidth ?? 0);
    setOpen(true);
  }, [disabled, options, selectedIndex]);

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  }, []);

  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  };

  const move = (from: number, step: number) => {
    for (let offset = 1; offset <= options.length; offset += 1) {
      const next = (from + step * offset + options.length) % options.length;
      if (!options[next].disabled) return next;
    }
    return from;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setHighlight((index) => move(index, 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setHighlight((index) => move(index, -1));
        break;
      case 'Home':
        event.preventDefault();
        setHighlight(move(-1, 1));
        break;
      case 'End':
        event.preventDefault();
        setHighlight(move(options.length, -1));
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        choose(highlight);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default:
        if (event.key.length === 1) {
          const now = Date.now();
          const state = typeahead.current;
          state.text = now - state.at > 600 ? event.key : state.text + event.key;
          state.at = now;
          const match = options.findIndex((option) => {
            const text = option.textValue ?? (typeof option.label === 'string' ? option.label : '');
            return !option.disabled && text.toLowerCase().startsWith(state.text.toLowerCase());
          });
          if (match >= 0) setHighlight(match);
        }
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && highlight >= 0 ? `${listId}-${highlight}` : undefined}
        disabled={disabled}
        className={cx(styles.trigger, styles[size], open && styles.open, className)}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          if (!listRef.current?.contains(event.relatedTarget as Node)) close(false);
        }}
        {...aria}
      >
        {selected?.icon && <selected.icon className={styles.optionIcon} aria-hidden />}
        <span className={cx(styles.value, !selected && styles.placeholder)}>
          {selected ? selected.label : placeholder}
        </span>
        <LuChevronsUpDown className={styles.chevron} aria-hidden />
      </button>
      <Portal>
        <AnimatePresence>
          {open && (
            <motion.div
              ref={listRef}
              id={listId}
              role="listbox"
              tabIndex={-1}
              className={styles.list}
              style={{
                top: position?.top ?? -9999,
                left: position?.left ?? -9999,
                minWidth: triggerWidth,
              }}
              variants={popVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              onMouseDown={(event) => event.preventDefault()}
            >
              {options.map((option, index) => (
                <div
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={option.value === value}
                  aria-disabled={option.disabled || undefined}
                  className={cx(
                    styles.option,
                    index === highlight && styles.highlighted,
                    option.disabled && styles.disabled,
                  )}
                  onMouseEnter={() => !option.disabled && setHighlight(index)}
                  onClick={() => choose(index)}
                >
                  {option.icon && <option.icon className={styles.optionIcon} aria-hidden />}
                  <span className={styles.optionText}>
                    <span className={styles.optionLabel}>{option.label}</span>
                    {option.description && (
                      <span className={styles.optionDescription}>{option.description}</span>
                    )}
                  </span>
                  {option.value === value && <LuCheck className={styles.check} aria-hidden />}
                </div>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </Portal>
    </>
  );
}
