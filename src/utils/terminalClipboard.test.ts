import { describe, expect, it } from 'vitest';
import { isMacPlatform, terminalClipboardAction } from './terminalClipboard';

const key = (
  value: string,
  modifiers: { shift?: boolean; alt?: boolean; meta?: boolean } = {},
) => ({
  key: value,
  ctrlKey: true,
  shiftKey: modifiers.shift ?? false,
  altKey: modifiers.alt ?? false,
  metaKey: modifiers.meta ?? false,
});

describe('terminalClipboardAction', () => {
  it('copies with Ctrl+C only while text is selected', () => {
    expect(terminalClipboardAction(key('c'), true, false)).toBe('copy');
    expect(terminalClipboardAction(key('c'), false, false)).toBeNull();
  });

  it('copies and pastes with Ctrl+Shift+C and Ctrl+Shift+V', () => {
    expect(terminalClipboardAction(key('C', { shift: true }), false, false)).toBe('copy');
    expect(terminalClipboardAction(key('V', { shift: true }), false, false)).toBe('paste');
  });

  it('leaves Ctrl+V, other keys, and extra modifiers to the shell', () => {
    expect(terminalClipboardAction(key('v'), true, false)).toBeNull();
    expect(terminalClipboardAction(key('x'), true, false)).toBeNull();
    expect(terminalClipboardAction(key('c', { alt: true }), true, false)).toBeNull();
    expect(terminalClipboardAction({ ...key('c'), ctrlKey: false }, true, false)).toBeNull();
  });

  it('does nothing on macOS, where Cmd+C and Cmd+V already work', () => {
    expect(terminalClipboardAction(key('c'), true, true)).toBeNull();
    expect(terminalClipboardAction(key('V', { shift: true }), false, true)).toBeNull();
  });
});

describe('isMacPlatform', () => {
  it('recognises macOS user agents', () => {
    expect(isMacPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit')).toBe(true);
    expect(isMacPlatform('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit')).toBe(false);
    expect(isMacPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit')).toBe(false);
  });
});
