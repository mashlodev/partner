import { Avatar, Button, type ChipStatus, StatusChip } from '../atoms';
import styles from './Row.module.css';

interface MemberRowProps {
  readonly name: string;
  /** Whose initials to show, when the name says "You". */
  readonly fullName?: string | undefined;
  readonly meta: string;
  readonly amount: string;
  readonly status: ChipStatus;
  /** Opens that member's page. */
  readonly href?: string | undefined;
  /** Shows a Confirm button in place of the status. For the banker, on pending throws. */
  readonly onConfirm?: (() => void) | undefined;
}

/** Molecule. One member's throw on the board. */
export function MemberRow({
  name,
  fullName,
  meta,
  amount,
  status,
  href,
  onConfirm,
}: MemberRowProps) {
  return (
    <div className={styles.row}>
      <Avatar name={fullName ?? name} />
      <span className={styles.main}>
        {href === undefined ? (
          <span className={styles.title}>{name}</span>
        ) : (
          <a href={href} className={styles.nameLink}>
            {name}
          </a>
        )}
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
