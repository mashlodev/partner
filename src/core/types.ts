/** Money is integer cents. Hands are integer halves (1 = ½ hand, 2 = one hand). Dates are plain "YYYY-MM-DD". */
export type PlainDate = string;
/** A UTC instant such as "2026-12-23T23:10:00Z". */
export type Instant = string;

export type Fee =
  | { readonly kind: 'none' }
  /** The banker draws in month 1 in place of a fee. */
  | { readonly kind: 'first-draw' }
  | { readonly kind: 'fixed'; readonly amountMinor: number }
  | { readonly kind: 'percent'; readonly basisPoints: number }
  /** One hand's throw goes to the banker from every pot. */
  | { readonly kind: 'keep-hand' };

export type DrawMethod = 'banker' | 'request' | 'ballot' | 'mixed';
export type PayMethod = 'cash' | 'bank' | 'lynk' | 'other';

/** The days one month runs on, and how long after the due day a throw still counts as on time. */
export interface MonthDays {
  readonly dueDay: number;
  readonly drawDay: number;
  readonly graceDays: number;
}

export interface Terms extends MonthDays {
  readonly name: string;
  readonly currency: string;
  readonly handMinor: number;
  readonly nHands: number;
  readonly startDate: PlainDate;
  /**
   * The days before each change made after the start, oldest first. "through" is the last period
   * that ran on them, so a change never moves a month that has already been counted.
   */
  readonly earlier?: readonly (MonthDays & { readonly through: number })[];
  readonly fee: Fee;
  readonly drawMethod: DrawMethod;
  /** Slots 1 to this number only go to trusted members. */
  readonly lockedSlots: number;
  readonly lastDrawerExempt: boolean;
  /** Days past grace before a late member counts as in default. null: only the banker decides. */
  readonly defaultAfterDays: number | null;
}

export interface Member {
  readonly id: string;
  readonly name: string;
  readonly phone?: string;
  readonly halves: number;
  readonly hasApp: boolean;
  readonly isBanker: boolean;
  readonly status: 'requested' | 'active' | 'defaulted' | 'replaced';
  readonly addedBy: 'banker' | 'request';
  readonly joinedAt: Instant;
  readonly partnersCompleted: number;
  readonly trustedByBanker: boolean;
  readonly preferredPeriod?: number;
  readonly termsAcceptedAt?: Instant;
  /** Periods this member throws for, inclusive. Only a replacement changes them. */
  readonly fromPeriod: number;
  readonly toPeriod: number | null;
}

export interface Share {
  readonly memberId: string;
  readonly halves: number;
}

/** Position 1 draws in period 1. A slot is full at 2 halves. */
export interface Slot {
  readonly position: number;
  readonly shares: readonly Share[];
}

export interface Throw {
  readonly id: string;
  readonly memberId: string;
  readonly period: number;
  readonly amountMinor: number;
  readonly method: PayMethod;
  readonly paidOn: PlainDate;
  readonly ref?: string;
  readonly enteredBy: 'member' | 'banker';
  readonly status: 'pending' | 'confirmed' | 'rejected';
  readonly decidedAt?: Instant;
  readonly reason?: string;
}

export interface Payout {
  readonly memberId: string;
  readonly amountMinor: number;
  readonly acknowledgedAt?: Instant;
  readonly problem?: string;
}

/** One payment of a period's draw. A pot that went out short can be topped up by a later one. */
export interface Draw {
  readonly id: string;
  readonly period: number;
  readonly grossMinor: number;
  readonly feeMinor: number;
  readonly payouts: readonly Payout[];
  readonly method: PayMethod;
  readonly ref?: string;
  readonly paidAt: Instant;
  readonly shortReason?: string;
}

/** Confirmed records are never edited (BR-9). A reversal cancels one and says why. */
export interface Reversal {
  readonly id: string;
  readonly targetId: string;
  readonly reason: string;
  readonly at: Instant;
}

export interface Swap {
  readonly id: string;
  readonly slots: readonly [number, number];
  readonly requestedBy: string;
  readonly reason: string;
  readonly agreedBy: readonly string[];
  readonly status: 'open' | 'approved' | 'declined';
}

export type Actor =
  | { readonly role: 'banker' }
  | { readonly role: 'member'; readonly memberId: string }
  | { readonly role: 'guest' };

/** Changes to the banker key. They are logged, but the rules about money never see them. */
export type KeyChange =
  'make-spare-key' | 'approve-banker-key' | 'stop-banker-key' | 'new-banker-key';

/** One thing a banker changed after the start, shown to everyone. */
export interface TermsChange {
  readonly field: 'name' | keyof MonthDays;
  readonly from: string | number;
  readonly to: string | number;
}

/** One member's hand that draws in another month now. */
export interface SlotMove {
  readonly memberId: string;
  readonly from: number;
  readonly to: number;
}

/** Visible to every member, so it never holds phone numbers or codes. */
export interface LogEntry {
  readonly id: string;
  readonly at: Instant;
  readonly by: Actor;
  readonly type: Event['type'] | KeyChange;
  readonly memberId?: string;
  readonly period?: number;
  readonly amountMinor?: number;
  readonly slots?: readonly number[];
  readonly reason?: string;
  readonly seed?: number;
  readonly changes?: readonly TermsChange[];
  readonly moves?: readonly SlotMove[];
}

export interface Partner {
  readonly status: 'draft' | 'active' | 'paused' | 'completed' | 'cancelled';
  readonly terms: Terms;
  readonly members: readonly Member[];
  readonly slots: readonly Slot[];
  readonly throws: readonly Throw[];
  readonly draws: readonly Draw[];
  readonly reversals: readonly Reversal[];
  readonly swaps: readonly Swap[];
  readonly log: readonly LogEntry[];
}

interface NewMember {
  readonly memberId: string;
  readonly name: string;
  readonly phone?: string;
  readonly partnersCompleted?: number;
}

export type EventBody =
  // Setting up
  | { readonly type: 'update-terms'; readonly terms: Terms }
  | (NewMember & {
      readonly type: 'add-member';
      readonly halves: number;
      readonly hasApp: boolean;
      readonly slot?: number;
    })
  | (NewMember & {
      readonly type: 'request-join';
      readonly halves: number;
      readonly preferredPeriod?: number;
    })
  | { readonly type: 'approve-join'; readonly memberId: string; readonly slot?: number }
  | { readonly type: 'remove-member'; readonly memberId: string }
  | { readonly type: 'trust-member'; readonly memberId: string; readonly reason: string }
  | { readonly type: 'move-slot'; readonly from: number; readonly to: number }
  | { readonly type: 'pair-halves'; readonly from: number; readonly to: number }
  | { readonly type: 'sort-slots'; readonly order: 'trust' | 'joined' }
  | { readonly type: 'ballot'; readonly pinned: readonly number[]; readonly seed: number }
  | { readonly type: 'accept-terms'; readonly memberId: string }
  | { readonly type: 'start' }
  | { readonly type: 'cancel'; readonly reason: string }
  // Running
  | {
      readonly type: 'record-throw';
      readonly memberId: string;
      readonly period: number;
      readonly amountMinor: number;
      readonly method: PayMethod;
      readonly paidOn: PlainDate;
      readonly ref?: string;
    }
  | { readonly type: 'confirm-throw'; readonly throwId: string }
  | { readonly type: 'reject-throw'; readonly throwId: string; readonly reason: string }
  | { readonly type: 'reverse-throw'; readonly throwId: string; readonly reason: string }
  | {
      readonly type: 'pay-draw';
      readonly period: number;
      readonly method: PayMethod;
      readonly ref?: string;
      readonly shortReason?: string;
    }
  | { readonly type: 'acknowledge-draw'; readonly drawId: string; readonly memberId: string }
  | {
      readonly type: 'dispute-draw';
      readonly drawId: string;
      readonly memberId: string;
      readonly reason: string;
    }
  | { readonly type: 'reverse-draw'; readonly drawId: string; readonly reason: string }
  | {
      readonly type: 'request-swap';
      readonly memberId: string;
      readonly slots: readonly [number, number];
      readonly reason: string;
    }
  | { readonly type: 'agree-swap'; readonly swapId: string; readonly memberId: string }
  | { readonly type: 'decline-swap'; readonly swapId: string }
  | { readonly type: 'approve-swap'; readonly swapId: string }
  | { readonly type: 'mark-default'; readonly memberId: string; readonly reason: string }
  | (NewMember & {
      readonly type: 'replace-member';
      readonly oldMemberId: string;
      readonly hasApp: boolean;
      readonly reason: string;
    })
  | { readonly type: 'pause'; readonly reason: string }
  | { readonly type: 'resume' }
  /** What can still change once money has moved. New days start next month. */
  | (MonthDays & { readonly type: 'change-terms'; readonly name: string })
  /** The slot now at order[n - 1] becomes slot n. Slots that have drawn stay where they are. */
  | {
      readonly type: 'change-order';
      readonly order: readonly number[];
      readonly reason: string;
    }
  /** hasApp can only be turned on: without the app, the banker answers for them. */
  | {
      readonly type: 'update-member';
      readonly memberId: string;
      readonly name: string;
      readonly phone?: string;
      readonly hasApp: boolean;
    }
  // Deleting someone's details. What they threw and drew stays.
  | { readonly type: 'delete-phone'; readonly memberId: string }
  | { readonly type: 'delete-name'; readonly memberId: string };

/** The id is also the idempotency key: sending the same event twice records it once (NFR-33). */
export type Event = EventBody & { readonly id: string; readonly by: Actor };

export type ErrorCode =
  | 'ALREADY_ACKNOWLEDGED'
  | 'ALREADY_REVERSED'
  | 'ALREADY_THROWN'
  | 'AMOUNT_INVALID'
  | 'AMOUNT_TOO_HIGH'
  | 'BANKER_NOT_FIRST'
  | 'CANNOT_REMOVE_BANKER'
  | 'DATE_IN_FUTURE'
  | 'DATE_INVALID'
  | 'DAY_INVALID'
  | 'DRAW_ALREADY_PAID'
  | 'DRAW_NOT_FOUND'
  | 'DUE_DAY_TOO_SOON'
  | 'FEE_INVALID'
  | 'GRACE_INVALID'
  | 'HALF_UNPAIRED'
  | 'HAND_INVALID'
  | 'HANDS_INVALID'
  | 'ID_TAKEN'
  | 'LAST_SLOT_FIXED'
  | 'LOCKED_SLOTS_INVALID'
  | 'MEMBER_HAS_DRAWN'
  | 'MEMBER_NOT_FOUND'
  | 'NAME_REQUIRED'
  | 'NOT_ALLOWED'
  | 'THROW_NOT_CONFIRMED'
  | 'NOTHING_CHANGED'
  | 'NOTHING_OWED'
  | 'NOTHING_TO_DELETE'
  | 'NOTHING_TO_PAY'
  | 'NO_MONTHS_LEFT'
  | 'NO_OPEN_SLOT'
  | 'PERIOD_NOT_OPEN'
  | 'POT_SHORT'
  | 'REASON_REQUIRED'
  | 'SLOTS_IN_USE'
  | 'SLOT_ALREADY_DRAWN'
  | 'SLOT_LOCKED'
  | 'SLOT_NOT_FOUND'
  | 'SLOT_OPEN'
  | 'SLOT_TAKEN'
  | 'SWAP_CLOSED'
  | 'SWAP_NOT_AGREED'
  | 'SWAP_NOT_FOUND'
  | 'THRESHOLD_INVALID'
  | 'THROW_NOT_FOUND'
  | 'THROW_NOT_PENDING'
  | 'TOO_LONG'
  | 'WRONG_STATUS';

export interface CoreError {
  readonly code: ErrorCode;
  /** The form field or slot the message belongs next to. */
  readonly field: string;
}

export type Failure = { readonly error: CoreError };

export const fail = (code: ErrorCode, field: string): Failure => ({ error: { code, field } });
