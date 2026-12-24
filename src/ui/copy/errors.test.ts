import { expect, it } from 'vitest';
import { errorText } from './errors';

it('says who to check a wrong code with, and how many tries are left', () => {
  const error = { code: 'CODE_NOT_RECOGNISED', field: 'memberCode', triesLeft: 2 } as const;
  expect(errorText(error, { banker: 'Marcia', partner: 'Office Partner 2027' })).toBe(
    'That code doesn’t match anyone in Office Partner 2027. Check each letter with Marcia’s message. 2 tries left, then a 10-minute pause.',
  );
  expect(errorText({ ...error, triesLeft: 1 })).toContain('1 try left');
});

it('says when a paused phone can try again, in Jamaican time', () => {
  const error = {
    code: 'TOO_MANY_TRIES',
    field: 'memberCode',
    retryAt: '2026-12-24T00:10:00Z',
  } as const;
  expect(errorText(error)).toBe('Too many wrong tries. You can try again at 7:10 pm.');
});

it('names the slot that needs attention', () => {
  expect(errorText({ code: 'SLOT_OPEN', field: 'slot-12' })).toContain('Slot 12 is open');
});
