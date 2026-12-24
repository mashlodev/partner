import { randomUUID } from 'node:crypto';
import { dataPortContract } from '../../src/shell/dataPort.contract';
import { createSupabaseAdapter } from '../../src/shell/supabaseAdapter';
import { API_URL, PUBLIC_KEY } from './database';

dataPortContract('The Supabase adapter', () => {
  let minutes = 0;
  // A network of its own, because the limits count requests from each address.
  const network = randomUUID();
  return {
    phone: (deviceId) =>
      createSupabaseAdapter({
        url: API_URL,
        key: PUBLIC_KEY,
        // The database keeps what earlier runs sent, so these must be new each time.
        deviceId: `${network} ${deviceId}`,
        fetch: (url, init) => {
          const headers = new Headers(init?.headers);
          headers.set('cf-connecting-ip', network);
          headers.set('x-test-clock', new Date(Date.UTC(2026, 11, 23, 17, minutes)).toISOString());
          return fetch(url, { ...init, headers });
        },
      }),
    wait: (more) => {
      minutes += more;
    },
  };
});
