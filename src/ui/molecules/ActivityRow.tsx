import { Icon, type IconName } from '../atoms';
import { classes } from '../classes';
import styles from './ActivityRow.module.css';

interface ActivityRowProps {
  readonly icon: IconName;
  readonly tone: 'plain' | 'paid' | 'accent' | 'late';
  readonly title: string;
  readonly meta: string;
  readonly time: string;
}

/** Molecule. One thing that happened, and when. */
export const ActivityRow = ({ icon, tone, title, meta, time }: ActivityRowProps) => (
  <div className={styles.item}>
    <span className={classes(styles.icon, styles[tone])}>
      <Icon name={icon} />
    </span>
    <div className={styles.words}>
      <p className={styles.title}>{title}</p>
      {meta && <p className={styles.meta}>{meta}</p>}
    </div>
    <span className={styles.time}>{time}</span>
  </div>
);
