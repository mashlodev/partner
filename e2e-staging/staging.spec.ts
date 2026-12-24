import { randomUUID } from 'node:crypto';
import { type Page, expect, test } from '@playwright/test';
import { loadEnv } from 'vite';
import { h1, follow, press, visit } from '../e2e/app';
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

test('a banker and a member, each on their own phone', async ({ page, browser, baseURL }) => {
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
  // Early slots only go to trusted members unless this is off.
  await press(page, /^Draw order/);
  await page.getByRole('switch', { name: 'Lock early draws' }).click();
  await press(page, 'Done');
  await press(page, 'Continue to members');
  await h1(page, 'Members & draw order');
  await press(page, 'Add member');
  const sheet = page.getByRole('dialog');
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

  // Winston, on another phone.
  const other = await browser.newContext({ ...(baseURL !== undefined && { baseURL }) });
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
  await h1(winston, 'Receipt');
  await expect(winston.getByText('Pending', { exact: true })).toBeVisible();

  await page.reload();
  await press(page, 'Confirm throw from Winston Clarke');
  await press(page, 'Confirm throw');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await winston.reload();
  await expect(winston.getByText('Pending', { exact: true })).toHaveCount(0);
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
