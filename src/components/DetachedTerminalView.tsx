import React, { useCallback, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { emit } from '@tauri-apps/api/event';
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow';
import { TerminalInstance } from './Terminal';
import { useSessionStore, type SessionStatus } from '../store/useSessionStore';
import { useTranslation } from '../store/useLocaleStore';
import type { TranslationKey } from '../i18n/en';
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
 * terminal attaches instead of connecting. Closing the window disconnects the
 * session; "Dock back" hands it to the main window instead.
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

  useEffect(() => {
    if (!session) return;
    document.title = session.name;
  }, [session]);

  useEffect(() => {
    const win = getCurrentWebviewWindow();
    let unlisten: (() => void) | null = null;
    win
      .onCloseRequested(async () => {
        if (dockingRef.current) return;
        await invoke('ssh_disconnect', { sessionId }).catch(() => {});
      })
      .then((dispose) => {
        unlisten = dispose;
      });
    return () => {
      unlisten?.();
    };
  }, [sessionId]);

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
