import type { ReactNode } from 'react';
import { classes } from '../classes';
import { Icon, type IconName } from '../atoms';
import styles from './Ticket.module.css';

interface TicketProps {
  readonly icon: IconName;
  readonly tone: 'paid' | 'pending' | 'late';
  readonly title: string;
  readonly text: string;
  /** Each part sits below its own row of perforations. */
  readonly parts: readonly { readonly key: string; readonly content: ReactNode }[];
}

/** Organism. A receipt shaped like a torn ticket. */
export function Ticket({ icon, tone, title, text, parts }: TicketProps) {
  return (
    <article className={styles.ticket}>
      <div className={styles.part}>
        <span className={classes(styles.badge, styles[tone])}>
          <Icon name={icon} size={20} />
        </span>
        <h2 className={styles.title}>{title}</h2>
        <p className={styles.text}>{text}</p>
      </div>
      {parts.map(({ key, content }) => (
        <div key={key} className={styles.part}>
          {content}
        </div>
      ))}
      <div aria-hidden="true" className={styles.scallops} />
    </article>
  );
}

/** Organism part. Decorative bars drawn from the receipt number, with the number below in text. */
export function Barcode({ code }: { readonly code: string }) {
  const bars = Array.from(
    { length: 58 },
    (_, i) => 1 + ((code.charCodeAt(i % code.length) + i * 7) % 3),
  );
  return (
    <div className={styles.barcode}>
      <span aria-hidden="true" className={styles.bars}>
        {bars.map((width, i) => (
          <span key={i} style={{ width: `${String(width)}px` }} />
        ))}
      </span>
      <span className={styles.code}>{code.replaceAll('-', ' ')}</span>
    </div>
  );
}
