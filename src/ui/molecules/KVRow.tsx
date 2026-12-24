import type { ReactNode } from 'react';
import { Icon } from '../atoms';
import { classes } from '../classes';
import styles from './KVRow.module.css';

interface KVRowProps {
  readonly label: string;
  readonly value: ReactNode;
  /** Makes the row a button that opens a way to change the value. */
  readonly onClick?: () => void;
}

/** Molecule. A label and its value. Put read-only rows inside a <dl>. */
export function KVRow({ label, value, onClick }: KVRowProps) {
  if (onClick)
    return (
      <button type="button" className={classes(styles.row, styles.action)} onClick={onClick}>
        <span className={styles.label}>{label}</span>{' '}
        <span className={styles.value}>
          {value}
          <Icon name="chevron-right" size={16} />
        </span>
      </button>
    );
  return (
    <div className={styles.row}>
      <dt className={styles.label}>{label}</dt>
      <dd className={styles.value}>{value}</dd>
    </div>
  );
}
