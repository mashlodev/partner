import { expect, it } from 'vitest';
import { parseBankerKey, parseMemberCode, parsePartnerCode } from '../core/codes';
import { validateSetup } from '../core/setup';
import { periodSummary, reconcile } from '../core/status';
import { DEMO_BANKER, DEMO_MEMBER, demoServer } from './demo';
import { credentialOf } from './device';
import { createMemoryAdapter } from './memoryAdapter';

const TODAY = '2026-12-23';
const port = () =>
  createMemoryAdapter(demoServer(), {
    deviceId: 'visitor',
    now: () => '2026-12-24T00:00:00Z',
    nextByte: () => 5,
  });

it('uses codes in the real format', () => {
  for (const [code, record] of Object.entries(demoServer().partners)) {
    expect(parsePartnerCode(code)).toBe(code);
    expect(parseBankerKey(record.bankerKey)).toBe(record.bankerKey);
    for (const member of record.codes) expect(parseMemberCode(member.code)).toBe(member.code);
    expect(new Set(record.codes.map((c) => c.code)).size).toBe(record.codes.length);
  }
});

it.each([
  ['member', DEMO_MEMBER],
  ['banker', DEMO_BANKER],
])('opens every partner saved for the sample %s', async (_who, saved) => {
  for (const partner of saved)
    expect(await port().getBoard(credentialOf(partner)!)).toHaveProperty('partner');
});

it('matches the December board in the design, and both running books balance', () => {
  const { partners } = demoServer();
  const office = partners.OFC4M8T!.partner;
  expect(periodSummary(office, 4, TODAY)).toMatchObject({
    confirmedMinor: 8_000_000,
    pendingMinor: 1_500_000,
    unpaidMinor: 2_500_000,
  });
  const family = partners.FAM6R3W!.partner;
  expect(periodSummary(family, 4, TODAY).counts).toMatchObject({ pending: 2, late: 0 });
  for (const { partner } of [partners.OFC4M8T!, partners.FAM6R3W!])
    expect(reconcile(partner).ok).toBe(true);
});

it('has the new partner from the design, one slot short of starting', async () => {
  expect(await port().identify('OFC7Q2K', 'K7M42Q')).toMatchObject({
    name: 'Devon Edwards',
    positions: [12],
  });
  expect(validateSetup(demoServer().partners.OFC7Q2K!.partner)).toEqual([
    { code: 'SLOT_OPEN', field: 'slot-10' },
  ]);
});
