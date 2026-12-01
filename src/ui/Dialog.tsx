import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LuX } from 'react-icons/lu';
import { IconButton } from './Button';
import { cx } from './cx';
import { useFocusTrap } from './focus';
import { fadeVariants, popVariants } from './motion';
import { Portal } from './Portal';
import styles from './Dialog.module.css';

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  /** Action row, usually a secondary and a primary button. */
  footer?: ReactNode;
  size?: DialogSize;
  /** Fixed panel height (e.g. `560px`) for layouts with their own scrolling. */
  height?: string;
  /** Pad the body. Turn off for edge-to-edge layouts such as split panes. */
  padded?: boolean;
  /** Close on backdrop click and Escape. Off for flows that need an answer. */
  dismissible?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Accessible name when there is no visible title. */
  'aria-label'?: string;
  className?: string;
  bodyClassName?: string;
  children?: ReactNode;
}

/** Modal dialog: focus trap, Escape to close, animated backdrop and panel. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  footer,
  size = 'md',
  height,
  padded = true,
  dismissible = true,
  initialFocusRef,
  'aria-label': ariaLabel,
  className,
  bodyClassName,
  children,
}: DialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(panelRef, open, dismissible ? onClose : undefined, initialFocusRef);

  return (
    <Portal>
      <AnimatePresence>
        {open && (
          <motion.div
            className={styles.backdrop}
            variants={fadeVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(event) => {
              if (dismissible && event.target === event.currentTarget) onClose();
            }}
          >
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={title ? titleId : undefined}
              aria-label={title ? undefined : ariaLabel}
              aria-describedby={description ? descriptionId : undefined}
              tabIndex={-1}
              className={cx(styles.panel, styles[size], className)}
              style={height ? { height } : undefined}
              variants={popVariants}
            >
              {(title || dismissible) && (
                <header className={cx(styles.header, !title && styles.headerBare)}>
                  {title && (
                    <div className={styles.titles}>
                      <h2 id={titleId} className={styles.title}>
                        {title}
                      </h2>
                      {description && (
                        <p id={descriptionId} className={styles.description}>
                          {description}
                        </p>
                      )}
                    </div>
                  )}
                  {dismissible && (
                    <IconButton
                      icon={LuX}
                      label="Close"
                      size="sm"
                      tooltip={false}
                      className={styles.close}
                      onClick={onClose}
                    />
                  )}
                </header>
              )}
              <div className={cx(styles.body, padded && styles.padded, bodyClassName)}>
                {children}
              </div>
              {footer && <footer className={styles.footer}>{footer}</footer>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Portal>
  );
}
