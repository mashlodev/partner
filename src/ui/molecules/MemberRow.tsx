import { Avatar, Button, type ChipStatus, StatusChip } from '../atoms';
import styles from './Row.module.css';

interface MemberRowProps {
  readonly name: string;
  readonly meta: string;
  readonly amount: string;
  readonly status: ChipStatus;
  /** Shows a Confirm button in place of the status. For the banker, on pending throws. */
  readonly onConfirm?: (() => void) | undefined;
}

/** Molecule. One member's throw on the board. */
export function MemberRow({ name, meta, amount, status, onConfirm }: MemberRowProps) {
  return (
    <div className={styles.row}>
      <Avatar name={name} />
      <span className={styles.main}>
        <span className={styles.title}>{name}</span>
        <span className={styles.meta}>{meta}</span>
      </span>
      <span className={styles.end}>
        <span className={styles.amount}>{amount}</span>
        {onConfirm ? (
          <Button
            size="small"
            icon="check"
            aria-label={`Confirm throw from ${name}`}
            onClick={onConfirm}
          >
            Confirm
          </Button>
        ) : (
          <StatusChip status={status} />
        )}
      </span>
    </div>
  );
}
