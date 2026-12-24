import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { PushAddress } from './dataPort';
import { type Device, type SavedPartner, credentialsOf, pushedName } from './device';
import { useServices } from './services';

/** later: they are on, but some partner couldn't be told yet. */
export type PushProblem = 'refused' | 'failed' | 'later';

const isAddress = (value: unknown): value is PushAddress =>
  typeof value === 'object' && value !== null && 'endpoint' in value && 'keys' in value;
const addressOn = (device: Device) => {
  const address = device.read('push');
  return isAddress(address) ? address : null;
};
/** Set when a removed partner may still have this phone's address, so the phone needs a new one. */
const STALE = 'push-stale';

/** Gives the server this phone's address for one partner, or takes it away. */
function useTell() {
  const { port, device } = useServices();
  return useCallback(
    async (saved: SavedPartner, address: PushAddress | null) => {
      for (const credential of credentialsOf(saved)) {
        const answer = await port.setPush(credential, address);
        if ('error' in answer && answer.error.code === 'TOO_MANY_TRIES')
          throw new Error('Try again later');
        // A code that stopped working gets no reminders, and says so on its own screen.
      }
      // Which address it has, never the code. A new code clears this, so the server is told again.
      if (address && device.isCurrent(saved))
        device.write(pushedName(saved.partnerCode), address.endpoint);
    },
    [device, port],
  );
}

/** Reminders for this phone: whether they are on, and turning them on and off for every partner. */
export function usePush() {
  const { push, device } = useServices();
  const tell = useTell();
  const [isOn, setIsOn] = useState(() => addressOn(device) !== null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PushProblem | null>(null);

  async function change(next: boolean) {
    if (!push || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const address = next ? await push.turnOn() : null;
      if (next && !address) {
        setProblem('refused');
        return;
      }
      // Turning off gives up the address, so nothing arrives even if a partner can't be told.
      if (!next) await push.turnOff();
      device.write('push', address);
      device.write(STALE, null);
      setIsOn(next);
      const partners = device.saved();
      const answers = await Promise.allSettled(partners.map((saved) => tell(saved, address)));
      if (!next)
        for (const { partnerCode } of partners) device.write(pushedName(partnerCode), null);
      else if (answers.some(({ status }) => status === 'rejected')) setProblem('later');
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  }
  return { state: push?.state() ?? null, isOn, busy, problem, change };
}

/** Stops one partner's reminders on this phone, just before the partner is removed from it. */
export function useForgetPush() {
  const { device } = useServices();
  const tell = useTell();
  return (saved: SavedPartner) => {
    if (addressOn(device))
      tell(saved, null).catch(() => {
        device.write(STALE, true);
      });
  };
}

/**
 * Keeps the server in step with this phone: when the app opens, when a partner or code is added,
 * and when the connection returns.
 */
export function usePushForNewPartners(): void {
  const { push, device } = useServices();
  const saved = useSyncExternalStore(device.subscribe, device.saved);
  const tell = useTell();
  useEffect(() => {
    if (!push) return;
    const phone = push;
    let isRunning = false;
    async function catchUp() {
      let address = addressOn(device);
      if (!address || isRunning) return;
      isRunning = true;
      try {
        if (device.read(STALE) === true) {
          // The old address stops working, whoever still has it.
          await phone.turnOff();
          address = await phone.turnOn();
          device.write('push', address);
          device.write(STALE, null);
        }
        for (const partner of device.saved())
          if (address && device.read(pushedName(partner.partnerCode)) !== address.endpoint)
            await tell(partner, address).catch(() => undefined);
      } catch {
        // No connection. It is tried again when that returns, or the next time the app opens.
      } finally {
        isRunning = false;
      }
    }
    const now = () => void catchUp();
    now();
    window.addEventListener('online', now);
    return () => {
      window.removeEventListener('online', now);
    };
  }, [device, push, saved, tell]);
}
