import type { ReactNode } from 'react';
import { classes } from '../classes';
import styles from './Hero.module.css';

/** Organism. The dark card at the top of a screen, holding its most important figure. */
export function Hero({
  children,
  align = 'centre',
}: {
  readonly children: ReactNode;
  /** split: the figures move beside the amount from a tablet up. */
  readonly align?: 'centre' | 'start' | 'split';
}) {
  return (
    <div className={classes(styles.hero, styles[align], align === 'split' && styles.centre)}>
      {children}
    </div>
  );
}

/** Organism part. Two or three figures in a row. */
export const HeroStats = ({ children }: { readonly children: ReactNode }) => (
  <dl className={styles.stats}>{children}</dl>
);

/** Organism part. The round actions under the main figure. */
export const HeroActions = ({ children }: { readonly children: ReactNode }) => (
  <div className={styles.actions}>{children}</div>
);

/** Organism part. A quieter line of text. */
export const HeroText = ({ children }: { readonly children: ReactNode }) => (
  <p className={styles.text}>{children}</p>
);
