import { describe, expect, it } from 'vitest';
import type { Session } from '../store/useSessionStore';
import { placeSession } from './sessionOrder';

const session = (id: string, folderId?: string): Session => ({
  id,
  name: id,
  type: 'ssh',
  status: 'disconnected',
  folderId,
});

const order = (sessions: Session[]) =>
  sessions.map((entry) => `${entry.id}${entry.folderId ? `@${entry.folderId}` : ''}`);

describe('placeSession', () => {
  const sessions = [
    session('a'),
    session('b'),
    session('c', 'vps'),
    session('d', 'vps'),
    session('local'),
  ];

  it('moves a session into a folder, at the end of that folder', () => {
    expect(order(placeSession(sessions, 'a', 'vps', null))).toEqual([
      'b',
      'c@vps',
      'd@vps',
      'a@vps',
      'local',
    ]);
  });

  it('places a session before another one in the same folder', () => {
    expect(order(placeSession(sessions, 'a', 'vps', 'd'))).toEqual([
      'b',
      'c@vps',
      'a@vps',
      'd@vps',
      'local',
    ]);
  });

  it('reorders within the root list and takes sessions out of folders', () => {
    expect(order(placeSession(sessions, 'b', null, 'a'))).toEqual([
      'b',
      'a',
      'c@vps',
      'd@vps',
      'local',
    ]);
    expect(order(placeSession(sessions, 'c', null, null))).toEqual([
      'a',
      'b',
      'c',
      'd@vps',
      'local',
    ]);
  });

  it('appends to an empty folder', () => {
    expect(order(placeSession(sessions, 'b', 'empty', null))).toEqual([
      'a',
      'c@vps',
      'd@vps',
      'local',
      'b@empty',
    ]);
  });

  it('ignores a "before" target that is in another folder', () => {
    expect(order(placeSession(sessions, 'a', 'vps', 'b'))).toEqual([
      'b',
      'c@vps',
      'd@vps',
      'a@vps',
      'local',
    ]);
  });

  it('returns the same array when nothing would change', () => {
    expect(placeSession(sessions, 'c', 'vps', 'd')).toBe(sessions);
    expect(placeSession(sessions, 'missing', null, null)).toBe(sessions);
    expect(placeSession(sessions, 'a', null, 'a')).toBe(sessions);
  });
});
