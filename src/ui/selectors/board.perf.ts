import { expect, it } from 'vitest';
import { bigPartner } from '../../core/sample/bigPartner';
import type { Board } from '../../shell/dataPort';
import { boardRows, nextThrow, potView } from './partner';

// The banker's board works these out again after every event, so they have to fit inside one tap.
it('works out a board of 100 hands, a year in, in under 15 ms', () => {
  const today = '2026-12-23';
  const partner = bigPartner(100, 12, '2026-01-30');
  const times: number[] = [];
  for (let i = 0; i < 25; i++) {
    // A new copy each time, as after an event, so nothing is remembered from the last one.
    const board: Board = {
      partnerCode: '',
      viewer: { role: 'banker' },
      partner: { ...partner },
      codes: [],
      keyRequests: [],
      hasSpareKey: false,
    };
    const before = performance.now();
    boardRows(board, 12, today);
    potView(board.partner, 12, today);
    for (const { id } of board.partner.members) nextThrow(board.partner, id, today);
    times.push(performance.now() - before);
  }
  times.sort((a, b) => a - b);
  console.log(`board of 100: median ${times[12]?.toFixed(1) ?? ''} ms`);
  expect(times[12]).toBeLessThan(15);
});
