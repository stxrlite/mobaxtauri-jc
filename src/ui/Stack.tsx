import type { CSSProperties, ElementType, HTMLAttributes, Ref } from 'react';
import { cx } from './cx';
import { space, type Space } from './spacing';
import styles from './Stack.module.css';

export interface StackProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  direction?: 'row' | 'column';
  gap?: Space;
  align?: 'start' | 'center' | 'end' | 'stretch' | 'baseline';
  justify?: 'start' | 'center' | 'end' | 'between';
  wrap?: boolean;
  /** Fill the remaining space in a flex parent and allow shrinking. */
  grow?: boolean;
  /** Padding on every side from the spacing scale. */
  padding?: Space;
  ref?: Ref<HTMLElement>;
}

/** Flex layout with gaps restricted to the spacing scale. */
export function Stack({
  as: Component = 'div',
  direction = 'column',
  gap = 0,
  align,
  justify,
  wrap,
  grow,
  padding,
  className,
  style,
  ...rest
}: StackProps) {
  const layout: CSSProperties = { gap: space(gap), ...style };
  if (padding !== undefined) layout.padding = space(padding);
  return (
    <Component
      className={cx(
        styles.stack,
        direction === 'row' && styles.row,
        align && styles[`align-${align}`],
        justify && styles[`justify-${justify}`],
        wrap && styles.wrap,
        grow && styles.grow,
        className,
      )}
      style={layout}
      {...rest}
    />
  );
}

/** Horizontal `Stack`, centered on the cross axis by default. */
export function Row({ align = 'center', ...props }: Omit<StackProps, 'direction'>) {
  return <Stack direction="row" align={align} {...props} />;
}

/** Spacer that pushes following siblings to the end of a row or column. */
export function Spacer() {
  return <div className={styles.spacer} aria-hidden />;
}
