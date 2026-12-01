import type { Transition, Variants } from 'motion/react';

/** Shared motion language: quick, damped springs and a long-tail ease. */
export const easeOut = [0.16, 1, 0.3, 1] as const;

export const springSnappy: Transition = { type: 'spring', stiffness: 560, damping: 40, mass: 0.7 };
export const springSoft: Transition = { type: 'spring', stiffness: 320, damping: 32, mass: 0.9 };
export const tweenFast: Transition = { duration: 0.14, ease: easeOut };
export const tweenBase: Transition = { duration: 0.22, ease: easeOut };

export const fadeVariants: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: tweenFast },
  exit: { opacity: 0, transition: tweenFast },
};

/** Overlays (dialogs, menus, popovers) scale in from slightly below. */
export const popVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 6 },
  visible: { opacity: 1, scale: 1, y: 0, transition: springSnappy },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: tweenFast },
};

/** Parent for staggered entrances; pair with `riseVariants` children. */
export const staggerVariants = (stagger = 0.045, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren: stagger, delayChildren } },
});

export const riseVariants: Variants = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: springSoft },
};

/** Spread onto a motion element to run a parent/child stagger on mount. */
export const staggerOnMount = { initial: 'hidden', animate: 'visible' } as const;
