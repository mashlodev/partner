import { beforeEach, describe, expect, it } from 'vitest';
import type { Terms } from '../core/types';
import type { Credential, DataPort, PortFailure } from './dataPort';

export interface Harness {
  /** A port for one phone. Phones made from the same harness share a server. */
  phone(deviceId: string): DataPort;
  /** Moves the server's clock on. */
  wait(minutes: number): void;
}

const TERMS: Terms = {
  name: 'Office Partner 2027',
  currency: 'JMD',
  handMinor: 1_000_000,
  nHands: 3,
  startDate: '2027-01-30',
  dueDay: 28,
  drawDay: 30,
  graceDays: 3,
  fee: { kind: 'none' },
  drawMethod: 'banker',
  lockedSlots: 0,
  lastDrawerExempt: false,
  defaultAfterDays: null,
};

async function ok<T extends object>(result: Promise<T | PortFailure>): Promise<T> {
  const value = await result;
  if ('error' in value) throw new Error(`Refused: ${JSON.stringify(value.error)}`);
  return value;
}
async function refused(result: Promise<object>) {
  const value = (await result) as Partial<PortFailure>;
  if (!value.error) throw new Error('Expected a refusal');
  return value.error;
}

/** Every adapter must pass this: the demo one now, and the Supabase one after it. */
export function dataPortContract(name: string, start: () => Harness): void {
  describe(`${name} keeps the DataPort contract`, () => {
    let server: Harness;
    let marcia: DataPort;
    let devon: DataPort;
    let partnerCode: string;
    let banker: Credential;
    let devonCode: string;
    let n = 0;
    const id = () => `event-${String(++n)}`;
    const wrong = () => (devonCode === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA');
    const asDevon = (): Credential => ({ partnerCode, memberCode: devonCode });
    const add = (memberId: string, person: string, phone = '876-555-0142') =>
      ok(
        marcia.send(banker, id(), {
          type: 'add-member',
          memberId,
          name: person,
          phone,
          halves: 2,
          hasApp: true,
        }),
      );

    beforeEach(async () => {
      server = start();
      marcia = server.phone('marcia-phone');
      devon = server.phone('devon-phone');
      const made = await ok(marcia.createPartner(id(), TERMS, { name: 'Marcia Brown', halves: 2 }));
      partnerCode = made.partnerCode;
      banker = { partnerCode, bankerKey: made.bankerKey };
      devonCode = (await add('devon', 'Devon Edwards')).memberCode ?? '';
    });

    it('issues codes in the agreed formats', () => {
      expect(partnerCode).toMatch(/^[A-Z]{3}[A-Z2-9]{4}$/);
      expect(devonCode).toMatch(/^[A-Z2-9]{6}$/);
      expect('bankerKey' in banker && banker.bankerKey).toMatch(/^[A-Z2-9]{12}$/);
    });

    it('returns the same partner when creating is sent twice', async () => {
      const again = id();
      const first = await ok(marcia.createPartner(again, TERMS, { name: 'M', halves: 2 }));
      const second = await ok(marcia.createPartner(again, TERMS, { name: 'M', halves: 2 }));
      expect(second).toEqual(first);
    });

    it('refuses to create a partner with bad terms and names the field', async () => {
      const bad = marcia.createPartner(id(), { ...TERMS, nHands: 1 }, { name: 'M', halves: 2 });
      expect(await refused(bad)).toEqual({ code: 'HANDS_INVALID', field: 'nHands' });
    });

    it('shows the terms but nothing about members for the partner code alone', async () => {
      const preview = await ok(devon.previewPartner(partnerCode));
      expect(preview).toEqual({
        partnerCode,
        bankerName: 'Marcia Brown',
        status: 'draft',
        terms: TERMS,
        openPeriods: [3],
      });
      expect(JSON.stringify(preview)).not.toContain('Devon');
      expect((await refused(devon.previewPartner('ZZZ2222'))).code).toBe('PARTNER_NOT_FOUND');
    });

    it('says who a member code belongs to without opening the partner', async () => {
      const identity = await ok(devon.identify(partnerCode, devonCode));
      expect(identity).toMatchObject({
        memberId: 'devon',
        name: 'Devon Edwards',
        halves: 2,
        positions: [2],
      });
      const { codes } = await ok(marcia.getBoard(banker));
      expect(codes.find((c) => c.memberId === 'devon')?.phones).toBe(0);
    });

    it('counts each phone once when a member opens the partner', async () => {
      await ok(devon.getBoard(asDevon()));
      await ok(devon.getBoard(asDevon()));
      await ok(server.phone('devon-tablet').getBoard(asDevon()));
      const { codes } = await ok(marcia.getBoard(banker));
      expect(codes.find((c) => c.memberId === 'devon')?.phones).toBe(2);
    });

    it('never gives a member other people’s phone numbers, codes or the banker key', async () => {
      await add('kemar', 'Kemar Williams', '876-555-0199');
      const board = await ok(devon.getBoard(asDevon()));
      expect(board.viewer).toEqual({ role: 'member', memberId: 'devon' });
      expect(board.codes).toEqual([]);
      expect(board.partner.members.map((m) => m.name)).toContain('Kemar Williams');
      const sent = JSON.stringify(board);
      expect(sent).not.toContain('876-555-0199');
      expect(sent).not.toContain('bankerKey' in banker ? banker.bankerKey : '?');
      expect(sent).not.toContain(devonCode);
    });

    it('refuses banker actions sent with a member code', async () => {
      expect((await refused(devon.send(asDevon(), id(), { type: 'start' }))).code).toBe(
        'NOT_ALLOWED',
      );
      expect((await refused(devon.resetMemberCode(asDevon(), id(), 'devon'))).code).toBe(
        'NOT_ALLOWED',
      );
    });

    it('stops one member acting as another', async () => {
      await add('kemar', 'Kemar Williams');
      const forged = devon.send(asDevon(), id(), { type: 'accept-terms', memberId: 'kemar' });
      expect((await refused(forged)).code).toBe('NOT_ALLOWED');
    });

    it('counts down wrong codes, then makes that phone wait ten minutes', async () => {
      const guess = () => refused(devon.identify(partnerCode, wrong()));
      expect(await guess()).toEqual({
        code: 'CODE_NOT_RECOGNISED',
        field: 'memberCode',
        triesLeft: 2,
      });
      expect((await guess()).triesLeft).toBe(1);
      const third = await guess();
      expect(third.code).toBe('TOO_MANY_TRIES');
      expect(third.retryAt).toBeDefined();

      // The right code has to wait too, or the pause would tell a guesser when they got it.
      expect((await refused(devon.identify(partnerCode, devonCode))).code).toBe('TOO_MANY_TRIES');
      expect((await refused(devon.getBoard(asDevon()))).code).toBe('TOO_MANY_TRIES');
      // Nobody else is held up.
      await ok(server.phone('other-phone').identify(partnerCode, devonCode));

      server.wait(9);
      expect((await refused(devon.identify(partnerCode, devonCode))).code).toBe('TOO_MANY_TRIES');
      server.wait(1);
      await ok(devon.identify(partnerCode, devonCode));
    });

    it('limits guesses at the banker key and through every other door', async () => {
      const guess: Credential = { partnerCode, bankerKey: 'AAAAAAAAAAAA' };
      expect((await refused(devon.getBoard(guess))).field).toBe('bankerKey');
      expect((await refused(devon.send(guess, id(), { type: 'start' }))).triesLeft).toBe(1);
      expect((await refused(devon.resetMemberCode(guess, id(), 'devon'))).code).toBe(
        'TOO_MANY_TRIES',
      );
    });

    it('starts the count again after a right code', async () => {
      await refused(devon.identify(partnerCode, wrong()));
      await ok(devon.identify(partnerCode, devonCode));
      expect((await refused(devon.identify(partnerCode, wrong()))).triesLeft).toBe(2);
    });

    it('signs a member out when their code is reset, without counting it as a guess', async () => {
      await ok(devon.getBoard(asDevon()));
      const reset = await ok(marcia.resetMemberCode(banker, id(), 'devon'));
      expect(reset.memberCode).not.toBe(devonCode);
      expect(reset.board.codes.find((c) => c.memberId === 'devon')?.phones).toBe(0);
      for (let i = 0; i < 4; i++)
        expect((await refused(devon.getBoard(asDevon()))).code).toBe('CODE_RESET');
      await ok(devon.getBoard({ partnerCode, memberCode: reset.memberCode }));
    });

    it('resets once when the same reset is sent twice', async () => {
      const again = id();
      const first = await ok(marcia.resetMemberCode(banker, again, 'devon'));
      const second = await ok(marcia.resetMemberCode(banker, again, 'devon'));
      expect(second.memberCode).toBe(first.memberCode);
      const nobody = marcia.resetMemberCode(banker, id(), 'nobody');
      expect((await refused(nobody)).code).toBe('MEMBER_NOT_FOUND');
    });

    it('lets someone ask to join, and hides the members until the banker approves', async () => {
      const rushane = server.phone('rushane-phone');
      const again = id();
      const request = { name: 'Rushane Clarke', halves: 2, preferredPeriod: 3 };
      const { memberCode } = await ok(rushane.requestJoin(again, partnerCode, request));
      expect(await ok(rushane.requestJoin(again, partnerCode, request))).toEqual({ memberCode });

      const theirs: Credential = { partnerCode, memberCode };
      const waiting = await ok(rushane.getBoard(theirs));
      expect(JSON.stringify(waiting)).not.toContain('Devon');
      const me = waiting.partner.members.find((m) => m.addedBy === 'request');
      expect(me).toMatchObject({ status: 'requested', name: 'Rushane Clarke' });
      expect(me?.termsAcceptedAt).toBeDefined();

      const memberId = me?.id ?? '';
      await ok(marcia.send(banker, id(), { type: 'approve-join', memberId }));
      expect(JSON.stringify(await ok(rushane.getBoard(theirs)))).toContain('Devon');
    });

    it('records an event once when it is sent twice, and gives the same code back', async () => {
      const again = id();
      const event = {
        type: 'add-member',
        memberId: 'kemar',
        name: 'Kemar Williams',
        halves: 2,
        hasApp: true,
      } as const;
      const first = await ok(marcia.send(banker, again, event));
      const second = await ok(marcia.send(banker, again, event));
      expect(second.board.partner.log).toHaveLength(first.board.partner.log.length);
      expect(second.memberCode).toBe(first.memberCode);
    });

    it('gives nothing to someone who sends another phone’s request again', async () => {
      const creating = id();
      const first = await ok(marcia.createPartner(creating, TERMS, { name: 'M', halves: 2 }));
      const copy = await ok(devon.createPartner(creating, TERMS, { name: 'M', halves: 2 }));
      expect(copy.partnerCode).not.toBe(first.partnerCode);

      const joining = id();
      const request = { name: 'Rushane Clarke', halves: 2 };
      const theirs = await ok(
        server.phone('rushane-phone').requestJoin(joining, partnerCode, request),
      );
      const other = await ok(devon.requestJoin(joining, partnerCode, request));
      expect(other.memberCode).not.toBe(theirs.memberCode);

      // Members can see event ids in the log.
      const adding = id();
      const event = {
        type: 'add-member',
        memberId: 'kemar',
        name: 'Kemar Williams',
        halves: 2,
        hasApp: true,
      } as const;
      await ok(marcia.send(banker, adding, event));
      const board = await ok(devon.getBoard(asDevon()));
      expect(board.partner.log.map((entry) => entry.id)).toContain(adding);
      expect(await ok(devon.send(asDevon(), adding, event))).not.toHaveProperty('memberCode');
    });

    it('shows no id that leads back to a request for a code', async () => {
      const creating = id();
      const made = await ok(marcia.createPartner(creating, TERMS, { name: 'M', halves: 2 }));
      const joining = id();
      await ok(devon.requestJoin(joining, made.partnerCode, { name: 'D', halves: 2 }));
      const board = JSON.stringify(await ok(marcia.getBoard(made)));
      expect(board).not.toContain(creating);
      expect(board).not.toContain(joining);
    });

    it('stops the code of someone never approved once the partner starts', async () => {
      const rushane = server.phone('rushane-phone');
      const { memberCode } = await ok(
        rushane.requestJoin(id(), partnerCode, { name: 'Rushane Clarke', halves: 2 }),
      );
      await add('kemar', 'Kemar Williams');
      await ok(marcia.send(banker, id(), { type: 'start' }));
      expect((await refused(rushane.getBoard({ partnerCode, memberCode }))).code).toBe(
        'CODE_RESET',
      );
    });

    it('lets the banker change the name, the days and a member once it has started', async () => {
      await add('kemar', 'Kemar Williams');
      const change = {
        type: 'change-terms',
        name: 'Head Office Partner',
        dueDay: 20,
        drawDay: 25,
        graceDays: 2,
      } as const;
      expect((await refused(marcia.send(banker, id(), change))).code).toBe('WRONG_STATUS');
      await ok(marcia.send(banker, id(), { type: 'start' }));
      expect((await refused(devon.send(asDevon(), id(), change))).code).toBe('NOT_ALLOWED');
      const { board } = await ok(marcia.send(banker, id(), change));
      expect(board.partner.terms).toMatchObject({
        name: 'Head Office Partner',
        dueDay: 20,
        drawDay: 25,
        graceDays: 2,
        // The month it is now keeps the days it had.
        earlier: [{ through: 1, dueDay: 28, drawDay: 30, graceDays: 3 }],
      });
      const fixed = await ok(
        marcia.send(banker, id(), {
          type: 'update-member',
          memberId: 'devon',
          name: 'Devon Edwardes',
          phone: '876-555-0177',
          hasApp: true,
        }),
      );
      expect(fixed.board.partner.members.find((m) => m.id === 'devon')?.name).toBe(
        'Devon Edwardes',
      );
      // Members see the new name, and never someone else's number.
      const seen = JSON.stringify(await ok(devon.getBoard(asDevon())));
      expect(seen).toContain('Devon Edwardes');
      expect(seen).not.toContain('876-555-0142');
    });

    it('refuses text that is too long and names the field', async () => {
      const long = { name: 'x'.repeat(81), halves: 2 };
      expect(await refused(devon.requestJoin(id(), partnerCode, long))).toEqual({
        code: 'TOO_LONG',
        field: 'name',
      });
    });

    it('returns the core reason and field when an event is refused, and changes nothing', async () => {
      const before = await ok(marcia.getBoard(banker));
      const start = await refused(marcia.send(banker, id(), { type: 'start' }));
      expect(start).toEqual({ code: 'SLOT_OPEN', field: 'slot-3' });
      expect(await ok(marcia.getBoard(banker))).toEqual(before);
    });

    it('stops a removed member’s code working', async () => {
      await ok(marcia.send(banker, id(), { type: 'remove-member', memberId: 'devon' }));
      expect((await refused(devon.getBoard(asDevon()))).code).toBe('CODE_RESET');
    });

    it('hides the reference on other people’s throws', async () => {
      const kemarCode = (await add('kemar', 'Kemar Williams')).memberCode ?? '';
      await ok(marcia.send(banker, id(), { type: 'start' }));
      await ok(
        devon.send(asDevon(), id(), {
          type: 'record-throw',
          memberId: 'devon',
          period: 1,
          amountMinor: 1_000_000,
          method: 'lynk',
          paidOn: '2026-12-23',
          ref: 'LYNK-88213',
        }),
      );
      const seenBy = async (who: Credential) =>
        (await ok(server.phone('any').getBoard(who))).partner.throws[0]?.ref;
      expect(await seenBy(asDevon())).toBe('LYNK-88213');
      expect(await seenBy(banker)).toBe('LYNK-88213');
      expect(await seenBy({ partnerCode, memberCode: kemarCode })).toBeUndefined();
    });

    describe('a lost banker key', () => {
      const lost = () => server.phone('new-phone');
      /** Adds a member and opens the partner on their phone, so they count. */
      async function member(memberId: string) {
        const code = (await add(memberId, memberId)).memberCode ?? '';
        const port = server.phone(`${memberId}-phone`);
        const who: Credential = { partnerCode, memberCode: code };
        await ok(port.getBoard(who));
        return { approve: (number: string) => port.answerKeyRequest(who, number), port, who };
      }
      const keyOf = (value: object) => ('bankerKey' in value ? String(value.bankerKey) : null);

      it('can be replaced once with a spare key, which signs the old phone out', async () => {
        const making = id();
        const { spareKey, board } = await ok(marcia.makeSpareKey(banker, making));
        expect(spareKey).toMatch(/^[A-Z2-9]{12}$/);
        expect(board.hasSpareKey).toBe(true);
        expect(board.partner.log.at(-1)?.type).toBe('make-spare-key');
        expect((await ok(marcia.makeSpareKey(banker, making))).spareKey).toBe(spareKey);
        // It opens nothing by itself, and isn't a wrong guess.
        for (let i = 0; i < 4; i++)
          expect((await refused(lost().getBoard({ partnerCode, bankerKey: spareKey }))).code).toBe(
            'SPARE_KEY',
          );

        const using = id();
        const { bankerKey } = await ok(lost().useSpareKey(using, partnerCode, spareKey));
        expect(await ok(lost().useSpareKey(using, partnerCode, spareKey))).toEqual({ bankerKey });
        const opened = await ok(lost().getBoard({ partnerCode, bankerKey }));
        expect(opened.viewer).toEqual({ role: 'banker' });
        expect(opened.hasSpareKey).toBe(false);
        expect(opened.partner.log.at(-1)?.type).toBe('new-banker-key');
        for (let i = 0; i < 4; i++)
          expect((await refused(marcia.getBoard(banker))).code).toBe('CODE_RESET');
        expect((await refused(lost().useSpareKey(id(), partnerCode, spareKey))).code).toBe(
          'CODE_RESET',
        );
      });

      it('replaces an earlier spare, and only the banker can make one', async () => {
        const first = await ok(marcia.makeSpareKey(banker, id()));
        const second = await ok(marcia.makeSpareKey(banker, id()));
        expect((await refused(lost().useSpareKey(id(), partnerCode, first.spareKey))).code).toBe(
          'CODE_RESET',
        );
        await ok(lost().useSpareKey(id(), partnerCode, second.spareKey));
        expect((await refused(devon.makeSpareKey(asDevon(), id()))).code).toBe('NOT_ALLOWED');
      });

      it('limits guesses at a spare key like any other', async () => {
        const guess = () => refused(lost().useSpareKey(id(), partnerCode, 'AAAAAAAAAAAA'));
        expect((await guess()).triesLeft).toBe(2);
        await guess();
        expect((await guess()).code).toBe('TOO_MANY_TRIES');
      });

      it('can be replaced when half of the members on the app agree', async () => {
        await ok(devon.getBoard(asDevon()));
        const kemar = await member('kemar');
        const asking = id();
        const asked = await ok(lost().askForKey(asking, partnerCode));
        expect(asked).toEqual({ number: asked.number, approvals: 0, needed: 2 });
        expect(asked.number).toMatch(/^\d{4}$/);
        expect(await ok(lost().askForKey(asking, partnerCode))).toEqual(asked);

        const { board } = await ok(kemar.approve(asked.number));
        expect(board.keyRequests).toMatchObject([
          { number: asked.number, approvedBy: ['kemar'], needed: 2 },
        ]);
        // Approving twice still counts once.
        await ok(kemar.approve(asked.number));
        expect(await ok(lost().collectKey(asking, partnerCode))).toEqual({
          ...asked,
          approvals: 1,
        });
        await ok(devon.answerKeyRequest(asDevon(), asked.number));

        // Everyone can see the request, but only the phone that asked gets the key.
        expect((await refused(devon.collectKey(asking, partnerCode))).code).toBe(
          'KEY_REQUEST_NOT_FOUND',
        );
        const bankerKey = keyOf(await ok(lost().collectKey(asking, partnerCode))) ?? '';
        expect(keyOf(await ok(lost().collectKey(asking, partnerCode)))).toBe(bankerKey);
        const opened = await ok(lost().getBoard({ partnerCode, bankerKey }));
        expect(opened.keyRequests).toEqual([]);
        expect(opened.partner.log.slice(-3).map((e) => e.type)).toEqual([
          'approve-banker-key',
          'approve-banker-key',
          'new-banker-key',
        ]);
        expect((await refused(marcia.getBoard(banker))).code).toBe('CODE_RESET');
        expect(JSON.stringify(await ok(devon.getBoard(asDevon())))).not.toContain(bankerKey);
      });

      it('never lets one person decide alone', async () => {
        await ok(devon.getBoard(asDevon()));
        expect((await refused(lost().askForKey(id(), partnerCode))).code).toBe('TOO_FEW_MEMBERS');
      });

      it('doesn’t count members who have left or lost their code', async () => {
        await ok(devon.getBoard(asDevon()));
        const kemar = await member('kemar');
        const asking = id();
        const { number } = await ok(lost().askForKey(asking, partnerCode));
        await ok(kemar.approve(number));
        await ok(devon.answerKeyRequest(asDevon(), number));
        await ok(marcia.resetMemberCode(banker, id(), 'kemar'));
        expect(await ok(lost().collectKey(asking, partnerCode))).toMatchObject({ approvals: 1 });
      });

      it('can be stopped by a banker who still has the key', async () => {
        await ok(devon.getBoard(asDevon()));
        const kemar = await member('kemar');
        const asking = id();
        const { number } = await ok(lost().askForKey(asking, partnerCode));
        const { board } = await ok(marcia.answerKeyRequest(banker, number));
        expect(board.keyRequests).toEqual([]);
        expect((await refused(kemar.approve(number))).code).toBe('KEY_REQUEST_NOT_FOUND');
        expect((await refused(lost().collectKey(asking, partnerCode))).code).toBe(
          'KEY_REQUEST_NOT_FOUND',
        );
      });

      it('can’t be blocked by strangers asking, and each request ends after three days', async () => {
        await ok(devon.getBoard(asDevon()));
        const kemar = await member('kemar');
        const asking = Array.from({ length: 6 }, id);
        const ask = (i: number) => lost().askForKey(asking[i] ?? '', partnerCode);
        const progress = (i: number) => lost().collectKey(asking[i] ?? '', partnerCode);
        const { number } = await ok(ask(0));
        await ok(kemar.approve(number));
        for (let i = 1; i < 5; i++) await ok(ask(i));
        // The sixth takes the place of the oldest that nobody approved, not of the first.
        server.wait(61);
        await ok(ask(5));
        expect(await ok(progress(0))).toMatchObject({ number, approvals: 1 });
        expect((await refused(progress(1))).code).toBe('KEY_REQUEST_NOT_FOUND');
        server.wait(3 * 24 * 60);
        expect((await refused(progress(5))).code).toBe('KEY_REQUEST_NOT_FOUND');
      });
    });

    it('turns reminders on and off for someone who can open the partner', async () => {
      const address = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
      };
      expect(await ok(devon.setPush(asDevon(), address))).toEqual({ on: true });
      expect(await ok(devon.setPush(asDevon(), address))).toEqual({ on: true });
      expect(await ok(devon.setPush(asDevon(), null))).toEqual({ on: false });
      const guess = devon.setPush({ partnerCode, memberCode: wrong() }, address);
      expect((await refused(guess)).code).toBe('CODE_NOT_RECOGNISED');
    });
  });
}
