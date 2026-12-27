import { links } from '../../shell/links';
import { Avatar, ButtonLink, Icon, type IconName, Tag } from '../atoms';
import { classes } from '../classes';
import styles from './SideNav.module.css';
import { type Tab, tabLinks } from './tabs';

export interface SidebarPartner {
  readonly partnerCode: string;
  readonly name: string;
  readonly href: string;
  readonly icon: IconName;
  /** Not known until the partner has loaded. */
  readonly role?: 'Member' | 'Banker' | undefined;
  readonly isOpen: boolean;
}

interface SidebarProps {
  readonly current: Tab;
  readonly partnerCode: string;
  readonly partners: readonly SidebarPartner[];
  readonly me: string;
}

/** Organism. The main places on a desktop, with every partner opened on this device. */
export function Sidebar({ current, partnerCode, partners, me }: SidebarProps) {
  return (
    <nav aria-label="Main" className={styles.sidebar}>
      <p className={styles.brand}>
        <span className={styles.logo}>
          <Icon name="users" />
        </span>
        Partner
      </p>
      <ul className={`plain-list ${styles.tabs ?? ''}`}>
        {tabLinks(partnerCode).map(({ tab, label, icon, href }) => (
          <li key={tab}>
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
      <div className={styles.partners}>
        <h2 className={styles.heading}>Your partners</h2>
        <ul className="plain-list">
          {partners.map((partner) => (
            <li key={partner.partnerCode}>
              <a
                href={partner.href}
                aria-current={partner.isOpen ? 'true' : undefined}
                className={styles.partner}
              >
                <span
                  className={classes(styles.tile, partner.role === 'Banker' && styles.isBanker)}
                >
                  <Icon name={partner.icon} size={14} />
                </span>
                <span className={styles.words}>
                  <span className={styles.name}>{partner.name}</span>
                  {partner.role && (
                    <Tag tone={partner.role === 'Banker' ? 'ink' : 'quiet'}>{partner.role}</Tag>
                  )}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.end}>
        <ButtonLink variant="secondary" size="medium" icon="key" href={links.open}>
          Open with a code
        </ButtonLink>
        <ButtonLink size="medium" icon="plus" href={links.newPartner}>
          Start a partner
        </ButtonLink>
        <div className={styles.me}>
          <Avatar name={me} />
          <p className={styles.words}>
            <span className={styles.name}>You</span>
            <span className={styles.meta}>Saved on this device</span>
          </p>
        </div>
      </div>
    </nav>
  );
}
