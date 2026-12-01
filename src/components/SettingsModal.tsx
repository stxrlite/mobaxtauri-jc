import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  LuCode,
  LuHistory,
  LuInfo,
  LuKeyboard,
  LuKeyRound,
  LuPalette,
  LuServer,
  LuTerminal,
} from 'react-icons/lu';
import { useTranslation } from '../store/useLocaleStore';
import { Dialog, Tabs, Text, tweenFast, type TabItem } from '../ui';
import SshKeyManager from './SshKeyManager';
import AboutSettings from './settings/AboutSettings';
import AppearanceSettings from './settings/AppearanceSettings';
import HistorySettings from './settings/HistorySettings';
import ShortcutSettings from './settings/ShortcutSettings';
import SnippetSettings from './settings/SnippetSettings';
import SshSettings from './settings/SshSettings';
import TerminalSettings from './settings/TerminalSettings';
import styles from './SettingsModal.module.css';

/** Shown in About; the release procedure bumps this label with the app version. */
const APP_VERSION_LABEL = 'v0.15.0';

const TAB_ID_PREFIX = 'settings';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab =
  | 'appearance'
  | 'terminal'
  | 'ssh'
  | 'keys'
  | 'shortcuts'
  | 'snippets'
  | 'history'
  | 'about';

const SECTIONS: Record<SettingsTab, () => React.ReactElement> = {
  appearance: () => <AppearanceSettings />,
  terminal: () => <TerminalSettings />,
  ssh: () => <SshSettings />,
  keys: () => <SshKeyManager />,
  shortcuts: () => <ShortcutSettings />,
  snippets: () => <SnippetSettings />,
  history: () => <HistorySettings />,
  about: () => <AboutSettings version={APP_VERSION_LABEL} />,
};

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance');
  const contentRef = useRef<HTMLDivElement>(null);
  const { t } = useTranslation();

  const tabs: TabItem<SettingsTab>[] = [
    { value: 'appearance', label: t('settings.tab.appearance'), icon: LuPalette },
    { value: 'terminal', label: t('settings.tab.terminal'), icon: LuTerminal },
    { value: 'ssh', label: t('settings.tab.ssh'), icon: LuServer },
    { value: 'keys', label: t('settings.tab.keys'), icon: LuKeyRound },
    { value: 'shortcuts', label: t('settings.tab.shortcuts'), icon: LuKeyboard },
    { value: 'snippets', label: t('settings.tab.snippets'), icon: LuCode },
    { value: 'history', label: t('settings.tab.history'), icon: LuHistory },
    { value: 'about', label: t('settings.tab.about'), icon: LuInfo },
  ];

  const selectTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    if (contentRef.current) contentRef.current.scrollTop = 0;
  };

  const renderSection = SECTIONS[activeTab];

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      aria-label={t('settings.title')}
      size="xl"
      height="640px"
      padded={false}
      className={styles.dialog}
    >
      <div className={styles.layout}>
        <div className={styles.nav}>
          <Text as="p" size="lg" weight="semibold" className={styles.navTitle}>
            {t('settings.title')}
          </Text>
          <Tabs
            variant="list"
            aria-label={t('settings.sections')}
            idPrefix={TAB_ID_PREFIX}
            value={activeTab}
            onChange={selectTab}
            items={tabs}
          />
        </div>
        <div
          ref={contentRef}
          className={styles.content}
          role="tabpanel"
          id={`${TAB_ID_PREFIX}-panel-${activeTab}`}
          aria-labelledby={`${TAB_ID_PREFIX}-tab-${activeTab}`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab}
              className={styles.panel}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={tweenFast}
            >
              {renderSection()}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </Dialog>
  );
};

export default SettingsModal;
