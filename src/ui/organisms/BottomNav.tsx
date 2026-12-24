import { Icon, type IconName } from '../atoms';
import { links } from '../../shell/links';
import styles from './BottomNav.module.css';

export type Tab = 'home' | 'partners' | 'activity' | 'profile';

interface BottomNavProps {
  readonly current: Tab;
  /** Whose activity to open. */
  readonly partnerCode: string;
}

/** Organism. The four main places in the app, in the same order on every screen that has it. */
export function BottomNav({ current, partnerCode }: BottomNavProps) {
  const tabs: readonly { tab: Tab; label: string; icon: IconName; href: string }[] = [
    { tab: 'home', label: 'Home', icon: 'home', href: links.home },
    { tab: 'partners', label: 'Partners', icon: 'users', href: links.partners },
    { tab: 'activity', label: 'Activity', icon: 'activity', href: links.activity(partnerCode) },
    { tab: 'profile', label: 'Profile', icon: 'user', href: links.profile },
  ];
  return (
    <nav aria-label="Main" className={styles.nav}>
      <ul className={styles.tabs}>
        {tabs.map(({ tab, label, icon, href }) => (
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
