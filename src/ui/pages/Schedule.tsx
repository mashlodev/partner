import { classes } from '../classes';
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

/** Every slot on one line each, for when it sits beside the rest of the partner. */
export function ShortSchedule({ items }: { readonly items: readonly ScheduleItem[] }) {
  const next = items.find((item) => item.state !== 'Drawn')?.position;
  return (
    <ol className="plain-list">
      {items.map(({ position, names, month, state, isMine }) => (
        <li key={position} className={classes(styles.short, isMine && styles.shortMine)}>
          <span
            className={classes(
              styles.shortNumber,
              isMine ? styles.numberMine : position === next && styles.numberNext,
            )}
          >
            <span className="visually-hidden">Slot </span>
            {String(position).padStart(2, '0')}
          </span>
          <span className={classes(styles.shortName, state === 'Drawn' && styles.hasDrawn)}>
            {names}
          </span>
          <span className={styles.shortMonth}>{month}</span>
          <span
            className={classes(
              styles.shortState,
              state === 'Drawn' && styles.stateDrawn,
              (state === 'Next' || state === 'Your draw') && styles.soon,
            )}
          >
            {state}
          </span>
        </li>
      ))}
    </ol>
  );
}
