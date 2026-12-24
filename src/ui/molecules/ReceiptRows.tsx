import styles from './ReceiptRows.module.css';

interface ReceiptRowsProps {
  readonly rows: readonly (readonly [label: string, value: string])[];
  /** pairs: two to a line, label above. list: one to a line, label beside. */
  readonly layout: 'pairs' | 'list';
}

/** Molecule. The facts on a receipt. */
export function ReceiptRows({ rows, layout }: ReceiptRowsProps) {
  return (
    <dl className={styles[layout]}>
      {rows.map(([label, value]) => (
        <div key={label} className={styles.row}>
          <dt className={styles.label}>{label}</dt>
          <dd className={styles.value}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
