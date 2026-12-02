import React, { useEffect, useRef, useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebglAddon } from '@xterm/addon-webgl';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { invoke } from '@tauri-apps/api/core';
import { save } from '@tauri-apps/plugin-dialog';
import { readText, writeText } from '@tauri-apps/plugin-clipboard-manager';
import { canConnectDirectly } from '../utils/connectEligibility';
import { connectedBroadcastTargets } from '../utils/broadcastInput';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { useSessionStore, Session, SessionStatus } from '../store/useSessionStore';
import {
  getSshConnectionTimeoutSeconds,
  SSH_AUTH_PROMPT_EVENT,
  SSH_SINGLE_CHANNEL_EVENT,
  SSH_HOST_KEY_EVENT,
  SSH_SESSION_STATE_EVENT,
  type SshAuthPromptEvent,
  type SshConnectRequest,
  type SshHostKeyEvent,
  type SshSessionStateEvent,
  type TerminalChunk,
} from '../types/ssh';
import HostKeyModal from './HostKeyModal';
import SshAuthPromptModal, { type AuthWaitKind } from './SshAuthPromptModal';
import { useAppearanceStore } from '../store/useAppearanceStore';
import { useTerminalAppearanceStore } from '../store/useTerminalAppearanceStore';
import { useTranslation } from '../store/useLocaleStore';
import { resolveTerminalTheme, toXtermTheme } from '../utils/terminalAppearance';
import { attachCursorTrail, type CursorTrail } from '../utils/cursorTrail';
import { createInputCoalescer } from '../utils/inputCoalescer';
import { isMacPlatform, terminalClipboardAction } from '../utils/terminalClipboard';
import { resetDuoSftpNotice } from '../utils/duoSftpNotice';
import { loadReconnectSettings, reconnectDelayMs } from '../utils/reconnectPolicy';
import type { WorkspacePaneLayout } from '../utils/workspacePanes';
import {
  cancelScheduledDisconnect,
  consumeDetached,
  consumePendingAttach,
  scheduleDisconnect,
} from '../utils/detachedSessions';
import {
  DEFAULT_PANE_SPLIT_RATIOS,
  MAX_PANE_RATIO,
  MIN_PANE_RATIO,
  SESSION_DRAG_MIME,
  paneGridTemplate,
  movePaneSession,
  type PaneSplitRatios,
} from '../utils/workspacePanes';
import {
  LuChevronDown,
  LuChevronUp,
  LuCircle,
  LuCircleAlert,
  LuPlus,
  LuRotateCw,
  LuSearch,
  LuSquare,
  LuSquareTerminal,
  LuUnplug,
  LuX,
} from 'react-icons/lu';
import {
  Button,
  Card,
  EmptyState,
  Heading,
  IconButton,
  Input,
  Row,
  Spinner,
  Stack,
  Text,
  cx,
  fadeVariants,
  popVariants,
  springSoft,
  toaster,
} from '../ui';
import type { TranslationKey } from '../i18n/en';
import styles from './Terminal.module.css';
import '@xterm/xterm/css/xterm.css';
import {
  appendPendingOutput,
  takeWriteSlice,
  TERM_WRITE_BUDGET_CHARS,
} from '../utils/terminalOutput';

// ── XTerm colour themes ────────────────────────────────────────
const XTERM_THEME_LIGHT: XTerm['options']['theme'] = {
  background: '#ffffff',
  foreground: '#1e293b',
  cursor: '#38bdf8',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(56, 189, 248, 0.3)',
  black: '#1e293b',
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  blue: '#3b82f6',
  magenta: '#a855f7',
  cyan: '#06b6d4',
  white: '#f8fafc',
  brightBlack: '#64748b',
  brightRed: '#f87171',
  brightGreen: '#4ade80',
  brightYellow: '#facc15',
  brightBlue: '#60a5fa',
  brightMagenta: '#c084fc',
  brightCyan: '#22d3ee',
  brightWhite: '#ffffff',
};

const XTERM_THEME_DARK: XTerm['options']['theme'] = {
  background: '#0f172a',
  foreground: '#f1f5f9',
  cursor: '#38bdf8',
  cursorAccent: '#0f172a',
  selectionBackground: 'rgba(56, 189, 248, 0.3)',
  black: '#1e293b',
  red: '#ef4444',
  green: '#22c55e',
  yellow: '#eab308',
  blue: '#3b82f6',
  magenta: '#a855f7',
  cyan: '#06b6d4',
  white: '#f8fafc',
  brightBlack: '#64748b',
  brightRed: '#f87171',
  brightGreen: '#4ade80',
  brightYellow: '#facc15',
  brightBlue: '#60a5fa',
  brightMagenta: '#c084fc',
  brightCyan: '#22d3ee',
  brightWhite: '#ffffff',
};

type OverlayStatus = Exclude<SessionStatus, 'connected'>;

const OVERLAY_TITLES: Record<OverlayStatus, TranslationKey> = {
  connecting: 'terminal.status.connecting',
  error: 'terminal.status.error',
  disconnected: 'terminal.status.disconnected',
};

/** Smooth scrolling duration when enabled, in milliseconds. */
const SMOOTH_SCROLL_MS = 120;

/** Which corner of the pane the connection card uses. */
type OverlayEdge = 'top' | 'bottom';

interface ConnectionOverlayProps {
  status: OverlayStatus;
  target: string;
  error?: string;
  /** Kept on the side away from the terminal cursor. */
  edge: OverlayEdge;
  onRetry: () => void;
  onClose: () => void;
}

/**
 * Card in the right-hand corner of a pane that is not connected, on the
 * half away from the cursor; it glides between corners as output moves. Keystrokes still reach
 * the terminal underneath (r, q, Ctrl+C), so the card only adds buttons and
 * can be hidden to read the scrollback until the status changes.
 */
function ConnectionOverlay({
  status,
  target,
  error,
  edge,
  onRetry,
  onClose,
}: ConnectionOverlayProps) {
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(false);
  const connecting = status === 'connecting';
  const detail = connecting ? target : error || target;
  const StatusIcon = status === 'error' ? LuCircleAlert : LuUnplug;
  return (
    <motion.div
      className={cx(
        styles.overlay,
        edge === 'top' && styles.overlayTop,
        dismissed && styles.overlayDismissed,
      )}
      variants={fadeVariants}
      initial="hidden"
      animate={dismissed ? 'exit' : 'visible'}
      exit="exit"
    >
      <Card
        layout
        padding={4}
        className={cx(styles.overlayCard, connecting && styles.overlayCardCompact)}
        role="status"
        initial={{ opacity: 0, x: 24 }}
        animate={{ opacity: 1, x: 0 }}
        transition={springSoft}
      >
        <Row gap={3} align="start">
          {connecting ? (
            <Spinner size="sm" className={styles.overlayLead} />
          ) : (
            <StatusIcon
              className={cx(
                styles.overlayLead,
                styles.overlayIcon,
                status === 'error' && styles.overlayIconDanger,
              )}
              aria-hidden
            />
          )}
          <Stack gap={1} grow>
            <Heading level={4}>{t(OVERLAY_TITLES[status])}</Heading>
            <Text
              size="sm"
              tone="muted"
              mono={detail === target}
              className={styles.overlayDetail}
              title={detail}
            >
              {detail}
            </Text>
          </Stack>
          {!connecting && (
            <IconButton
              icon={LuX}
              label={t('terminal.overlayHide')}
              size="xs"
              onClick={() => setDismissed(true)}
            />
          )}
        </Row>
        <Text size="xs" tone="subtle">
          {t(connecting ? 'terminal.cancelConnectHint' : 'terminal.reconnectHint')}
        </Text>
        {!connecting && (
          <Row gap={2} justify="end">
            <Button size="sm" onClick={onClose}>
              {t('tabs.close')}
            </Button>
            <Button size="sm" variant="primary" icon={LuRotateCw} onClick={onRetry}>
              {t('common.retry')}
            </Button>
          </Row>
        )}
      </Card>
    </motion.div>
  );
}

interface TerminalInstanceProps {
  sessionId: string;
  isVisible: boolean;
  isFocused: boolean;
  broadcastTargets?: string[];
  onActivate: () => void;
  /** Skip the connect flow and attach to the already connected backend
   * session (detached windows and docked-back tabs). */
  attachOnly?: boolean;
}

const TerminalInstance: React.FC<TerminalInstanceProps> = ({
  sessionId,
  isVisible,
  isFocused,
  broadcastTargets = [],
  onActivate,
  attachOnly = false,
}) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const cursorTrailRef = useRef<CursorTrail | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const searchAddonRef = useRef<SearchAddon | null>(null);
  const unlistenDataRef = useRef<UnlistenFn | null>(null);
  const isDisconnectedRef = useRef(false);
  const lastActivityUpdateRef = useRef(0);
  const isPasswordModeRef = useRef(false);
  const passwordBufRef = useRef('');
  // Passphrase mode reuses the masked-intake machinery but submits into
  // the private-key passphrase prompt for the next connect attempt.
  const isPassphraseModeRef = useRef(false);
  const passphraseBufRef = useRef('');
  const passphraseRetryRef = useRef(0);
  const bellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFocusedRef = useRef(isFocused);
  const broadcastTargetsRef = useRef(broadcastTargets);
  const wasOfflineRef = useRef(!navigator.onLine);
  const networkReconnectRef = useRef(false);
  const connectionAttemptRef = useRef(false);
  const closedRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttemptRef = useRef(0);
  const autoReconnectRef = useRef<(term: XTerm) => boolean>(() => false);
  const recordingRef = useRef(false);
  const recordingStartLineRef = useRef(0);
  const { t } = useTranslation();
  const colorMode = useAppearanceStore((state) => state.resolvedMode);
  const themes = useTerminalAppearanceStore((state) => state.themes);
  const selectedThemeId = useTerminalAppearanceStore((state) => state.selectedThemeId);
  const fontPreferences = useTerminalAppearanceStore((state) => state.fontPreferences);
  const cursorPreferences = useTerminalAppearanceStore((state) => state.cursorPreferences);
  const motionPreference = useAppearanceStore((state) => state.preferences.motion);

  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [hostKeyPrompt, setHostKeyPrompt] = useState<SshHostKeyEvent | null>(null);
  const [authPrompt, setAuthPrompt] = useState<SshAuthPromptEvent | null>(null);
  const [overlayEdge, setOverlayEdge] = useState<OverlayEdge>('bottom');
  // A Duo factor was answered and the server is still confirming it.
  const [authWaiting, setAuthWaiting] = useState<AuthWaitKind | null>(null);
  const sessionStatus = useSessionStore(
    (state) => state.sessions.find((entry) => entry.id === sessionId)?.status,
  );
  const sessionType = useSessionStore(
    (state) => state.sessions.find((entry) => entry.id === sessionId)?.type,
  );
  const sessionError = useSessionStore(
    (state) => state.sessions.find((entry) => entry.id === sessionId)?.error,
  );
  const connectionTarget = useSessionStore((state) => {
    const entry = state.sessions.find((item) => item.id === sessionId);
    if (!entry?.host) return entry?.name ?? '';
    return `${entry.user ? `${entry.user}@` : ''}${entry.host}:${entry.port || 22}`;
  });
  // View state for the connection overlay: it waits for the first connection
  // attempt (so a fresh tab does not flash "Disconnected") and stays out of
  // the way while a password or passphrase is typed into the terminal.
  const [overlayArmed, setOverlayArmed] = useState(false);
  const [secretPrompt, setSecretPrompt] = useState(false);
  const [showBellFlash, setShowBellFlash] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  // The pill is anchored to the pane's top-right corner (x is the distance
  // from the right edge) so it stays clear of the start of terminal lines.
  // A new key ignores positions saved when it was anchored to the left.
  const RECORDING_PILL_KEY = 'mobaxtauri-recording-pill-pos-right';
  const [pillPos, setPillPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem(RECORDING_PILL_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { x: number; y: number };
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') return parsed;
      }
    } catch {
      // malformed storage → fall back to default corner
    }
    return { x: 16, y: 8 };
  });
  const wasDragRef = useRef(false);
  const pillPosRef = useRef(pillPos);

  useEffect(() => {
    pillPosRef.current = pillPos;
  }, [pillPos]);

  useEffect(() => {
    isFocusedRef.current = isFocused;
  }, [isFocused]);

  useEffect(() => {
    broadcastTargetsRef.current = broadcastTargets;
  }, [broadcastTargets]);

  const getSession = useCallback((): Session | undefined => {
    return useSessionStore.getState().sessions.find((s) => s.id === sessionId);
  }, [sessionId]);

  const toggleRecording = async () => {
    if (!recordingRef.current) {
      const buffer = xtermRef.current?.buffer.active;
      recordingStartLineRef.current = buffer ? buffer.baseY + buffer.cursorY : 0;
      recordingRef.current = true;
      setIsRecording(true);
      toaster.create({
        title: t('terminal.recordingStarted'),
        description: t('terminal.recordingStartedHint'),
        type: 'info',
      });
      return;
    }
    recordingRef.current = false;
    setIsRecording(false);
    const session = getSession();
    try {
      const path = await save({
        defaultPath: `${(session?.name ?? 'terminal').replace(/[^a-z0-9_-]+/gi, '-')}-recording.svg`,
        filters: [{ name: 'SVG terminal recording', extensions: ['svg'] }],
      });
      if (!path) return;
      const buffer = xtermRef.current?.buffer.active;
      const recordedLines: string[] = [];
      if (buffer) {
        for (let index = recordingStartLineRef.current; index < buffer.length; index += 1) {
          recordedLines.push(buffer.getLine(index)?.translateToString(true) ?? '');
        }
      }
      await invoke('export_terminal_recording', {
        path,
        title: `${session?.name ?? 'Terminal'} · ${new Date().toLocaleString()}`,
        lines: recordedLines,
      });
      toaster.create({
        title: t('terminal.recordingSaved'),
        description: path.split(/[\\/]/).pop() ?? path,
        type: 'success',
      });
    } catch (error) {
      toaster.create({
        title: t('terminal.recordingExportFailed'),
        description: String(error),
        type: 'error',
      });
    }
  };

  const handlePillPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.currentTarget.parentElement) return;
    const pill = event.currentTarget;
    const bounds = pill.parentElement?.getBoundingClientRect();
    if (!bounds) return;
    // Set up window-level drag listeners instead of pointer capture:
    // capturing on the pill retargets the later click to the pill, so the
    // record button's onClick would never fire.
    const start = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      pillX: pillPosRef.current.x,
      pillY: pillPosRef.current.y,
      boundWidth: bounds.width,
      boundHeight: bounds.height,
      pillWidth: pill.getBoundingClientRect().width,
      pillHeight: pill.getBoundingClientRect().height,
    };
    wasDragRef.current = false;

    const onMove = (move: PointerEvent) => {
      const offsetX = move.clientX - start.pointerX;
      const offsetY = move.clientY - start.pointerY;
      if (!wasDragRef.current && Math.abs(offsetX) + Math.abs(offsetY) <= 3) return;
      wasDragRef.current = true;
      const nextX = Math.min(
        Math.max(start.pillX - offsetX, 0),
        start.boundWidth - start.pillWidth,
      );
      const nextY = Math.min(
        Math.max(start.pillY + offsetY, 0),
        start.boundHeight - start.pillHeight,
      );
      setPillPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (wasDragRef.current) {
        try {
          localStorage.setItem(RECORDING_PILL_KEY, JSON.stringify(pillPosRef.current));
        } catch {
          // persistence failure must not break the pill
        }
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const updateStatus = useCallback(
    (status: SessionStatus, error?: string) => {
      useSessionStore.getState().updateSessionStatus(sessionId, status, error);
    },
    [sessionId],
  );

  const cancelAutoReconnect = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  // ── Private-key passphrase prompt inside terminal ────────────
  // Reuses the masked-intake machinery of the password prompt: keystrokes
  // stay in refs, backend only ever receives the final attempt payload.
  const promptPassphrase = useCallback(
    (hint: string | null) => {
      const term = xtermRef.current;
      if (!term) return;
      isPassphraseModeRef.current = true;
      passphraseBufRef.current = '';
      setSecretPrompt(true);
      if (hint) {
        term.write(`\x1b[33m${hint}\x1b[0m\r\n`);
      }
      term.write(`\x1b[33m${t('terminal.privateKeyPassphrase')}\x1b[0m`);
    },
    [t],
  );

  // ── Password prompt inside terminal ─────────────────────────
  const promptPassword = useCallback(() => {
    const term = xtermRef.current;
    const diagnostics = window as unknown as Record<string, unknown>;
    const diagConsole = (diagnostics.__MOBAXTERM_CONSOLE ??= []) as string[];
    diagConsole.push(`${new Date().toISOString()} promptPassword: term=${!!term}`);
    if (diagConsole.length > 200) diagConsole.splice(0, diagConsole.length - 200);
    if (!term) return;
    const session = getSession();
    isPasswordModeRef.current = true;
    passwordBufRef.current = '';
    setSecretPrompt(true);
    term.write(
      `\x1b[33m${t('terminal.passwordFor', { user: session?.user || 'user', host: session?.host || 'host' })}\x1b[0m`,
    );
  }, [getSession, t]);

  // ── Reconnect / disconnect banner ────────────────────────────
  const showReconnectBanner = useCallback(
    (term: XTerm) => {
      if (isDisconnectedRef.current) return;
      isDisconnectedRef.current = true;
      setOverlayArmed(true);
      term.writeln('');
      term.writeln('\x1b[33m──────────────────────────────────────────────────────\x1b[0m');
      term.writeln(`\x1b[33m  ⚠  ${t('terminal.disconnected')}\x1b[0m`);
      term.writeln(`\x1b[33m  ${t('terminal.reconnectHint')}\x1b[0m`);
      term.writeln('\x1b[33m──────────────────────────────────────────────────────\x1b[0m');
    },
    [t],
  );

  // ── Reconnect logic ────────────────────────────────────────────────────────
  const doConnect = useCallback(
    async (password?: string, keyPassphrase?: string) => {
      if (connectionAttemptRef.current) return;
      const session = getSession();
      if (!session || session.type !== 'ssh') return;
      const { host, user } = session;
      if (!host || !user) return;

      const term = xtermRef.current;
      if (!term) return;

      connectionAttemptRef.current = true;

      try {
        updateStatus('connecting');
        setAuthWaiting(null);
        setOverlayArmed(true);
        term.writeln(
          `\r\n\x1b[38;5;81m● Connecting to ${user}@${host}:${session.port || 22}...\x1b[0m`,
        );

        const jumpConfigId = session.jumpSessionId;
        const jumpInstance = jumpConfigId
          ? (useSessionStore
              .getState()
              .sessions.find(
                (entry) => entry.id === jumpConfigId && entry.status === 'connected',
              ) ??
            useSessionStore
              .getState()
              .sessions.find(
                (entry) => entry.configId === jumpConfigId && entry.status === 'connected',
              ))
          : undefined;

        await invoke('ssh_connect', {
          request: {
            sessionId,
            host,
            port: session.port || 22,
            user,
            password: password ?? session.password ?? null,
            privateKeyPath: session.privateKeyPath ?? null,
            keyPassphrase: keyPassphrase ?? null,
            useAgent: session.useAgent ?? false,
            allowKeyboardInteractive: session.allowKeyboardInteractive ?? true,
            credentialSessionId: session.configId ?? session.id,
            jumpSessionId: jumpInstance?.id ?? session.jumpSessionId ?? null,
            startupCommand: session.startupCommand ?? null,
            logOutput: session.logOutput ?? false,
            singleChannel: session.singleChannel ?? false,
            useSavedCredential: Boolean(session.savePassword && !password && !session.password),
            connectionTimeoutSecs: getSshConnectionTimeoutSeconds(),
          } satisfies SshConnectRequest,
        });
        updateStatus('connected');
        useSessionStore.getState().recordConnection(sessionId, 'connected');
        isDisconnectedRef.current = false;
        reconnectAttemptRef.current = 0;
        cancelAutoReconnect();
        passphraseRetryRef.current = 0;
        term.writeln(`\x1b[32m✔ Connected.\x1b[0m\r\n`);

        // Detect OS if not already set
        if (!session.os) {
          try {
            const detectedOs = await invoke<string>('ssh_detect_os', { sessionId });
            useSessionStore.getState().updateSession(sessionId, { os: detectedOs });
          } catch (osErr) {
            console.warn('OS detection failed:', osErr);
          }
        }
      } catch (err) {
        const errMsg = String(err);
        updateStatus('error', errMsg);
        useSessionStore.getState().recordConnection(sessionId, 'failed', errMsg);
        term.writeln(`\x1b[31m✘ Connection failed: ${errMsg}\x1b[0m`);
        if (errMsg.includes('Saved credential is unavailable')) {
          promptPassword();
          return;
        }
        if (errMsg.includes('Password authentication was rejected')) {
          // Wrong credential is the movable part here: let the user retype
          // instead of forcing a reconnect cycle.
          promptPassword();
          return;
        }
        if (errMsg.includes('KEY PASSPHRASE REQUIRED')) {
          promptPassphrase(null);
          return;
        }
        if (
          errMsg.includes('Authentication prompt cancelled') ||
          errMsg.includes('Authentication prompt timed out') ||
          errMsg.includes('Keyboard-interactive authentication was rejected')
        ) {
          showReconnectBanner(term);
          return;
        }
        if (errMsg.includes('passphrase is incorrect')) {
          if (++passphraseRetryRef.current >= 3) {
            term.writeln(
              `\x1b[33m${t('terminal.passphraseAttempts', { count: passphraseRetryRef.current })}\x1b[0m`,
            );
            passphraseRetryRef.current = 0;
            showReconnectBanner(term);
            return;
          }
          promptPassphrase(t('terminal.passphraseRejected'));
          return;
        }
        if (!autoReconnectRef.current(term)) showReconnectBanner(term);
      } finally {
        connectionAttemptRef.current = false;
      }
    },
    [
      sessionId,
      getSession,
      updateStatus,
      promptPassword,
      promptPassphrase,
      showReconnectBanner,
      cancelAutoReconnect,
      t,
    ],
  );

  const scheduleAutoReconnect = useCallback(
    (term: XTerm): boolean => {
      if (closedRef.current) return false;
      const session = getSession();
      if (!session || session.type !== 'ssh' || !canConnectDirectly(session)) return false;
      const settings = loadReconnectSettings();
      if (!settings.enabled || wasOfflineRef.current) return false;
      if (reconnectTimerRef.current !== null) return true;

      isDisconnectedRef.current = true;
      reconnectAttemptRef.current += 1;
      const delay = reconnectDelayMs(reconnectAttemptRef.current, settings.maxDelaySecs);
      const seconds = Math.max(1, Math.round(delay / 1000));
      term.writeln(`\x1b[33m${t('terminal.autoReconnectIn', { seconds })}\x1b[0m`);
      term.writeln(`\x1b[90m${t('terminal.autoReconnectCancelHint')}\x1b[0m`);
      reconnectTimerRef.current = setTimeout(() => {
        reconnectTimerRef.current = null;
        if (!useSessionStore.getState().sessions.some((entry) => entry.id === sessionId)) return;
        void doConnect();
      }, delay);
      return true;
    },
    [doConnect, getSession, sessionId, t],
  );

  useEffect(() => {
    autoReconnectRef.current = scheduleAutoReconnect;
    return () => cancelAutoReconnect();
  }, [scheduleAutoReconnect, cancelAutoReconnect]);

  // Store the presented key and retry the connection (Trust and connect).
  const acceptHostKey = useCallback(
    async (prompt: SshHostKeyEvent) => {
      setHostKeyPrompt(null);
      try {
        await invoke('ssh_trust_host_key', {
          host: prompt.host,
          port: prompt.port,
          keyType: prompt.keyType,
          fingerprint: prompt.fingerprint,
        });
        void doConnect();
      } catch (err) {
        console.error('Failed to store host key:', err);
      }
    },
    [doConnect],
  );

  // Reconnect open SSH terminals when the operating system reports that the
  // network is available again. This reuses the normal credential and key path.
  useEffect(() => {
    const handleOffline = () => {
      const session = getSession();
      if (session?.type !== 'ssh') return;
      wasOfflineRef.current = true;
      networkReconnectRef.current = false;
      reconnectAttemptRef.current = 0;
      cancelAutoReconnect();
      isDisconnectedRef.current = true;
      updateStatus('disconnected', 'Network unavailable');
      xtermRef.current?.writeln('\r\n\x1b[33m● Network unavailable. Waiting to reconnect…\x1b[0m');
      invoke('ssh_disconnect', { sessionId }).catch(() => {});
    };

    const handleOnline = async () => {
      const session = getSession();
      if (session?.type !== 'ssh' || !wasOfflineRef.current || networkReconnectRef.current) return;
      wasOfflineRef.current = false;
      networkReconnectRef.current = true;
      xtermRef.current?.writeln('\r\n\x1b[38;5;81m● Network restored. Reconnecting…\x1b[0m');
      try {
        await doConnect();
      } finally {
        networkReconnectRef.current = false;
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [doConnect, getSession, sessionId, updateStatus, cancelAutoReconnect]);

  // ── Mount: create XTerm, wire up SSH events ──────────────────
  useEffect(() => {
    if (!terminalRef.current) return;

    const isLight = colorMode === 'light';
    const appearance = useTerminalAppearanceStore.getState();
    const initialTheme = resolveTerminalTheme(
      appearance.themes,
      appearance.selectedThemeId,
      colorMode,
    );
    const fontPreferences = appearance.fontPreferences;
    const savedScrollback = Math.min(
      Math.max(parseInt(localStorage.getItem('terminal-scrollback') || '10000', 10), 1000),
      200000,
    );
    const term = new XTerm({
      cursorBlink: appearance.cursorPreferences.blink,
      cursorStyle: appearance.cursorPreferences.style,
      fontSize: fontPreferences.size,
      fontFamily: fontPreferences.family,
      lineHeight: fontPreferences.lineHeight,
      fontWeight: fontPreferences.weight,
      theme: initialTheme
        ? toXtermTheme(initialTheme)
        : isLight
          ? XTERM_THEME_LIGHT
          : XTERM_THEME_DARK,
      allowProposedApi: true,
      scrollback: savedScrollback,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);

    const searchAddon = new SearchAddon();
    term.loadAddon(searchAddon);
    searchAddonRef.current = searchAddon;

    term.open(terminalRef.current);

    // GPU-accelerated rendering; fall back to the DOM renderer when a
    // WebGL context cannot be created (e.g. missing GPU or blocked driver).
    // Contexts are also lost at runtime under sustained heavy output on
    // some Windows/WebView2 GPU stacks; an unrecovered loss presents as a
    // terminal that stops repainting entirely, so dispose on loss and let
    // xterm drop back to its DOM renderer.
    try {
      const webglAddon = new WebglAddon();
      webglAddon.onContextLoss(() => {
        try {
          webglAddon.dispose();
        } catch {
          // already disposed / detached
        }
      });
      term.loadAddon(webglAddon);
    } catch {
      // keep default renderer
    }

    // Unicode 11 width rules keep wide chars/emoji and the cursor aligned
    // in TUIs such as vim and htop.
    const unicode11Addon = new Unicode11Addon();
    term.loadAddon(unicode11Addon);
    term.unicode.activeVersion = '11';

    term.onBell(() => {
      if (bellTimerRef.current) clearTimeout(bellTimerRef.current);
      setShowBellFlash(true);
      bellTimerRef.current = setTimeout(() => setShowBellFlash(false), 700);
      if (!isFocusedRef.current) {
        useSessionStore.getState().updateSessionBell(sessionId, true);
      }
    });

    const copySelection = async () => {
      const text = term.getSelection();
      if (!text) return;
      try {
        await writeText(text);
        // Clearing the selection lets the next Ctrl+C interrupt again.
        term.clearSelection();
      } catch (err) {
        console.error('Failed to copy terminal selection:', err);
      }
    };
    const pasteClipboard = async () => {
      try {
        const text = await readText();
        if (text) term.paste(text);
      } catch (err) {
        console.error('Failed to paste into the terminal:', err);
      }
    };
    const isMac = isMacPlatform();

    // Keyboard copy and paste, then Ctrl+F search.
    term.attachCustomKeyEventHandler((e) => {
      const clipboard = terminalClipboardAction(e, term.hasSelection(), isMac);
      if (clipboard) {
        if (e.type === 'keydown') {
          e.preventDefault();
          void (clipboard === 'copy' ? copySelection() : pasteClipboard());
        }
        return false;
      }
      if (e.ctrlKey && e.key === 'f') {
        if (e.type === 'keydown') {
          setShowSearch(true);
        }
        return false;
      }
      if (e.key === 'Escape' && e.type === 'keydown') {
        setShowSearch(false);
        searchAddon.clearDecorations();
        return true;
      }
      return true;
    });
    fitAddon.fit();

    xtermRef.current = term;
    cursorTrailRef.current = attachCursorTrail(term);
    fitRef.current = fitAddon;

    // Diagnostic hook for external tooling (WebDriver stress runs): the
    // buffer stays queryable regardless of the active renderer. Not part
    // of the app API; harmless when unused.
    const diagnostics = window as unknown as Record<string, unknown>;
    const registry = (diagnostics.__MOBAXTERM_TERMS ??= {}) as Record<string, XTerm>;
    registry[sessionId] = term;
    diagnostics.__MOBAXTERM_STORE = useSessionStore;
    // Mirror terminal-lifecycle console failures into an in-memory ring so
    // WebDriver tooling can inspect them; bounded and silent.
    const diagConsole = (diagnostics.__MOBAXTERM_CONSOLE ??= []) as string[];
    const mirror = (label: string, detail: string = '') => {
      diagConsole.push(`${new Date().toISOString()} ${label}: ${detail}`);
      if (diagConsole.length > 200) diagConsole.splice(0, diagConsole.length - 200);
    };
    mirror('mount');

    const session = getSession();
    let disposed = false;
    let pendingOutput: string[] = [];
    let pendingOutputChars = 0;
    let outputWriteInProgress = false;
    let outputFrame: number | null = null;
    let inputChain: Promise<void> = Promise.resolve();

    const flushOutput = () => {
      outputFrame = null;
      if (disposed || outputWriteInProgress || pendingOutput.length === 0) return;

      // Hand xterm at most one frame's worth per write: a single multi-MB
      // term.write parses synchronously and freezes the tab, which is
      // exactly what cat/tail/less bursts escalated into.
      const sliced = takeWriteSlice(pendingOutput, TERM_WRITE_BUDGET_CHARS);
      pendingOutput = sliced.remaining;
      pendingOutputChars = sliced.remainingChars;
      outputWriteInProgress = true;
      term.write(sliced.text, () => {
        outputWriteInProgress = false;
        if (!disposed && pendingOutput.length > 0 && outputFrame === null) {
          outputFrame = requestAnimationFrame(flushOutput);
        }
      });
    };

    const queueOutput = (data: string) => {
      // Render-pace the backlog: an unbounded array under a sustained
      // multi-MB burst grew until GC froze the tab. Bounding it replaces
      // old queued bytes with a drop notice, the same trade scrollback
      // already makes.
      const bounded = appendPendingOutput(pendingOutput, pendingOutputChars, data);
      pendingOutput = bounded.items;
      pendingOutputChars = bounded.totalChars;
      if (!outputWriteInProgress && outputFrame === null) {
        outputFrame = requestAnimationFrame(flushOutput);
      }
    };

    // Broadcast keystrokes only from the focused pane, and only to visible
    // panes that are still connected. Authentication input never reaches this
    // path because password/passphrase modes return earlier.
    const sendBroadcastData = (data: string, targets: string[]) => {
      const recipients = [sessionId, ...targets].filter(
        (id, index, ids) => ids.indexOf(id) === index,
      );
      inputChain = inputChain
        .then(async () => {
          if (disposed) return;
          await Promise.all(
            recipients.map((id) => invoke('ssh_send_data', { sessionId: id, data })),
          );
        })
        .catch((err: unknown) => {
          if (disposed) return;
          console.error('Failed to broadcast terminal input:', err);
        });
    };

    // Keystrokes typed while a send is in flight go out together, in order.
    const sendCommand = session?.type === 'local' ? 'local_shell_write' : 'ssh_send_data';
    const sendInput = createInputCoalescer(
      async (data) => {
        // Let earlier broadcast input finish first, so order holds across modes.
        await inputChain;
        if (disposed) return;
        await invoke(sendCommand, { sessionId, data });
      },
      (err) => {
        if (disposed) return;
        console.error('Failed to send terminal data:', err);
        const errStr = String(err);
        if (
          errStr.includes('Send failed') ||
          errStr.includes('Send timed out') ||
          errStr.includes('Session not found')
        ) {
          updateStatus('disconnected', errStr);
          showReconnectBanner(term);
        }
      },
    );

    // ── Welcome banner ─────────────────────────────────────
    let bannerShown = false;
    const writeBanner = () => {
      bannerShown = true;
      term.writeln(`\x1b[38;5;81m● MobaxTauri\x1b[0m v0.15.0`);
      if (session?.type === 'ssh') {
        term.writeln(
          `  Session: \x1b[32m${session.name}\x1b[0m  → \x1b[36m${session.user}@${session.host}:${session.port || 22}\x1b[0m`,
        );
      } else {
        term.writeln(
          `  ${t('terminal.session')}: \x1b[32m${session?.name || t('terminal.localTerminal')}\x1b[0m`,
        );
      }
      term.writeln('');
    };

    // A pop-out window or docked-back tab attaches to its live session. So
    // does a terminal whose disconnect from this window is still pending:
    // it just unmounted and mounted again (React does this once in
    // development).
    const remounted = cancelScheduledDisconnect(sessionId);
    const attachOnMount =
      (session?.type === 'ssh' && (consumePendingAttach(sessionId) || attachOnly || remounted)) ||
      (session?.type === 'local' && remounted);
    if (!attachOnMount) writeBanner();

    // While attaching, live output waits until the session's history is
    // replayed, then skips chunks the replay already holds.
    let heldOutput: TerminalChunk[] | null = attachOnMount ? [] : null;
    let replayedThrough = 0;
    const receiveOutput = (chunk: TerminalChunk) => {
      if (heldOutput) {
        heldOutput.push(chunk);
        return;
      }
      if (chunk.seq <= replayedThrough) return;
      queueOutput(chunk.data);
    };
    const releaseOutput = (replay?: TerminalChunk) => {
      const held = heldOutput ?? [];
      heldOutput = null;
      if (replay) {
        replayedThrough = replay.seq;
        if (replay.data) queueOutput(replay.data);
      }
      held.forEach(receiveOutput);
    };

    // ── SSH data listener (from backend) ───────────────────
    const setupListeners = async () => {
      const [unData, unState, unHostKey, unAuthPrompt, unSingleChannel] = await Promise.all([
        listen<TerminalChunk>(`ssh-data-${sessionId}`, (event) => {
          receiveOutput(event.payload);
          const now = Date.now();
          if (now - lastActivityUpdateRef.current >= 1000) {
            lastActivityUpdateRef.current = now;
            useSessionStore.getState().updateLastActivity(sessionId);
          }
        }),
        listen<SshSessionStateEvent>(SSH_SESSION_STATE_EVENT, (event) => {
          if (event.payload.sessionId !== sessionId || event.payload.status !== 'disconnected') {
            return;
          }
          updateStatus('disconnected');
          useSessionStore.getState().recordConnection(sessionId, 'disconnected');
          if (event.payload.reason === 'requested') return;
          if (event.payload.reason === 'idle_timeout') {
            // Reconnecting would immediately idle out again, so the idle
            // close never auto-reconnects; it just informs the user.
            term.writeln(`\r\n\x1b[33m● ${t('terminal.idleClosed')}\x1b[0m`);
            invoke('ssh_disconnect', { sessionId }).catch(() => {});
            return;
          }
          if (!autoReconnectRef.current(term)) showReconnectBanner(term);
          invoke('ssh_disconnect', { sessionId }).catch(() => {});
        }),
        listen<SshHostKeyEvent>(SSH_HOST_KEY_EVENT, (event) => {
          if (event.payload.sessionId !== sessionId) return;
          setHostKeyPrompt(event.payload);
        }),
        listen<SshAuthPromptEvent>(SSH_AUTH_PROMPT_EVENT, (event) => {
          if (event.payload.sessionId !== sessionId) return;
          setAuthWaiting(null);
          setAuthPrompt(event.payload);
        }),
        // The server runs Duo inside every session: mark the session so SFTP
        // waits for first use, and remember it on the saved session so later
        // logins ask for Duo once.
        listen<string>(SSH_SINGLE_CHANNEL_EVENT, (event) => {
          if (event.payload !== sessionId) return;
          resetDuoSftpNotice(sessionId);
          const store = useSessionStore.getState();
          const current = getSession();
          if (!current) return;
          const savedId = current.ephemeral ? null : (current.configId ?? current.id);
          const saved = savedId ? store.sessions.find((entry) => entry.id === savedId) : undefined;
          const alreadyKnown = saved ? saved.singleChannel : current.singleChannel;
          if (!current.singleChannel) store.updateSession(sessionId, { singleChannel: true });
          if (saved && !saved.singleChannel) store.updateSession(saved.id, { singleChannel: true });
          if (alreadyKnown) return;
          toaster.create({
            title: t('terminal.singleChannelTitle'),
            description: t('terminal.singleChannelDetail'),
            type: 'info',
            duration: 8000,
          });
        }),
      ]);
      unlistenDataRef.current = () => {
        unData();
        unState();
        unHostKey();
        unAuthPrompt();
        unSingleChannel();
      };
      if (disposed) unlistenDataRef.current();
    };

    if (session?.type === 'ssh') {
      void setupListeners()
        .then(async () => {
          if (disposed) {
            mirror('listeners ready but disposed', session?.type);
            return;
          }
          if (attachOnMount) {
            // Detach/dock reattach: the backend session is (still) live, so
            // the listeners and the replayed history are all that is needed.
            // If it dropped in between, fall back to the normal connect flow.
            const connected = await invoke<boolean>('ssh_is_connected', { sessionId }).catch(
              () => false,
            );
            if (disposed) return;
            if (connected) {
              const replay = await invoke<TerminalChunk>('ssh_terminal_replay', {
                sessionId,
              }).catch(() => undefined);
              if (disposed) return;
              mirror('attached to live session');
              releaseOutput(replay);
              updateStatus('connected');
              setOverlayArmed(true);
              isDisconnectedRef.current = false;
              return;
            }
            mirror('attach target lost, falling back to connect');
            releaseOutput();
            writeBanner();
          }
          mirror('listeners ready, branching', canConnectDirectly(session) ? 'saved-c' : 'prompt');
          if (canConnectDirectly(session)) {
            void doConnect();
          } else {
            promptPassword();
          }
        })
        .catch((error: unknown) => {
          if (!disposed) {
            mirror(
              'listener setup failed',
              typeof error === 'string' ? error : JSON.stringify(error),
            );
            console.error('Failed to attach SSH terminal listeners:', error);
          }
        });
    }

    // ── Local shell ─────────────────────────────────────────
    // Starts the tab's shell, or attaches to the one still running after a
    // remount and replays its history.
    const startLocalShell = async () => {
      heldOutput ??= [];
      isDisconnectedRef.current = false;
      updateStatus('connecting');
      try {
        const started = await invoke<boolean>('local_shell_open', {
          sessionId,
          cols: term.cols,
          rows: term.rows,
        });
        if (disposed) return;
        if (started && !bannerShown) writeBanner();
        const replay = started
          ? undefined
          : await invoke<TerminalChunk>('ssh_terminal_replay', { sessionId }).catch(
              () => undefined,
            );
        if (disposed) return;
        releaseOutput(replay);
        updateStatus('connected');
      } catch (error) {
        if (disposed) return;
        releaseOutput();
        const message = String(error);
        term.writeln(`\r\n\x1b[31m● ${message}\x1b[0m`);
        updateStatus('error', message);
        showReconnectBanner(term);
      }
    };

    if (session?.type === 'local') {
      void setupListeners()
        .then(() => {
          if (!disposed) void startLocalShell();
        })
        .catch((error: unknown) => {
          if (!disposed) console.error('Failed to attach local terminal listeners:', error);
        });
    }

    // ── Terminal input handler ──────────────────────────────
    const handleTerminalData = (data: string) => {
      // Passphrase mode: masked intake like password mode, submitted to
      // the private-key passphrase retry path.
      if (isPassphraseModeRef.current) {
        if (data === '\r' || data === '\n') {
          term.writeln('');
          isPassphraseModeRef.current = false;
          setSecretPrompt(false);
          const passphrase = passphraseBufRef.current;
          passphraseBufRef.current = '';
          doConnect(undefined, passphrase);
        } else if (data === '\x7f' || data === '\b') {
          if (passphraseBufRef.current.length > 0) {
            passphraseBufRef.current = passphraseBufRef.current.slice(0, -1);
            term.write('\b \b');
          }
        } else if (data === '\x03') {
          // Ctrl+C: cancel prompting, return to the reconnect state
          term.writeln(`\r\n\x1b[90m${t('terminal.cancelled')}\x1b[0m`);
          isPassphraseModeRef.current = false;
          passphraseBufRef.current = '';
          setSecretPrompt(false);
          showReconnectBanner(term);
        } else {
          passphraseBufRef.current += data;
          term.write('*');
        }
        return;
      }

      // Password mode: capture locally, don't send to backend
      if (isPasswordModeRef.current) {
        if (data === '\r' || data === '\n') {
          // Submit password
          term.writeln('');
          isPasswordModeRef.current = false;
          setSecretPrompt(false);
          const pwd = passwordBufRef.current;
          passwordBufRef.current = '';
          doConnect(pwd);
        } else if (data === '\x7f' || data === '\b') {
          // Backspace
          if (passwordBufRef.current.length > 0) {
            passwordBufRef.current = passwordBufRef.current.slice(0, -1);
            term.write('\b \b');
          }
        } else if (data === '\x03') {
          // Ctrl+C: cancel
          term.writeln(`\r\n\x1b[90m${t('terminal.cancelled')}\x1b[0m`);
          isPasswordModeRef.current = false;
          passwordBufRef.current = '';
          setSecretPrompt(false);
          showReconnectBanner(term);
        } else {
          passwordBufRef.current += data;
          term.write('*');
        }
        return;
      }

      const currentSession = getSession();

      // Handle stale/disconnected sessions even if the backend event arrived
      // before this terminal finished attaching its listener.
      if (isDisconnectedRef.current || currentSession?.status !== 'connected') {
        if (reconnectTimerRef.current !== null) {
          cancelAutoReconnect();
          term.writeln(`\r\n\x1b[90m${t('terminal.autoReconnectCancelled')}\x1b[0m`);
        }
        if (data === '\x03' && currentSession?.status === 'connecting') {
          invoke('ssh_disconnect', { sessionId }).catch(() => {});
          updateStatus('disconnected', 'Connection cancelled');
          isDisconnectedRef.current = true;
          return;
        }
        if (data === 'r' || data === 'R') {
          isDisconnectedRef.current = false;
          reconnectAttemptRef.current = 0;
          if (currentSession?.type === 'local') {
            void startLocalShell();
          } else if (currentSession && canConnectDirectly(currentSession)) {
            doConnect();
          } else {
            promptPassword();
          }
          return;
        }
        if (data === 'q' || data === 'Q') {
          useSessionStore.getState().closeTab(sessionId);
          return;
        }
        return; // Ignore other keys in disconnected mode
      }

      // Normal mode: send data to SSH backend. Broadcast only from the
      // focused pane and only to visible, connected SSH panes.
      if (currentSession?.type === 'ssh') {
        const targets = isFocusedRef.current
          ? connectedBroadcastTargets(
              broadcastTargetsRef.current,
              sessionId,
              useSessionStore.getState().sessions,
            )
          : [];
        if (targets.length > 0) sendBroadcastData(data, targets);
        else sendInput(data);
      } else if (currentSession?.type === 'local') {
        sendInput(data);
      }
    };
    term.onData(handleTerminalData);

    // Diagnostic hook: external tooling feeds text through the exact same
    // onData path as real keystrokes (password prompts included).
    const sendHook = (diagnostics.__MOBAXTERM_SEND ??= {}) as Record<
      string,
      (text: string) => void
    >;
    sendHook[sessionId] = handleTerminalData;

    // ── Resize handler ─────────────────────────────────────
    const handleResize = () => {
      fitAddon.fit();
    };
    window.addEventListener('resize', handleResize);

    // ── Notify backend of terminal resize ──────────────────
    // Keep the connection card on the half of the pane the cursor is not
    // in, so it never covers the line being typed or read.
    const placeOverlay = () => {
      const edge: OverlayEdge = term.buffer.active.cursorY >= term.rows / 2 ? 'top' : 'bottom';
      setOverlayEdge((current) => (current === edge ? current : edge));
    };
    term.onCursorMove(placeOverlay);
    term.onResize(placeOverlay);

    term.onResize(({ cols, rows }) => {
      if (session?.type === 'ssh') {
        invoke('ssh_resize', { sessionId, cols, rows }).catch(() => {});
      } else if (session?.type === 'local') {
        invoke('local_shell_resize', { sessionId, cols, rows }).catch(() => {});
      }
    });

    // ── Snippet execution listener (Tauri native event) ────
    const unlistenSnippet = listen<string>(`snippet-execute-${sessionId}`, (event) => {
      const data = event.payload;
      const currentSession = useSessionStore.getState().sessions.find((s) => s.id === sessionId);
      if (currentSession?.type === 'ssh' || currentSession?.type === 'local') {
        sendInput(data);
      } else {
        term.write(data);
      }
    });

    // ── Cleanup on tab close ───────────────────────────────
    return () => {
      disposed = true;
      if (outputFrame !== null) cancelAnimationFrame(outputFrame);
      pendingOutput = [];
      pendingOutputChars = 0;
      delete (window as unknown as Record<string, Record<string, unknown>>).__MOBAXTERM_SEND?.[
        sessionId
      ];
      window.removeEventListener('resize', handleResize);
      unlistenSnippet.then((fn) => fn());
      unlistenDataRef.current?.();

      closedRef.current = true;
      if (bellTimerRef.current) {
        clearTimeout(bellTimerRef.current);
        bellTimerRef.current = null;
      }
      cancelAutoReconnect();

      // Disconnect SSH when tab is closed, unless the terminal moved into a
      // detached window, which keeps the backend session alive, or mounts
      // again right away.
      const sess = getSession();
      if (sess?.type === 'ssh' && !consumeDetached(sessionId)) {
        scheduleDisconnect(sessionId, () => {
          invoke('ssh_auth_cancel', { sessionId }).catch(() => {});
          invoke('ssh_disconnect', { sessionId }).catch(() => {});
        });
      } else if (sess?.type === 'local') {
        scheduleDisconnect(sessionId, () => {
          invoke('local_shell_close', { sessionId }).catch(() => {});
        });
      }

      cursorTrailRef.current?.dispose();
      cursorTrailRef.current = null;
      term.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // ── Fit when becoming visible (tab switch or view switch) ──
  useEffect(() => {
    if (isVisible && fitRef.current && xtermRef.current) {
      // Use longer delay and retry to handle layout transitions
      // (e.g. parent container switching from display:none to display:flex)
      let cancelled = false;
      const doFit = (attempt: number) => {
        if (cancelled) return;
        fitRef.current?.fit();
        if (isFocused) xtermRef.current?.focus();
        // Retry up to 3 times in case layout isn't settled
        if (attempt < 3) {
          setTimeout(() => doFit(attempt + 1), 100 * (attempt + 1));
        }
      };
      const timer = setTimeout(() => doFit(1), 100);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
  }, [isVisible, isFocused]);

  // Splitting a flex container changes pane width without firing a window
  // resize event. Observe the real host size so xterm and the PTY stay aligned.
  useEffect(() => {
    const host = terminalRef.current;
    if (!host || !isVisible) return;

    let frame: number | null = null;
    const fitToHost = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = null;
        if (host.clientWidth > 0 && host.clientHeight > 0) fitRef.current?.fit();
      });
    };
    const observer = new ResizeObserver(fitToHost);
    observer.observe(host);
    fitToHost();

    return () => {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [isVisible]);

  // Apply theme and font preferences immediately, including when the
  // catalogue finishes loading or the settings change while open.
  useEffect(() => {
    const term = xtermRef.current;
    if (!term) return;
    const theme = resolveTerminalTheme(themes, selectedThemeId, colorMode);
    term.options.theme = theme
      ? toXtermTheme(theme)
      : colorMode === 'light'
        ? XTERM_THEME_LIGHT
        : XTERM_THEME_DARK;
    term.options.fontFamily = fontPreferences.family;
    term.options.fontSize = fontPreferences.size;
    term.options.lineHeight = fontPreferences.lineHeight;
    term.options.fontWeight = fontPreferences.weight;

    // Motion effects follow the interface's animation level.
    const motionAllowed =
      motionPreference === 'full' ||
      (motionPreference === 'system' &&
        !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    term.options.cursorStyle = cursorPreferences.style;
    term.options.cursorBlink = cursorPreferences.blink;
    term.options.smoothScrollDuration =
      cursorPreferences.smoothScroll && motionAllowed ? SMOOTH_SCROLL_MS : 0;
    const trail = cursorTrailRef.current;
    trail?.setShape(cursorPreferences.style);
    trail?.setColor(term.options.theme?.cursor ?? '#ffffff');
    trail?.setEnabled(cursorPreferences.trail && motionAllowed);

    // Font metrics changed: refit, which also resizes the PTY.
    fitRef.current?.fit();
  }, [colorMode, themes, selectedThemeId, fontPreferences, cursorPreferences, motionPreference]);

  const submitAuthPrompt = (responses: string[], waitFor?: AuthWaitKind) => {
    const prompt = authPrompt;
    setAuthPrompt(null);
    setAuthWaiting(waitFor ?? null);
    if (!prompt) return;
    void invoke('ssh_auth_respond', { sessionId, responses }).catch((error) => {
      xtermRef.current?.writeln(`\r\n\x1b[31mAuthentication prompt failed: ${error}\x1b[0m`);
    });
  };

  const cancelAuthPrompt = () => {
    setAuthPrompt(null);
    setAuthWaiting(null);
    void invoke('ssh_auth_cancel', { sessionId }).catch(() => {});
  };

  // Same path as pressing r in a disconnected terminal.
  const retryConnection = () => {
    cancelAutoReconnect();
    isDisconnectedRef.current = false;
    reconnectAttemptRef.current = 0;
    const current = getSession();
    if (current && canConnectDirectly(current)) void doConnect();
    else promptPassword();
  };

  const closeSearch = () => {
    setShowSearch(false);
    searchAddonRef.current?.clearDecorations();
  };

  const overlayStatus =
    sessionType === 'ssh' &&
    overlayArmed &&
    !secretPrompt &&
    sessionStatus &&
    sessionStatus !== 'connected'
      ? sessionStatus
      : null;

  // Match the pane to the terminal theme so the fit remainder blends in.
  const resolvedTheme = resolveTerminalTheme(themes, selectedThemeId, colorMode);
  const terminalBackground = (
    resolvedTheme
      ? toXtermTheme(resolvedTheme)
      : colorMode === 'light'
        ? XTERM_THEME_LIGHT
        : XTERM_THEME_DARK
  )?.background;

  return (
    <div
      className={cx(styles.instance, !isVisible && styles.instanceHidden)}
      style={{ background: terminalBackground }}
      onPointerDownCapture={() => {
        if (!isFocused) onActivate();
        requestAnimationFrame(() => xtermRef.current?.focus());
      }}
    >
      <div className={cx(styles.bellFlash, showBellFlash && styles.bellFlashOn)} aria-hidden />
      <div
        className={cx(styles.recorder, isRecording && styles.recorderActive)}
        style={{ top: pillPos.y, right: pillPos.x }}
        onPointerDown={handlePillPointerDown}
      >
        <IconButton
          icon={isRecording ? LuSquare : LuCircle}
          label={isRecording ? t('terminal.recordStop') : t('terminal.recordStart')}
          tooltipContent={isRecording ? undefined : t('terminal.recordStartHint')}
          size="xs"
          active={isRecording}
          className={cx(styles.recordButton, isRecording && styles.recording)}
          onClick={() => {
            if (wasDragRef.current) {
              wasDragRef.current = false;
              return;
            }
            void toggleRecording();
          }}
        />
        {isRecording && (
          <Text size="2xs" weight="semibold" tone="danger" className={styles.recordingLabel}>
            {t('terminal.recordingBadge')}
          </Text>
        )}
      </div>
      <AnimatePresence>
        {showSearch && (
          <motion.div
            className={styles.search}
            role="search"
            variants={popVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <Input
              autoFocus
              size="sm"
              icon={LuSearch}
              className={styles.searchInput}
              placeholder={t('terminal.searchPlaceholder')}
              aria-label={t('terminal.searchPlaceholder')}
              value={searchText}
              onChange={(e) => {
                const text = e.target.value;
                setSearchText(text);
                if (searchAddonRef.current && text) {
                  searchAddonRef.current.findNext(text, { incremental: true });
                } else if (!text && searchAddonRef.current) {
                  searchAddonRef.current.clearDecorations();
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  searchAddonRef.current?.findNext(searchText);
                } else if (e.key === 'Escape') {
                  closeSearch();
                }
              }}
            />
            <IconButton
              icon={LuChevronUp}
              label={t('terminal.previous')}
              size="xs"
              onClick={() => searchAddonRef.current?.findPrevious(searchText)}
            />
            <IconButton
              icon={LuChevronDown}
              label={t('terminal.next')}
              size="xs"
              onClick={() => searchAddonRef.current?.findNext(searchText)}
            />
            <IconButton
              icon={LuX}
              label={t('terminal.closeSearch')}
              size="xs"
              onClick={closeSearch}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {overlayStatus && (
          <ConnectionOverlay
            key={overlayStatus}
            status={overlayStatus}
            target={connectionTarget}
            error={sessionError}
            edge={overlayEdge}
            onRetry={retryConnection}
            onClose={() => useSessionStore.getState().closeTab(sessionId)}
          />
        )}
      </AnimatePresence>
      <SshAuthPromptModal
        prompt={authPrompt}
        waitingFor={sessionStatus === 'connecting' ? authWaiting : null}
        onSubmit={submitAuthPrompt}
        onCancel={cancelAuthPrompt}
      />

      <HostKeyModal
        prompt={hostKeyPrompt}
        onAccept={acceptHostKey}
        onReject={() => setHostKeyPrompt(null)}
      />
      <div className={styles.viewport}>
        <div ref={terminalRef} className={styles.host} />
      </div>
    </div>
  );
};

export { TerminalInstance };

// ─────────────────────────────────────────────────────────────
// Multi-terminal container: renders ALL open tabs, hiding
// the inactive ones so they stay alive in the background.
// ─────────────────────────────────────────────────────────────

interface TerminalContainerProps {
  isViewVisible?: boolean;
  paneSessionIds: string[];
  paneLayout: WorkspacePaneLayout;
  broadcastInput?: boolean;
  onActivateSession: (sessionId: string) => void;
  splitRatios?: PaneSplitRatios;
  onSplitRatioChange?: (axis: 'column' | 'row', ratio: number) => void;
  onPaneSessionChange?: (panes: string[]) => void;
  /** Shown as the empty state's action when no tabs are open. */
  onNewSession?: () => void;
}

interface PanePlacement {
  gridColumn: string;
  gridRow: string;
}

const panePlacement = (
  index: number,
  paneCount: number,
  layout: WorkspacePaneLayout,
): PanePlacement => {
  if (layout === 'rows' && paneCount === 2) {
    return { gridColumn: '1', gridRow: `${index + 1}` };
  }
  if (layout === 'grid' && paneCount >= 3) {
    return { gridColumn: `${(index % 2) + 1}`, gridRow: `${Math.floor(index / 2) + 1}` };
  }
  return { gridColumn: `${index + 1}`, gridRow: '1' };
};

const TerminalContainer: React.FC<TerminalContainerProps> = ({
  isViewVisible = true,
  paneSessionIds,
  paneLayout,
  broadcastInput = false,
  onActivateSession,
  splitRatios = DEFAULT_PANE_SPLIT_RATIOS,
  onSplitRatioChange,
  onPaneSessionChange,
  onNewSession,
}) => {
  const { t } = useTranslation();
  const openTabs = useSessionStore((state) => state.openTabs);
  const activeSessionId = useSessionStore((state) => state.activeSessionId);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const visibleIds = paneSessionIds
    .filter((id, index, ids) => openTabs.includes(id) && ids.indexOf(id) === index)
    .slice(0, 4);
  if (visibleIds.length === 0 && activeSessionId && openTabs.includes(activeSessionId)) {
    visibleIds.push(activeSessionId);
  }
  const hasColumns = paneLayout !== 'rows' && visibleIds.length > 1;
  const hasRows = (paneLayout === 'rows' || paneLayout === 'grid') && visibleIds.length > 1;
  const gridTemplateColumns = hasColumns ? paneGridTemplate(splitRatios.columnRatio) : '1fr';
  const gridTemplateRows = hasRows ? paneGridTemplate(splitRatios.rowRatio) : '1fr';

  // Dragging a divider reports the pointer position as a share of the grid
  // track; the clamped ratio flows into the grid templates and the xterm
  // ResizeObserver refits both terminals live.
  const beginDividerDrag = (axis: 'column' | 'row') => (event: React.PointerEvent) => {
    if (!onSplitRatioChange || event.button !== 0) return;
    event.preventDefault();
    const bounds = gridRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const move = (clientPosition: number) => {
      const share =
        axis === 'column'
          ? (clientPosition - bounds.left) / bounds.width
          : (clientPosition - bounds.top) / bounds.height;
      onSplitRatioChange(axis, Math.min(MAX_PANE_RATIO, Math.max(MIN_PANE_RATIO, share)));
    };
    move(axis === 'column' ? event.clientX : event.clientY);
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const onMove = (moveEvent: PointerEvent) => {
      move(axis === 'column' ? moveEvent.clientX : moveEvent.clientY);
    };
    const onEnd = () => {
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onEnd);
      target.removeEventListener('pointercancel', onEnd);
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onEnd);
    target.addEventListener('pointercancel', onEnd);
  };

  const splitPanes = visibleIds.length > 1;

  return (
    <div ref={gridRef} className={styles.grid} style={{ gridTemplateColumns, gridTemplateRows }}>
      {hasColumns && (
        <div
          className={cx(styles.divider, styles.dividerColumn)}
          style={{ left: `calc(${splitRatios.columnRatio * 100}% - var(--space-1-5) / 2)` }}
          aria-label={t('terminal.resizeColumnsDivider')}
          role="separator"
          aria-orientation="vertical"
          onPointerDown={beginDividerDrag('column')}
        />
      )}
      {hasRows && (
        <div
          className={cx(styles.divider, styles.dividerRow)}
          style={{ top: `calc(${splitRatios.rowRatio * 100}% - var(--space-1-5) / 2)` }}
          aria-label={t('terminal.resizeRowsDivider')}
          role="separator"
          aria-orientation="horizontal"
          onPointerDown={beginDividerDrag('row')}
        />
      )}
      {openTabs.map((tabId) => {
        const paneIndex = visibleIds.indexOf(tabId);
        const isPaneVisible = paneIndex >= 0 && isViewVisible;
        const isFocused = tabId === activeSessionId && isViewVisible;
        const placement =
          paneIndex >= 0 ? panePlacement(paneIndex, visibleIds.length, paneLayout) : undefined;
        return (
          <div
            key={tabId}
            className={cx(
              styles.pane,
              !isPaneVisible && styles.paneHidden,
              isPaneVisible && isFocused && splitPanes && styles.paneFocused,
            )}
            style={
              isPaneVisible
                ? { gridColumn: placement?.gridColumn, gridRow: placement?.gridRow }
                : undefined
            }
            onDragOver={(event) => {
              if (!onPaneSessionChange || paneIndex < 0) return;
              if (!event.dataTransfer.types.includes(SESSION_DRAG_MIME)) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(event) => {
              if (!onPaneSessionChange || paneIndex < 0) return;
              const raw = event.dataTransfer.getData(SESSION_DRAG_MIME);
              if (!raw) return;
              event.preventDefault();
              try {
                const dragged = JSON.parse(raw) as { sessionId?: unknown };
                if (typeof dragged.sessionId !== 'string') return;
                onPaneSessionChange(movePaneSession(visibleIds, paneIndex, dragged.sessionId));
              } catch {
                // Ignore malformed drag payloads.
              }
            }}
          >
            <TerminalInstance
              sessionId={tabId}
              isVisible={isPaneVisible}
              isFocused={isFocused}
              broadcastTargets={
                broadcastInput && splitPanes ? visibleIds.filter((id) => id !== tabId) : []
              }
              onActivate={() => onActivateSession(tabId)}
            />
          </div>
        );
      })}
      {openTabs.length === 0 && (
        <div className={styles.empty}>
          <EmptyState
            icon={LuSquareTerminal}
            title={t('terminal.noOpenSessions')}
            description={t('terminal.noOpenHint')}
            action={
              onNewSession && (
                <Button variant="primary" icon={LuPlus} onClick={onNewSession}>
                  {t('tabs.newSession')}
                </Button>
              )
            }
          />
        </div>
      )}
    </div>
  );
};

export default TerminalContainer;
