import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HashRouter } from 'react-router';
import { beforeEach, expect, it } from 'vitest';
import { App } from '../../App';
import { createClock } from '../../shell/clock';
import type { DataPort } from '../../shell/dataPort';
import { DEMO_START, demoServer } from '../../shell/demo';
import { createDevice } from '../../shell/device';
import { createMemoryAdapter } from '../../shell/memoryAdapter';
import { ServicesProvider } from '../../shell/services';

beforeEach(() => {
  localStorage.clear();
});

it('opens the banker view on the new phone once enough members approve', async () => {
  const data = demoServer();
  const clock = createClock(DEMO_START);
  let next = 0;
  const on = (deviceId: string): DataPort =>
    createMemoryAdapter(data, { deviceId, now: clock.now, nextByte: () => (next += 7) % 248 });
  let n = 0;
  const newId = () => `id-${String(++n)}`;
  const device = createDevice(localStorage, newId);
  const partnerCode = 'OFC4M8T';
  window.location.hash = `#/lost-key/${partnerCode}`;
  render(
    <ServicesProvider services={{ port: on(device.id), device, clock, newId }}>
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Ask my members' }));
  const number = (await screen.findByText(/^\d{4}$/)).textContent;

  // Every member with the app approves from their own phone.
  for (const { code, phones } of data.partners[partnerCode]?.codes ?? [])
    if (phones.length > 0)
      await on(`phone-${code}`).answerKeyRequest({ partnerCode, memberCode: code }, number);
  window.dispatchEvent(new Event('visibilitychange'));

  expect(
    await screen.findByRole('heading', { name: 'Codes & access' }, { timeout: 12_000 }),
  ).toBeInTheDocument();
  const [saved] = device.saved();
  expect(saved).toMatchObject({ partnerCode, role: 'banker' });
  expect(saved?.bankerKey).toBe(data.partners[partnerCode]?.bankerKey);
  expect(device.read('asking')).toBeNull();
}, 15_000);

it('keeps a request through a pause for too many tries', async () => {
  const clock = createClock(DEMO_START);
  const partnerCode = 'OFC4M8T';
  const device = createDevice(localStorage, () => 'phone');
  device.write('asking', { id: 'asked', partnerCode });
  const real = createMemoryAdapter(demoServer(), {
    deviceId: 'phone',
    now: clock.now,
    nextByte: () => 7,
  });
  const collectKey: DataPort['collectKey'] = () =>
    Promise.resolve({ error: { code: 'TOO_MANY_TRIES', field: 'partnerCode' } });
  window.location.hash = '#/lost-key';
  render(
    <ServicesProvider
      services={{ port: { ...real, collectKey }, device, clock, newId: () => 'new' }}
    >
      <HashRouter>
        <App />
      </HashRouter>
    </ServicesProvider>,
  );
  expect(await screen.findByText('We can’t check for approvals yet')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  expect(device.read('asking')).toEqual({ id: 'asked', partnerCode });
});
