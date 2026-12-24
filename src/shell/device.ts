import type { Credential } from './dataPort';

export interface SavedPartner {
  readonly partnerCode: string;
  readonly memberCode?: string;
  readonly bankerKey?: string;
  /** Which view to open. A banker who also has a member code can switch. */
  readonly role: 'member' | 'banker';
}

/** What this phone remembers. If storage is blocked, it lasts until the page closes. */
export interface Device {
  readonly id: string;
  readonly saved: () => readonly SavedPartner[];
  readonly savePartner: (partner: SavedPartner) => void;
  readonly removePartner: (partnerCode: string) => void;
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
  let partners: readonly SavedPartner[] = Array.isArray(stored)
    ? stored.filter(isSavedPartner)
    : [];
  function update(next: readonly SavedPartner[]): void {
    partners = next;
    write('saved', next);
    for (const listener of listeners) listener();
  }

  return {
    id,
    read,
    write,
    saved: () => partners,
    savePartner: (partner) => {
      const old = partners.find((p) => p.partnerCode === partner.partnerCode);
      const merged = { ...old, ...partner };
      update(old ? partners.map((p) => (p === old ? merged : p)) : [...partners, merged]);
    },
    removePartner: (partnerCode) => {
      update(partners.filter((p) => p.partnerCode !== partnerCode));
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
