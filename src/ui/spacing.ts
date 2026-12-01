/** Steps of the shared spacing scale (`--space-*` tokens). */
export type Space = 0 | 0.5 | 1 | 1.5 | 2 | 3 | 4 | 5 | 6 | 8 | 10 | 12 | 16;

/** CSS value for a spacing step, e.g. `space(4)` is `var(--space-4)`. */
export const space = (step: Space) => `var(--space-${String(step).replace('.', '-')})`;
