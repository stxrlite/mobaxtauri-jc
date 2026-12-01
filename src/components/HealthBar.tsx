import React, { useEffect, useState, type ReactNode } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotionConfig,
  useTransform,
} from 'motion/react';
import { invoke } from '@tauri-apps/api/core';
import { useSessionStore } from '../store/useSessionStore';
import { useTranslation } from '../store/useLocaleStore';
import { cx, easeOut, tweenBase, tweenFast } from '../ui';
import styles from './HealthBar.module.css';

type UsageLevel = 'normal' | 'warning' | 'danger';

const usageLevel = (percent: number): UsageLevel =>
  percent > 90 ? 'danger' : percent > 70 ? 'warning' : 'normal';

const clampShare = (percent: number) => Math.min(Math.max(percent / 100, 0), 1);

/** Number that eases to each new value instead of jumping. */
function TweenNumber({ value, decimals }: { value: number; decimals: number }) {
  const reduceMotion = useReducedMotionConfig();
  const current = useMotionValue(value);
  const text = useTransform(current, (latest) => latest.toFixed(decimals));

  useEffect(() => {
    if (reduceMotion) {
      current.set(value);
      return undefined;
    }
    const controls = animate(current, value, { duration: 0.45, ease: easeOut });
    return () => controls.stop();
  }, [current, reduceMotion, value]);

  return <motion.span>{text}</motion.span>;
}

interface MetricProps {
  label: string;
  percent: number;
  decimals?: number;
  title?: string;
  className?: string;
  children?: ReactNode;
}

/** Muted label, thin usage meter, and the percentage. */
function Metric({ label, percent, decimals = 0, title, className, children }: MetricProps) {
  const level = usageLevel(percent);
  return (
    <span className={cx(styles.metric, className)} title={title}>
      <span className={styles.label}>{label}</span>
      <span className={styles.meter} aria-hidden>
        <motion.span
          className={cx(styles.meterFill, styles[level])}
          style={{ originX: 0 }}
          initial={false}
          animate={{ scaleX: clampShare(percent) }}
          transition={tweenBase}
        />
      </span>
      <span className={cx(styles.value, decimals > 0 && styles.wideValue, styles[level])}>
        <TweenNumber value={percent} decimals={decimals} />%
      </span>
      {children}
    </span>
  );
}

const HealthBar: React.FC = () => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const sessions = useSessionStore((state) => state.sessions);
  const activeSession = sessions.find((s) => s.id === activeSessionId);

  // The backend slows health polling while no bar is rendered.
  const isVisible =
    activeSession?.type === 'ssh' && activeSession.status === 'connected' && !!activeSession.health;
  useEffect(() => {
    void invoke('set_health_visibility', { visible: isVisible }).catch(() => {});
  }, [isVisible]);

  if (
    activeSession?.type !== 'ssh' ||
    activeSession.status !== 'connected' ||
    !activeSession.health
  )
    return null;
  const h = activeSession.health;
  const history = activeSession.healthHistory ?? [];
  const isStale = now - h.timestamp > 15_000;
  const ramDetail = `${h.ram_used.toFixed(0)}/${h.ram_total.toFixed(0)} MB`;
  const swapDetail = `${h.swap_used.toFixed(0)}/${h.swap_total.toFixed(0)} MB`;

  return (
    <footer className={styles.bar}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={expanded}
        title={t('health.clickDetails')}
        onClick={() => setExpanded((value) => !value)}
      >
        <Metric
          label={t('health.cpu')}
          percent={h.cpu}
          decimals={1}
          title={isStale ? t('health.stale') : t('health.live')}
          className={cx(isStale && styles.stale)}
        >
          <span className={styles.spark} title={t('health.recentCpu')} aria-hidden>
            {history.slice(-10).map((sample, index) => (
              <span
                key={index}
                className={cx(styles.sparkBar, styles[usageLevel(sample.cpu)])}
                style={{ transform: `scaleY(${Math.max(1 / 7, clampShare(sample.cpu))})` }}
              />
            ))}
          </span>
        </Metric>
        {isStale && <span className={styles.staleLabel}>{t('health.staleLabel')}</span>}
        <Metric label={t('health.ram')} percent={h.ram} title={ramDetail} />
        <Metric label={t('health.swap')} percent={h.swap} title={swapDetail} />
        <Metric label={t('health.disk')} percent={h.disk} />
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.span
              className={styles.details}
              initial={{ opacity: 0, x: 8 }}
              animate={{ opacity: 1, x: 0, transition: tweenBase }}
              exit={{ opacity: 0, transition: tweenFast }}
            >
              <span>
                <span className={styles.label}>{t('health.ram')}</span> {ramDetail}
              </span>
              <span>
                <span className={styles.label}>{t('health.swap')}</span> {swapDetail}
              </span>
              <span>
                <span className={styles.label}>{t('health.disk')}</span> {h.disk.toFixed(0)}%
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </button>
    </footer>
  );
};

export default HealthBar;
