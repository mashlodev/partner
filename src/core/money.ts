import type { Share, Terms } from './types';

type FeeTerms = Pick<Terms, 'handMinor' | 'fee'>;
type PotTerms = Pick<Terms, 'handMinor' | 'nHands' | 'lastDrawerExempt'>;

/** handMinor is always even, so a half hand is a whole number of cents. */
export const throwDue = (handMinor: number, halves: number): number => (handMinor / 2) * halves;

/** What a full pot holds in this period. An exempt last drawer makes the final pot one hand smaller. */
export function potMinor(terms: PotTerms, period: number): number {
  const exempt = terms.lastDrawerExempt && period === terms.nHands ? 1 : 0;
  return terms.handMinor * (terms.nHands - exempt);
}

const PERCENT_BASE = 10_000;

/** The banker's fee on the amount collected so far, never more than that amount. */
export function feeOn({ handMinor, fee }: FeeTerms, collectedMinor: number): number {
  switch (fee.kind) {
    case 'none':
    case 'first-draw':
      return 0;
    case 'fixed':
      return Math.min(fee.amountMinor, collectedMinor);
    case 'keep-hand':
      return Math.min(handMinor, collectedMinor);
    case 'percent':
      return Math.floor((collectedMinor * fee.basisPoints + PERCENT_BASE / 2) / PERCENT_BASE);
  }
}

export const netDraw = (terms: FeeTerms, collectedMinor: number): number =>
  collectedMinor - feeOn(terms, collectedMinor);

/** Splits a net draw between a slot's owners by hands. An odd cent goes to the first owner. */
export function slotPayouts(
  netMinor: number,
  shares: readonly Share[],
): { readonly memberId: string; readonly amountMinor: number }[] {
  let halvesLeft = shares.reduce((sum, share) => sum + share.halves, 0);
  let left = netMinor;
  return shares.map(({ memberId, halves }) => {
    const amountMinor = Math.ceil((left * halves) / halvesLeft);
    halvesLeft -= halves;
    left -= amountMinor;
    return { memberId, amountMinor };
  });
}
