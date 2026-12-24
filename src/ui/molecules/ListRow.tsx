import { type ChipStatus, Icon, type IconName, StatusChip } from '../atoms';
import { Pressable, type PressableProps } from './Pressable';
import styles from './Row.module.css';

interface ListRowProps extends PressableProps {
  readonly icon: IconName;
  readonly title: string;
  readonly meta?: string;
  readonly amount?: string;
  readonly status?: ChipStatus;
}

/** Molecule. One partner or record in a list: icon, two lines of text, and an amount with its status. */
export function ListRow({ icon, title, meta, amount, status, href, onClick }: ListRowProps) {
  return (
    <Pressable href={href} onClick={onClick} className={styles.row ?? ''}>
      <span className={styles.tile}>
        <Icon name={icon} />
      </span>
      <span className={styles.main}>
        <span className={styles.title}>{title}</span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </span>
      {(amount !== undefined || status) && (
        <span className={styles.end}>
          {amount !== undefined && <span className={styles.amount}>{amount}</span>}
          {status && <StatusChip status={status} />}
        </span>
      )}
    </Pressable>
  );
}
