import type { ReactNode } from 'react';
import { type ChipStatus, Icon, type IconName, StatusChip } from '../atoms';
import { classes } from '../classes';
import styles from './PartnerCard.module.css';

interface PartnerCardProps {
  readonly name: string;
  readonly href: string;
  readonly icon: IconName;
  readonly isBanker?: boolean;
  readonly tag?: ReactNode;
  readonly meta: string;
  readonly amount?: string | undefined;
  readonly status?: ChipStatus | undefined;
  readonly note?: string | undefined;
}

/** Molecule. One partner as a card, where there is room for more than a row. */
export const PartnerCard = ({
  name,
  href,
  icon,
  isBanker = false,
  tag,
  meta,
  amount,
  status,
  note,
}: PartnerCardProps) => (
  <a href={href} className={styles.card}>
    <span className={styles.name}>{name}</span> <span className={styles.tag}>{tag}</span>{' '}
    <span className={classes(styles.tile, isBanker && styles.ink)}>
      <Icon name={icon} />
    </span>
    <span className={styles.meta}>{meta}</span>{' '}
    {amount !== undefined && (
      <span className={styles.end}>
        <span className={styles.amount}>{amount} / month</span>{' '}
        {status && <StatusChip status={status} />}
        {note && <span className={styles.note}>{note}</span>}
      </span>
    )}
  </a>
);
