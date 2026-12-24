import type { ReactNode } from 'react';
import { classes } from '../classes';
import styles from './Card.module.css';

interface CardProps {
  readonly children: ReactNode;
  /** rows: a line between each child. */
  readonly layout?: 'plain' | 'rows';
  readonly tone?: 'surface' | 'hero';
}

/** Atom. A rounded panel that groups related things. */
export function Card({ children, layout = 'plain', tone = 'surface' }: CardProps) {
  return <div className={classes(styles.card, styles[layout], styles[tone])}>{children}</div>;
}
