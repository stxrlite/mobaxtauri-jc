import { useId, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { LuCheck, LuMinus } from 'react-icons/lu';
import { cx } from './cx';
import { springSnappy } from './motion';
import styles from './Toggle.module.css';

interface ToggleBaseProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** Visible label beside the control. Without it, pass `aria-label`. */
  label?: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
  id,
  className,
  ...aria
}: ToggleBaseProps) {
  const generated = useId();
  const controlId = id ?? generated;
  const control = (
    <button
      id={controlId}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className={cx(styles.switch, checked && styles.on, !label && className)}
      onClick={() => onCheckedChange(!checked)}
      {...aria}
    >
      <motion.span
        className={styles.thumb}
        layout
        transition={springSnappy}
        style={{ marginLeft: checked ? 'auto' : 0 }}
      />
    </button>
  );
  if (!label) return control;
  return (
    <label
      className={cx(styles.labelled, disabled && styles.disabledLabel, className)}
      htmlFor={controlId}
    >
      <span className={styles.text}>
        <span className={styles.label}>{label}</span>
        {description && <span className={styles.description}>{description}</span>}
      </span>
      {control}
    </label>
  );
}

export interface CheckboxProps extends ToggleBaseProps {
  indeterminate?: boolean;
}

export function Checkbox({
  checked,
  onCheckedChange,
  indeterminate,
  label,
  description,
  disabled,
  id,
  className,
  ...aria
}: CheckboxProps) {
  const generated = useId();
  const controlId = id ?? generated;
  const Mark = indeterminate ? LuMinus : LuCheck;
  return (
    <label
      className={cx(styles.checkboxRow, disabled && styles.disabledLabel, className)}
      htmlFor={controlId}
    >
      <button
        id={controlId}
        type="button"
        role="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        disabled={disabled}
        className={cx(styles.checkbox, (checked || indeterminate) && styles.checked)}
        onClick={() => onCheckedChange(!checked)}
        {...aria}
      >
        {(checked || indeterminate) && (
          <motion.span
            className={styles.mark}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={springSnappy}
          >
            <Mark aria-hidden />
          </motion.span>
        )}
      </button>
      {label && (
        <span className={styles.text}>
          <span className={styles.label}>{label}</span>
          {description && <span className={styles.description}>{description}</span>}
        </span>
      )}
    </label>
  );
}
