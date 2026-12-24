import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { PushAddress } from './dataPort';
import { type SavedPartner, credentialOf } from './device';
import { useServices } from './services';

const isAddress = (value: unknown): value is PushAddress =>
  typeof value === 'object' && value !== null && 'endpoint' in value && 'keys' in value;

/** Which address and code the server was last told, so it is only told again when one changes. */
const told = (address: PushAddress, saved: SavedPartner) =>
  JSON.stringify([address.endpoint, credentialOf(saved)]);

function useTell() {
  const { port, device } = useServices();
  return useCallback(
    async (saved: SavedPartner, address: PushAddress | null) => {
      const credential = credentialOf(saved);
      if (!credential) return;
      const answer = await port.setPush(credential, address);
      // A code that stopped working says so on its own screen.
      if ('error' in answer) return;
      const name = `pushed.${saved.partnerCode}`;
      device.write(name, address && told(address, saved));
    },
    [device, port],
  );
}

/** Reminders for this phone: whether they are on, and turning them on and off for every partner. */
export function usePush() {
  const { push, device } = useServices();
  const tell = useTell();
  const [isOn, setIsOn] = useState(() => isAddress(device.read('push')));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'refused' | 'failed' | null>(null);

  async function change(next: boolean) {
    if (!push || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      if (next) {
        const address = await push.turnOn();
        if (!address) {
          setProblem('refused');
          return;
        }
        for (const saved of device.saved()) await tell(saved, address);
        device.write('push', address);
      } else {
        for (const saved of device.saved()) await tell(saved, null);
        await push.turnOff();
        device.write('push', null);
      }
      setIsOn(next);
    } catch {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  }

  /** Before a partner is removed from this phone. If this doesn't get through, it is still removed. */
  function forget(saved: SavedPartner) {
    if (isOn) tell(saved, null).catch(() => undefined);
  }
  return { state: push?.state() ?? null, isOn, busy, problem, change, forget };
}

/** Turns reminders on for a partner opened, or given a new code, after they were turned on. */
export function usePushForNewPartners(): void {
  const { push, device } = useServices();
  const saved = useSyncExternalStore(device.subscribe, device.saved);
  const tell = useTell();
  useEffect(() => {
    const address = device.read('push');
    if (!push || !isAddress(address)) return;
    for (const partner of saved)
      if (device.read(`pushed.${partner.partnerCode}`) !== told(address, partner))
        tell(partner, address).catch(() => {
          // No connection. It is tried again the next time the app opens.
        });
  }, [device, push, saved, tell]);
}
