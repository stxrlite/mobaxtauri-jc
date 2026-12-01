import type { ElementType, HTMLAttributes, LabelHTMLAttributes, Ref } from 'react';
import { cx } from './cx';
import styles from './Text.module.css';

export type TextSize = '2xs' | 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl';
export type TextTone =
  | 'default'
  | 'muted'
  | 'subtle'
  | 'disabled'
  | 'brand'
  | 'danger'
  | 'warning'
  | 'success'
  | 'info'
  | 'inherit';
export type TextWeight = 'regular' | 'medium' | 'semibold' | 'bold';

export interface TextProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  size?: TextSize;
  tone?: TextTone;
  weight?: TextWeight;
  mono?: boolean;
  /** Single line with an ellipsis; the parent must constrain the width. */
  truncate?: boolean;
  /** Fixed-width digits for counters and columns of numbers. */
  tabular?: boolean;
  htmlFor?: LabelHTMLAttributes<HTMLLabelElement>['htmlFor'];
  ref?: Ref<HTMLElement>;
}

export function Text({
  as: Component = 'span',
  size = 'md',
  tone = 'default',
  weight = 'regular',
  mono,
  truncate,
  tabular,
  className,
  ...rest
}: TextProps) {
  return (
    <Component
      className={cx(
        styles.text,
        styles[`size-${size}`],
        styles[`tone-${tone}`],
        styles[`weight-${weight}`],
        mono && styles.mono,
        truncate && styles.truncate,
        tabular && styles.tabular,
        className,
      )}
      {...rest}
    />
  );
}

const HEADING_SIZES: Record<1 | 2 | 3 | 4, TextSize> = { 1: '3xl', 2: 'xl', 3: 'lg', 4: 'md' };

export interface HeadingProps extends Omit<TextProps, 'as' | 'size'> {
  level?: 1 | 2 | 3 | 4;
  size?: TextSize;
}

export function Heading({ level = 2, size, weight, className, ...rest }: HeadingProps) {
  return (
    <Text
      as={`h${level}`}
      size={size ?? HEADING_SIZES[level]}
      weight={weight ?? (level === 1 ? 'bold' : 'semibold')}
      className={cx(styles.heading, level === 1 && styles.display, className)}
      {...rest}
    />
  );
}
