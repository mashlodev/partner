import { Avatar, Button, StatusChip } from '../atoms';
import { classes } from '../classes';
import type { BoardRow } from '../selectors/partner';
import styles from './BoardTable.module.css';

interface BoardTableProps {
  readonly label: string;
  readonly rows: readonly BoardRow[];
  /** The member whose details are open beside the table. */
  readonly selectedId?: string | undefined;
  /** For the banker: opens that member. */
  readonly hrefFor?: ((memberId: string) => string) | undefined;
  readonly onConfirm?: ((throwId: string) => void) | undefined;
}

/** Organism. The payment board on a desktop. The same rows as MemberRow shows on anything smaller. */
export function BoardTable({ label, rows, selectedId, hrefFor, onConfirm }: BoardTableProps) {
  return (
    <table className={styles.table}>
      <caption className="visually-hidden">{label}</caption>
      <thead>
        <tr>
          <th scope="col">Member</th>
          <th scope="col">Date</th>
          <th scope="col" className={styles.amount}>
            Amount
          </th>
          <th scope="col">Status</th>
          {onConfirm && (
            <th scope="col">
              <span className="visually-hidden">Confirm</span>
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const isSelected = row.memberId === selectedId;
          const { pendingId } = row;
          return (
            <tr key={row.memberId} className={classes(isSelected && styles.selected)}>
              <th scope="row">
                <span className={styles.member}>
                  <Avatar name={row.fullName} />
                  <span className={styles.words}>
                    {hrefFor ? (
                      <a
                        href={hrefFor(row.memberId)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={styles.name}
                      >
                        {row.name}
                      </a>
                    ) : (
                      <span className={styles.name}>{row.name}</span>
                    )}
                    <span className={styles.meta}>{row.detail}</span>
                  </span>
                </span>
              </th>
              <td className={styles.date}>
                {row.date || (
                  <>
                    <span aria-hidden="true">—</span>
                    <span className="visually-hidden">Not thrown yet</span>
                  </>
                )}
              </td>
              <td className={styles.amount}>{row.amount}</td>
              <td>
                <StatusChip status={row.status} />
              </td>
              {onConfirm && (
                <td className={styles.action}>
                  {pendingId !== undefined && (
                    <Button
                      size="small"
                      icon="check"
                      aria-label={`Confirm throw from ${row.name}`}
                      onClick={() => {
                        onConfirm(pendingId);
                      }}
                    >
                      Confirm
                    </Button>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
