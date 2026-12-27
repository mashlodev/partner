import type { ReactNode } from 'react';
import { classes } from '../classes';
import styles from './Columns.module.css';

/**
 * Template part. The content, with a panel beside it once there is room. On anything narrower the
 * panel is a dialog and takes no space here.
 */
export const Columns = ({
  children,
  side,
}: {
  readonly children: ReactNode;
  readonly side: ReactNode;
}) => (
  <div className={classes(styles.columns, Boolean(side) && styles.withSide)}>
    <div className={styles.main}>{children}</div>
    <div className={styles.side}>{side}</div>
  </div>
);
