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

/**
 * Text field. It always renders the same element tree (the wrapper collapses
 * with `display: contents` when there is no icon or trailing content), so
 * toggling `icon` or `trailing` never remounts the input mid-typing.
 * `className` lands on the wrapper when it is decorated, else on the input.
 */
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
  const decorated = Boolean(Icon) || trailing !== undefined;
  return (
    <div className={cx(decorated ? styles.group : styles.plain, decorated && className)}>
      {Icon && <Icon className={styles.leadingIcon} aria-hidden />}
      <input
        ref={ref}
        className={cx(
          styles.field,
          styles[size],
          mono && styles.mono,
          Icon && styles.withIcon,
          trailing !== undefined && styles.withTrailing,
          !decorated && className,
        )}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        autoComplete="off"
        {...rest}
      />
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
