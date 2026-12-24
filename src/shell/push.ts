import type { PushAddress } from './dataPort';

/**
 * unsupported: this browser can't show reminders. install: an iPhone, where the app has to be on
 * the Home Screen first. blocked: turned off in the phone's own settings.
 */
export type PushState = 'unsupported' | 'install' | 'blocked' | 'ready';

export interface Push {
  readonly state: () => PushState;
  /** Asks the person, then returns where to send reminders. null if they said no. */
  readonly turnOn: () => Promise<PushAddress | null>;
  readonly turnOff: () => Promise<void>;
}

/** The browser wants the key as bytes, and it is written as base64url. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // An iPad says it is a Mac, but no Mac has a touch screen.
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches;

export function createPush(key: string): Push {
  const state = (): PushState => {
    const canPush = 'serviceWorker' in navigator && 'PushManager' in window;
    if (!canPush || !('Notification' in window))
      return isApplePhone() && !isInstalled() ? 'install' : 'unsupported';
    return Notification.permission === 'denied' ? 'blocked' : 'ready';
  };
  return {
    state,
    turnOn: async () => {
      if ((await Notification.requestPermission()) !== 'granted') return null;
      const { pushManager } = await navigator.serviceWorker.ready;
      const options = { userVisibleOnly: true, applicationServerKey: keyBytes(key) };
      const made = await pushManager.subscribe(options).catch(async () => {
        // Made with an older key. Only one can exist, so replace it.
        await (await pushManager.getSubscription())?.unsubscribe();
        return pushManager.subscribe(options);
      });
      const { endpoint, keys } = made.toJSON();
      const { p256dh, auth } = keys ?? {};
      if (!endpoint || !p256dh || !auth) throw new Error('The browser gave no address');
      return { endpoint, keys: { p256dh, auth } };
    },
    turnOff: async () => {
      const { pushManager } = await navigator.serviceWorker.ready;
      await (await pushManager.getSubscription())?.unsubscribe();
    },
  };
}
