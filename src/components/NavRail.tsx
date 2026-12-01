import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { LuFolderTree, LuLayoutDashboard, LuSettings, LuTerminal } from 'react-icons/lu';
import { useTranslation } from '../store/useLocaleStore';
import { cx, springSnappy, Tooltip } from '../ui';
import styles from './NavRail.module.css';

export type MainView = 'dashboard' | 'terminals' | 'files';

interface NavRailProps {
  view: MainView;
  onChange: (view: MainView) => void;
  onOpenSettings: () => void;
  /** Open terminal tabs, shown as a small count on the Terminals item. */
  terminalCount: number;
}

interface RailItemProps {
  icon: IconType;
  label: string;
  active?: boolean;
  count?: number;
  onClick: () => void;
}

function RailItem({ icon: Icon, label, active, count, onClick }: RailItemProps) {
  return (
    <Tooltip content={label} placement="right" delay={250}>
      <button
        type="button"
        aria-label={label}
        aria-current={active ? 'page' : undefined}
        className={cx(styles.item, active && styles.active)}
        onClick={onClick}
      >
        {active && (
          <>
            <motion.span
              layoutId="nav-rail-fill"
              className={styles.fill}
              transition={springSnappy}
            />
            <motion.span layoutId="nav-rail-bar" className={styles.bar} transition={springSnappy} />
          </>
        )}
        <Icon className={styles.icon} aria-hidden />
        {count ? <span className={styles.count}>{count > 99 ? '99+' : count}</span> : null}
      </button>
    </Tooltip>
  );
}

/** Primary navigation down the left edge, with a sliding active marker. */
export function NavRail({ view, onChange, onOpenSettings, terminalCount }: NavRailProps) {
  const { t } = useTranslation();
  const items: { id: MainView; icon: IconType; label: string; count?: number }[] = [
    { id: 'dashboard', icon: LuLayoutDashboard, label: t('app.viewDashboard') },
    { id: 'terminals', icon: LuTerminal, label: t('app.viewTerminals'), count: terminalCount },
    { id: 'files', icon: LuFolderTree, label: t('files.title') },
  ];

  return (
    <nav className={styles.rail} aria-label={t('app.navigation')}>
      {items.map((item) => (
        <RailItem
          key={item.id}
          icon={item.icon}
          label={item.label}
          count={item.count}
          active={view === item.id}
          onClick={() => onChange(item.id)}
        />
      ))}
      <div className={styles.spacer} />
      <RailItem icon={LuSettings} label={t('app.viewSettings')} onClick={onOpenSettings} />
    </nav>
  );
}
