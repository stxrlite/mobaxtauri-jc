import {
  createContext,
  useContext,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import type { IconType } from 'react-icons';
import { cx } from './cx';
import { riseVariants, springSnappy } from './motion';
import { space, type Space } from './spacing';
import styles from './Card.module.css';

export interface CardProps extends HTMLMotionProps<'div'> {
  padding?: Space;
  /** Hover and press feedback for clickable cards. */
  interactive?: boolean;
  /** Joins a parent `staggerVariants` entrance. */
  stagger?: boolean;
  ref?: Ref<HTMLDivElement>;
}

/** Bordered surface. Interactive cards lift slightly on hover. */
export function Card({
  padding = 5,
  interactive,
  stagger,
  className,
  style,
  children,
  ...rest
}: CardProps) {
  return (
    <motion.div
      className={cx(styles.card, interactive && styles.interactive, className)}
      style={{ padding: space(padding), ...style }}
      variants={stagger ? riseVariants : undefined}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.99 } : undefined}
      transition={springSnappy}
      {...rest}
    >
      {children}
    </motion.div>
  );
}

export interface BentoGridProps extends HTMLAttributes<HTMLDivElement> {
  /** Column count on wide windows; collapses responsively. */
  columns?: 4 | 6 | 12;
  gap?: Space;
  /** Row height for `rowSpan`; defaults to content height. */
  rowHeight?: string;
}

const BentoColumns = createContext(12);

/** Grid for bento layouts; children are `BentoCard`s with spans. */
export function BentoGrid({
  columns = 12,
  gap = 4,
  rowHeight,
  className,
  style,
  ...rest
}: BentoGridProps) {
  const layout = {
    '--bento-columns': columns,
    gap: space(gap),
    gridAutoRows: rowHeight ?? 'auto',
    ...style,
  } as CSSProperties;
  return (
    <BentoColumns.Provider value={columns}>
      <div className={cx(styles.bento, className)} style={layout} {...rest} />
    </BentoColumns.Provider>
  );
}

export interface BentoCardProps extends Omit<CardProps, 'title' | 'children'> {
  children?: ReactNode;
  colSpan?: number;
  rowSpan?: number;
  title?: ReactNode;
  icon?: IconType;
  /** Trailing header content, such as a link or icon button. */
  action?: ReactNode;
}

/** Bento tile with an optional header row: icon, title, and action. */
export function BentoCard({
  colSpan = 4,
  rowSpan = 1,
  title,
  icon: Icon,
  action,
  className,
  style,
  children,
  stagger = true,
  ...rest
}: BentoCardProps) {
  const columns = useContext(BentoColumns);
  const span = {
    '--bento-span': Math.min(colSpan, columns),
    gridRow: rowSpan > 1 ? `span ${rowSpan}` : undefined,
    ...style,
  } as CSSProperties;
  return (
    <Card
      className={cx(styles.bentoCard, className)}
      style={span}
      stagger={stagger}
      data-wide={colSpan > columns / 2 || undefined}
      {...rest}
    >
      {(title || action) && (
        <div className={styles.bentoHeader}>
          {Icon && <Icon className={styles.bentoIcon} aria-hidden />}
          {title && <h3 className={styles.bentoTitle}>{title}</h3>}
          {action && <div className={styles.bentoAction}>{action}</div>}
        </div>
      )}
      {children}
    </Card>
  );
}
