import { Icon, type IconName } from '../atoms';
import styles from './StatTile.module.css';

interface StatTileProps {
  readonly label: string;
  readonly value: string;
  readonly text?: string | undefined;
  readonly icon?: IconName;
}

/** Molecule. One figure and what it is, on the dark hero card. Put it inside a <dl>. */
export function StatTile({ label, value, text, icon }: StatTileProps) {
  return (
    <div className={styles.tile}>
      <dt className={styles.label}>
        {icon && (
          <span className={styles.icon}>
            <Icon name={icon} size={14} />
          </span>
        )}
        {label}
      </dt>
      <dd className={icon ? styles.big : styles.value}>{value}</dd>
      {text && <dd className={styles.text}>{text}</dd>}
    </div>
  );
}
