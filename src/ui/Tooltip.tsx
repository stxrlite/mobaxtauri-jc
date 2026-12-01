import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useFloatingPosition, type Placement } from './floating';
import { Portal } from './Portal';
import { tweenFast } from './motion';
import styles from './Tooltip.module.css';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  placement?: Placement;
  /** Milliseconds of hover before showing. */
  delay?: number;
  disabled?: boolean;
}

/**
 * Hover and keyboard-focus label for a single child element. The wrapper uses
 * `display: contents`, so it adds no box to the layout.
 */
export function Tooltip({
  content,
  children,
  placement = 'top',
  delay = 450,
  disabled,
}: TooltipProps) {
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const floatingRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [open, setOpen] = useState(false);
  const position = useFloatingPosition(open, targetRef, floatingRef, placement, 8);

  const show = useCallback(() => {
    targetRef.current = (anchorRef.current?.firstElementChild as HTMLElement | null) ?? null;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(true), delay);
  }, [delay]);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (disabled || content === null || content === undefined || content === '') return children;

  return (
    <span
      ref={anchorRef}
      className={styles.anchor}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onPointerDown={hide}
      aria-describedby={open ? id : undefined}
    >
      {children}
      <Portal>
        <AnimatePresence>
          {open && (
            <motion.div
              ref={floatingRef}
              id={id}
              role="tooltip"
              className={styles.tooltip}
              style={{
                top: position?.top ?? -9999,
                left: position?.left ?? -9999,
              }}
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={tweenFast}
            >
              {content}
            </motion.div>
          )}
        </AnimatePresence>
      </Portal>
    </span>
  );
}
