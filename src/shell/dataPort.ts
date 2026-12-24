import type {
  Actor,
  CoreError,
  ErrorCode,
  EventBody,
  Instant,
  Partner,
  Terms,
} from '../core/types';

export type PortErrorCode =
  | ErrorCode
  | 'PARTNER_NOT_FOUND'
  | 'CODE_NOT_RECOGNISED'
  /** This code worked once, but the banker has replaced it. */
  | 'CODE_RESET'
  | 'TOO_MANY_TRIES'
  | 'OFFLINE';

export interface PortError {
  readonly code: PortErrorCode;
  readonly field: CoreError['field'];
  readonly triesLeft?: number;
  readonly retryAt?: Instant;
}
export type PortFailure = { readonly error: PortError };
export type Result<T> = Promise<T | PortFailure>;

/** What a phone sends to prove who it is. Codes have no dashes or spaces. */
export type Credential =
  | { readonly partnerCode: string; readonly memberCode: string }
  | { readonly partnerCode: string; readonly bankerKey: string };

/** What the partner code alone shows: the terms, and nothing about the members. */
export interface PartnerPreview {
  readonly partnerCode: string;
  readonly bankerName: string;
  readonly status: Partner['status'];
  readonly terms: Terms;
  /** Periods whose slot nobody has yet. */
  readonly openPeriods: readonly number[];
}

/** Shown as "You're Devon Edwards · slot 12" before anything opens. */
export interface Identity {
  readonly memberId: string;
  readonly name: string;
  readonly halves: number;
  readonly positions: readonly number[];
  readonly preview: PartnerPreview;
}

export interface CodeStatus {
  readonly memberId: string;
  /** How many phones have opened the partner with the current code. */
  readonly phones: number;
  readonly issuedAt: Instant;
}

export interface Board {
  readonly partnerCode: string;
  readonly viewer: Exclude<Actor, { readonly role: 'guest' }>;
  /** Only what this viewer may see. Members never get anyone else's phone number or references. */
  readonly partner: Partner;
  /** Empty unless the viewer is the banker. */
  readonly codes: readonly CodeStatus[];
}

export interface Sent {
  readonly board: Board;
  /** A new member's code. It is only ever returned here. */
  readonly memberCode?: string;
}

export interface JoinRequest {
  readonly name: string;
  readonly phone?: string;
  readonly halves: number;
  readonly preferredPeriod?: number;
}

/**
 * Everything the app asks of a server. Each write takes an id made by the phone, so sending it
 * again after a dropped connection records it once (NFR-33).
 */
export interface DataPort {
  previewPartner(partnerCode: string): Result<PartnerPreview>;
  /** Says whose code it is without opening anything. */
  identify(partnerCode: string, memberCode: string): Result<Identity>;
  getBoard(credential: Credential): Result<Board>;
  createPartner(
    id: string,
    terms: Terms,
    banker: { readonly name: string; readonly halves: number },
  ): Result<{ readonly partnerCode: string; readonly bankerKey: string }>;
  requestJoin(
    id: string,
    partnerCode: string,
    request: JoinRequest,
  ): Result<{ readonly memberCode: string }>;
  send(credential: Credential, id: string, event: EventBody): Result<Sent>;
  resetMemberCode(credential: Credential, id: string, memberId: string): Result<Required<Sent>>;
}
