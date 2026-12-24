import {
  BANKER,
  NOW,
  OFFICE_TERMS,
  as,
  officeDecember,
  step,
  throwHand,
} from '../core/sample/officePartner';
import { ok } from '../core/sample/ok';
import { createPartner } from '../core/reducer';
import type { Partner } from '../core/types';
import type { SavedPartner } from './device';
import type { ServerData } from './memoryAdapter';

/** 7 pm in Jamaica on 23 December 2026, when the sample partners are in their fourth month. */
export const DEMO_START = '2026-12-24T00:00:00Z';

/** Eight people at J$5,000 a hand, run by the sample member. */
function familyPardna(): Partner {
  const terms = { ...OFFICE_TERMS, name: 'Family Pardna', handMinor: 500_000, nHands: 8 };
  const banker = { id: 'alicia', name: 'Alicia Lewis', halves: 2, slot: 8 };
  const people = [
    ['beverley', 'Beverley Lewis'],
    ['carlton', 'Carlton Lewis'],
    ['denise', 'Denise Lewis'],
    ['errol', 'Errol Lewis'],
    ['faith', 'Faith Barrett'],
    ['garfield', 'Garfield Barrett'],
    ['hyacinth', 'Hyacinth Barrett'],
  ] as const;
  let state = ok(createPartner(terms, banker, '2026-09-01T14:00:00Z')).state;
  for (const [memberId, name] of people)
    state = step(state, BANKER, {
      type: 'add-member',
      memberId,
      name,
      halves: 2,
      hasApp: memberId !== 'hyacinth',
    });
  state = step(state, BANKER, { type: 'start' }, '2026-09-20T14:00:00Z');

  for (const [period, month] of [
    [1, '2026-09'],
    [2, '2026-10'],
    [3, '2026-11'],
  ] as const) {
    for (const { id } of state.members) state = throwHand(state, id, period, `${month}-26`, 'cash');
    const now = `${month}-30T16:00:00Z`;
    const drawId = `f-draw-${String(period)}`;
    state = step(state, BANKER, { type: 'pay-draw', period, method: 'cash' }, now, drawId);
    const memberId = state.slots[period - 1]?.shares[0]?.memberId ?? '';
    state = step(state, as(memberId), { type: 'acknowledge-draw', drawId, memberId }, now);
  }
  for (const id of ['beverley', 'carlton', 'alicia'])
    state = throwHand(state, id, 4, '2026-12-21', 'cash');
  for (const id of ['denise', 'faith'])
    state = throwHand(state, id, 4, '2026-12-23', 'bank', false);
  return state;
}

/** Still being set up: one open slot, and one person asking for it. */
function office2027(): Partner {
  const terms = {
    ...OFFICE_TERMS,
    name: 'Office Partner 2027',
    startDate: '2027-01-30',
    lockedSlots: 3,
  };
  const banker = { id: 'marcia', name: 'Marcia Brown', halves: 2 };
  const people = [
    [2, 'kemar', 'Kemar Williams', 2, true, 2],
    [3, 'pearl', 'Pearl Johnson', 2, false, 4],
    [4, 'tashana', 'Tashana Reid', 1, true, 1],
    [4, 'odane', 'Odane Grant', 1, true, 1],
    [5, 'andre', 'Andre Thompson', 2, true, 0],
    [6, 'shanice', 'Shanice Campbell', 2, true, 0],
    [7, 'kimone', 'Kimone Bailey', 2, true, 0],
    [8, 'jodian', 'Jodian Henry', 2, true, 0],
    [9, 'sasha', 'Sasha-Kay Morgan', 2, true, 0],
    [11, 'alicia', 'Alicia Lewis', 2, true, 0],
    [12, 'devon', 'Devon Edwards', 2, true, 0],
  ] as const;
  let state = ok(createPartner(terms, banker, '2026-12-01T14:00:00Z')).state;
  for (const [slot, memberId, name, halves, hasApp, partnersCompleted] of people)
    state = step(state, BANKER, {
      type: 'add-member',
      memberId,
      name,
      halves,
      hasApp,
      slot,
      partnersCompleted,
    });
  for (const id of ['kemar', 'tashana', 'odane', 'andre', 'shanice'])
    state = step(state, as(id), { type: 'accept-terms', memberId: id });
  return step(
    state,
    { role: 'guest' },
    {
      type: 'request-join',
      memberId: 'rushane',
      name: 'Rushane Clarke',
      halves: 2,
      preferredPeriod: 10,
    },
  );
}

/** Made-up codes. Devon's and Andre's are written out in the app so people can try them. */
const CODES: Readonly<Record<string, string>> = {
  marcia: 'MAR234',
  kemar: 'KEM345',
  pearl: 'PEA456',
  shanice: 'SHA567',
  andre: 'ANDRE4',
  tashana: 'TASH22',
  odane: 'DANE33',
  devon: 'K7M42Q',
  you: 'AACE77',
  alicia: 'AACE77',
  kimone: 'KMNE88',
  rushane: 'RUSH99',
  jodian: 'JDAN44',
  sasha: 'SASH55',
  beverley: 'BEV234',
  carlton: 'CAR345',
  denise: 'DEN456',
  errol: 'ERR567',
  faith: 'FAH678',
  garfield: 'GAR789',
  hyacinth: 'HYA892',
};

function record(sample: Partner, bankerKey: string): ServerData['partners'][string] {
  const hasStarted = sample.status === 'active';
  const partner: Partner = {
    ...sample,
    members: sample.members.map((m) => (hasStarted ? { ...m, termsAcceptedAt: m.joinedAt } : m)),
  };
  const codes = partner.members
    .filter((m) => !m.isBanker)
    .map((m) => ({
      memberId: m.id,
      code: CODES[m.id] ?? '',
      issuedAt: NOW,
      phones: m.hasApp && m.id !== 'devon' ? ['sample-phone'] : [],
    }));
  return { partner, bankerKey, createdBy: 'sample', codes, retired: [], resets: {} };
}

/** Everything in it is made up. Built fresh each time, so the demo can be put back as it was. */
export const demoServer = (): ServerData => ({
  partners: {
    OFC4M8T: record(officeDecember(), 'MBPARTNER234'),
    FAM6R3W: record(familyPardna(), 'FAMPARDNA567'),
    OFC7Q2K: record(office2027(), 'MBNEWYEAR227'),
  },
  guesses: {},
});

/** What a sample phone has saved, for each side of the app. */
export const DEMO_MEMBER: readonly SavedPartner[] = [
  { partnerCode: 'OFC4M8T', memberCode: 'AACE77', role: 'member' },
  { partnerCode: 'FAM6R3W', bankerKey: 'FAMPARDNA567', role: 'banker' },
  { partnerCode: 'OFC7Q2K', memberCode: 'AACE77', role: 'member' },
];
export const DEMO_BANKER: readonly SavedPartner[] = [
  { partnerCode: 'OFC4M8T', bankerKey: 'MBPARTNER234', role: 'banker' },
  { partnerCode: 'OFC7Q2K', bankerKey: 'MBNEWYEAR227', role: 'banker' },
];
