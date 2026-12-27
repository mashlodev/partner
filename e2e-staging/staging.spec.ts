import { randomUUID } from 'node:crypto';
import { type Page, expect, test } from '@playwright/test';
import { loadEnv } from 'vite';
import { confirming, follow, h1, inMain, panel, press, receipt, visit } from '../e2e/app';
import { OFFICE_TERMS } from '../src/core/sample/officePartner';
import type { PortFailure } from '../src/shell/dataPort';
import { createSupabaseAdapter } from '../src/shell/supabaseAdapter';

const env = loadEnv('staging', process.cwd());
const url = env.VITE_SUPABASE_URL ?? '';
const key = env.VITE_SUPABASE_ANON_KEY ?? '';
const phone = () => createSupabaseAdapter({ url, key, deviceId: randomUUID() });

function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  return problems;
}

test('a banker on a desktop and a member on a phone', async ({ page, browser, baseURL }) => {
  const problems = watch(page);
  await page.goto('./');
  await h1(page, 'Partner');
  await expect(page.getByText('Sample data')).toHaveCount(0);
  await follow(page, /^Start my own partner/);
  await page.getByLabel('Partner name').fill('Staging Test');
  await page.getByLabel('Your full name').fill('Joy Francis');
  await press(page, 'Continue to terms');
  await h1(page, 'Set the terms');
  for (let hands = 12; hands > 2; hands--) await press(page, /^Fewer|^Decrease|^Less/);
  await press(page, 'Continue to members');
  await h1(page, 'Members & draw order');
  const sheet = panel(page, 'Add a member');
  await sheet.getByLabel('Full name').fill('Winston Clarke');
  await press(sheet, 'Add to slot 2');
  const share = page.getByRole('link', { name: 'Share on WhatsApp' });
  const message = decodeURIComponent((await share.getAttribute('href')) ?? '');
  const path = /#(\/j\/[A-Z0-9-]+)/.exec(message)?.[1] ?? '';
  expect(path).not.toBe('');
  await press(page, 'Done');
  await follow(page, 'Review partner');
  await press(page, 'Start partner');
  await press(page, 'I’ve saved it. Go to the board');
  await h1(page, /throws$/);

  // Winston, on a phone of their own.
  const other = await browser.newContext({
    ...(baseURL !== undefined && { baseURL }),
    viewport: { width: 390, height: 844 },
  });
  const winston = await other.newPage();
  const theirs = watch(winston);
  await visit(winston, path);
  await h1(winston, 'Hi Winston, is this you?');
  await press(winston, 'Yes, that’s me');
  await h1(winston, 'Staging Test');
  await winston.goto('./');
  await winston.reload();
  await follow(winston, 'Throw');
  await press(winston, 'Send to banker to confirm');
  await receipt(winston, 'Receipt');
  await expect(winston.getByText('Pending', { exact: true })).toBeVisible();

  await page.reload();
  await press(page, 'Confirm throw from Winston Clarke');
  await press(page, 'Confirm throw');
  await expect(confirming(page, 'Winston Clarke')).toHaveCount(0);
  await winston.reload();
  await expect(winston.getByText('Pending', { exact: true })).toHaveCount(0);

  // The banker changes the name and the days of grace, and the member sees both.
  await follow(inMain(page), 'Edit partner');
  await page.getByLabel('Partner name').fill('Staging Test Renamed');
  await page
    .getByRole('button', { name: /^(More|Increase|Later)/ })
    .last()
    .click();
  await expect(page.getByText(/Members are asked to accept the new days/)).toBeVisible();
  await press(page, 'Save changes');
  await h1(page, /throws$/);
  await visit(winston, `/p/${path.split('/')[2]?.split('-')[0] ?? ''}`);
  await winston.reload();
  await h1(winston, 'Staging Test Renamed');
  const accept = winston.getByRole('button', { name: 'Accept the terms' });
  await accept.click();
  await expect(accept).toHaveCount(0);

  // Then who draws when. Winston is asked again, and sees why.
  await follow(inMain(page), 'Edit partner');
  await press(page, 'Move Winston Clarke up');
  await page.getByLabel('Why is the order changing?').fill('Needs it sooner');
  await press(page, 'Save changes');
  await h1(page, /throws$/);
  await winston.reload();
  await expect(accept).toBeVisible();
  await visit(winston, `/p/${path.split('/')[2]?.split('-')[0] ?? ''}/activity`);
  await expect(winston.getByText(/changed the draw order/)).toBeVisible();
  await expect(winston.getByText(/Needs it sooner/)).toBeVisible();
  expect([...problems, ...theirs]).toEqual([]);
  await other.close();
});

test('quick answers, wrong codes, the ten-minute wait and closed tables', async () => {
  const banker = phone();
  const made = await banker.createPartner(randomUUID(), OFFICE_TERMS, { name: 'Test', halves: 2 });
  if ('error' in made) throw new Error(made.error.code);
  expect(await banker.getBoard(made)).toHaveProperty('viewer.role', 'banker');

  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    const before = performance.now();
    await banker.previewPartner(made.partnerCode);
    times.push(performance.now() - before);
  }
  times.sort((a, b) => a - b);
  console.log(`median ${times[10]?.toFixed(0)} ms, 19th of 20 ${times[18]?.toFixed(0)} ms`);
  expect(times[18]).toBeLessThan(1000);

  const guesser = phone();
  const wrong = { partnerCode: made.partnerCode, memberCode: 'AAAAAA' };
  const codes: (string | undefined)[] = [];
  for (let i = 0; i < 3; i++)
    codes.push(((await guesser.getBoard(wrong)) as Partial<PortFailure>).error?.code);
  expect(codes).toEqual(['CODE_NOT_RECOGNISED', 'CODE_NOT_RECOGNISED', 'TOO_MANY_TRIES']);
  // Even the right key has to wait on that phone.
  expect(await guesser.getBoard(made)).toHaveProperty('error.code', 'TOO_MANY_TRIES');

  for (const profile of ['public', 'app'])
    for (const table of ['partners', 'members', 'member_codes', 'throws']) {
      const answer = await fetch(`${url}/rest/v1/${table}`, {
        headers: { apikey: key, 'accept-profile': profile },
      });
      expect(answer.status, `${profile}.${table}`).toBeGreaterThanOrEqual(400);
    }
});

test('a lost key, deleted details and reminders', async () => {
  const ok = async <T extends object>(result: Promise<T>) => {
    const answer = await result;
    if ('error' in answer) throw new Error(JSON.stringify(answer.error));
    return answer as Exclude<T, PortFailure>;
  };
  const code = async (result: Promise<object>) =>
    ((await result) as Partial<PortFailure>).error?.code;
  const first = phone();
  const made = await ok(
    first.createPartner(randomUUID(), OFFICE_TERMS, { name: 'Test Banker', halves: 2 }),
  );
  const { partnerCode } = made;
  const add = async (memberId: string) => {
    const sent = await ok(
      first.send(made, randomUUID(), {
        type: 'add-member',
        memberId,
        name: `Test ${memberId}`,
        phone: '876 555 0100',
        halves: 2,
        hasApp: true,
      }),
    );
    const port = phone();
    const who = { partnerCode, memberCode: sent.memberCode ?? '' };
    await ok(port.getBoard(who));
    return { port, who };
  };
  const one = await add('one');
  const two = await add('two');

  // The spare key replaces the key, once.
  const { spareKey } = await ok(first.makeSpareKey(made, randomUUID()));
  const second = phone();
  const swapped = await ok(second.useSpareKey(randomUUID(), partnerCode, spareKey));
  expect(await code(first.getBoard(made))).toBe('CODE_RESET');
  expect(await code(phone().useSpareKey(randomUUID(), partnerCode, spareKey))).toBeDefined();

  // Then the members replace that one.
  const third = phone();
  const asking = randomUUID();
  const { number, needed } = await ok(third.askForKey(asking, partnerCode));
  expect(needed).toBe(2);
  await ok(one.port.answerKeyRequest(one.who, number));
  expect(await ok(third.collectKey(asking, partnerCode))).toMatchObject({ approvals: 1 });
  await ok(two.port.answerKeyRequest(two.who, number));
  const given = await ok(third.collectKey(asking, partnerCode));
  if (!('bankerKey' in given)) throw new Error('No key');
  expect(await code(second.getBoard({ partnerCode, ...swapped }))).toBe('CODE_RESET');
  await ok(third.getBoard({ partnerCode, bankerKey: given.bankerKey }));

  const { board } = await ok(
    one.port.send(one.who, randomUUID(), { type: 'delete-phone', memberId: 'one' }),
  );
  expect(board.partner.members.find((m) => m.id === 'one')?.phone).toBeUndefined();

  // A made-up address, turned off again at once. Nothing is sent to it.
  const address = {
    endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
    keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) },
  };
  expect(await ok(one.port.setPush(one.who, address))).toEqual({ on: true });
  expect(await ok(one.port.setPush(one.who, null))).toEqual({ on: false });
  for (const name of ['take_notices', 'drop_push']) {
    const answer = await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: name === 'drop_push' ? '{"p_endpoints":[]}' : '{}',
    });
    expect(answer.status, name).toBeGreaterThanOrEqual(400);
  }
});
