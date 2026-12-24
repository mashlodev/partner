import type { CSSProperties } from 'react';
import { classes } from '../classes';
import styles from './Steps.module.css';

interface StepsProps {
  readonly total: number;
  readonly done: number;
  /** Marks the step after the finished ones as the one happening now. */
  readonly showCurrent?: boolean;
  readonly tone?: 'surface' | 'hero';
}

/** Atom. A bar in equal parts. Hidden from screen readers because the same count is always in words nearby. */
export function Steps({ total, done, showCurrent = false, tone = 'surface' }: StepsProps) {
  return (
    <span
      aria-hidden="true"
      className={classes(styles.steps, styles[tone])}
      style={{ '--steps': total } as CSSProperties}
    >
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={classes(
            styles.step,
            i < done && styles.done,
            showCurrent && i === done && styles.current,
          )}
        />
      ))}
    </span>
  );
}
