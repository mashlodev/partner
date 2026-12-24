import type { ReactNode } from 'react';
import { classes } from '../classes';
import styles from './Tag.module.css';

/** Atom. A small label beside a name: a role, or something to know about a member. */
export function Tag({
  children,
  tone = 'quiet',
}: {
  readonly children: ReactNode;
  readonly tone?: 'quiet' | 'outline' | 'ink' | 'paid';
}) {
  return <span className={classes(styles.tag, styles[tone])}>{children}</span>;
}
