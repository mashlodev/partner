import { makeBankerKey, makeMemberCode, makePartnerCode, type NextByte } from '../core/codes';
import { findMember } from '../core/ledger';
import { apply, createPartner } from '../core/reducer';
import type { Actor, EventBody, Instant, KeyChange, Partner } from '../core/types';
import type {
  Board,
  Credential,
  DataPort,
  KeyProgress,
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
  bankerKey: string;
  /** The phone and the id createPartner was sent with. */
  readonly createdBy: string;
  codes: readonly MemberCode[];
  /** Codes that used to work, so a signed-out phone gets a clear answer. */
  retired: readonly string[];
  /** Member codes issued by a reset, by the id it was sent with. */
  resets: Readonly<Record<string, string>>;
  /** Members who asked to join, by the phone and id they asked with. */
  joins?: Readonly<Record<string, string>>;
  spareKey?: string | undefined;
  /** Replaced banker keys, so a signed-out phone gets a clear answer. */
  oldKeys?: readonly string[];
  keyRequests?: readonly StoredKeyRequest[];
  /** Banker keys handed out by a spare key or the members, by the phone and id that asked. */
  newKeys?: Readonly<Record<string, string>>;
}

interface StoredKeyRequest {
  /** The phone and id it was asked with. */
  readonly askedBy: string;
  readonly number: string;
  readonly askedAt: Instant;
  readonly approvedBy: readonly string[];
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
/** Requests for a new banker key end by themselves, and few can be open at once. */
const KEY_REQUEST_MS = 3 * 24 * 60 * 60_000;
const KEY_REQUESTS = 5;
/** One person must never be able to take over a partner alone. */
const FEWEST_APPROVALS = 2;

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
    if (
      isBanker
        ? record.oldKeys?.includes(credential.bankerKey)
        : record.retired.includes(credential.memberCode)
    )
      return refuse({ code: 'CODE_RESET', field });
    // Right, so it isn't a wrong guess, but it opens nothing by itself.
    if (isBanker && record.spareKey === credential.bankerKey) {
      forgive(key);
      return refuse({ code: 'SPARE_KEY', field });
    }

    const wrong = (data.guesses[key]?.wrong ?? 0) + 1;
    const lockedUntil = new Date(Date.parse(now()) + PAUSE_MS).toISOString();
    const isLocked = wrong >= TRIES;
    data.guesses = { ...data.guesses, [key]: { wrong, ...(isLocked && { lockedUntil }) } };
    changed();
    return isLocked
      ? refuse({ code: 'TOO_MANY_TRIES', field, retryAt: lockedUntil })
      : refuse({ code: 'CODE_NOT_RECOGNISED', field, triesLeft: TRIES - wrong });
  }

  /** Members who have opened the partner with the code they have now. */
  const mayApprove = (record: PartnerRecord): readonly string[] =>
    record.partner.members
      .filter((m) => !m.isBanker && (m.status === 'active' || m.status === 'defaulted'))
      .map((m) => m.id)
      .filter((id) => record.codes.some((c) => c.memberId === id && c.phones.length > 0));
  /** At least half of them. */
  const needed = (record: PartnerRecord) =>
    Math.max(FEWEST_APPROVALS, Math.ceil(mayApprove(record).length / 2));
  const openRequests = (record: PartnerRecord) =>
    (record.keyRequests ?? []).filter(
      (r) => Date.parse(r.askedAt) + KEY_REQUEST_MS > Date.parse(now()),
    );
  const approvals = (record: PartnerRecord, request: StoredKeyRequest) =>
    request.approvedBy.filter((id) => mayApprove(record).includes(id)).length;
  const progressOf = (record: PartnerRecord, request: StoredKeyRequest): KeyProgress => ({
    number: request.number,
    approvals: approvals(record, request),
    needed: needed(record),
  });

  function note(record: PartnerRecord, type: KeyChange, by: Actor): void {
    const entry = {
      id: unlinkedId(),
      at: now(),
      by,
      type,
      ...(by.role === 'member' && { memberId: by.memberId }),
    };
    record.partner = { ...record.partner, log: [...record.partner.log, entry] };
  }

  /** Every earlier way in as the banker stops working. */
  function replaceKey(record: PartnerRecord, sender: string): { readonly bankerKey: string } {
    const bankerKey = makeBankerKey(nextByte);
    record.oldKeys = [
      ...(record.oldKeys ?? []),
      record.bankerKey,
      ...(record.spareKey === undefined ? [] : [record.spareKey]),
    ];
    record.bankerKey = bankerKey;
    record.spareKey = undefined;
    record.keyRequests = [];
    record.newKeys = { ...record.newKeys, [sender]: bankerKey };
    note(record, 'new-banker-key', { role: 'banker' });
    changed();
    return { bankerKey };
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
    // Someone still waiting to be approved has no say in it.
    keyRequests:
      viewer.role === 'member' &&
      findMember(record.partner, viewer.memberId)?.status === 'requested'
        ? []
        : openRequests(record).map(({ askedBy: _askedBy, approvedBy, ...request }) => ({
            ...request,
            approvedBy: approvedBy.filter((id) => mayApprove(record).includes(id)),
            needed: needed(record),
          })),
    hasSpareKey: viewer.role === 'banker' && record.spareKey !== undefined,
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

    makeSpareKey: (credential, id) =>
      answer(() => {
        const found = authenticate(credential);
        if ('error' in found) return found;
        const { record, viewer } = found;
        if (viewer.role !== 'banker') return refuse({ code: 'NOT_ALLOWED', field: 'by' });
        const spareKey = record.newKeys?.[sentBy(id)] ?? makeBankerKey(nextByte);
        if (record.newKeys?.[sentBy(id)] === undefined) {
          if (record.spareKey !== undefined)
            record.oldKeys = [...(record.oldKeys ?? []), record.spareKey];
          record.spareKey = spareKey;
          record.newKeys = { ...record.newKeys, [sentBy(id)]: spareKey };
          note(record, 'make-spare-key', viewer);
          changed();
        }
        return { spareKey, board: boardOf(credential.partnerCode, record, viewer) };
      }),

    useSpareKey: (id, partnerCode, spareKey) =>
      answer(() => {
        const record = find(partnerCode);
        const earlier = record?.newKeys?.[sentBy(id)];
        if (earlier !== undefined) return { bankerKey: earlier };
        const found = authenticate({ partnerCode, bankerKey: spareKey });
        if (!('error' in found)) return refuse({ code: 'CODE_NOT_RECOGNISED', field: 'bankerKey' });
        if (!record || found.error.code !== 'SPARE_KEY') return found;
        return replaceKey(record, sentBy(id));
      }),

    askForKey: (id, partnerCode) =>
      answer(() => {
        const record = find(partnerCode);
        if (!record) return notFound();
        let open = openRequests(record);
        const earlier = open.find((r) => r.askedBy === sentBy(id));
        if (earlier) return progressOf(record, earlier);
        if (mayApprove(record).length < FEWEST_APPROVALS)
          return refuse({ code: 'TOO_FEW_MEMBERS', field: 'partnerCode' });
        if (open.length >= KEY_REQUESTS) {
          // Strangers can't use up the places: the oldest that nobody has approved makes way.
          const oldest = open.find((r) => approvals(record, r) === 0);
          if (!oldest) return refuse({ code: 'TOO_MANY_KEY_REQUESTS', field: 'partnerCode' });
          open = open.filter((r) => r !== oldest);
        }
        const number = unused(
          () => String(((nextByte() << 8) | nextByte()) % 10_000).padStart(4, '0'),
          (n) => open.some((r) => r.number === n),
        );
        const request = { askedBy: sentBy(id), number, askedAt: now(), approvedBy: [] };
        record.keyRequests = [...open, request];
        changed();
        return progressOf(record, request);
      }),

    collectKey: (id, partnerCode) =>
      answer(() => {
        const record = find(partnerCode);
        if (!record) return notFound();
        const earlier = record.newKeys?.[sentBy(id)];
        if (earlier !== undefined) return { bankerKey: earlier };
        const request = openRequests(record).find((r) => r.askedBy === sentBy(id));
        if (!request) return refuse({ code: 'KEY_REQUEST_NOT_FOUND', field: 'partnerCode' });
        return approvals(record, request) >= needed(record)
          ? replaceKey(record, sentBy(id))
          : progressOf(record, request);
      }),

    // Nothing here can send a reminder, so there is nothing to keep.
    setPush: (credential, address) =>
      answer(() => {
        const found = authenticate(credential);
        return 'error' in found ? found : { on: address !== null };
      }),

    answerKeyRequest: (credential, number) =>
      answer(() => {
        const found = authenticate(credential);
        if ('error' in found) return found;
        const { record, viewer } = found;
        const open = openRequests(record);
        const request = open.find((r) => r.number === number);
        if (viewer.role === 'member' && !mayApprove(record).includes(viewer.memberId))
          return refuse({ code: 'NOT_ALLOWED', field: 'by' });
        if (!request) return refuse({ code: 'KEY_REQUEST_NOT_FOUND', field: 'number' });
        if (viewer.role === 'banker') {
          record.keyRequests = open.filter((r) => r !== request);
          note(record, 'stop-banker-key', viewer);
          changed();
        } else if (!request.approvedBy.includes(viewer.memberId)) {
          const approvedBy = [...request.approvedBy, viewer.memberId];
          record.keyRequests = open.map((r) => (r === request ? { ...r, approvedBy } : r));
          note(record, 'approve-banker-key', viewer);
          changed();
        }
        return { board: boardOf(credential.partnerCode, record, viewer) };
      }),
  };
}
