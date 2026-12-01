import { useLayoutEffect, useState, type RefObject } from 'react';

export type Placement =
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-start'
  | 'top-end'
  | 'bottom-start'
  | 'bottom-end';

export interface FloatingPosition {
  top: number;
  left: number;
  placement: Placement;
}

interface Size {
  width: number;
  height: number;
}

interface Rect extends Size {
  top: number;
  left: number;
}

const VIEWPORT_MARGIN = 8;

const opposite: Record<string, string> = {
  top: 'bottom',
  bottom: 'top',
  left: 'right',
  right: 'left',
};

const place = (anchor: Rect, floating: Size, placement: Placement, offset: number) => {
  const [side, align] = placement.split('-') as [string, string | undefined];
  let top = 0;
  let left = 0;
  if (side === 'top' || side === 'bottom') {
    top =
      side === 'top' ? anchor.top - floating.height - offset : anchor.top + anchor.height + offset;
    left =
      align === 'start'
        ? anchor.left
        : align === 'end'
          ? anchor.left + anchor.width - floating.width
          : anchor.left + (anchor.width - floating.width) / 2;
  } else {
    left =
      side === 'left' ? anchor.left - floating.width - offset : anchor.left + anchor.width + offset;
    top = anchor.top + (anchor.height - floating.height) / 2;
  }
  return { top, left };
};

const overflows = (
  position: { top: number; left: number },
  floating: Size,
  viewport: Size,
  side: string,
) => {
  if (side === 'top') return position.top < VIEWPORT_MARGIN;
  if (side === 'bottom') return position.top + floating.height > viewport.height - VIEWPORT_MARGIN;
  if (side === 'left') return position.left < VIEWPORT_MARGIN;
  return position.left + floating.width > viewport.width - VIEWPORT_MARGIN;
};

/**
 * Places a floating element next to an anchor, flipping to the opposite side
 * when the preferred side would overflow and clamping inside the viewport.
 */
export const computeFloatingPosition = (
  anchor: Rect,
  floating: Size,
  placement: Placement,
  viewport: Size,
  offset = 6,
): FloatingPosition => {
  const [side, align] = placement.split('-') as [string, string | undefined];
  let resolved = placement;
  let position = place(anchor, floating, placement, offset);
  if (overflows(position, floating, viewport, side)) {
    const flipped = (align ? `${opposite[side]}-${align}` : opposite[side]) as Placement;
    const candidate = place(anchor, floating, flipped, offset);
    if (!overflows(candidate, floating, viewport, opposite[side])) {
      resolved = flipped;
      position = candidate;
    }
  }
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewport.width - floating.width - VIEWPORT_MARGIN);
  const maxTop = Math.max(VIEWPORT_MARGIN, viewport.height - floating.height - VIEWPORT_MARGIN);
  return {
    top: Math.round(Math.min(Math.max(position.top, VIEWPORT_MARGIN), maxTop)),
    left: Math.round(Math.min(Math.max(position.left, VIEWPORT_MARGIN), maxLeft)),
    placement: resolved,
  };
};

/** Keeps a floating element positioned against its anchor while open. */
export const useFloatingPosition = (
  open: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  floatingRef: RefObject<HTMLElement | null>,
  placement: Placement,
  offset = 6,
): FloatingPosition | null => {
  const [position, setPosition] = useState<FloatingPosition | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const anchor = anchorRef.current;
      const floating = floatingRef.current;
      if (!anchor || !floating) return;
      const rect = anchor.getBoundingClientRect();
      setPosition(
        computeFloatingPosition(
          rect,
          { width: floating.offsetWidth, height: floating.offsetHeight },
          placement,
          { width: window.innerWidth, height: window.innerHeight },
          offset,
        ),
      );
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorRef, floatingRef, placement, offset]);

  return open ? position : null;
};
