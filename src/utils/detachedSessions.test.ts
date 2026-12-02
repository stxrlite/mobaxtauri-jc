import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cancelScheduledDisconnect,
  consumeDetached,
  consumePendingAttach,
  markDetached,
  markPendingAttach,
  scheduleDisconnect,
} from './detachedSessions';

describe('detached session bookkeeping', () => {
  it('consumes the detach mark exactly once', () => {
    markDetached('session-a');
    expect(consumeDetached('session-a')).toBe(true);
    expect(consumeDetached('session-a')).toBe(false);
  });

  it('tracks pending attaches per session', () => {
    markPendingAttach('session-a');
    markPendingAttach('session-b');
    expect(consumePendingAttach('session-b')).toBe(true);
    expect(consumePendingAttach('session-a')).toBe(true);
    expect(consumePendingAttach('session-a')).toBe(false);
  });

  it('leaves never-flagged sessions alone', () => {
    expect(consumeDetached('session-c')).toBe(false);
    expect(consumePendingAttach('session-c')).toBe(false);
  });

  it('keeps the detach mark and pending attach independent', () => {
    markDetached('session-d');
    markPendingAttach('session-d');
    expect(consumePendingAttach('session-d')).toBe(true);
    expect(consumeDetached('session-d')).toBe(true);
  });
});

describe('scheduled disconnects', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('disconnects after the current task when nothing remounts', () => {
    vi.useFakeTimers();
    const disconnect = vi.fn();
    scheduleDisconnect('session-e', disconnect);
    expect(disconnect).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(cancelScheduledDisconnect('session-e')).toBe(false);
  });

  it('keeps the session when it mounts again first', () => {
    vi.useFakeTimers();
    const disconnect = vi.fn();
    scheduleDisconnect('session-f', disconnect);
    expect(cancelScheduledDisconnect('session-f')).toBe(true);
    vi.runAllTimers();
    expect(disconnect).not.toHaveBeenCalled();
    expect(cancelScheduledDisconnect('session-f')).toBe(false);
  });

  it('runs one disconnect per session when scheduled twice', () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    scheduleDisconnect('session-g', first);
    scheduleDisconnect('session-g', second);
    vi.runAllTimers();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
