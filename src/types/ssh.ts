export const SSH_SESSION_STATE_EVENT = 'ssh-session-state';

/** Shell output on `ssh-data-<sessionId>`, or a session's replay from
 * `ssh_terminal_replay`. Numbers grow across all sessions, so an attaching
 * terminal skips live chunks its replay already holds. */
export interface TerminalChunk {
  seq: number;
  data: string;
}
export const DEFAULT_SSH_CONNECTION_TIMEOUT_SECONDS = 15;
const MIN_SSH_CONNECTION_TIMEOUT_SECONDS = 5;
const MAX_SSH_CONNECTION_TIMEOUT_SECONDS = 120;

export const getSshConnectionTimeoutSeconds = (): number => {
  const configured = Number(localStorage.getItem('ssh-timeout'));
  return Number.isInteger(configured) &&
    configured >= MIN_SSH_CONNECTION_TIMEOUT_SECONDS &&
    configured <= MAX_SSH_CONNECTION_TIMEOUT_SECONDS
    ? configured
    : DEFAULT_SSH_CONNECTION_TIMEOUT_SECONDS;
};

export interface SshConnectRequest {
  sessionId: string;
  host: string;
  port: number;
  user: string;
  password: string | null;
  privateKeyPath: string | null;
  keyPassphrase?: string | null;
  useSavedCredential: boolean;
  useAgent?: boolean;
  /** Allow keyboard-interactive/OTP prompts after password auth fails. */
  allowKeyboardInteractive?: boolean;
  /** Saved profile id for vault lookups; absent means `sessionId`. */
  credentialSessionId?: string | null;
  jumpSessionId?: string | null;
  startupCommand?: string | null;
  /** Opt-in plain-text session logging to the app data log directory. */
  logOutput?: boolean;
  /** Open no channels besides the shell (servers with Duo on every channel). */
  singleChannel?: boolean;
  connectionTimeoutSecs: number;
}

export type SshSessionStatus = 'connecting' | 'connected' | 'disconnected' | 'failed';

export type SshDisconnectReason = 'requested' | 'remote_eof' | 'remote_closed' | 'idle_timeout';

export interface SshSessionStateEvent {
  sessionId: string;
  status: SshSessionStatus;
  message?: string;
  reason?: SshDisconnectReason;
}

export interface SshHealthSnapshot {
  timestamp: number;
  cpu: number;
  ram: number;
  ram_used: number;
  ram_total: number;
  swap: number;
  swap_used: number;
  swap_total: number;
  disk: number;
}

export interface SshHealthEvent {
  sessionId: string;
  health: SshHealthSnapshot | null;
}

export const SSH_HEALTH_EVENT = 'ssh-health';

export const SSH_HOST_KEY_EVENT = 'ssh-host-key';
export const SSH_AUTH_PROMPT_EVENT = 'ssh-auth-prompt';

/** Emitted with a session id when its server runs Duo inside the session,
 * so the session keeps to its shell (mirrors Rust `SINGLE_CHANNEL_EVENT`). */
export const SSH_SINGLE_CHANNEL_EVENT = 'ssh-single-channel';

/** One keyboard-interactive prompt field (mirrors Rust auth_prompts). */
export interface SshAuthPromptField {
  prompt: string;
  echo: boolean;
}

/** Mirrors Rust `quick_connect::QuickConnectTarget`. */
export interface QuickConnectTarget {
  user: string;
  host: string;
  /** Null when the input named no port. */
  port: number | null;
}

/** Mirrors Rust `auth_prompts::DuoFactorKind`. */
export type DuoFactorKind = 'push' | 'phone' | 'sms' | 'other';

/** One second factor offered by a Duo challenge. */
export interface DuoFactor {
  /** What to answer to choose this factor, e.g. `"1"`. */
  option: string;
  kind: DuoFactorKind;
  label: string;
}

/** Mirrors Rust `auth_prompts::DuoChallenge`. */
export interface DuoChallenge {
  factors: DuoFactor[];
  acceptsPasscode: boolean;
}

export interface SshAuthPromptEvent {
  sessionId: string;
  name: string;
  instructions: string;
  prompts: SshAuthPromptField[];
  /** Set when the backend recognized a Duo challenge. */
  duo: DuoChallenge | null;
}

/** One trusted host key (mirrors Rust known_hosts::KnownHost). */
export interface KnownHost {
  host: string;
  port: number;
  keyType: string;
  fingerprint: string;
  firstSeen: number;
}

/// Emitted when a server presents a key that is not in the known-hosts
/// store. `mismatch: true` marks the dangerous case: the host is known
/// with a different key (possible man-in-the-middle).
export interface SshHostKeyEvent {
  sessionId: string;
  host: string;
  port: number;
  keyType: string;
  fingerprint: string;
  mismatch: boolean;
}
