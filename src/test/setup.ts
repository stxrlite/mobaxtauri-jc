import '@testing-library/jest-dom';
import { vi } from 'vitest';
import { MotionGlobalConfig } from 'motion/react';

// Finish motion animations instantly so exit transitions do not linger.
MotionGlobalConfig.skipAnimations = true;

// Mock Tauri's internals to prevent real backend calls during frontend tests
vi.stubGlobal('__TAURI_INTERNALS__', {
  invoke: vi.fn(async () => []),
  transformCallback: vi.fn().mockReturnValue(0),
  metadata: {},
});

vi.stubGlobal('__TAURI_EVENT_PLUGIN_INTERNALS__', {
  unregisterListener: vi.fn(),
});

// jsdom has no matchMedia; the appearance store reads color-scheme and
// motion preferences through it.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // Deprecated
    removeListener: vi.fn(), // Deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// jsdom has no PointerEvent; a MouseEvent subclass carries the button and
// coordinates that pointer-driven drags read.
if (!('PointerEvent' in window)) {
  class PointerEventPolyfill extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.pointerId = init.pointerId ?? 1;
    }
  }
  vi.stubGlobal('PointerEvent', PointerEventPolyfill);
}
