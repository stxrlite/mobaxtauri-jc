export type TerminalClipboardAction = 'copy' | 'paste';

type ClipboardKey = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>;

export const isMacPlatform = (userAgent: string = navigator.userAgent) => /Mac/.test(userAgent);

/**
 * Keyboard copy and paste in the terminal outside macOS, where Cmd+C and
 * Cmd+V already work through the Edit menu. Ctrl+C copies only while text
 * is selected, so with nothing selected it still interrupts the remote
 * program. Ctrl+Shift+C and Ctrl+Shift+V follow the Linux terminal habit.
 * Ctrl+V stays a control key for the shell.
 */
export const terminalClipboardAction = (
  event: ClipboardKey,
  hasSelection: boolean,
  isMac: boolean,
): TerminalClipboardAction | null => {
  if (isMac || !event.ctrlKey || event.altKey || event.metaKey) return null;
  const key = event.key.toLowerCase();
  if (key === 'c' && (event.shiftKey || hasSelection)) return 'copy';
  if (key === 'v' && event.shiftKey) return 'paste';
  return null;
};
