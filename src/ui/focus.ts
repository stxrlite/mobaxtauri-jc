import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',');

export const focusableWithin = (container: HTMLElement): HTMLElement[] =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) => !element.hasAttribute('data-focus-skip'),
  );

/** Layers that own Escape and Tab; only the topmost one reacts. */
const layerStack: symbol[] = [];

export const isTopLayer = (layer: symbol) => layerStack[layerStack.length - 1] === layer;

/**
 * Traps Tab focus inside `containerRef` while active, focuses the initial
 * element, restores focus to the opener on close, and calls `onEscape` when
 * this is the topmost layer. `onEscape` may change identity on every render
 * (inline arrows); only `active` re-arms the trap, so focus never bounces.
 */
export const useFocusTrap = (
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
) => {
  const onEscapeRef = useRef(onEscape);
  useLayoutEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useEffect(() => {
    if (!active) return;
    const layer = Symbol('layer');
    layerStack.push(layer);
    const opener = document.activeElement as HTMLElement | null;

    const frame = requestAnimationFrame(() => {
      const container = containerRef.current;
      if (!container || container.contains(document.activeElement)) return;
      const target =
        initialFocusRef?.current ??
        container.querySelector<HTMLElement>('[data-autofocus]') ??
        focusableWithin(container)[0] ??
        container;
      target.focus({ preventScroll: true });
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopLayer(layer)) return;
      const escape = onEscapeRef.current;
      // Controls that own Escape (an open select, a shortcut recorder)
      // handle it first and stop or prevent it; only unclaimed presses close.
      if (event.key === 'Escape' && escape && !event.defaultPrevented) {
        event.stopPropagation();
        escape();
        return;
      }
      if (event.key !== 'Tab') return;
      const container = containerRef.current;
      if (!container) return;
      const items = focusableWithin(container);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    // Bubble phase, so controls inside the layer see the key first.
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown);
      const index = layerStack.indexOf(layer);
      if (index >= 0) layerStack.splice(index, 1);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [active, containerRef, initialFocusRef]);
};
