import {
  check,
  closeReceipt,
  confirming,
  expect,
  follow,
  h1,
  hasSidePanel,
  inMain,
  isPhone,
  openAs,
  panel,
  press,
  receipt,
  test,
  visit,
} from './app';

test('Banker · set up a partner', async ({ page }) => {
  await page.goto('./');
  await follow(page, /^Start my own partner/);
  await h1(page, 'Start a partner');
  await press(page, 'Continue to terms');
  await expect(page.getByLabel('Partner name')).toHaveAttribute('aria-invalid', 'true');
  await check(page);
  await page.getByLabel('Partner name').fill('Church Partner');
  await page.getByLabel('Your full name').fill('Joy Francis');
  await press(page, 'Continue to terms');

  await h1(page, 'Set the terms');
  await check(page);
  for (let hands = 12; hands > 2; hands--) await press(page, /^Fewer|^Decrease|^Less/);
  await press(page, /^Banker’s fee/);
  await page.getByText('Fixed amount per draw').click();
  await expect(page.getByLabel('Amount from each pot')).toHaveValue('1,000');
  await check(page);
  await press(page, 'Done');
  await press(page, /^Draw order/);
  await check(page);
  await press(page, 'Done');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const lock = page.getByRole('switch', { name: 'Lock early draws' });
  await expect(lock).not.toBeChecked();
  expect(new URL(page.url()).search, 'the page reloaded').toBe('');
  await press(page, 'Continue to members');

  await h1(page, 'Members & draw order');
  await check(page);
  // Early draws are only locked if the banker turns that on, which they can still change here.
  const locks = page.getByText('Trusted members only');
  await expect(locks).toHaveCount(0);
  for (const count of [2, 0]) {
    await follow(inMain(page), 'Back');
    await h1(page, 'Set the terms');
    await lock.click();
    await check(page);
    await press(page, 'Continue to members');
    await h1(page, 'Members & draw order');
    await expect(locks).toHaveCount(count);
  }
  if (!hasSidePanel(page)) await press(page, 'Add member');
  const sheet = panel(page, 'Add a member');
  await sheet.getByLabel('Full name').fill('Winston Clarke');
  await check(page);
  await press(sheet, 'Add to slot 2');
  await expect(page.getByRole('dialog', { name: 'Winston is in slot 2' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Share on WhatsApp' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/\?text=Hi%20Winston/,
  );
  await check(page);
  await press(page, 'Done');
  await expect(page.getByText('2 of 2 hands filled')).toBeVisible();

  await press(page, 'Invite link');
  await expect(page.getByRole('dialog', { name: 'Invite link' })).toBeVisible();
  await check(page);
  await press(page, 'Close');

  await follow(page, 'Review partner');
  await h1(page, 'Review');
  await expect(page.getByText('Ready to start')).toBeVisible();
  await check(page);
  await press(page, 'Start partner');
  await expect(page.getByRole('dialog', { name: 'Save your banker key' })).toBeVisible();
  await check(page);
  await press(page, 'I’ve saved it. Go to the board');
  await h1(page, /throws$/);
  await check(page);
});

test('Banker · confirm and pay out, then the drawer confirms', async ({ page }) => {
  await openAs(page, 'banker');
  await follow(inMain(page), 'Board');
  await h1(page, 'December throws');
  await check(page);
  await press(page, 'Confirm throw from Andre Thompson');
  await expect(confirming(page, 'Andre Thompson')).toBeVisible();
  await check(page);
  await press(page, 'Confirm throw');
  await expect(confirming(page, 'Andre Thompson')).toHaveCount(0);
  await expect(page.getByText('J$90,000', { exact: true })).toBeVisible();

  await press(page, 'Confirm throw from Tashana Reid');
  await press(page, 'Reject');
  await press(page, 'Reject throw');
  await expect(page.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
  await check(page);
  await page.getByLabel('Reason').fill('No cash was handed over');
  await press(page, 'Reject throw');
  await expect(page.getByText('13 members · 0 to confirm')).toBeVisible();

  await page.getByLabel('Search members').fill('pearl');
  await expect(page.getByText('Showing 1 of 13')).toBeVisible();
  await page.getByLabel('Search members').fill('');
  await press(page, 'Record a throw');
  await check(page);
  await page.keyboard.press('Escape');

  await follow(page, isPhone(page) ? /^Draw Wed 30 Dec/ : 'Pay the draw');
  await h1(page, 'Pay the December draw');
  await check(page);
  await press(page, 'Pay it short');
  await expect(page.getByLabel('Why are you paying it short?')).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await page.getByLabel('Why are you paying it short?').fill('Three throws are still to come');
  await press(page, 'Pay it short');
  await receipt(page, 'Draw receipt');
  await check(page);
  if (!isPhone(page)) await closeReceipt(page);

  // Andre, on the same phone for the sake of the test.
  await visit(page, '/j/OFC4M8T-ANDRE4');
  await press(page, 'Yes, that’s me');
  await follow(page, 'Check my draw');
  await h1(page, 'Your draw');
  await check(page);
  await press(page, 'Something’s wrong');
  await page.getByLabel('Reason').fill('Only half arrived');
  await press(page, 'Tell Marcia');
  await expect(page.getByText(/Only half arrived/)).toBeVisible();
  await press(page, 'Yes, I got it');
  await receipt(page, 'Draw receipt');
  await expect(page.getByText('Received', { exact: true })).toBeVisible();
  await check(page);
});

test('Banker · a member who leaves has to be replaced', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await follow(page, 'Rushane Clarke');
  const member = (name: string) =>
    isPhone(page) ? h1(page, name) : expect(panel(page, name)).toBeVisible();
  await member('Rushane Clarke');
  await expect(page.getByRole('button', { name: /remove/i })).toHaveCount(0);
  await check(page);
  await press(page, /^Replace member/);
  await expect(page.getByText(/Rushane has paid in J\$20,000/)).toBeVisible();
  await check(page);
  await page.getByLabel('New member’s full name').fill('Simone Palmer');
  await page.getByLabel('Reason').fill('Rushane moved away');
  await press(page, 'Replace Rushane');
  await expect(page.getByRole('dialog', { name: 'Simone is in slot 9' })).toBeVisible();
  await press(page, 'Done');
  await member('Simone Palmer');
  await check(page);

  // Someone who has drawn can't be replaced, and the screen says why.
  await visit(page, '/p/OFC4M8T/board');
  await follow(page, 'Shanice Campbell');
  await expect(page.getByText(/They have already drawn/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Replace member/ })).toHaveCount(0);
});

test('Banker · codes: show the key, reset a member', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/codes');
  await h1(page, 'Codes & access');
  await expect(page.getByText('MBPA RTNE R234')).toHaveCount(0);
  await press(page, 'Show the banker key');
  await expect(page.getByText('MBPA RTNE R234')).toBeVisible();
  await check(page);
  await press(page, 'Reset Andre Thompson’s code');
  await check(page);
  await press(page, 'Reset the code');
  await expect(page.getByRole('dialog', { name: /Andre/ })).toContainText('Message preview');
  await press(page, 'Done');

  // The old code no longer works.
  await visit(page, '/j/OFC4M8T-ANDRE4');
  await h1(page, 'This link didn’t work');
});

test('Banker · on a new phone, with the key', async ({ page }) => {
  await visit(page, '/open-banker');
  await h1(page, 'Open as the banker');
  await page.getByLabel('Partner code').fill('OFC-4M8T');
  await page.getByLabel('Banker key').fill('MBPA-RTNE-R234');
  await check(page);
  await press(page, 'Open the banker view');
  await h1(page, 'Codes & access');
});

test('Banker · draw order by arrows and by dragging', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/new/3/OFC7Q2K');
  await h1(page, 'Members & draw order');
  await press(page, 'Approve Rushane Clarke');
  await expect(page.getByText('12 of 12 hands filled')).toBeVisible();
  // Wider than a phone, the list of members is also where the order is set.
  if (isPhone(page)) {
    await follow(page, 'Arrange order');
    await h1(page, 'Draw order');
    await check(page);
  }
  const row = (slot: number) => page.locator(`[data-slot="${slot}"]`);

  if (isPhone(page)) {
    await press(page, 'Move Andre Thompson, slot 5');
    await check(page);
  }
  await press(page, 'Move Andre Thompson down');
  await expect(row(6)).toContainText('Andre Thompson');
  await expect(page.getByRole('button', { name: 'Move Andre Thompson down' })).toBeFocused();

  const grip = page.getByRole('button', { name: /^Move Devon Edwards, slot/ });
  await grip.scrollIntoViewIfNeeded();
  await grip.hover();
  await page.mouse.down();
  const target = (await row(8).boundingBox())!;
  await page.mouse.move(target.x + target.width - 20, target.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect(row(8)).toContainText('Devon Edwards');

  if (isPhone(page)) await press(page, 'Save draw order');
  await h1(page, 'Members & draw order');
  await expect(page.getByRole('main')).toContainText(/08\s*AUG\s*Devon Edwards/i);
});
