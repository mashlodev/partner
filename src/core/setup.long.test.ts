import { expect, it } from 'vitest';
import { tooLong, validateTerms } from './setup';
import { OFFICE_TERMS } from './sample/officePartner';

it('allows text up to the limit and names the first field over it', () => {
  expect(tooLong({ name: 'x'.repeat(80), reason: 'x'.repeat(300) })).toBeNull();
  expect(tooLong({ name: 'x'.repeat(81) })).toEqual({ error: { code: 'TOO_LONG', field: 'name' } });
  expect(tooLong({ reason: 'x'.repeat(301) })?.error.field).toBe('reason');
  expect(tooLong({ type: 'x'.repeat(999) })).toBeNull();
});

it('counts an emoji as one character, as the database does', () => {
  expect(tooLong({ phone: '😀'.repeat(30) })).toBeNull();
});

it('limits the partner’s name', () => {
  expect(validateTerms({ ...OFFICE_TERMS, name: 'x'.repeat(81) })).toEqual([
    { code: 'TOO_LONG', field: 'name' },
  ]);
});
