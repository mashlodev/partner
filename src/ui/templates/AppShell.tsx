import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useBoards, useSavedPartners, useServices } from '../../shell/services';
import { classes } from '../classes';
import { Rail, Sidebar, type Tab } from '../organisms';
import { mainBoard, partnerLink, readyBoards } from '../selectors/home';
import { viewerOf } from '../selectors/partner';
import { useBreakpoint } from '../useBreakpoint';
import styles from './AppShell.module.css';

/** Screens for getting into a partner, which have nowhere else to go yet. */
const OUTSIDE = /^\/(open|open-banker|lost-key|j|join|components)(\/|$)/;

function tabFor(pathname: string): Tab {
  if (/^\/p\/[^/]+\/activity/.test(pathname)) return 'activity';
  if (/^\/(profile|privacy)/.test(pathname)) return 'profile';
  return /^\/(p\/|partners)/.test(pathname) ? 'partners' : 'home';
}

/**
 * Template. What stays put around every screen: the way to skip to the content, and the rail or
 * sidebar once there is room for one. On a phone the screens that need it show the bottom tabs.
 * Screens don't know which of the three is there.
 */
export function AppShell({ children }: { readonly children: ReactNode }) {
  const { pathname } = useLocation();
  const size = useBreakpoint();
  const saved = useSavedPartners();
  const hasSide = size !== 'phone' && saved.length > 0 && !OUTSIDE.test(pathname);
  return (
    <>
      <a
        href="#main"
        className={styles.skip}
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Skip to main content
      </a>
      {/* The same elements at every width, so turning a tablet keeps what's been typed. */}
      <div className={classes(styles.shell, hasSide && styles.withSide)}>
        {hasSide && <SideNav pathname={pathname} isFull={size === 'desktop'} />}
        <div className={styles.body}>{children}</div>
      </div>
    </>
  );
}

function SideNav({ pathname, isFull }: { readonly pathname: string; readonly isFull: boolean }) {
  const { clock } = useServices();
  const saved = useSavedPartners();
  const results = useBoards(saved);
  const today = clock.today();
  const main = mainBoard(readyBoards(results), today);
  const inAddress = pathname.split('/').find((part) => saved.some((p) => p.partnerCode === part));
  const props = {
    current: tabFor(pathname),
    partnerCode: inAddress ?? main?.partnerCode ?? saved[0]?.partnerCode ?? '',
    me: (main && viewerOf(main)?.name) ?? 'You',
  };
  if (!isFull) return <Rail {...props} />;
  return (
    <Sidebar
      {...props}
      partners={saved.map((partner, i) => {
        const { name, href, icon, row } = partnerLink(partner, results[i], today);
        return {
          partnerCode: partner.partnerCode,
          name,
          href,
          icon,
          role: row?.role,
          isOpen: partner.partnerCode === inAddress,
        };
      })}
    />
  );
}
