import type { ReactNode } from 'react';
import { Icon, type IconName, Steps } from '../atoms';
import styles from './BrandPanel.module.css';

const POINTS: readonly (readonly [IconName, string, string])[] = [
  ['users', 'One shared board', 'Who has thrown, who’s next, who’s owed.'],
  ['key', 'No account needed', 'Your partner code and member code are your key.'],
  ['smartphone', 'Works for everyone', 'Bankers can add members who don’t use the app.'],
];

/** Organism. What the app is, down one side of a desktop before a partner is open. */
export function BrandPanel({
  isHeading = false,
  children,
}: {
  readonly isHeading?: boolean;
  /** A line at the bottom. */
  readonly children?: ReactNode;
}) {
  const Title = isHeading ? 'h1' : 'p';
  return (
    <div className={styles.panel}>
      <span className={styles.badge}>
        <Icon name="users" size={20} />
      </span>
      <Title className={styles.title}>Partner</Title>
      <p className={styles.text}>
        Run a partner, or keep up with one you’re in. Everyone sees the same board, so everyone can
        trust it.
      </p>
      <Steps total={12} done={3} showCurrent tone="hero" />
      <ul className={`plain-list ${styles.points ?? ''}`}>
        {POINTS.map(([icon, title, text]) => (
          <li key={title} className={styles.point}>
            <span className={styles.tile}>
              <Icon name={icon} />
            </span>
            <span>
              <span className={styles.name}>{title}</span>
              <span className={styles.about}>{text}</span>
            </span>
          </li>
        ))}
      </ul>
      {children && <p className={styles.end}>{children}</p>}
    </div>
  );
}
