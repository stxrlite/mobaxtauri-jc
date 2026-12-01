import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { useAppearanceStore } from '../store/useAppearanceStore';
import type { MotionPreference } from '../utils/appearance';
import { Toaster } from './Toast';

const REDUCED_MOTION: Record<MotionPreference, 'user' | 'never' | 'always'> = {
  system: 'user',
  full: 'never',
  reduced: 'always',
  off: 'always',
};

/** Motion preferences and the toast viewport for a window's React tree. */
export function AppProviders({ children }: { children: ReactNode }) {
  const motion = useAppearanceStore((state) => state.preferences.motion);
  return (
    <MotionConfig reducedMotion={REDUCED_MOTION[motion]}>
      {children}
      <Toaster />
    </MotionConfig>
  );
}
