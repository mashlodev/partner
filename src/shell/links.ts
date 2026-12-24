import { personalLinkPath } from '../core/codes';

/** Every address in the app, as a hash link that works on a static host. */
export const links = {
  home: '#/',
  open: '#/open',
  openMember: (partnerCode: string) => `#/open/${partnerCode}`,
  openBanker: (partnerCode?: string) => `#/open-banker${partnerCode ? `/${partnerCode}` : ''}`,
  lostKey: (partnerCode?: string) => `#/lost-key${partnerCode ? `/${partnerCode}` : ''}`,
  partners: '#/partners',
  profile: '#/profile',
  personal: (partnerCode: string, memberCode: string) =>
    `#/j/${personalLinkPath(partnerCode, memberCode)}`,
  join: (partnerCode: string) => `#/join/${partnerCode}`,
  partner: (partnerCode: string) => `#/p/${partnerCode}`,
  throwHand: (partnerCode: string, memberId?: string) =>
    `#/p/${partnerCode}/throw${memberId ? `?for=${memberId}` : ''}`,
  receipt: (partnerCode: string, throwId: string) => `#/p/${partnerCode}/receipt/${throwId}`,
  swap: (partnerCode: string) => `#/p/${partnerCode}/swap`,
  activity: (partnerCode: string) => `#/p/${partnerCode}/activity`,
  board: (partnerCode: string) => `#/p/${partnerCode}/board`,
  pay: (partnerCode: string) => `#/p/${partnerCode}/pay`,
  drawReceipt: (partnerCode: string, drawId: string) => `#/p/${partnerCode}/draw/${drawId}`,
  member: (partnerCode: string, memberId: string) => `#/p/${partnerCode}/member/${memberId}`,
  details: (partnerCode: string, memberId: string) => `#/p/${partnerCode}/details/${memberId}`,
  privacy: '#/privacy',
  codes: (partnerCode: string) => `#/p/${partnerCode}/codes`,
  newPartner: '#/new/1',
  setup: (step: 1 | 2 | 3 | 4, partnerCode?: string) =>
    `#/new/${String(step)}${partnerCode ? `/${partnerCode}` : ''}`,
  arrange: (partnerCode: string) => `#/arrange/${partnerCode}`,
} as const;

/** The full address to send to someone. */
export const shareable = (hash: string): string =>
  `${window.location.origin}${window.location.pathname}${hash}`;

/** Opens WhatsApp with the message ready. The sender picks who gets it. */
export const whatsApp = (message: string): string =>
  `https://wa.me/?text=${encodeURIComponent(message)}`;
