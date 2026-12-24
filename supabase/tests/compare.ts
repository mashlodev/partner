import { expect } from 'vitest';
import { apply } from '../../src/core/reducer';
import type { Actor, EventBody, Partner, Terms } from '../../src/core/types';
import { call, value } from './database';

/**
 * src/core is the reference. The same random events go to it and to the database, and after every
 * one the answers must match exactly: the same partner, or the same reason for saying no.
 */

export const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
let n = 0;

/** Makes a partner in the database, and returns it as the app would see it. */
export async function create(terms: Terms, halves: number) {
  const made = await call<{ partnerCode: string }>('create_partner', {
    p_device: 'phone',
    p_id: `rules-${process.pid}-${Date.now()}-${++n}`,
    p_terms: terms,
    p_banker: { name: 'Banker', halves },
  });
  if (made.error) return { error: made.error };
  const id = await value<string>('select id from app.partners where partner_code = $1', [
    made.partnerCode,
  ]);
  const partner = await value<Partner>(
    'select app.partner_json(p, null) from app.partners p where id = $1',
    [id],
  );
  return { id, partner };
}

export type Accepted = Map<string, number>;
/** Every reason for refusal seen, so a test can show it reached them. */
export const refusals = new Set<string>();

export async function same(
  id: string,
  state: Partner,
  by: Actor,
  event: EventBody,
  now: string,
  accepted: Accepted,
): Promise<Partner> {
  const eventId = `r${++n}`;
  const theirs = apply(state, { ...event, by, id: eventId }, now);
  const ours = await value<Partner>('select app_test.step($1, $2, $3, $4, $5)', [
    id,
    by,
    eventId,
    event,
    now,
  ]);
  const context = JSON.stringify({ by, event, now });
  if ('error' in theirs) {
    expect(ours, context).toEqual(theirs);
    refusals.add(theirs.error.code);
    return state;
  }
  expect(ours, context).toEqual(plain(theirs.state));
  accepted.set(event.type, (accepted.get(event.type) ?? 0) + 1);
  return theirs.state;
}

/** Fails unless every one of these kinds of event was accepted at least once. */
export function expectAccepted(accepted: Accepted, types: readonly EventBody['type'][]) {
  expect(types.filter((type) => !accepted.has(type))).toEqual([]);
  const total = [...accepted.values()].reduce((a, b) => a + b, 0);
  console.log(`${total} events accepted. Refusals seen: ${[...refusals].sort().join(' ')}`);
}

/** COMPARE_RUNS=400 COMPARE_SEED=99 npm run test:db tries many more, and different ones. */
export const RUNS = Number(process.env.COMPARE_RUNS ?? 25);
const FIRST_SEED = Number(process.env.COMPARE_SEED ?? 1);
export const SEEDS = [0, 1, 2, 3].map((i) => FIRST_SEED + i);
