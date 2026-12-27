import { Card } from '../atoms';
import type { BoardStats, PotView } from '../selectors/partner';
import styles from './PotCard.module.css';

interface PotCardProps {
  readonly pot: PotView;
  readonly drawText: string;
  /** The banker's way to pay the draw out. */
  readonly payHref?: string | undefined;
}

/** Organism part. The bar alone. The same figures are always in words beside it. */
export const PotBar = ({ pot }: { readonly pot: PotView }) => (
  <div aria-hidden="true" className={styles.bar}>
    {pot.parts
      .filter((part) => part.percent > 0)
      .map((part) => (
        <span key={part.key} className={styles[part.key]} style={{ flexGrow: part.percent }} />
      ))}
  </div>
);

/** Organism part. What each part of the pot comes to, one line each. */
export const PotLines = ({ lines }: Pick<BoardStats, 'lines'>) => (
  <dl className={styles.lines}>
    {lines.map((line) => (
      <div key={line.key} className={styles.potLine}>
        <dt className={styles.entry}>
          <span aria-hidden="true" className={`${styles.dot ?? ''} ${styles[line.key] ?? ''}`} />
          {line.label}
        </dt>
        <dd className={styles.value}>
          {line.amount} · {line.members}
        </dd>
      </div>
    ))}
  </dl>
);

/** Organism. How much of this month's pot is in, as an amount, a bar and a legend. */
export function PotCard({ pot, drawText, payHref }: PotCardProps) {
  return (
    <Card>
      <div className={styles.pot}>
        <p className={styles.label}>Collected for the draw</p>
        <div className={styles.line}>
          <p className={styles.figures}>
            <span className={styles.amount}>{pot.confirmed}</span> of {pot.pot}
          </p>
          {payHref === undefined ? (
            <span className={styles.draw}>{drawText}</span>
          ) : (
            <a href={payHref} className={styles.pay}>
              {drawText}
            </a>
          )}
        </div>
        <PotBar pot={pot} />
        <ul className={styles.legend}>
          {pot.parts.map((part) => (
            <li key={part.key} className={styles.entry}>
              <span
                aria-hidden="true"
                className={`${styles.dot ?? ''} ${styles[part.key] ?? ''}`}
              />
              {part.label}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
