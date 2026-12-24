import { expect, it } from 'vitest';
import { apply, createPartner } from './reducer';
import { ok } from './testing/ok';
import { BANKER, OFFICE_TERMS, as, step } from './testing/officePartner';
import type { Event } from './types';

/** Budget: 1 ms per event over 10,000 events, on the largest partner allowed (100 members). */
it('applies 10,000 events in under 1 ms each', () => {
  const now = '2035-01-01T12:00:00Z';
  const terms = { ...OFFICE_TERMS, nHands: 100 };
  let state = ok(createPartner(terms, { id: 'm0', name: 'Banker', halves: 2 }, now)).state;
  for (let i = 1; i < 100; i++) {
    const memberId = `m${String(i)}`;
    state = step(state, BANKER, {
      type: 'add-member',
      memberId,
      name: memberId,
      halves: 2,
      hasApp: true,
    });
  }
  state = step(state, BANKER, { type: 'start' });

  const events: Event[] = [];
  for (let period = 1; period <= 50; period++)
    for (let i = 0; i < 100; i++) {
      const memberId = `m${String(i)}`;
      const id = `${memberId}-${String(period)}`;
      const paidOn = '2034-12-31';
      events.push(
        {
          id,
          by: as(memberId),
          type: 'record-throw',
          memberId,
          period,
          amountMinor: 1_000_000,
          method: 'bank',
          paidOn,
        },
        { id: `c-${id}`, by: BANKER, type: 'confirm-throw', throwId: id },
      );
    }

  const times = events.map((event) => {
    const before = performance.now();
    state = ok(apply(state, event, now)).state;
    return performance.now() - before;
  });
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const at = (share: number) => (times[Math.floor(times.length * share)] ?? 0).toFixed(3);
  console.log(`mean ${mean.toFixed(3)} ms, median ${at(0.5)} ms, p99 ${at(0.99)} ms`);
  expect(times).toHaveLength(10_000);
  expect(mean).toBeLessThan(1);
});
