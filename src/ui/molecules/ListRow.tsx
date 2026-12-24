import type { ReactNode } from 'react';
import { classes } from '../classes';
import { type ChipStatus, Icon, type IconName, StatusChip } from '../atoms';
import { Pressable, type PressableProps } from './Pressable';
import styles from './Row.module.css';

interface ListRowProps extends PressableProps {
  readonly icon: IconName;
  readonly title: string;
  readonly meta?: string | undefined;
  readonly amount?: string | undefined;
  readonly status?: ChipStatus | undefined;
  /** Said in place of a status, such as "Starts soon". */
  readonly note?: string | undefined;
  readonly tag?: ReactNode;
  /** The colour behind the icon. */
  readonly tone?: 'surface' | 'sunken' | 'ink' | 'accent' | 'paid' | 'late';
  /** Shows that the row opens something. */
  readonly chevron?: boolean;
}

/** Molecule. One partner or record in a list: icon, two lines of text, and an amount with its status. */
export function ListRow({
  icon,
  title,
  meta,
  amount,
  status,
  note,
  tag,
  tone = 'surface',
  chevron = false,
  href,
  onClick,
}: ListRowProps) {
  return (
    <Pressable href={href} onClick={onClick} className={styles.row ?? ''}>
      <span className={classes(styles.tile, styles[tone])}>
        <Icon name={icon} />
      </span>
      <span className={styles.main}>
        <span className={styles.title}>
          {title}
          {tag && <> {tag}</>}
        </span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </span>
      {(amount !== undefined || status || note) && (
        <span className={styles.end}>
          {amount !== undefined && <span className={styles.amount}>{amount}</span>}
          {status && <StatusChip status={status} />}
          {note && <span className={styles.note}>{note}</span>}
        </span>
      )}
      {chevron && <Icon name="chevron-right" size={16} />}
    </Pressable>
  );
}
