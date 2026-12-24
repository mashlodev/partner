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
  /** Right, but it only works once, to get a new banker key. */
  | 'SPARE_KEY'
  | 'TOO_FEW_MEMBERS'
  | 'TOO_MANY_KEY_REQUESTS'
  | 'KEY_REQUEST_NOT_FOUND'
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

/** Someone asking the members for a new banker key, because the old one and the phone are lost. */
export interface KeyRequest {
  /** Four digits shown to both sides, so a member can check by phone that it's really the banker. */
  readonly number: string;
  readonly askedAt: Instant;
  /** The members who have approved. */
  readonly approvedBy: readonly string[];
  readonly needed: number;
}

/** How a request is going, for the phone that asked. */
export type KeyProgress = Pick<KeyRequest, 'number' | 'needed'> & { readonly approvals: number };

export interface Board {
  readonly partnerCode: string;
  readonly viewer: Exclude<Actor, { readonly role: 'guest' }>;
  /** Only what this viewer may see. Members never get anyone else's phone number or references. */
  readonly partner: Partner;
  /** Empty unless the viewer is the banker. */
  readonly codes: readonly CodeStatus[];
  /** Open requests for a new banker key. */
  readonly keyRequests: readonly KeyRequest[];
  /** Whether the banker has made a spare key. Always false for members. */
  readonly hasSpareKey: boolean;
}

export interface Sent {
  readonly board: Board;
  /** A new member's code. It is only ever returned here. */
  readonly memberCode?: string;
}

/** Where a phone's reminders are sent. The browser makes it. */
export interface PushAddress {
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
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

  /** Makes a spare banker key. An earlier spare stops working. */
  makeSpareKey(
    credential: Credential,
    id: string,
  ): Result<{ readonly spareKey: string; readonly board: Board }>;
  /** Swaps a spare key for a new banker key. The old key and the spare stop working. */
  useSpareKey(
    id: string,
    partnerCode: string,
    spareKey: string,
  ): Result<{ readonly bankerKey: string }>;
  /** Asks the members for a new banker key. The id is this phone's proof that it asked. */
  askForKey(id: string, partnerCode: string): Result<KeyProgress>;
  /** The new key once enough members have approved. Until then, how many have. */
  collectKey(id: string, partnerCode: string): Result<KeyProgress | { readonly bankerKey: string }>;
  /** Sends this person's reminders to this phone, or stops them. */
  setPush(credential: Credential, address: PushAddress | null): Result<{ readonly on: boolean }>;
  /** A member approves a request, or the banker stops it. */
  answerKeyRequest(credential: Credential, number: string): Result<{ readonly board: Board }>;
}
