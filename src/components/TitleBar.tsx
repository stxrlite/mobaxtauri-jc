import React from 'react';
import { LuCommand, LuMoon, LuPower, LuSun, LuTerminal } from 'react-icons/lu';
import { ask } from '@tauri-apps/plugin-dialog';
import { useSessionStore } from '../store/useSessionStore';
import { useAppearanceStore } from '../store/useAppearanceStore';
import { useTranslation } from '../store/useLocaleStore';
import { IconButton, Input, Kbd, Logo, Row, Text } from '../ui';
import styles from './TitleBar.module.css';

interface TitleBarProps {
  quickConnectRef: React.RefObject<HTMLInputElement | null>;
  quickConnectStr: string;
  setQuickConnectStr: (val: string) => void;
  onQuickConnect: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onOpenCommandPalette: () => void;
}

const TitleBar: React.FC<TitleBarProps> = ({
  quickConnectRef,
  quickConnectStr,
  setQuickConnectStr,
  onQuickConnect,
  onContextMenu,
  onOpenCommandPalette,
}) => {
  const { t } = useTranslation();
  const resolvedMode = useAppearanceStore((state) => state.resolvedMode);
  const updateAppearance = useAppearanceStore((state) => state.update);

  const shutdownAll = async () => {
    const confirmed = await ask(t('title.shutdownConfirm'), {
      title: 'MobaXTauri',
      kind: 'warning',
    });
    if (confirmed) useSessionStore.getState().shutdownAll();
  };

  return (
    <header className={styles.bar}>
      <Row gap={2} className={styles.brand}>
        <Logo size={20} />
        <Text size="md" weight="semibold">
          MobaXTauri
        </Text>
        <Text size="xs" tone="subtle" tabular>
          v{__APP_VERSION__}
        </Text>
      </Row>

      <Input
        ref={quickConnectRef}
        className={styles.quickConnect}
        size="sm"
        mono
        icon={LuTerminal}
        placeholder={t('title.quickConnect')}
        aria-label={t('title.quickConnect')}
        value={quickConnectStr}
        onChange={(event) => setQuickConnectStr(event.target.value)}
        onKeyDown={onQuickConnect}
        onContextMenu={onContextMenu}
        trailing={<Kbd>Enter</Kbd>}
      />

      <Row gap={1} justify="end" className={styles.actions}>
        <IconButton
          icon={LuCommand}
          label={t('title.commandPalette')}
          size="sm"
          onClick={onOpenCommandPalette}
        />
        <IconButton
          icon={resolvedMode === 'dark' ? LuSun : LuMoon}
          label={t('title.toggleTheme')}
          size="sm"
          onClick={() => updateAppearance({ mode: resolvedMode === 'dark' ? 'light' : 'dark' })}
        />
        <IconButton
          icon={LuPower}
          label={t('title.shutdown')}
          variant="danger"
          size="sm"
          onClick={() => void shutdownAll()}
        />
      </Row>
    </header>
  );
};

export default TitleBar;
