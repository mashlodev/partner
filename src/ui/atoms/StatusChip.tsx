import { classes } from '../classes';
import { Icon, type IconName } from './Icon';
import styles from './StatusChip.module.css';

export type ChipStatus = 'paid' | 'pending' | 'due' | 'late' | 'default';

const LOOK: Record<ChipStatus, { readonly text: string; readonly icon: IconName }> = {
  paid: { text: 'Paid', icon: 'check' },
  pending: { text: 'Pending', icon: 'more' },
  due: { text: 'Due', icon: 'calendar' },
  late: { text: 'Late', icon: 'alert' },
  default: { text: 'In default', icon: 'x' },
};

/** Atom. Where a throw stands, in words, an icon and a colour. */
export function StatusChip({ status }: { readonly status: ChipStatus }) {
  const { text, icon } = LOOK[status];
  return (
    <span className={classes(styles.chip, styles[status])}>
      <Icon name={icon} size={12} />
      {text}
    </span>
  );
}
