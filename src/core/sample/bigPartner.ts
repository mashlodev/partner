import { createPartner } from '../reducer';
import type { Partner } from '../types';
import { OFFICE_TERMS } from './officePartner';
import { ok } from './ok';

/** As many hands and months of records as asked, built directly. For measuring speed. */
export function bigPartner(hands: number, periods: number, startDate = '2026-09-30'): Partner {
  const now = `${startDate.slice(0, 7)}-01T12:00:00.000Z`;
  const terms = { ...OFFICE_TERMS, name: 'Big Partner', nHands: hands, startDate };
  const { state } = ok(createPartner(terms, { id: 'm1', name: 'Member 1', halves: 2 }, now));
  const [banker] = state.members;
  if (!banker) throw new Error('No banker');
  const ids = Array.from({ length: hands }, (_, i) => `m${String(i + 1)}`);
  const throws = Array.from({ length: periods }, (_, p) =>
    ids.map((memberId, i) => ({
      id: `${memberId}-${String(p + 1)}`,
      memberId,
      period: p + 1,
      amountMinor: terms.handMinor,
      method: 'cash' as const,
      paidOn: now.slice(0, 10),
      enteredBy: 'member' as const,
      // Half of the latest month is still waiting for the banker.
      ...(p + 1 === periods && i % 2 === 1
        ? { status: 'pending' as const }
        : { status: 'confirmed' as const, decidedAt: now }),
    })),
  ).flat();
  return {
    ...state,
    status: 'active',
    members: ids.map((id, i) => ({
      ...banker,
      id,
      name: `Member ${String(i + 1)}`,
      isBanker: i === 0,
    })),
    slots: ids.map((memberId, i) => ({ position: i + 1, shares: [{ memberId, halves: 2 }] })),
    throws,
    log: throws.flatMap(({ id, memberId, period, amountMinor, status }) =>
      (status === 'pending'
        ? (['record-throw'] as const)
        : (['record-throw', 'confirm-throw'] as const)
      ).map((type) => ({
        id: type === 'record-throw' ? id : `c-${id}`,
        at: now,
        by: { role: 'banker' as const },
        type,
        memberId,
        period,
        amountMinor,
      })),
    ),
  };
}
