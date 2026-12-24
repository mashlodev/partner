import type { EventBody } from '../core/types';
import type { Board, Credential, PortError } from './dataPort';

export interface SavedPartner {
  readonly partnerCode: string;
  readonly memberCode?: string;
  readonly bankerKey?: string;
  /** Which view to open. A banker who also has a member code can switch. */
  readonly role: 'member' | 'banker';
}

export interface KeptBoard {
  readonly board: Board;
  /** When it came from the server, in milliseconds. */
  readonly at: number;
}

/** A throw recorded with no connection, waiting to be sent. */
export interface WaitingThrow {
  /** Sent with it every time, so it can only be recorded once (NFR-33). */
  readonly id: string;
  readonly partnerCode: string;
  readonly role: SavedPartner['role'];
  readonly event: Extract<EventBody, { type: 'record-throw' }>;
  /** Why it was refused when it was finally sent. */
  readonly error?: PortError;
}

/** What this phone remembers. If storage is blocked, it lasts until the page closes. */
export interface Device {
  readonly id: string;
  readonly saved: () => readonly SavedPartner[];
  readonly savePartner: (partner: SavedPartner) => void;
  readonly removePartner: (partnerCode: string) => void;
  /** The last board opened, to show without a connection. */
  readonly keptBoard: (partner: SavedPartner) => KeptBoard | null;
  readonly keepBoard: (partner: SavedPartner, board: Board | null, at: number) => void;
  readonly waiting: () => readonly WaitingThrow[];
  readonly setWaiting: (list: readonly WaitingThrow[]) => void;
  readonly subscribe: (listener: () => void) => () => void;
  readonly read: (name: string) => unknown;
  readonly write: (name: string, value: unknown) => void;
}

export function credentialOf(saved: SavedPartner): Credential | null {
  const { partnerCode, memberCode, bankerKey, role } = saved;
  if (role === 'banker' && bankerKey !== undefined) return { partnerCode, bankerKey };
  if (role === 'member' && memberCode !== undefined) return { partnerCode, memberCode };
  return null;
}

const isSavedPartner = (value: unknown): value is SavedPartner =>
  typeof value === 'object' &&
  value !== null &&
  'partnerCode' in value &&
  typeof value.partnerCode === 'string' &&
  'role' in value &&
  (value.role === 'member' || value.role === 'banker');

const isKeptBoard = (value: unknown): value is KeptBoard =>
  typeof value === 'object' &&
  value !== null &&
  'at' in value &&
  'board' in value &&
  typeof value.board === 'object' &&
  value.board !== null &&
  // Kept by an earlier version of the app, it may be missing something newer screens need.
  'keyRequests' in value.board;
const boardName = ({ partnerCode, role }: Pick<SavedPartner, 'partnerCode' | 'role'>) =>
  `board.${partnerCode}.${role}`;

export function createDevice(storage: Storage | null, newId: () => string): Device {
  const kept = new Map<string, unknown>();
  const listeners = new Set<() => void>();

  function read(name: string): unknown {
    if (kept.has(name)) return kept.get(name);
    try {
      const text = storage?.getItem(`partner.${name}`);
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }
  function write(name: string, value: unknown): void {
    kept.set(name, value);
    try {
      storage?.setItem(`partner.${name}`, JSON.stringify(value));
    } catch {
      // Storage is blocked or full. The copy above still serves this visit.
    }
  }

  const before = read('device');
  const id = typeof before === 'string' ? before : newId();
  if (id !== before) write('device', id);

  const stored = read('saved');
  const storedThrows = read('waiting');
  let waiting = Array.isArray(storedThrows) ? (storedThrows as readonly WaitingThrow[]) : [];
  let partners: readonly SavedPartner[] = Array.isArray(stored)
    ? stored.filter(isSavedPartner)
    : [];
  const tell = () => {
    for (const listener of listeners) listener();
  };
  function update(next: readonly SavedPartner[]): void {
    partners = next;
    write('saved', next);
    tell();
  }
  function setWaiting(next: readonly WaitingThrow[]): void {
    waiting = next;
    write('waiting', next);
    tell();
  }
  /** The board may show one person's details, so it goes when the person or the code does. */
  function forgetBoards(partnerCode: string): void {
    for (const role of ['member', 'banker'] as const) {
      const name = boardName({ partnerCode, role });
      kept.delete(name);
      try {
        storage?.removeItem(`partner.${name}`);
      } catch {
        // Storage is blocked, so nothing was kept there.
      }
    }
  }

  return {
    id,
    read,
    write,
    saved: () => partners,
    savePartner: (partner) => {
      const old = partners.find((p) => p.partnerCode === partner.partnerCode);
      const merged = { ...old, ...partner };
      if (old && (old.memberCode !== merged.memberCode || old.bankerKey !== merged.bankerKey))
        forgetBoards(partner.partnerCode);
      update(old ? partners.map((p) => (p === old ? merged : p)) : [...partners, merged]);
    },
    removePartner: (partnerCode) => {
      forgetBoards(partnerCode);
      if (waiting.some((t) => t.partnerCode === partnerCode))
        setWaiting(waiting.filter((t) => t.partnerCode !== partnerCode));
      update(partners.filter((p) => p.partnerCode !== partnerCode));
    },
    keptBoard: (partner) => {
      const value = read(boardName(partner));
      return isKeptBoard(value) ? value : null;
    },
    keepBoard: (partner, board, at) => {
      if (board) write(boardName(partner), { board, at });
      else forgetBoards(partner.partnerCode);
    },
    waiting: () => waiting,
    setWaiting,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
