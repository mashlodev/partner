import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { OFFICE_TERMS } from '../../src/core/sample/officePartner';
import type { Credential, DataPort, PortFailure } from '../../src/shell/dataPort';
import { createSupabaseAdapter } from '../../src/shell/supabaseAdapter';
import { API_URL, PUBLIC_KEY } from './database';

/** A network of phones with its own clock. */
function network() {
  const address = randomUUID();
  let minutes = 0;
  return {
    phone: (deviceId: string = randomUUID()): DataPort =>
      createSupabaseAdapter({
        url: API_URL,
        key: PUBLIC_KEY,
        deviceId,
        fetch: (url, init) => {
          const headers = new Headers(init?.headers);
          headers.set('cf-connecting-ip', address);
          headers.set('x-test-clock', new Date(Date.UTC(2027, 0, 5, 12, minutes)).toISOString());
          return fetch(url, { ...init, headers });
        },
      }),
    wait: (more: number) => {
      minutes += more;
    },
  };
}

async function ok<T extends object>(result: Promise<T | PortFailure>): Promise<T> {
  const value = await result;
  if ('error' in value) throw new Error(JSON.stringify(value.error));
  return value;
}
const codeOf = async (result: Promise<object>) =>
  ((await result) as Partial<PortFailure>).error?.code ?? 'ok';

async function partner(port: DataPort) {
  const terms = { ...OFFICE_TERMS, nHands: 3 };
  const made = await ok(port.createPartner(randomUUID(), terms, { name: 'Marcia', halves: 2 }));
  const event = {
    type: 'add-member',
    memberId: 'devon',
    name: 'Devon',
    halves: 2,
    hasApp: true,
  } as const;
  const { memberCode = '' } = await ok(port.send(made, randomUUID(), event));
  return { made, devon: { partnerCode: made.partnerCode, memberCode } };
}

describe('guessing codes', () => {
  it('counts guesses sent at the same moment one by one', async () => {
    const { phone } = network();
    const { made } = await partner(phone());
    const guesser = phone();
    const guess: Credential = { partnerCode: made.partnerCode, memberCode: 'AAAAAA' };
    const answers = await Promise.all(
      Array.from({ length: 12 }, () => codeOf(guesser.getBoard(guess))),
    );
    expect(answers.filter((code) => code === 'CODE_NOT_RECOGNISED')).toHaveLength(2);
    expect(answers.filter((code) => code === 'TOO_MANY_TRIES')).toHaveLength(10);
  });

  it('stops new phones after 20 wrong codes in an hour, but not phones already in', async () => {
    const { phone, wait } = network();
    const bankerPhone = phone();
    const { made, devon } = await partner(bankerPhone);
    await ok(bankerPhone.getBoard(made));
    const devonPhone = phone();
    await ok(devonPhone.getBoard(devon));

    const guess: Credential = { partnerCode: made.partnerCode, memberCode: 'AAAAAA' };
    const answers = await Promise.all(
      Array.from({ length: 30 }, () => codeOf(phone().getBoard(guess))),
    );
    expect(answers.filter((code) => code === 'CODE_NOT_RECOGNISED')).toHaveLength(20);

    // Even the right code has to wait on a phone that hasn't opened this partner before.
    expect(await codeOf(phone().getBoard(devon))).toBe('TOO_MANY_TRIES');
    expect(await codeOf(devonPhone.getBoard(devon))).toBe('ok');
    expect(await codeOf(bankerPhone.getBoard(made))).toBe('ok');
    // A phone whose code was reset doesn't keep that privilege.
    await ok(bankerPhone.resetMemberCode(made, randomUUID(), 'devon'));
    expect(await codeOf(devonPhone.getBoard(devon))).toBe('TOO_MANY_TRIES');

    wait(61);
    expect(await codeOf(devonPhone.getBoard(devon))).toBe('CODE_RESET');
  });

  it('stops one network searching for partner codes', async () => {
    const searching = network();
    const { made } = await partner(network().phone());
    const port = searching.phone();
    const codes = Array.from(
      { length: 60 },
      (_, i) => `ZZZ${String(2222 + i).replace(/[01]/g, 'A')}`,
    );
    const answers = await Promise.all(codes.map((code) => codeOf(port.previewPartner(code))));
    expect(new Set(answers)).toEqual(new Set(['PARTNER_NOT_FOUND']));
    expect(await codeOf(port.previewPartner(made.partnerCode))).toBe('TOO_MANY_TRIES');
    expect(await codeOf(network().phone().previewPartner(made.partnerCode))).toBe('ok');
    searching.wait(11);
    expect(await codeOf(port.previewPartner(made.partnerCode))).toBe('ok');
  });
});

describe('sharing a network with someone who is guessing', () => {
  it('lets phones already in carry on, and still makes new phones wait', async () => {
    const shared = network();
    const bankerPhone = shared.phone();
    const { made, devon } = await partner(bankerPhone);
    await ok(bankerPhone.getBoard(made));
    const guesser = shared.phone();
    await Promise.all(Array.from({ length: 60 }, () => guesser.previewPartner('ZZZ2222')));

    expect(await codeOf(bankerPhone.getBoard(made))).toBe('ok');
    const event = {
      type: 'add-member',
      memberId: 'winston',
      name: 'Winston',
      halves: 2,
      hasApp: true,
    } as const;
    expect(await codeOf(bankerPhone.send(made, randomUUID(), event))).toBe('ok');

    // The same answer for a real partner and a made-up one, even with the right code.
    expect(await codeOf(guesser.getBoard(devon))).toBe('TOO_MANY_TRIES');
    expect(await codeOf(guesser.getBoard({ ...devon, partnerCode: 'ZZZ2222' }))).toBe(
      'TOO_MANY_TRIES',
    );
    // Being in one partner doesn't help with searching for others.
    expect(await codeOf(bankerPhone.getBoard({ ...made, partnerCode: 'ZZZ2222' }))).toBe(
      'TOO_MANY_TRIES',
    );
    // Phones already in still can't guess codes.
    const wrong = { partnerCode: made.partnerCode, memberCode: 'AAAAAA' };
    expect(await codeOf(bankerPhone.getBoard(wrong))).toBe('CODE_NOT_RECOGNISED');
  });
});

describe('filling the database', () => {
  it('limits new partners from one network', async () => {
    const { phone, wait } = network();
    const create = () =>
      codeOf(phone().createPartner(randomUUID(), OFFICE_TERMS, { name: 'M', halves: 2 }));
    for (let i = 0; i < 20; i++) expect(await create()).toBe('ok');
    expect(await create()).toBe('TOO_MANY_TRIES');
    wait(61);
    expect(await create()).toBe('ok');
  });

  it('limits people asking to join, from one network and in one partner', async () => {
    const { made } = await partner(network().phone());
    const join = (port: DataPort) =>
      codeOf(port.requestJoin(randomUUID(), made.partnerCode, { name: 'R', halves: 2 }));
    const one = network().phone();
    for (let i = 0; i < 30; i++) expect(await join(one)).toBe('ok');
    expect(await join(one)).toBe('TOO_MANY_TRIES');
    const two = network().phone();
    for (let i = 0; i < 20; i++) expect(await join(two)).toBe('ok');
    expect(await join(network().phone())).toBe('TOO_MANY_TRIES');
  });
});
