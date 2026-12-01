import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from 'react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import styles from './Input.module.css';

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  size?: 'sm' | 'md' | 'lg';
  invalid?: boolean;
  /** Leading icon inside the field. */
  icon?: IconType;
  /** Trailing content inside the field, such as a clear button or a hint. */
  trailing?: ReactNode;
  mono?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  size = 'md',
  invalid,
  icon: Icon,
  trailing,
  mono,
  className,
  ref,
  ...rest
}: InputProps) {
  const field = (
    <input
      ref={ref}
      className={cx(
        styles.field,
        styles[size],
        mono && styles.mono,
        Icon && styles.withIcon,
        trailing !== undefined && styles.withTrailing,
        !Icon && trailing === undefined && className,
      )}
      aria-invalid={invalid || undefined}
      spellCheck={false}
      autoComplete="off"
      {...rest}
    />
  );
  if (!Icon && trailing === undefined) return field;
  return (
    <div className={cx(styles.group, className)}>
      {Icon && <Icon className={styles.leadingIcon} aria-hidden />}
      {field}
      {trailing !== undefined && <div className={styles.trailing}>{trailing}</div>}
    </div>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
  mono?: boolean;
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ invalid, mono, className, ...rest }: TextareaProps) {
  return (
    <textarea
      className={cx(styles.field, styles.textarea, mono && styles.mono, className)}
      aria-invalid={invalid || undefined}
      spellCheck={false}
      {...rest}
    />
  );
}
