import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cx } from './cx';
import styles from './Field.module.css';

interface ControlProps {
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

export interface FieldProps {
  label?: ReactNode;
  helper?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  /** Label and helper on the left, control on the right (settings rows). */
  orientation?: 'vertical' | 'horizontal';
  className?: string;
  children: ReactNode;
}

/**
 * Labels a single form control and wires `id`, `aria-describedby`, and
 * `aria-invalid` onto it.
 */
export function Field({
  label,
  helper,
  error,
  required,
  orientation = 'vertical',
  className,
  children,
}: FieldProps) {
  const generated = useId();
  const only = Children.count(children) === 1 ? Children.only(children) : null;
  const control = isValidElement<ControlProps>(only) ? only : null;
  const id = control?.props.id ?? generated;
  const descriptionId = `${id}-description`;
  const described = Boolean(error || helper);

  const wired = control
    ? cloneElement(control as ReactElement<ControlProps>, {
        id,
        'aria-describedby': described ? descriptionId : control.props['aria-describedby'],
        'aria-invalid': error ? true : control.props['aria-invalid'],
      })
    : children;

  const description = described && (
    <span id={descriptionId} className={cx(styles.helper, error ? styles.error : undefined)}>
      {error || helper}
    </span>
  );

  if (orientation === 'horizontal') {
    return (
      <div className={cx(styles.row, className)}>
        <div className={styles.rowText}>
          {label && (
            <label className={styles.label} htmlFor={id}>
              {label}
              {required && <span className={styles.required}> *</span>}
            </label>
          )}
          {description}
        </div>
        <div className={styles.rowControl}>{wired}</div>
      </div>
    );
  }

  return (
    <div className={cx(styles.field, className)}>
      {label && (
        <label className={styles.label} htmlFor={id}>
          {label}
          {required && <span className={styles.required}> *</span>}
        </label>
      )}
      {wired}
      {description}
    </div>
  );
}
