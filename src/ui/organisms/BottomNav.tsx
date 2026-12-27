import { Icon } from '../atoms';
import styles from './BottomNav.module.css';
import { type Tab, tabLinks } from './tabs';

interface BottomNavProps {
  readonly current: Tab;
  /** Whose activity to open. */
  readonly partnerCode: string;
}

/** Organism. The four main places in the app, in the same order on every screen that has it. */
export function BottomNav({ current, partnerCode }: BottomNavProps) {
  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul className={styles.tabs}>
        {tabLinks(partnerCode).map(({ tab, label, icon, href }) => (
          <li key={tab} className={styles.item}>
            <a
              href={href}
              aria-current={tab === current ? 'page' : undefined}
              className={styles.tab}
            >
              <Icon name={icon} />
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
