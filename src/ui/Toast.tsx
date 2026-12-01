import { useEffect, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { LuCircleAlert, LuCircleCheck, LuInfo, LuTriangleAlert, LuX } from 'react-icons/lu';
import { cx } from './cx';
import { springSoft, tweenFast } from './motion';
import { Portal } from './Portal';
import { Spinner } from './Spinner';
import { getToasts, subscribe, toaster, type ToastRecord } from './toaster';
import styles from './Toast.module.css';

const ICONS = {
  info: LuInfo,
  success: LuCircleCheck,
  warning: LuTriangleAlert,
  error: LuCircleAlert,
} as const;

function ToastItem({ toast }: { toast: ToastRecord }) {
  useEffect(() => {
    if (!Number.isFinite(toast.duration)) return;
    const timer = setTimeout(() => toaster.dismiss(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration]);

  const Icon = toast.type === 'loading' ? null : ICONS[toast.type];
  return (
    <motion.li
      layout
      role={toast.type === 'error' ? 'alert' : 'status'}
      className={styles.toast}
      initial={{ opacity: 0, x: 32, scale: 0.98 }}
      animate={{ opacity: 1, x: 0, scale: 1, transition: springSoft }}
      exit={{ opacity: 0, x: 24, transition: tweenFast }}
    >
      <span className={cx(styles.icon, styles[toast.type])}>
        {Icon ? <Icon aria-hidden /> : <Spinner size="sm" />}
      </span>
      <div className={styles.content}>
        <div className={styles.title}>{toast.title}</div>
        {toast.description && <div className={styles.description}>{toast.description}</div>}
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label="Dismiss notification"
        onClick={() => toaster.dismiss(toast.id)}
      >
        <LuX aria-hidden />
      </button>
    </motion.li>
  );
}

/** Mount once near the root. */
export function Toaster() {
  const items = useSyncExternalStore(subscribe, getToasts);
  return (
    <Portal>
      <ol className={styles.viewport} aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((toast) => (
            <ToastItem key={toast.id} toast={toast} />
          ))}
        </AnimatePresence>
      </ol>
    </Portal>
  );
}
