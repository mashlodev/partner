import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { violations } from '../test/axe';
import { createClock } from './clock';
import type { DataPort } from './dataPort';
import { DEMO_MEMBER, DEMO_START, demoServer } from './demo';
import { createDevice } from './device';
import { createMemoryAdapter } from './memoryAdapter';
import type { Push, PushState } from './push';
import { ServicesProvider } from './services';

const CODE = 'OFC4M8T';
const saved = DEMO_MEMBER.find((p) => p.partnerCode === CODE)!;

/** The app on one phone, with a connection the test can cut. */
function phone(server = demoServer(), push?: Push) {
  const clock = createClock(DEMO_START);
  const connection = { up: true };
  let n = 0;
  const newId = () => `id-${String(++n)}-${String(Math.random())}`;
  const device = createDevice(localStorage, newId);
  const real = createMemoryAdapter(server, {
    deviceId: device.id,
    now: clock.now,
    nextByte: () => Math.floor(Math.random() * 248),
  });
  const port = new Proxy(real, {
    get: (target, name: keyof DataPort) =>
      vi.fn((...args: unknown[]) =>
        connection.up
          ? (target[name] as (...a: unknown[]) => unknown)(...args)
          : Promise.reject(new Error('offline')),
      ),
  });
  const open = (path = '') => {
    cleanup();
    window.location.hash = `#${path}`;
    return render(
      <ServicesProvider services={{ port, device, clock, newId, ...(push && { push }) }}>
        <HashRouter>
          <App />
        </HashRouter>
      </ServicesProvider>,
    );
  };
  return { server, device, connection, open, real };
}
const throwsIn = (server: ReturnType<typeof demoServer>) => server.partners[CODE]!.partner.throws;

beforeEach(() => {
  localStorage.clear();
});
afterEach(cleanup);

describe('with no connection', () => {
  it('shows the last board and says how old it is', async () => {
    const first = phone();
    first.device.savePartner(saved);
    first.open(`/p/${CODE}`);
    await screen.findByText('Pot this month');

    // Opened again later, on the same phone.
    const later = phone(first.server);
    later.connection.up = false;
    const { container } = later.open(`/p/${CODE}`);
    expect(await screen.findByText('Pot this month')).toBeInTheDocument();
    expect(await screen.findByText(/^You’re offline\. This is from/)).toBeInTheDocument();
    expect(await violations(container)).toEqual([]);
  });

  it('forgets the board with the partner, and when the code changes', async () => {
    const { device, open } = phone();
    device.savePartner(saved);
    open(`/p/${CODE}`);
    await screen.findByText('Pot this month');
    expect(device.keptBoard(saved)).not.toBeNull();
    device.savePartner({ ...saved, memberCode: 'AAAAAA' });
    expect(device.keptBoard(saved)).toBeNull();
    expect(localStorage.getItem(`partner.board.${CODE}.member`)).toBeNull();
  });

  it('keeps a throw and sends it once when the connection returns', async () => {
    const { server, device, connection, open } = phone();
    device.savePartner(saved);
    open(`/p/${CODE}/throw`);
    const button = await screen.findByRole('button', { name: 'Send to banker to confirm' });
    const before = throwsIn(server).length;
    connection.up = false;
    await userEvent.click(button);
    expect(await screen.findByText(/is saved on this phone/)).toBeInTheDocument();
    expect(device.waiting()).toHaveLength(1);
    expect(throwsIn(server)).toHaveLength(before);

    // Going back to throw again doesn't offer a second one.
    window.location.hash = `#/p/${CODE}/throw`;
    expect(await screen.findByRole('heading', { name: 'Waiting to send' })).toBeInTheDocument();

    connection.up = true;
    window.dispatchEvent(new Event('online'));
    await waitFor(() => {
      expect(device.waiting()).toEqual([]);
    });
    expect(throwsIn(server)).toHaveLength(before + 1);
    window.dispatchEvent(new Event('online'));
    expect(throwsIn(server)).toHaveLength(before + 1);
  });

  it('says why when a kept throw is refused in the end', async () => {
    const { server, device, open, real } = phone();
    device.savePartner(saved);
    const event = {
      type: 'record-throw',
      memberId: 'you',
      period: 4,
      amountMinor: 1_000_000,
      method: 'cash',
      paidOn: '2026-12-23',
    } as const;
    // Someone recorded it from another phone in the meantime.
    await real.send({ partnerCode: CODE, memberCode: saved.memberCode! }, 'other', event);
    const before = throwsIn(server).length;
    device.setWaiting([{ id: 'kept', partnerCode: CODE, role: 'member', event }]);
    open(`/p/${CODE}`);
    expect(await screen.findByText(/wasn’t recorded$/)).toBeInTheDocument();
    expect(throwsIn(server)).toHaveLength(before);
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(device.waiting()).toEqual([]);
  });
});

describe('reminders', () => {
  const address = { endpoint: 'https://push/1', keys: { p256dh: 'p', auth: 'a' } };
  const fake = (state: PushState, allow = true) => ({
    state: () => state,
    turnOn: vi.fn(() => Promise.resolve(allow ? address : null)),
    turnOff: vi.fn(() => Promise.resolve()),
  });
  const toggle = () => screen.findByRole('switch', { name: 'Reminders on this phone' });

  it('turn on for every partner on the phone, and off again', async () => {
    const push = fake('ready');
    const { device, open } = phone(demoServer(), push);
    for (const partner of DEMO_MEMBER) device.savePartner(partner);
    const { container } = open('/profile');
    await userEvent.click(await toggle());
    await waitFor(async () => {
      expect(await toggle()).toBeChecked();
    });
    expect(await violations(container)).toEqual([]);
    for (const { partnerCode } of DEMO_MEMBER)
      expect(device.read(`pushed.${partnerCode}`), partnerCode).toBeTruthy();
    await userEvent.click(await toggle());
    await waitFor(() => {
      expect(push.turnOff).toHaveBeenCalled();
    });
    for (const { partnerCode } of DEMO_MEMBER)
      expect(device.read(`pushed.${partnerCode}`)).toBeNull();
  });

  it('turn on by themselves for a partner opened later', async () => {
    const { device, open } = phone(demoServer(), fake('ready'));
    device.write('push', address);
    open('/profile');
    device.savePartner(saved);
    await waitFor(() => {
      expect(device.read(`pushed.${CODE}`)).toBeTruthy();
    });
  });

  it('explain what to do when they can’t be turned on', async () => {
    const { open } = phone(demoServer(), fake('ready', false));
    open('/profile');
    await userEvent.click(await toggle());
    expect(await screen.findByText(/choose Allow/)).toBeInTheDocument();
    phone(demoServer(), fake('install')).open('/profile');
    expect(await screen.findByText(/Add to Home Screen/)).toBeInTheDocument();
    phone(demoServer(), fake('blocked')).open('/profile');
    expect(await screen.findByText(/Notifications are blocked/)).toBeInTheDocument();
  });
});
