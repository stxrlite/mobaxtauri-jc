import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { message } from '@tauri-apps/plugin-dialog';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { TerminalInstance } from './Terminal';
import { useSessionStore, type SessionStatus } from '../store/useSessionStore';
import { useTerminalAppearanceStore } from '../store/useTerminalAppearanceStore';
import { useTranslation } from '../store/useLocaleStore';
import type { TranslationKey } from '../i18n/en';
import { popOutCloseChoice } from '../utils/popOutClose';
import { Button, Spinner, StatusDot, Text, type StatusDotState } from '../ui';
import styles from './DetachedTerminalView.module.css';

interface DetachedTerminalViewProps {
  sessionId: string;
}

const STATUS_DOT: Record<SessionStatus, { state: StatusDotState; label: TranslationKey }> = {
  connected: { state: 'connected', label: 'terminal.status.connected' },
  connecting: { state: 'connecting', label: 'terminal.status.connecting' },
  error: { state: 'error', label: 'terminal.status.error' },
  disconnected: { state: 'idle', label: 'terminal.status.disconnected' },
};

/**
 * Root of a pop-out window. The backend session is already connected, so the
 * terminal attaches instead of connecting. "Dock back" hands it to the main
 * window; closing the window asks whether to dock it back or disconnect it.
 */
const DetachedTerminalView: React.FC<DetachedTerminalViewProps> = ({ sessionId }) => {
  const { t } = useTranslation();
  const session = useSessionStore((state) =>
    state.sessions.find((entry) => entry.id === sessionId),
  );
  const [ready, setReady] = useState(false);
  const dockingRef = useRef(false);

  // The window boots with an empty store: load saved configs and rebuild the
  // instance entry (memory-only passwords are unavailable, so a dropped
  // session falls back to the normal credential prompt).
  useEffect(() => {
    const rebuild = () => {
      const state = useSessionStore.getState();
      if (!state.sessions.some((entry) => entry.id === sessionId)) {
        const configId = sessionId.split('::')[0];
        const config = state.sessions.find((entry) => entry.id === configId);
        if (config) {
          state.upsertSession({
            ...config,
            id: sessionId,
            configId,
            status: 'connected',
            ephemeral: true,
          });
        } else {
          // Quick-connect sessions have no saved profile; the window title is
          // all the metadata we have, and reconnect falls back to prompting.
          state.upsertSession({
            id: sessionId,
            name: document.title || sessionId,
            type: 'ssh',
            status: 'connected',
            ephemeral: true,
          });
        }
      }
      setReady(true);
    };
    useSessionStore.getState().loadSessions().then(rebuild, rebuild);
  }, [sessionId]);

  // Theme colors come from the backend; without them the terminal falls back
  // to the default palette instead of the one the main window shows.
  useEffect(() => {
    void useTerminalAppearanceStore.getState().fetchThemes();
  }, []);

  useEffect(() => {
    if (!session) return;
    document.title = session.name;
  }, [session]);

  useEffect(() => {
    // The cleanup chains onto the pending registration: React cleans up
    // effects once right away in development, and a missed cleanup left a
    // second listener that asked the close question twice.
    const unlisten = getCurrentWebviewWindow().onCloseRequested(async (event) => {
      if (dockingRef.current) return;
      const current = useSessionStore.getState().sessions.find((entry) => entry.id === sessionId);
      if (current?.status === 'connected') {
        const labels = {
          yes: t('terminal.dockBack'),
          no: t('terminal.disconnect'),
          cancel: t('common.cancel'),
        };
        const result = await message(t('terminal.popOutCloseMessage', { name: current.name }), {
          title: t('terminal.popOutCloseTitle'),
          kind: 'warning',
          buttons: labels,
        }).catch(() => 'Cancel');
        const choice = popOutCloseChoice(result, labels);
        if (choice === 'stay') {
          event.preventDefault();
          return;
        }
        if (choice === 'dock') {
          dockingRef.current = true;
          await emit('detached-dock', sessionId);
          return;
        }
      }
      await invoke('ssh_disconnect', { sessionId }).catch(() => {});
    });
    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, [sessionId, t]);

  const dockBack = useCallback(async () => {
    dockingRef.current = true;
    try {
      await emit('detached-dock', sessionId);
    } finally {
      await getCurrentWebviewWindow()
        .close()
        .catch(() => {});
    }
  }, [sessionId]);

  if (!ready || !session) {
    return (
      <div className={styles.loading}>
        <Spinner size="sm" />
        <Text size="sm" tone="muted">
          {t('terminal.detachedLoading')}
        </Text>
      </div>
    );
  }

  const status = STATUS_DOT[session.status];

  return (
    <div className={styles.window}>
      <header className={styles.header}>
        <StatusDot status={status.state} label={t(status.label)} />
        <Text size="sm" weight="semibold" truncate className={styles.title}>
          {session.name}
        </Text>
        <Button size="xs" variant="ghost" onClick={dockBack}>
          {t('terminal.dockBack')}
        </Button>
      </header>
      <div className={styles.body}>
        <TerminalInstance
          sessionId={sessionId}
          isVisible
          isFocused
          onActivate={() => {}}
          attachOnly
        />
      </div>
    </div>
  );
};

export default DetachedTerminalView;
