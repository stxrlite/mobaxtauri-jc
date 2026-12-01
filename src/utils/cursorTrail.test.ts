import { describe, expect, it } from 'vitest';
import { advanceTrail, isSettled, rectCorners, trailDistance, type Quad } from './cursorTrail';
import { DEFAULT_CURSOR_PREFERENCES, normalizeCursorPreferences } from './terminalAppearance';

const cell = (column: number, row: number) =>
  rectCorners({ x: column * 10, y: row * 20, width: 10, height: 20 });

describe('cursor trail', () => {
  it('lists corners clockwise from the top-left', () => {
    expect(cell(1, 0)).toEqual([
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 10, y: 20 },
    ]);
  });

  it('stretches into a smear: leading corners outrun trailing ones', () => {
    const from = cell(0, 0);
    const to = cell(20, 0);
    const next = advanceTrail(from, to, 1 / 60);
    // Moving right: the right-hand corners lead.
    const leading = next[1].x - from[1].x;
    const trailing = next[0].x - from[0].x;
    expect(leading).toBeGreaterThan(trailing);
    expect(trailing).toBeGreaterThan(0);
  });

  it('settles on the target cell after enough frames', () => {
    const to = cell(30, 5);
    let current: Quad = cell(0, 0);
    for (let frame = 0; frame < 120; frame += 1) current = advanceTrail(current, to, 1 / 60);
    expect(isSettled(current, to)).toBe(true);
  });

  it('measures the farthest corner from the target', () => {
    expect(trailDistance(cell(0, 0), cell(0, 0))).toBe(0);
    expect(trailDistance(cell(0, 0), cell(3, 4))).toBe(Math.hypot(30, 80));
  });

  it('does not move when already at the target', () => {
    const at = cell(4, 2);
    expect(advanceTrail(at, at, 1 / 60)).toEqual(at);
  });
});

describe('cursor preferences', () => {
  it('keeps valid fields and repairs invalid ones', () => {
    expect(
      normalizeCursorPreferences({ style: 'bar', blink: false, trail: 'yes', smoothScroll: 0 }),
    ).toEqual({ ...DEFAULT_CURSOR_PREFERENCES, style: 'bar', blink: false });
  });

  it('falls back to defaults for unknown input', () => {
    expect(normalizeCursorPreferences(null)).toEqual(DEFAULT_CURSOR_PREFERENCES);
    expect(normalizeCursorPreferences({ style: 'beam' }).style).toBe('block');
  });
});
