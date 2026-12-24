import { describe, expect, it, vi } from 'vitest';
import { createDevice } from './device';

function fakeStorage(initial: Record<string, string> = {}): Storage {
  const items = new Map(Object.entries(initial));
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    clear: () => {
      items.clear();
    },
    key: () => null,
    get length() {
      return items.size;
    },
  };
}
const newId = () => 'phone-1';

describe('saved partners', () => {
  it('remembers partners between visits, newest last', () => {
    const storage = fakeStorage();
    const device = createDevice(storage, newId);
    device.savePartner({ partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' });
    device.savePartner({ partnerCode: 'FAM6R3W', bankerKey: 'FAMPARDNA567', role: 'banker' });
    expect(createDevice(storage, newId).saved()).toEqual([
      { partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' },
      { partnerCode: 'FAM6R3W', bankerKey: 'FAMPARDNA567', role: 'banker' },
    ]);
  });

  it('keeps the banker key when the same phone opens a personal link', () => {
    const device = createDevice(fakeStorage(), newId);
    device.savePartner({ partnerCode: 'OFC7Q2K', bankerKey: 'MBNEWYEAR227', role: 'banker' });
    device.savePartner({ partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' });
    expect(device.saved()).toEqual([
      {
        partnerCode: 'OFC7Q2K',
        bankerKey: 'MBNEWYEAR227',
        memberCode: 'K7M42Q',
        role: 'member',
      },
    ]);
  });

  it('forgets both codes when a partner is removed', () => {
    const storage = fakeStorage();
    const device = createDevice(storage, newId);
    device.savePartner({ partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' });
    device.removePartner('OFC7Q2K');
    expect(device.saved()).toEqual([]);
    expect(storage.getItem('partner.saved')).not.toContain('K7M42Q');
  });

  it('tells listeners about changes, and gives the same list until one happens', () => {
    const device = createDevice(fakeStorage(), newId);
    const listener = vi.fn();
    const stop = device.subscribe(listener);
    expect(device.saved()).toBe(device.saved());
    device.savePartner({ partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' });
    stop();
    device.removePartner('OFC7Q2K');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it.each(['not json', '{"a":1}', '[{"partnerCode":5}]', 'null'])(
    'starts empty when storage holds %s',
    (text) => {
      expect(createDevice(fakeStorage({ 'partner.saved': text }), newId).saved()).toEqual([]);
    },
  );

  it('still works for this visit when storage is blocked or full', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    } as unknown as Storage;
    const device = createDevice(blocked, newId);
    device.savePartner({ partnerCode: 'OFC7Q2K', memberCode: 'K7M42Q', role: 'member' });
    expect(device.saved()).toHaveLength(1);
    expect(device.id).toBe('phone-1');
  });
});

it('gives a phone one lasting id', () => {
  const storage = fakeStorage();
  expect(createDevice(storage, () => 'first').id).toBe('first');
  expect(createDevice(storage, () => 'second').id).toBe('first');
});

it('keeps other small records, such as a half-finished new partner', () => {
  const storage = fakeStorage();
  createDevice(storage, newId).write('draft', { name: 'Church Partner' });
  const device = createDevice(storage, newId);
  expect(device.read('draft')).toEqual({ name: 'Church Partner' });
  device.write('draft', null);
  expect(device.read('draft')).toBeNull();
});
