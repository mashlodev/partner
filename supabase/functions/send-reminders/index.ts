// Woken every ten minutes by the database's timer. Runs on Supabase, not on phones.
import { timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { generateRequestDetails } from 'npm:web-push@4.0.0';
import { run } from './run.ts';

declare const Deno: {
  readonly env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

function setting(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const isSame = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
};

Deno.serve(async (request) => {
  const password = request.headers.get('x-reminders-password') ?? '';
  if (!isSame(password, setting('REMINDERS_PASSWORD'))) return new Response('No', { status: 401 });

  const key = setting('SUPABASE_SERVICE_ROLE_KEY');
  const vapidDetails = {
    subject: setting('REMINDERS_CONTACT'),
    publicKey: setting('VAPID_PUBLIC_KEY'),
    privateKey: setting('VAPID_PRIVATE_KEY'),
  };
  const counts = await run({
    call: async (name, values) => {
      const answer = await fetch(`${setting('SUPABASE_URL')}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: key,
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(values),
      });
      if (!answer.ok) throw new Error(`${name} answered ${String(answer.status)}`);
      return answer.status === 204 ? null : ((await answer.json()) as unknown);
    },
    send: async (address, message) => {
      const { endpoint, method, headers, body } = generateRequestDetails(
        address,
        JSON.stringify(message),
        // A reminder that can't be delivered within a day is out of date.
        { vapidDetails, TTL: 86_400, urgency: 'normal' },
      );
      const answer = await fetch(endpoint, { method, headers, body });
      await answer.body?.cancel();
      return answer.status;
    },
    pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  });
  console.log(JSON.stringify(counts));
  return Response.json(counts);
});
