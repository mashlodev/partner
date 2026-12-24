import type { ScheduleItem } from '../selectors/partner';
import styles from './PartnerPage.module.css';

/** The draw schedule, as a list in slot order. */
export function Schedule({ items }: { readonly items: readonly ScheduleItem[] }) {
  return (
    <ol className={`plain-list ${styles.schedule ?? ''}`}>
      {items.map((item) => (
        <li key={item.position} className={styles.slot}>
          <span className={item.isMine ? styles.mine : styles.number}>
            <span className="visually-hidden">Slot </span>
            {String(item.position).padStart(2, '0')}
          </span>
          <span className={styles.who}>
            <span className={styles.name}>{item.names}</span>
            <span className={styles.meta}>{item.meta}</span>
          </span>
          <span className={styles.end}>
            <span className={styles.name}>{item.amount}</span>
            <span
              className={
                item.state === 'Next' || item.state === 'Your draw' ? styles.soon : styles.state
              }
            >
              {item.state}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
