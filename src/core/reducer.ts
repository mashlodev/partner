import type { EventOf, EventType, Handler } from './events';
import { findMember, hasDrawn } from './ledger';
import { detailHandlers } from './detailEvents';
import { changeHandlers, termsChange } from './changeEvents';
import { orderHandlers, slotMoves } from './orderEvents';
import { runHandlers } from './runEvents';
import { isBlank, tooLong } from './setup';
import { setupHandlers } from './setupEvents';
import { type Event, type Failure, type Instant, type LogEntry, type Partner, fail } from './types';

export { createPartner } from './setupEvents';

/**
 * banker: only the banker.
 * self: only the member it is about, or the banker for a member with no app.
 * either: the member it is about, or the banker for anyone.
 * anyone: the handler checks, or it needs no check.
 */
type Who = 'banker' | 'self' | 'either' | 'anyone';

const DRAFT = ['draft'] as const;
const ACTIVE = ['active'] as const;
/** Late throws and top-ups can still come in after the last draw. */
const RUNNING = ['active', 'completed'] as const;
const ANY = ['draft', 'active', 'paused', 'completed', 'cancelled'] as const;

const RULES: Readonly<Record<EventType, readonly [Who, readonly Partner['status'][]]>> = {
  'update-terms': ['banker', DRAFT],
  'add-member': ['banker', DRAFT],
  'request-join': ['anyone', DRAFT],
  'approve-join': ['banker', DRAFT],
  'remove-member': ['banker', DRAFT],
  'trust-member': ['banker', DRAFT],
  'move-slot': ['banker', DRAFT],
  'pair-halves': ['banker', DRAFT],
  'sort-slots': ['banker', DRAFT],
  ballot: ['banker', DRAFT],
  // Someone added by hand may first open the partner after it starts.
  'accept-terms': ['self', ['draft', 'active']],
  start: ['banker', DRAFT],
  cancel: ['banker', DRAFT],
  'record-throw': ['either', RUNNING],
  'confirm-throw': ['banker', RUNNING],
  'reject-throw': ['banker', RUNNING],
  'reverse-throw': ['banker', RUNNING],
  'pay-draw': ['banker', RUNNING],
  'acknowledge-draw': ['self', RUNNING],
  'dispute-draw': ['self', RUNNING],
  'reverse-draw': ['banker', RUNNING],
  'request-swap': ['self', ACTIVE],
  'agree-swap': ['self', ACTIVE],
  'decline-swap': ['anyone', ACTIVE],
  'approve-swap': ['banker', ACTIVE],
  'mark-default': ['banker', RUNNING],
  'replace-member': ['banker', ACTIVE],
  pause: ['banker', ACTIVE],
  resume: ['banker', ['paused']],
  'change-terms': ['banker', ['active', 'paused']],
  'change-order': ['banker', ['active', 'paused']],
  'update-member': ['banker', ['draft', 'active', 'paused', 'completed']],
  'delete-phone': ['either', ANY],
  // The handler checks that nobody needs the name any more.
  'delete-name': ['either', ANY],
};

function mayDo(state: Partner, event: Event): boolean {
  const [who] = RULES[event.type];
  if (who === 'anyone') return true;
  const { by } = event;
  if (by.role === 'guest') return false;
  if (by.role === 'banker' && who !== 'self') return true;
  if (who === 'banker' || !('memberId' in event)) return false;
  const member = findMember(state, event.memberId);
  if (!member || member.status === 'requested') return false;
  return by.role === 'banker' ? member.isBanker || !member.hasApp : by.memberId === member.id;
}

/** The log is visible to everyone, so it copies named fields only. Phone numbers never reach it. */
function logEntry(before: Partner, state: Partner, event: Event, now: Instant): LogEntry {
  const about: {
    -readonly [
      K in 'memberId' | 'period' | 'amountMinor' | 'slots' | 'reason' | 'seed' | 'changes' | 'moves'
    ]?: LogEntry[K];
  } = {};
  if ('memberId' in event) about.memberId = event.memberId;
  if ('period' in event) about.period = event.period;
  if ('reason' in event) about.reason = event.reason;
  if ('seed' in event) about.seed = event.seed;
  if ('from' in event) about.slots = [event.from, event.to];
  if ('slots' in event) about.slots = event.slots;
  if ('throwId' in event || event.type === 'record-throw') {
    const id = 'throwId' in event ? event.throwId : event.id;
    const target = state.throws.find((t) => t.id === id);
    if (target) {
      about.memberId = target.memberId;
      about.period = target.period;
      about.amountMinor = target.amountMinor;
    }
  }
  if ('drawId' in event || event.type === 'pay-draw') {
    const id = 'drawId' in event ? event.drawId : event.id;
    const draw = state.draws.find((d) => d.id === id);
    if (draw) {
      about.period = draw.period;
      about.amountMinor = draw.grossMinor;
      if (event.type === 'pay-draw' && draw.shortReason !== undefined)
        about.reason = draw.shortReason;
    }
  }
  if ('swapId' in event) {
    const swap = state.swaps.find((s) => s.id === event.swapId);
    if (swap) about.slots = swap.slots;
  }
  if (event.type === 'change-terms') Object.assign(about, termsChange(before.terms, state.terms));
  if (event.type === 'change-order') about.moves = slotMoves(before.slots, event.order);
  return { id: event.id, at: now, by: event.by, type: event.type, ...about };
}

/** Finished once every slot has drawn. Reversing a draw opens the partner again. */
function settleStatus(state: Partner): Partner {
  if (state.status !== 'active' && state.status !== 'completed') return state;
  const status = state.slots.every((slot) => hasDrawn(state, slot.position))
    ? 'completed'
    : 'active';
  return status === state.status ? state : { ...state, status };
}

const HANDLERS = {
  ...setupHandlers,
  ...runHandlers,
  ...changeHandlers,
  ...orderHandlers,
  ...detailHandlers,
};

function handle<T extends EventType>(state: Partner, event: EventOf<T>, now: Instant) {
  const handler = HANDLERS[event.type] as unknown as Handler<T>;
  return handler(state, event, now);
}

/** Applies one event. The state passed in is never changed, and a refused event says why. */
export function apply(
  state: Partner,
  event: Event,
  now: Instant,
): { readonly state: Partner } | Failure {
  if (state.log.some((entry) => entry.id === event.id)) return { state };
  if (!mayDo(state, event)) return fail('NOT_ALLOWED', 'by');
  if (!RULES[event.type][1].includes(state.status)) return fail('WRONG_STATUS', 'status');
  if ('reason' in event && isBlank(event.reason)) return fail('REASON_REQUIRED', 'reason');
  const long = tooLong(event);
  if (long) return long;

  const change = handle(state, event, now);
  if ('error' in change) return change;
  const next = settleStatus({ ...state, ...change });
  return { state: { ...next, log: [...state.log, logEntry(state, next, event, now)] } };
}
