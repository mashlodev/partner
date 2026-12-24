import type { Event, Failure, Instant, Partner } from './types';

export type EventType = Event['type'];
export type EventOf<T extends EventType> = Extract<Event, { type: T }>;

/** Returns the parts of the partner that change, or why the event is refused. */
export type Handler<T extends EventType> = (
  state: Partner,
  event: EventOf<T>,
  now: Instant,
) => Partial<Partner> | Failure;

export type Handlers<T extends EventType> = { readonly [K in T]: Handler<K> };
