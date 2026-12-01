import type { HTMLAttributes, ReactNode } from 'react';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import { riseVariants, staggerOnMount, staggerVariants } from './motion';
import styles from './Display.module.css';

export type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  icon?: IconType;
}

/** Compact status label for rows and cards. Not for decorating headings. */
export function Badge({ tone = 'neutral', icon: Icon, className, children, ...rest }: BadgeProps) {
  return (
    <span className={cx(styles.badge, styles[`badge-${tone}`], className)} {...rest}>
      {Icon && <Icon className={styles.badgeIcon} aria-hidden />}
      {children}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cx(styles.kbd, className)}>{children}</kbd>;
}

export type StatusDotState = 'connected' | 'connecting' | 'error' | 'idle';

export interface StatusDotProps {
  status: StatusDotState;
  label?: string;
  className?: string;
}

/** Connection state dot; `connecting` pulses in opacity only. */
export function StatusDot({ status, label, className }: StatusDotProps) {
  return (
    <span
      className={cx(styles.dot, styles[`dot-${status}`], className)}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

export function Divider({
  orientation = 'horizontal',
  className,
}: {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={cx(styles.divider, styles[orientation], className)}
    />
  );
}

export interface EmptyStateProps {
  icon?: IconType;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

/** Centered placeholder for empty lists and panels, staggered in on mount. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact,
  className,
}: EmptyStateProps) {
  return (
    <motion.div
      className={cx(styles.empty, compact && styles.emptyCompact, className)}
      variants={staggerVariants(0.06)}
      {...staggerOnMount}
    >
      {Icon && (
        <motion.span variants={riseVariants} className={styles.emptyIcon}>
          <Icon aria-hidden />
        </motion.span>
      )}
      <motion.div variants={riseVariants} className={styles.emptyTitle}>
        {title}
      </motion.div>
      {description && (
        <motion.div variants={riseVariants} className={styles.emptyDescription}>
          {description}
        </motion.div>
      )}
      {action && (
        <motion.div variants={riseVariants} className={styles.emptyAction}>
          {action}
        </motion.div>
      )}
    </motion.div>
  );
}

/** Scroll container with themed scrollbars. */
export function ScrollArea({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx(styles.scroll, className)} {...rest} />;
}
