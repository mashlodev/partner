import { links } from '../../shell/links';
import { Avatar, Icon, IconLink } from '../atoms';
import styles from './SideNav.module.css';
import { type Tab, tabLinks } from './tabs';

interface RailProps {
  readonly current: Tab;
  readonly partnerCode: string;
  /** Whose initials to show, once known. */
  readonly me: string;
}

/** Organism. The main places down the side of a tablet, with the two ways to add a partner. */
export function Rail({ current, partnerCode, me }: RailProps) {
  return (
    <nav aria-label="Main" className={styles.rail}>
      <span className={styles.logo}>
        <Icon name="users" />
      </span>
      <ul className={`plain-list ${styles.railTabs ?? ''}`}>
        {tabLinks(partnerCode).map(({ tab, label, icon, href }) => (
          <li key={tab}>
            <a
              href={href}
              aria-current={tab === current ? 'page' : undefined}
              className={styles.railTab}
            >
              <Icon name={icon} size={20} />
              {label}
            </a>
          </li>
        ))}
      </ul>
      <div className={styles.railEnd}>
        <IconLink icon="key" label="Open with a code" tone="sunken" href={links.open} />
        <IconLink icon="plus" label="Start a partner" tone="ink" href={links.newPartner} />
        <span aria-hidden="true">
          <Avatar name={me} />
        </span>
      </div>
    </nav>
  );
}
