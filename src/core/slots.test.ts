import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  ballot,
  buildSlots,
  moveSlot,
  pairHalves,
  placeMember,
  resizeSlots,
  sortSlots,
} from './slots';
import { ok } from './testing/ok';
import type { Slot } from './types';

const nobody = new Set<string>();
const layout = (slots: readonly Slot[]) =>
  slots
    .map(
      (s) => s.shares.map((x) => (x.halves === 1 ? `½${x.memberId}` : x.memberId)).join('+') || '-',
    )
    .join(' ');
const contents = (slots: readonly Slot[]) => slots.map((s) => JSON.stringify(s.shares)).sort();
const halves = (slots: readonly Slot[]) =>
  slots.flatMap((s) => s.shares).reduce((n, x) => n + x.halves, 0);
const people = (...hs: number[]) => hs.map((h, i) => ({ id: 'abcdefghijkl'[i]!, halves: h }));

describe('buildSlots', () => {
  it('gives whole hands their own slots and pairs the halves that agreed', () => {
    expect(layout(buildSlots(4, people(2, 1, 1, 4), [['b', 'c']]))).toBe('a ½b+½c d d');
  });
  it('gives 1½ hands one full slot and half of another', () => {
    expect(layout(buildSlots(3, people(3, 1), [['a', 'b']]))).toBe('a ½a+½b -');
  });
  it('leaves halves apart when nobody agreed to pair', () => {
    expect(layout(buildSlots(3, people(1, 1), []))).toBe('½a ½b -');
  });
  it('ignores a pair with only one person in it', () => {
    expect(layout(buildSlots(2, people(1), [['a', 'z']]))).toBe('½a -');
  });
});

describe('placeMember', () => {
  const empty = buildSlots(4, [], []);
  it('uses the first open slot, or the one asked for', () => {
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 2 }, 0, nobody)).slots)).toBe('a - - -');
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 2 }, 0, nobody, 3)).slots)).toBe(
      '- - a -',
    );
  });
  it('joins a half slot only when that slot is asked for', () => {
    const one = ok(placeMember(empty, { id: 'a', halves: 1 }, 0, nobody)).slots;
    expect(layout(ok(placeMember(one, { id: 'b', halves: 1 }, 0, nobody)).slots)).toBe('½a ½b - -');
    expect(layout(ok(placeMember(one, { id: 'b', halves: 1 }, 0, nobody, 1)).slots)).toBe(
      '½a+½b - - -',
    );
  });
  it('spreads 1½ and 2 hands over more slots', () => {
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 3 }, 0, nobody, 2)).slots)).toBe(
      '½a a - -',
    );
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 4 }, 0, nobody)).slots)).toBe('a a - -');
  });
  it('refuses a full slot, a missing slot, and too many hands', () => {
    const one = ok(placeMember(empty, { id: 'a', halves: 2 }, 0, nobody, 2)).slots;
    expect(placeMember(one, { id: 'b', halves: 2 }, 0, nobody, 2)).toEqual({
      error: { code: 'SLOT_TAKEN', field: 'slot-2' },
    });
    expect(placeMember(one, { id: 'b', halves: 2 }, 0, nobody, 9)).toEqual({
      error: { code: 'SLOT_NOT_FOUND', field: 'slot-9' },
    });
    expect(placeMember(one, { id: 'b', halves: 8 }, 0, nobody)).toEqual({
      error: { code: 'NO_OPEN_SLOT', field: 'halves' },
    });
  });
  it('keeps members who are not trusted out of locked slots', () => {
    expect(placeMember(empty, { id: 'a', halves: 2 }, 2, nobody, 1)).toEqual({
      error: { code: 'SLOT_LOCKED', field: 'slot-1' },
    });
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 2 }, 2, nobody)).slots)).toBe('- - a -');
    expect(layout(ok(placeMember(empty, { id: 'a', halves: 2 }, 2, new Set(['a']), 1)).slots)).toBe(
      'a - - -',
    );
  });
});

describe('moveSlot', () => {
  const four = buildSlots(4, people(2, 2, 2, 2), []);
  it('moves one and shifts the others', () => {
    expect(layout(ok(moveSlot(four, 4, 1, 0, nobody)).slots)).toBe('d a b c');
    expect(layout(ok(moveSlot(four, 1, 3, 0, nobody)).slots)).toBe('b c a d');
  });
  it('refuses to put someone who is not trusted in a locked slot, even by shifting', () => {
    const trusted = new Set(['a', 'b']);
    expect(moveSlot(four, 4, 1, 2, trusted)).toEqual({
      error: { code: 'SLOT_LOCKED', field: 'slot-1' },
    });
    expect(moveSlot(four, 1, 4, 2, trusted)).toEqual({
      error: { code: 'SLOT_LOCKED', field: 'slot-2' },
    });
    expect(layout(ok(moveSlot(four, 1, 2, 2, trusted)).slots)).toBe('b a c d');
  });
  it('refuses positions that do not exist', () => {
    expect(moveSlot(four, 0, 1, 0, nobody)).toEqual({
      error: { code: 'SLOT_NOT_FOUND', field: 'slot-0' },
    });
    expect(moveSlot(four, 1, 5, 0, nobody)).toEqual({
      error: { code: 'SLOT_NOT_FOUND', field: 'slot-5' },
    });
  });
  it('is a permutation: nobody is lost and the hands stay the same', async () => {
    const pos = fc.integer({ min: 1, max: 12 });
    const hands = fc.array(fc.integer({ min: 1, max: 3 }), { maxLength: 6 });
    await fc.assert(
      fc.property(hands, pos, pos, (hs, from, to) => {
        const before = buildSlots(12, people(...hs), []);
        const after = ok(moveSlot(before, from, to, 0, nobody)).slots;
        expect(contents(after)).toEqual(contents(before));
        expect(halves(after)).toBe(halves(before));
        expect(after.map((s) => s.position)).toEqual(before.map((s) => s.position));
        expect(after[to - 1]!.shares).toEqual(before[from - 1]!.shares);
      }),
    );
  });
});

describe('pairHalves', () => {
  const apart = buildSlots(3, people(1, 1, 2), []);
  it('joins two half slots and frees the first', () => {
    expect(layout(apart)).toBe('½a ½b c');
    expect(layout(ok(pairHalves(apart, 2, 1)).slots)).toBe('½a+½b - c');
  });
  it('refuses full, missing or repeated slots', () => {
    expect(pairHalves(apart, 1, 3)).toEqual({ error: { code: 'SLOT_TAKEN', field: 'slot-3' } });
    expect(pairHalves(apart, 1, 1)).toEqual({ error: { code: 'SLOT_TAKEN', field: 'slot-1' } });
    expect(pairHalves(apart, 1, 7)).toEqual({ error: { code: 'SLOT_NOT_FOUND', field: 'slot-7' } });
    expect(pairHalves(buildSlots(2, people(1), []), 1, 2)).toEqual({
      error: { code: 'SLOT_OPEN', field: 'slot-2' },
    });
  });
});

describe('resizeSlots', () => {
  const two = buildSlots(3, people(2, 2), []);
  it('adds open slots, and drops open ones from the end', () => {
    expect(layout(ok(resizeSlots(two, 5)).slots)).toBe('a b - - -');
    expect(layout(ok(resizeSlots(two, 2)).slots)).toBe('a b');
  });
  it('refuses to drop a slot someone holds', () => {
    expect(resizeSlots(two, 1)).toEqual({ error: { code: 'SLOTS_IN_USE', field: 'nHands' } });
  });
});

describe('sortSlots', () => {
  const four = buildSlots(4, people(2, 1, 1), [['b', 'c']]);
  const rank = new Map([
    ['a', 3],
    ['b', 5],
    ['c', 1],
  ]);
  it('puts the lowest rank first, judges a shared slot by its later owner, and leaves open slots last', () => {
    expect(layout(sortSlots(four, (id) => rank.get(id)!))).toBe('a ½b+½c - -');
    expect(layout(sortSlots(four, (id) => -rank.get(id)!))).toBe('a ½b+½c - -');
    expect(layout(sortSlots(four, (id) => (id === 'a' ? 9 : 0)))).toBe('½b+½c a - -');
  });
});

describe('ballot', () => {
  const six = buildSlots(6, people(2, 2, 2, 2, 2, 2), []);
  it('gives the same order for the same seed, so anyone can check it', () => {
    const run = (seed: number) => layout(ok(ballot(six, [], seed, 0, nobody)).slots);
    expect(run(42)).toBe(run(42));
    expect(new Set([1, 2, 3, 4, 5].map(run)).size).toBeGreaterThan(1);
  });
  it('refuses when there are not enough trusted members for the locked slots', () => {
    expect(ballot(six, [], 1, 2, new Set(['a']))).toEqual({
      error: { code: 'SLOT_LOCKED', field: 'slot-2' },
    });
  });
  it('refuses a pin that does not exist', () => {
    expect(ballot(six, [7], 1, 0, nobody)).toEqual({
      error: { code: 'SLOT_NOT_FOUND', field: 'slot-7' },
    });
  });
  it('is a permutation that keeps pins and respects locks', async () => {
    const pins = fc.uniqueArray(fc.integer({ min: 3, max: 6 }), { maxLength: 4 });
    await fc.assert(
      fc.property(fc.integer(), pins, (seed, pinned) => {
        const trusted = new Set(['a', 'b']);
        const after = ok(ballot(six, pinned, seed, 2, trusted)).slots;
        expect(contents(after)).toEqual(contents(six));
        for (const p of pinned) expect(after[p - 1]).toEqual(six[p - 1]);
        for (const s of after.slice(0, 2)) expect(trusted.has(s.shares[0]!.memberId)).toBe(true);
      }),
    );
  });
  it('is fair: each member lands in each slot about equally often', () => {
    const runs = 6000;
    const counts = new Map<string, number>();
    for (let seed = 0; seed < runs; seed++)
      for (const s of ok(ballot(six, [], seed, 0, nobody)).slots) {
        const key = `${s.shares[0]!.memberId}${s.position}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    expect(counts.size).toBe(36);
    for (const n of counts.values()) expect(Math.abs(n - runs / 6)).toBeLessThan(150);
  });
});
