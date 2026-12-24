// Turns reminders on for a Supabase project: npm run reminders:setup -- <project ref>
// Run it yourself. The keys it makes go straight to Supabase and are never shown or kept here.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { makeSecrets, senderSettings, timerSettings } from './reminders.ts';

const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};
const [ref = '', ...options] = process.argv.slice(2);
if (!/^[a-z]{20}$/.test(ref))
  stop('Give the project ref, the 20 letters in its address: npm run reminders:setup -- <ref>');

const secrets = makeSecrets();
const hide = (text: string) =>
  text.replaceAll(secrets.privateKey, '[hidden]').replaceAll(secrets.password, '[hidden]');

/** Runs a command without showing its output, unless it fails. */
function run(what: string, command: string, args: readonly string[]): string {
  const { status, stdout, stderr } = spawnSync(command, args, {
    encoding: 'utf8',
    env: { ...process.env, SUPABASE_YES: '1' },
  });
  if (status !== 0) stop(`${what} didn’t work:\n${hide(`${stdout}\n${stderr}`)}`);
  return stdout.trim();
}
const supabase = (what: string, ...args: string[]) => run(what, 'npx', ['supabase', ...args]);
const target = `--remote=${ref}`;

const site = run('Finding the site', 'gh', [
  ...['api', 'repos/{owner}/{repo}/pages'],
  ...['--jq', '.html_url'],
]);
const found = supabase(
  'Looking at the project',
  ...['db', 'query', target, '--read-only', '--output-format', 'json'],
  `select case when to_regproc('app.wake_reminders') is null then 'needs-migrations'
     when exists (select from vault.secrets where name = 'reminders_url') then 'already-on'
     else 'ready-to-set-up' end as state`,
);
if (found.includes('needs-migrations'))
  stop('That project doesn’t have the reminders migration yet. Apply the migrations first.');
if (found.includes('already-on') && !options.includes('--replace'))
  stop(
    'Reminders are already set up there. To replace the keys, add --replace. Everyone then has to turn reminders on again.',
  );
if (!/already-on|ready-to-set-up/.test(found)) stop('The project gave an answer this can’t read.');

console.log(`This will:
  1. put the send-reminders function on the project ${ref}
  2. save new keys there, and a password for its timer
  3. save the public key in this repository’s Actions variables, for the app at ${site}`);
const ask = createInterface({ input: process.stdin, output: process.stdout });
const answer = await ask.question('Type the project ref again to go ahead: ');
ask.close();
if (answer.trim() !== ref) stop('Stopped. Nothing was changed.');

// Only this user can read the folder, and it is gone when this ends.
const folder = mkdtempSync(join(tmpdir(), 'reminders-'));
process.on('exit', () => {
  rmSync(folder, { recursive: true, force: true });
});
const file = (name: string, text: string) => {
  const path = join(folder, name);
  writeFileSync(path, text, { mode: 0o600 });
  return path;
};
const url = `https://${ref}.supabase.co/functions/v1/send-reminders`;

// The timer comes last on the server, so it never wakes a sender that isn't ready.
supabase(
  'Saving the keys',
  ...['secrets', 'set', target, '--env-file', file('sender.env', senderSettings(secrets, site))],
);
supabase('Adding the function', 'functions', 'deploy', 'send-reminders', target, '--use-api');
supabase(
  'Setting the timer',
  ...['db', 'query', target, '--file', file('timer.sql', timerSettings(url, secrets.password))],
);
run('Saving the public key', 'gh', [
  ...['variable', 'set', 'VITE_VAPID_PUBLIC_KEY', '--body', secrets.publicKey],
]);
console.log('Done. Reminders appear in the app the next time it is deployed.');
