import { expect, it } from 'vitest';
import { dataPortContract } from './dataPort.contract';
import { type ServerData, createMemoryAdapter, emptyServer } from './memoryAdapter';

function seededBytes() {
  let state = 7;
  return () => ((state = (state * 1_103_515_245 + 12_345) & 0x7fffffff) >>> 16) & 0xff;
}

function harness(save?: (data: ServerData) => void) {
  const data = emptyServer();
  const nextByte = seededBytes();
  let minutes = 0;
  const now = () => new Date(Date.UTC(2026, 11, 23, 17, minutes)).toISOString();
  return {
    phone: (deviceId: string) => createMemoryAdapter(data, { deviceId, now, nextByte, save }),
    wait: (more: number) => {
      minutes += more;
    },
  };
}

dataPortContract('The demo adapter', harness);

it('saves after every change, as data that survives being written out and read back', async () => {
  const saved: string[] = [];
  const port = harness((data) => saved.push(JSON.stringify(data))).phone('a');
  const terms = {
    name: 'Church Partner',
    currency: 'JMD',
    handMinor: 400_000,
    nHands: 2,
    startDate: '2027-01-30',
    dueDay: 28,
    drawDay: 30,
    graceDays: 3,
    fee: { kind: 'none' },
    drawMethod: 'banker',
    lockedSlots: 0,
    lastDrawerExempt: false,
    defaultAfterDays: null,
  } as const;
  const made = await port.createPartner('one', terms, { name: 'Sis. Jennifer', halves: 2 });
  if ('error' in made) throw new Error(made.error.code);
  expect(saved).toHaveLength(1);

  const reopened = createMemoryAdapter(JSON.parse(saved[0]!) as ServerData, {
    deviceId: 'a',
    now: () => '2026-12-23T17:00:00Z',
    nextByte: seededBytes(),
  });
  expect(await reopened.getBoard(made)).toHaveProperty('partner.terms.name', 'Church Partner');
});
