import { makeBankerKey, makeMemberCode, makePartnerCode, type NextByte } from '../core/codes';
import { findMember } from '../core/ledger';
import { apply, createPartner } from '../core/reducer';
import type { Actor, EventBody, Instant, Partner } from '../core/types';
import type {
  Board,
  Credential,
  DataPort,
  PartnerPreview,
  PortError,
  PortFailure,
  Sent,
} from './dataPort';

interface MemberCode {
  readonly memberId: string;
  readonly code: string;
  readonly issuedAt: Instant;
  readonly phones: readonly string[];
}

interface PartnerRecord {
  partner: Partner;
  readonly bankerKey: string;
  /** The phone and the id createPartner was sent with. */
  readonly createdBy: string;
  codes: readonly MemberCode[];
  /** Codes that used to work, so a signed-out phone gets a clear answer. */
  retired: readonly string[];
  /** Member codes issued by a reset, by the id it was sent with. */
  resets: Readonly<Record<string, string>>;
  /** Members who asked to join, by the phone and id they asked with. */
  joins?: Readonly<Record<string, string>>;
}

/** Plain data, so it can be written to the phone's storage as it is. */
export interface ServerData {
  readonly partners: Record<string, PartnerRecord>;
  guesses: Readonly<Record<string, { readonly wrong: number; readonly lockedUntil?: Instant }>>;
}

export const emptyServer = (): ServerData => ({ partners: {}, guesses: {} });

interface Options {
  readonly deviceId: string;
  readonly now: () => Instant;
  readonly nextByte: NextByte;
  readonly save?: ((data: ServerData) => void) | undefined;
}

const TRIES = 3;
const PAUSE_MS = 10 * 60_000;

const refuse = (error: PortError): PortFailure => ({ error });
const positionsOf = (partner: Partner, memberId: string) =>
  partner.slots.filter((s) => s.shares.some((x) => x.memberId === memberId)).map((s) => s.position);

/** What a member may see. Someone still waiting to be approved sees only the banker and themselves. */
function visibleTo(partner: Partner, viewer: Board['viewer']): Partner {
  if (viewer.role === 'banker') return partner;
  const { memberId } = viewer;
  const members = partner.members.map((member) => {
    const { phone: _phone, ...rest } = member;
    return member.id === memberId ? member : rest;
  });
  if (findMember(partner, memberId)?.status === 'requested')
    return {
      ...partner,
      members: members.filter((m) => m.isBanker || m.id === memberId),
      slots: partner.slots.map((slot) => ({ ...slot, shares: [] })),
      throws: [],
      draws: [],
      reversals: [],
      swaps: [],
      log: [],
    };
  return {
    ...partner,
    members: members.filter((m) => m.status !== 'requested'),
    log: partner.log.filter((entry) => entry.type !== 'request-join'),
    throws: partner.throws.map((t) => {
      const { ref: _ref, ...rest } = t;
      return t.memberId === memberId ? t : rest;
    }),
    draws: partner.draws.map((d) => {
      const { ref: _ref, ...rest } = d;
      return d.payouts.some((p) => p.memberId === memberId) ? d : rest;
    }),
  };
}

/** Runs the whole app with no server: for the demo, and as the reference the real one must match. */
export function createMemoryAdapter(
  data: ServerData,
  { deviceId, now, nextByte, save }: Options,
): DataPort {
  const changed = () => save?.(data);
  const find = (partnerCode: string) =>
    Object.hasOwn(data.partners, partnerCode) ? data.partners[partnerCode] : undefined;
  const notFound = () => refuse({ code: 'PARTNER_NOT_FOUND', field: 'partnerCode' });

  function unused(make: () => string, taken: (code: string) => boolean): string {
    let code = make();
    while (taken(code)) code = make();
    return code;
  }

  function issueCode(record: PartnerRecord, memberId: string): string {
    retireCode(record, memberId);
    const code = unused(
      () => makeMemberCode(nextByte),
      (c) => record.retired.includes(c) || record.codes.some((x) => x.code === c),
    );
    record.codes = [...record.codes, { memberId, code, issuedAt: now(), phones: [] }];
    return code;
  }

  function retireCode(record: PartnerRecord, memberId: string): void {
    const old = record.codes.filter((c) => c.memberId === memberId).map((c) => c.code);
    record.codes = record.codes.filter((c) => c.memberId !== memberId);
    record.retired = [...record.retired, ...old];
  }

  const forgive = (key: string) => {
    const { [key]: _old, ...rest } = data.guesses;
    data.guesses = rest;
  };

  /** The one place codes are checked, so every way in shares the same limit on guesses. */
  function authenticate(
    credential: Credential,
  ): { readonly record: PartnerRecord; readonly viewer: Board['viewer'] } | PortFailure {
    const record = find(credential.partnerCode);
    if (!record) return notFound();
    const isBanker = 'bankerKey' in credential;
    const field = isBanker ? 'bankerKey' : 'memberCode';
    const key = `${deviceId} ${credential.partnerCode}`;
    const before = data.guesses[key];
    if (before?.lockedUntil !== undefined) {
      if (Date.parse(before.lockedUntil) > Date.parse(now()))
        return refuse({ code: 'TOO_MANY_TRIES', field, retryAt: before.lockedUntil });
      forgive(key);
    }

    const viewer: Board['viewer'] | undefined = isBanker
      ? credential.bankerKey === record.bankerKey
        ? { role: 'banker' }
        : undefined
      : record.codes
          .filter((c) => c.code === credential.memberCode)
          .map(({ memberId }) => ({ role: 'member' as const, memberId }))[0];
    if (viewer) {
      if (data.guesses[key]) {
        forgive(key);
        changed();
      }
      return { record, viewer };
    }
    if (!isBanker && record.retired.includes(credential.memberCode))
      return refuse({ code: 'CODE_RESET', field });

    const wrong = (data.guesses[key]?.wrong ?? 0) + 1;
    const lockedUntil = new Date(Date.parse(now()) + PAUSE_MS).toISOString();
    const isLocked = wrong >= TRIES;
    data.guesses = { ...data.guesses, [key]: { wrong, ...(isLocked && { lockedUntil }) } };
    changed();
    return isLocked
      ? refuse({ code: 'TOO_MANY_TRIES', field, retryAt: lockedUntil })
      : refuse({ code: 'CODE_NOT_RECOGNISED', field, triesLeft: TRIES - wrong });
  }

  const boardOf = (partnerCode: string, record: PartnerRecord, viewer: Board['viewer']): Board => ({
    partnerCode,
    viewer,
    partner: visibleTo(record.partner, viewer),
    codes:
      viewer.role === 'banker'
        ? record.codes.map(({ memberId, issuedAt, phones }) => ({
            memberId,
            issuedAt,
            phones: phones.length,
          }))
        : [],
  });

  const previewOf = (partnerCode: string, { partner }: PartnerRecord): PartnerPreview => ({
    partnerCode,
    bankerName: partner.members.find((m) => m.isBanker)?.name ?? '',
    status: partner.status,
    terms: partner.terms,
    openPeriods: partner.slots.filter((s) => s.shares.length === 0).map((s) => s.position),
  });

  function applyEvent(record: PartnerRecord, id: string, by: Actor, event: EventBody) {
    const result = apply(record.partner, { ...event, id, by }, now());
    if ('error' in result) return result;
    const isNew = result.state.log.length > record.partner.log.length;
    record.partner = result.state;
    if (isNew) {
      if (event.type === 'remove-member') retireCode(record, event.memberId);
      if (event.type === 'replace-member') retireCode(record, event.oldMemberId);
      // Anyone never approved is left out, so their code must not open the started partner.
      if (event.type === 'start')
        for (const { memberId } of record.codes)
          if (!findMember(record.partner, memberId)) retireCode(record, memberId);
      if (
        ['add-member', 'replace-member', 'request-join'].includes(event.type) &&
        'memberId' in event
      )
        issueCode(record, event.memberId);
    }
    return result;
  }

  // Only the events that make a member hand back a code, and only to the banker. Members can see
  // event ids in the log, so one of them could send the same id again.
  function issuedBy(
    record: PartnerRecord,
    viewer: Board['viewer'],
    event: EventBody,
  ): Pick<Sent, 'memberCode'> {
    if (viewer.role !== 'banker') return {};
    if (event.type !== 'add-member' && event.type !== 'replace-member') return {};
    const code = record.codes.find((c) => c.memberId === event.memberId)?.code;
    return code === undefined ? {} : { memberCode: code };
  }

  /** Only the phone that sent a request may send it again and get the same answer. */
  const sentBy = (id: string) => `${deviceId} ${id}`;
  /** Everyone can see member and event ids, so they must not lead back to a request. */
  const unlinkedId = () => makeBankerKey(nextByte);

  const answer = <T>(work: () => T): Promise<T> => Promise.resolve().then(work);

  return {
    previewPartner: (partnerCode) =>
      answer(() => {
        const record = find(partnerCode);
        return record ? previewOf(partnerCode, record) : notFound();
      }),

    identify: (partnerCode, memberCode) =>
      answer(() => {
        const found = authenticate({ partnerCode, memberCode });
        if ('error' in found) return found;
        const { record, viewer } = found;
        const member =
          viewer.role === 'member' ? findMember(record.partner, viewer.memberId) : undefined;
        if (!member) return refuse({ code: 'MEMBER_NOT_FOUND', field: 'memberCode' });
        return {
          memberId: member.id,
          name: member.name,
          halves: member.halves,
          positions: positionsOf(record.partner, member.id),
          preview: previewOf(partnerCode, record),
        };
      }),

    getBoard: (credential) =>
      answer(() => {
        const found = authenticate(credential);
        if ('error' in found) return found;
        const { record, viewer } = found;
        if (viewer.role === 'member') {
          const { memberId } = viewer;
          const mine = record.codes.find((c) => c.memberId === memberId);
          if (mine && !mine.phones.includes(deviceId)) {
            const opened = { ...mine, phones: [...mine.phones, deviceId] };
            record.codes = record.codes.map((c) => (c === mine ? opened : c));
            changed();
          }
        }
        return boardOf(credential.partnerCode, record, viewer);
      }),

    createPartner: (id, terms, banker) =>
      answer(() => {
        const already = Object.entries(data.partners).find(([, r]) => r.createdBy === sentBy(id));
        if (already) return { partnerCode: already[0], bankerKey: already[1].bankerKey };
        const created = createPartner(terms, { id: `banker-${unlinkedId()}`, ...banker }, now());
        if ('error' in created) return created;
        const partnerCode = unused(
          () => makePartnerCode(terms.name, nextByte),
          (code) => find(code) !== undefined,
        );
        const bankerKey = makeBankerKey(nextByte);
        data.partners[partnerCode] = {
          partner: created.state,
          bankerKey,
          createdBy: sentBy(id),
          codes: [],
          retired: [],
          resets: {},
        };
        changed();
        return { partnerCode, bankerKey };
      }),

    requestJoin: (id, partnerCode, request) =>
      answer(() => {
        const record = find(partnerCode);
        if (!record) return notFound();
        const earlier = record.joins?.[sentBy(id)];
        const memberId = earlier ?? `member-${unlinkedId()}`;
        if (earlier === undefined) {
          const event: EventBody = { type: 'request-join', memberId, ...request };
          const result = applyEvent(record, unlinkedId(), { role: 'guest' }, event);
          if ('error' in result) return result;
          record.joins = { ...record.joins, [sentBy(id)]: memberId };
          changed();
        }
        const memberCode = record.codes.find((c) => c.memberId === memberId)?.code;
        return memberCode === undefined
          ? refuse({ code: 'MEMBER_NOT_FOUND', field: 'name' })
          : { memberCode };
      }),

    send: (credential, id, event) =>
      answer(() => {
        const found = authenticate(credential);
        if ('error' in found) return found;
        const { record, viewer } = found;
        // Asking to join has its own function, which hands the code to the person asking.
        if (event.type === 'request-join') return refuse({ code: 'NOT_ALLOWED', field: 'by' });
        const result = applyEvent(record, id, viewer, event);
        if ('error' in result) return result;
        changed();
        return {
          board: boardOf(credential.partnerCode, record, viewer),
          ...issuedBy(record, viewer, event),
        };
      }),

    resetMemberCode: (credential, id, memberId) =>
      answer(() => {
        const found = authenticate(credential);
        if ('error' in found) return found;
        const { record, viewer } = found;
        if (viewer.role !== 'banker') return refuse({ code: 'NOT_ALLOWED', field: 'by' });
        if (!record.codes.some((c) => c.memberId === memberId))
          return refuse({ code: 'MEMBER_NOT_FOUND', field: 'memberId' });
        const memberCode = record.resets[id] ?? issueCode(record, memberId);
        record.resets = { ...record.resets, [id]: memberCode };
        changed();
        return { board: boardOf(credential.partnerCode, record, viewer), memberCode };
      }),
  };
}
