import { type Failure, type Share, type Slot, fail } from './types';

type SlotsResult = { readonly slots: readonly Slot[] } | Failure;
type Hands = { readonly id: string; readonly halves: number };
type Contents = readonly Share[];

const FULL = 2;

export const halvesIn = (shares: Contents): number =>
  shares.reduce((sum, share) => sum + share.halves, 0);

const slotField = (position: number) => `slot-${String(position)}`;
const contentsOf = (slots: readonly Slot[]): Contents[] => slots.map((slot) => slot.shares);
const number = (contents: readonly Contents[]): readonly Slot[] =>
  contents.map((shares, i) => ({ position: i + 1, shares }));

const allTrusted = (shares: Contents, trusted: ReadonlySet<string>) =>
  shares.every((share) => trusted.has(share.memberId));

/** Locked slots held by someone who isn't trusted. */
export function lockedSlotProblems(
  slots: readonly Slot[],
  lockedSlots: number,
  trusted: ReadonlySet<string>,
): number[] {
  return slots
    .filter((slot) => slot.position <= lockedSlots && !allTrusted(slot.shares, trusted))
    .map((slot) => slot.position);
}

/** Whole hands get their own slots. Half hands share one only when both members agreed to pair. */
export function buildSlots(
  nHands: number,
  members: readonly Hands[],
  pairs: readonly (readonly [string, string])[],
): readonly Slot[] {
  const withHalf = new Set(members.filter((m) => m.halves % FULL === 1).map((m) => m.id));
  const partnerOf = new Map(
    pairs
      .filter(([a, b]) => a !== b && withHalf.has(a) && withHalf.has(b))
      .flatMap(([a, b]) => [
        [a, b],
        [b, a],
      ]),
  );
  const placed = new Set<string>();
  const contents: Contents[] = [];
  for (const { id, halves } of members) {
    for (let i = 0; i < Math.floor(halves / FULL); i++)
      contents.push([{ memberId: id, halves: FULL }]);
    if (!withHalf.has(id) || placed.has(id)) continue;
    const other = partnerOf.get(id);
    const sharers = other === undefined ? [id] : [id, other];
    sharers.forEach((memberId) => placed.add(memberId));
    contents.push(sharers.map((memberId) => ({ memberId, halves: 1 })));
  }
  while (contents.length < nHands) contents.push([]);
  return number(contents);
}

/** Puts a member's hands in open slots, starting with the one asked for. */
export function placeMember(
  slots: readonly Slot[],
  { id, halves }: Hands,
  lockedSlots: number,
  trusted: ReadonlySet<string>,
  asked?: number,
): SlotsResult {
  const contents = contentsOf(slots);
  let left = halves;

  if (asked !== undefined) {
    const current = contents[asked - 1];
    if (!current) return fail('SLOT_NOT_FOUND', slotField(asked));
    if (asked <= lockedSlots && !trusted.has(id)) return fail('SLOT_LOCKED', slotField(asked));
    // An empty slot takes a whole hand if there is one. A half-filled slot takes only a half.
    const size = current.length === 0 ? Math.min(left, FULL) : left % FULL;
    if (size === 0 || halvesIn(current) + size > FULL) return fail('SLOT_TAKEN', slotField(asked));
    contents[asked - 1] = [...current, { memberId: id, halves: size }];
    left -= size;
  }

  const firstAllowed = trusted.has(id) ? 0 : lockedSlots;
  for (let i = firstAllowed; i < contents.length && left > 0; i++) {
    if (contents[i]?.length !== 0) continue;
    const size = Math.min(left, FULL);
    contents[i] = [{ memberId: id, halves: size }];
    left -= size;
  }
  return left > 0 ? fail('NO_OPEN_SLOT', 'halves') : { slots: number(contents) };
}

/** Takes one slot out and puts it back at another position. Everyone between shifts by one. */
export function moveSlot(
  slots: readonly Slot[],
  from: number,
  to: number,
  lockedSlots: number,
  trusted: ReadonlySet<string>,
): SlotsResult {
  const contents = contentsOf(slots);
  const moving = contents[from - 1];
  if (!moving) return fail('SLOT_NOT_FOUND', slotField(from));
  if (!contents[to - 1]) return fail('SLOT_NOT_FOUND', slotField(to));
  contents.splice(from - 1, 1);
  contents.splice(to - 1, 0, moving);
  const moved = number(contents);
  const problem = lockedSlotProblems(moved, lockedSlots, trusted)[0];
  return problem === undefined ? { slots: moved } : fail('SLOT_LOCKED', slotField(problem));
}

/** Puts every slot in a new order at once: the slot now at order[n - 1] becomes slot n. */
export function reorderSlots(slots: readonly Slot[], order: readonly number[]): SlotsResult {
  const contents = contentsOf(slots);
  const isWhole =
    order.length === slots.length &&
    new Set(order).size === order.length &&
    order.every((position) => contents[position - 1]);
  if (!isWhole) return fail('SLOT_NOT_FOUND', 'order');
  return { slots: number(order.map((position) => contents[position - 1] ?? [])) };
}

/** Moves one entry of an order, shifting the ones between past any that are fixed. */
export function moveInOrder(
  order: readonly number[],
  from: number,
  to: number,
  fixed: ReadonlySet<number>,
): readonly number[] | null {
  const free = order.map((_, i) => i + 1).filter((position) => !fixed.has(position));
  const at = free.indexOf(from);
  const goal = free.indexOf(to);
  if (at < 0 || goal < 0 || at === goal) return null;
  const moving = free.map((position) => order[position - 1] ?? position);
  moving.splice(goal, 0, ...moving.splice(at, 1));
  const next = [...order];
  free.forEach((position, i) => {
    next[position - 1] = moving[i] ?? position;
  });
  return next;
}

/** Two half-hand members agreed to share: moves the first one's half into the second one's slot. */
export function pairHalves(slots: readonly Slot[], from: number, to: number): SlotsResult {
  const contents = contentsOf(slots);
  for (const position of [from, to]) {
    const shares = contents[position - 1];
    if (!shares) return fail('SLOT_NOT_FOUND', slotField(position));
    if (shares.length === 0) return fail('SLOT_OPEN', slotField(position));
    if (halvesIn(shares) !== 1) return fail('SLOT_TAKEN', slotField(position));
  }
  if (from === to) return fail('SLOT_TAKEN', slotField(to));
  contents[to - 1] = [...(contents[to - 1] ?? []), ...(contents[from - 1] ?? [])];
  contents[from - 1] = [];
  return { slots: number(contents) };
}

export function resizeSlots(slots: readonly Slot[], nHands: number): SlotsResult {
  if (slots.slice(nHands).some((slot) => slot.shares.length > 0))
    return fail('SLOTS_IN_USE', 'nHands');
  const contents = contentsOf(slots).slice(0, nHands);
  while (contents.length < nHands) contents.push([]);
  return { slots: number(contents) };
}

/** Lowest rank draws first. A shared slot goes by its later owner. Open slots go last. */
export function sortSlots(
  slots: readonly Slot[],
  rankOf: (memberId: string) => number,
): readonly Slot[] {
  const rank = (shares: Contents) =>
    shares.length === 0 ? Infinity : Math.max(...shares.map((share) => rankOf(share.memberId)));
  const ranked = contentsOf(slots).map((shares) => ({ shares, rank: rank(shares) }));
  // Not a.rank - b.rank: two open slots would give Infinity - Infinity = NaN.
  ranked.sort((a, b) => (a.rank === b.rank ? 0 : a.rank < b.rank ? -1 : 1));
  return number(ranked.map((entry) => entry.shares));
}

/** mulberry32: a small seeded generator. The seed is logged so anyone can repeat the ballot. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Fisher–Yates: every order is equally likely. */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const left = [...items];
  const result: T[] = [];
  while (left.length > 0) result.push(...left.splice(Math.floor(random() * left.length), 1));
  return result;
}

/** Draws the order at random. Pinned slots stay put, and locked slots only get trusted members. */
export function ballot(
  slots: readonly Slot[],
  pinned: readonly number[],
  seed: number,
  lockedSlots: number,
  trusted: ReadonlySet<string>,
): SlotsResult {
  const missing = pinned.find((position) => !slots[position - 1]);
  if (missing !== undefined) return fail('SLOT_NOT_FOUND', slotField(missing));

  const random = seededRandom(seed);
  const contents = contentsOf(slots);
  const free = slots.filter((slot) => !pinned.includes(slot.position));
  const locked = free.filter((slot) => slot.position <= lockedSlots);

  const eligible = shuffled(
    free.filter((slot) => allTrusted(slot.shares, trusted)),
    random,
  ).slice(0, locked.length);
  const short = locked[eligible.length];
  if (short) return fail('SLOT_LOCKED', slotField(short.position));

  const rest = shuffled(
    free.filter((slot) => !eligible.includes(slot)),
    random,
  );
  const order = [...eligible, ...rest];
  free.forEach((slot, i) => {
    contents[slot.position - 1] = order[i]?.shares ?? [];
  });
  return { slots: number(contents) };
}
