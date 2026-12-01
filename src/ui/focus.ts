import { useEffect, type RefObject } from 'react';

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
 * this is the topmost layer.
 */
export const useFocusTrap = (
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
) => {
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
      if (event.key === 'Escape' && onEscape) {
        event.stopPropagation();
        onEscape();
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

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKeyDown, true);
      const index = layerStack.indexOf(layer);
      if (index >= 0) layerStack.splice(index, 1);
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    };
  }, [active, containerRef, onEscape, initialFocusRef]);
};
