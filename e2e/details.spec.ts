import { check, expect, follow, h1, openAs, press, test, visit } from './app';

test('Privacy · the notice says what is kept and that this is not a bank', async ({ page }) => {
  await page.goto('./');
  await follow(page, 'Privacy and terms');
  await h1(page, 'Privacy and terms');
  await expect(page.getByText('It never holds, sends or receives money.')).toBeVisible();
  await check(page);
  await visit(page, '/join/OFC7Q2K');
  await expect(page.getByRole('link', { name: 'privacy notice' })).toBeVisible();
  await check(page);
});

test('Member · deletes their phone number, and is told when the name can go', async ({ page }) => {
  await openAs(page, 'member');
  await visit(page, '/profile');
  await check(page);
  await page
    .getByRole('link', { name: /^My details in/ })
    .first()
    .click();
  await h1(page, 'My details');
  await expect(page.getByText(/name can be deleted once this partner ends/)).toBeVisible();
  await check(page);
  const button = page.getByRole('button', { name: 'Delete your phone number' });
  if (await button.isVisible()) {
    await button.click();
    await check(page);
    await press(page, 'Delete for good');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('None saved')).toBeVisible();
    await expect(button).toHaveCount(0);
  }
});

test('Banker · opens a member’s details, and a member can’t', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await visit(page, '/p/OFC4M8T/details/andre');
  await h1(page, /details$/);
  await check(page);
  await page.evaluate(() => {
    localStorage.clear();
  });
  await openAs(page, 'member');
  await visit(page, '/p/OFC4M8T/details/andre');
  await h1(page, 'Details not found');
});

test('Banker · a spare key gets a new banker key, once', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/codes');
  await h1(page, 'Codes & access');
  await press(page, 'Make a spare key');
  const sheet = page.getByRole('dialog', { name: 'Your spare key' });
  const spare = (await sheet.getByText(/^\w{4} \w{4} \w{4}$/).textContent()) ?? '';
  await check(page);
  await press(page, 'I’ve saved it');
  await expect(page.getByRole('button', { name: 'Make another spare key' })).toBeVisible();

  await visit(page, '/open-banker/OFC4M8T');
  await page.getByLabel('Banker key').fill(spare);
  await press(page, 'Open the banker view');
  await h1(page, 'Codes & access');
  await press(page, 'Show the banker key');
  await expect(page.getByText(spare)).toHaveCount(0);
  await expect(page.getByText('MBPA RTNE R234')).toHaveCount(0);
  await visit(page, '/p/OFC4M8T/activity');
  await expect(page.getByText(/A new banker key was made/)).toBeVisible();
  await check(page);
});

test('Lost key · the members see who is asking and one approves', async ({ page }) => {
  await openAs(page, 'member');
  await visit(page, '/open-banker/OFC4M8T');
  await follow(page, 'I’ve lost my banker key');
  await h1(page, 'Lost banker key');
  await check(page);
  await press(page, 'Ask my members');
  await h1(page, 'Waiting for your members');
  await expect(page.getByText(/^0 of \d+ approvals$/)).toBeVisible();
  const number = (await page.getByText(/^\d{4}$/).textContent()) ?? '';
  await check(page);

  await visit(page, '/p/OFC4M8T');
  await page.reload();
  await page.getByRole('button', { name: /Someone needs a new banker key/ }).click();
  await expect(page.getByRole('dialog')).toContainText(number);
  await check(page);
  await page.getByRole('button', { name: /^I spoke to .* Approve$/ }).click();
  await expect(page.getByText(/^You approved · 1 of/)).toBeVisible();

  // Coming back to the waiting screen carries on where it was.
  await visit(page, '/lost-key');
  await page.reload();
  await expect(page.getByText(/^1 of \d+ approvals$/)).toBeVisible();
});
