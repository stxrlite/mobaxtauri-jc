import { describe, expect, it } from 'vitest';
import { popOutCloseChoice } from './popOutClose';

const labels = { yes: 'Dock back', no: 'Disconnect', cancel: 'Cancel' };

describe('popOutCloseChoice', () => {
  it('reads custom button labels', () => {
    expect(popOutCloseChoice('Dock back', labels)).toBe('dock');
    expect(popOutCloseChoice('Disconnect', labels)).toBe('disconnect');
    expect(popOutCloseChoice('Cancel', labels)).toBe('stay');
  });

  it('reads the standard button names some platforms return', () => {
    expect(popOutCloseChoice('Yes', labels)).toBe('dock');
    expect(popOutCloseChoice('No', labels)).toBe('disconnect');
  });

  it('keeps the window open for anything else', () => {
    expect(popOutCloseChoice('', labels)).toBe('stay');
    expect(popOutCloseChoice('Ok', labels)).toBe('stay');
  });
});
