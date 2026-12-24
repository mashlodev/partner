import { classes } from '../classes';
import styles from './SlotTile.module.css';

interface SlotTileProps {
  readonly position: number;
  /** Short month name, such as "Jan". */
  readonly month: string;
  /** open: nobody has it yet. active: yours, or the one being moved. */
  readonly state?: 'taken' | 'open' | 'active';
}

/** Atom. A draw slot's number and month. */
export function SlotTile({ position, month, state = 'taken' }: SlotTileProps) {
  return (
    <span className={classes(styles.tile, styles[state])}>
      <span className={styles.position}>{String(position).padStart(2, '0')}</span>
      <span className={styles.month}>{month}</span>
    </span>
  );
}
