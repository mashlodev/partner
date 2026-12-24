import { generateKeyPairSync, randomBytes } from 'node:crypto';

export interface Secrets {
  /** Goes into the app. Phones use it to check who a reminder is from. */
  readonly publicKey: string;
  readonly privateKey: string;
  /** Lets only the database's timer wake the sender. */
  readonly password: string;
}

export function makeSecrets(): Secrets {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const { x = '', y = '', d = '' } = privateKey.export({ format: 'jwk' });
  const point = [Buffer.of(4), Buffer.from(x, 'base64url'), Buffer.from(y, 'base64url')];
  return {
    publicKey: Buffer.concat(point).toString('base64url'),
    privateKey: d,
    password: randomBytes(32).toString('hex'),
  };
}

/** The sender's settings, as a file for "supabase secrets set". */
export const senderSettings = (secrets: Secrets, contact: string) =>
  [
    `VAPID_PUBLIC_KEY=${secrets.publicKey}`,
    `VAPID_PRIVATE_KEY=${secrets.privateKey}`,
    `REMINDERS_PASSWORD=${secrets.password}`,
    `REMINDERS_CONTACT=${contact}`,
    '',
  ].join('\n');

const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** Puts what the timer needs in the vault, replacing anything there. Returns nothing to print. */
export const timerSettings = (url: string, password: string) => `do $setup$
begin
  delete from vault.secrets where name in ('reminders_url', 'reminders_password');
  perform vault.create_secret(${quoted(url)}, 'reminders_url');
  perform vault.create_secret(${quoted(password)}, 'reminders_password');
end $setup$;
`;
