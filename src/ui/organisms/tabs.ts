import { links } from '../../shell/links';
import type { IconName } from '../atoms';

export type Tab = 'home' | 'partners' | 'activity' | 'profile';

interface TabLink {
  readonly tab: Tab;
  readonly label: string;
  readonly icon: IconName;
  readonly href: string;
}

/** The four main places, in the same order in the bottom bar, the rail and the sidebar. */
export const tabLinks = (partnerCode: string): readonly TabLink[] => [
  { tab: 'home', label: 'Home', icon: 'home', href: links.home },
  { tab: 'partners', label: 'Partners', icon: 'users', href: links.partners },
  { tab: 'activity', label: 'Activity', icon: 'activity', href: links.activity(partnerCode) },
  { tab: 'profile', label: 'Profile', icon: 'user', href: links.profile },
];
