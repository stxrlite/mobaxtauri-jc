import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import type { Placement } from './floating';
import { Spinner } from './Spinner';
import { Tooltip } from './Tooltip';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'subtle';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconType;
  trailingIcon?: IconType;
  loading?: boolean;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  icon: Icon,
  trailingIcon: TrailingIcon,
  loading,
  fullWidth,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        styles[variant],
        styles[size],
        fullWidth && styles.fullWidth,
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size="sm" /> : Icon && <Icon className={styles.icon} aria-hidden />}
      {children !== undefined && children !== null && (
        <span className={styles.label}>{children}</span>
      )}
      {TrailingIcon && <TrailingIcon className={styles.icon} aria-hidden />}
    </button>
  );
}

export interface IconButtonProps extends Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'aria-label'
> {
  icon: IconType;
  /** Accessible name, also shown as the tooltip. */
  label: string;
  variant?: 'ghost' | 'subtle' | 'danger' | 'primary';
  size?: ButtonSize;
  /** Highlights the button as the current selection or a toggled-on state. */
  active?: boolean;
  /** Tooltip placement, or `false` to rely on the accessible name only. */
  tooltip?: Placement | false;
  tooltipContent?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** Square, borderless button holding a single icon. */
export function IconButton({
  icon: Icon,
  label,
  variant = 'ghost',
  size = 'md',
  active,
  tooltip = 'bottom',
  tooltipContent,
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      className={cx(
        styles.iconButton,
        styles[`icon-${variant}`],
        styles[size],
        active && styles.active,
        className,
      )}
      {...rest}
    >
      <Icon className={styles.icon} aria-hidden />
    </button>
  );
  if (tooltip === false) return button;
  return (
    <Tooltip content={tooltipContent ?? label} placement={tooltip}>
      {button}
    </Tooltip>
  );
}
