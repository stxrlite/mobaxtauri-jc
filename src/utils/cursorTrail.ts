import type { Terminal } from '@xterm/xterm';

/** A point in CSS pixels relative to the terminal screen. */
export interface Point {
  x: number;
  y: number;
}

/** Corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Seconds for a corner to cover most of the distance; leading corners are quick. */
const LEAD_DECAY = 0.05;
const TRAIL_DECAY = 0.16;
/** Below this many pixels from the target the trail is considered settled. */
const SETTLE_DISTANCE = 0.5;
const MAX_ALPHA = 0.55;

export const rectCorners = ({ x, y, width, height }: Rect): Quad => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];

const center = (quad: Quad): Point => ({
  x: (quad[0].x + quad[2].x) / 2,
  y: (quad[0].y + quad[2].y) / 2,
});

/**
 * Moves each corner toward its target with exponential easing. Corners on
 * the side the cursor moved toward ease faster than the ones behind, which
 * stretches the quad into a smear that snaps shut on the new cell, the way
 * kitty's cursor trail does.
 */
export const advanceTrail = (current: Quad, target: Quad, seconds: number): Quad => {
  const from = center(current);
  const to = center(target);
  const travel = Math.hypot(to.x - from.x, to.y - from.y);
  const direction =
    travel > 0 ? { x: (to.x - from.x) / travel, y: (to.y - from.y) / travel } : null;
  return current.map((corner, index) => {
    let decay = TRAIL_DECAY;
    if (direction) {
      const offset = { x: target[index].x - to.x, y: target[index].y - to.y };
      const length = Math.hypot(offset.x, offset.y) || 1;
      // +1 for corners facing the motion, -1 for corners behind it.
      const facing = (offset.x * direction.x + offset.y * direction.y) / length;
      decay = TRAIL_DECAY + ((facing + 1) / 2) * (LEAD_DECAY - TRAIL_DECAY);
    }
    const step = 1 - Math.exp(-seconds / decay);
    return {
      x: corner.x + (target[index].x - corner.x) * step,
      y: corner.y + (target[index].y - corner.y) * step,
    };
  }) as Quad;
};

export const trailDistance = (current: Quad, target: Quad): number =>
  Math.max(
    ...current.map((corner, i) => Math.hypot(target[i].x - corner.x, target[i].y - corner.y)),
  );

export const isSettled = (current: Quad, target: Quad): boolean =>
  trailDistance(current, target) < SETTLE_DISTANCE;

export type TrailCursorShape = 'block' | 'bar' | 'underline';

export interface CursorTrail {
  setEnabled: (enabled: boolean) => void;
  setColor: (color: string) => void;
  setShape: (shape: TrailCursorShape) => void;
  dispose: () => void;
}

/**
 * Draws a kitty-style smear behind the cursor on a canvas over the xterm
 * screen. It only paints while the trail is moving, so an idle terminal
 * costs nothing.
 */
export const attachCursorTrail = (term: Terminal): CursorTrail => {
  const screen = term.element?.querySelector<HTMLElement>('.xterm-screen');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    zIndex: '3',
  });
  screen?.appendChild(canvas);
  const context = canvas.getContext('2d');

  let enabled = false;
  let color = '#ffffff';
  let shape: TrailCursorShape = 'block';
  let current: Quad | null = null;
  let target: Quad | null = null;
  let frame: number | null = null;
  let lastTime = 0;
  let cellWidth = 0;

  const cursorRect = (): Rect | null => {
    if (!screen || term.cols === 0 || term.rows === 0) return null;
    const buffer = term.buffer.active;
    const row = buffer.cursorY + buffer.baseY - buffer.viewportY;
    if (row < 0 || row >= term.rows) return null;
    cellWidth = screen.clientWidth / term.cols;
    const cellHeight = screen.clientHeight / term.rows;
    const x = Math.min(buffer.cursorX, term.cols - 1) * cellWidth;
    const y = row * cellHeight;
    if (shape === 'bar') return { x, y, width: Math.max(2, cellWidth * 0.15), height: cellHeight };
    if (shape === 'underline') {
      const height = Math.max(2, cellHeight * 0.12);
      return { x, y: y + cellHeight - height, width: cellWidth, height };
    }
    return { x, y, width: cellWidth, height: cellHeight };
  };

  const resize = () => {
    if (!screen) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(screen.clientWidth * ratio);
    canvas.height = Math.round(screen.clientHeight * ratio);
    canvas.style.width = `${screen.clientWidth}px`;
    canvas.style.height = `${screen.clientHeight}px`;
    context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  };

  const clear = () => context?.clearRect(0, 0, canvas.width, canvas.height);

  const draw = (quad: Quad, alpha: number) => {
    if (!context) return;
    clear();
    context.globalAlpha = alpha;
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(quad[0].x, quad[0].y);
    for (let index = 1; index < 4; index += 1) context.lineTo(quad[index].x, quad[index].y);
    context.closePath();
    context.fill();
    context.globalAlpha = 1;
  };

  const tick = (time: number) => {
    frame = null;
    if (!current || !target) return;
    const seconds = Math.min(0.05, (time - lastTime) / 1000 || 1 / 60);
    lastTime = time;
    current = advanceTrail(current, target, seconds);
    if (isSettled(current, target)) {
      current = target;
      clear();
      return;
    }
    const remaining = trailDistance(current, target);
    draw(current, MAX_ALPHA * Math.min(1, remaining / Math.max(cellWidth, 1)));
    frame = requestAnimationFrame(tick);
  };

  const onCursorMove = () => {
    const rect = cursorRect();
    if (!rect) {
      current = null;
      target = null;
      return;
    }
    const next = rectCorners(rect);
    if (!enabled || !current) {
      current = next;
      target = next;
      return;
    }
    target = next;
    if (frame === null) {
      lastTime = performance.now();
      frame = requestAnimationFrame(tick);
    }
  };

  const reset = () => {
    current = null;
    target = null;
    clear();
  };

  // xterm sizes its screen after onResize fires, so watch the element.
  resize();
  const observer =
    screen && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (screen) observer?.observe(screen);
  const subscriptions = [
    term.onCursorMove(onCursorMove),
    term.onScroll(onCursorMove),
    term.onResize(reset),
  ];

  return {
    setEnabled: (next) => {
      enabled = next;
      if (!next) {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        current = target;
        clear();
      }
    },
    setColor: (next) => {
      color = next;
    },
    setShape: (next) => {
      shape = next;
      current = null;
    },
    dispose: () => {
      if (frame !== null) cancelAnimationFrame(frame);
      subscriptions.forEach((subscription) => subscription.dispose());
      observer?.disconnect();
      canvas.remove();
    },
  };
};
