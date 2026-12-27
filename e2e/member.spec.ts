import {
  check,
  closeReceipt,
  expect,
  follow,
  h1,
  inMain,
  isDesktop,
  isPhone,
  openAs,
  press,
  receipt,
  test,
  viewAs,
  visit,
} from './app';

test('Member · everyday: throw, receipt, swap and activity', async ({ page }) => {
  await page.goto('./');
  await h1(page, 'Partner');
  await check(page);
  await viewAs(page, 'member');
  await expect(page.getByText('Due Mon 28 Dec · 5 days left')).toBeVisible();
  await check(page);

  // Three taps from Home: Throw, then Send.
  await follow(page, 'Throw');
  await h1(page, 'Throw for December');
  await check(page);
  await press(page, 'Send to banker to confirm');
  await receipt(page, 'Receipt');
  await expect(page.getByRole('heading', { name: 'Sent to Marcia' })).toBeVisible();
  await expect(page.getByText('Pending', { exact: true }).last()).toBeVisible();
  await check(page);
  await closeReceipt(page);
  if (isPhone(page)) await h1(page, 'Good evening');
  await visit(page, '/');

  await follow(inMain(page), /^Office Partner Member/);
  await h1(page, 'Office Partner');
  await check(page);
  await press(page, 'Full schedule');
  await expect(page.getByRole('dialog', { name: 'Draw schedule' })).toBeVisible();
  await check(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Full schedule' })).toBeFocused();

  await follow(inMain(page), 'Swap draw');
  await h1(page, 'Swap your draw');
  await check(page);
  await page.getByText('Devon Edwards · slot 06').click();
  await press(page, 'Send swap request');
  await expect(page.getByLabel('Reason')).toHaveAccessibleDescription(/reason/i);
  await page.getByLabel('Reason').fill('School fees are due in February');
  await press(page, 'Send swap request');
  await h1(page, 'Office Partner');
  await expect(page.getByText('“School fees are due in February”')).toBeVisible();
  await check(page);

  await follow(page.getByRole('navigation'), 'Activity');
  await h1(page, 'Activity');
  await expect(page.getByText(/recorded a throw/).first()).toBeVisible();
  await check(page);
  await page.getByRole('radio', { name: 'Draws' }).check();
  await expect(page.getByText(/paid out a draw/).first()).toBeVisible();
});

test('Member · join from an invite', async ({ page }) => {
  await visit(page, '/join/OFC7Q2K');
  await h1(page, 'Office Partner 2027');
  await check(page);
  await press(page, 'Accept terms & ask to join');
  await expect(page.getByLabel('Your full name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Your full name').fill('Simone Palmer');
  await press(page, 'Accept terms & ask to join');
  await expect(page.getByRole('dialog', { name: 'Marcia has your request' })).toBeVisible();
  await check(page);
  await press(page, 'Done');
  await h1(page, 'Office Partner 2027');
  await expect(page.getByText(/Marcia has to approve you/)).toBeVisible();
  await check(page);
});

test('Member · open with codes, with a wrong code first', async ({ page }) => {
  await page.goto('./');
  await follow(page, /^Open a partner I’m in/);
  await h1(page, isDesktop(page) ? 'Open a partner' : 'Enter the partner code');
  await check(page);
  // Spaces, dashes and small letters are all fine.
  await page.getByLabel('Partner code').fill('ofc 7q2k');
  await expect(page.getByText('Office Partner 2027')).toBeVisible();
  await expect(page.getByText('Kemar Williams')).toHaveCount(0);
  await check(page);
  if (!isDesktop(page)) {
    await press(page, 'Continue');
    await h1(page, 'Enter your member code');
  }
  await page.getByLabel('Member code').fill('K7M42R');
  await expect(page.getByLabel('Member code')).toHaveAccessibleDescription(/2 tries left/);
  await expect(page.getByRole('link', { name: 'Ask Marcia for my code' })).toBeVisible();
  await check(page);
  await page.getByLabel('Member code').fill('K7M-42Q');
  await expect(page.getByText('You’re Devon Edwards')).toBeVisible();
  await check(page);
  await press(page, 'Open my partner');
  await h1(page, 'Office Partner 2027');
  await check(page);
  await press(page, 'Accept the terms');
  await expect(page.getByRole('button', { name: 'Accept the terms' })).toHaveCount(0);

  // Remembered next time, without the codes.
  await page.goto('./');
  await page.reload();
  await h1(page, 'Good evening');
});

test('three wrong member codes make the phone wait', async ({ page }) => {
  await visit(page, '/open/OFC7Q2K');
  for (const code of ['K7M42R', 'K7M42T', 'K7M42W']) {
    await page.getByLabel('Member code').fill('');
    await page.getByLabel('Member code').fill(code);
    await expect(page.getByLabel('Member code')).toHaveAttribute('aria-invalid', 'true');
  }
  await expect(page.getByLabel('Member code')).toHaveAccessibleDescription(
    /Too many wrong tries. You can try again at/,
  );
  await check(page);
});

test('Member · personal link', async ({ page }) => {
  await visit(page, '/j/OFC7Q2K-K7M42Q');
  await h1(page, 'Hi Devon, is this you?');
  await check(page);
  await follow(page, 'This isn’t me');
  await h1(page, isDesktop(page) ? 'Open a partner' : 'Enter your member code');
  await visit(page, '/j/OFC7Q2K-K7M42Q');
  await press(page, 'Yes, that’s me');
  await h1(page, 'Office Partner 2027');

  await visit(page, '/j/OFC7Q2K-K7M42R');
  await h1(page, 'This link didn’t work');
  await check(page);
});

test('Home · your roles, and removing a partner', async ({ page }) => {
  await openAs(page, 'member');
  await follow(inMain(page), /^Office Partner Member/);
  await h1(page, 'Office Partner');
  await page.getByRole('main').getByRole('link', { name: 'Home' }).click();
  await follow(inMain(page), /^Family Pardna Banker/);
  await h1(page, 'December throws');
  await check(page);
  await visit(page, '/');
  await page
    .getByRole('link', { name: /^Open with a code/ })
    .first()
    .click();
  await h1(page, isDesktop(page) ? 'Open a partner' : 'Enter the partner code');
  await visit(page, '/');
  await page
    .getByRole('link', { name: /^Start a partner/ })
    .first()
    .click();
  await h1(page, 'Start a partner');

  await visit(page, '/partners');
  await h1(page, 'Your partners');
  await check(page);
  await visit(page, '/profile');
  await h1(page, 'Profile');
  await check(page);
  await press(page, 'Remove Office Partner 2027 from this phone');
  await check(page);
  await press(page, 'Remove from this phone');
  await expect(page.getByText('Office Partner 2027')).toHaveCount(0);
});

test('a member can read the board but not change it, or see phone numbers', async ({ page }) => {
  await openAs(page, 'member');
  await visit(page, '/p/OFC4M8T/board');
  await h1(page, 'December throws');
  await check(page);
  await expect(page.getByRole('button', { name: /^Confirm/ })).toHaveCount(0);
  await expect(page.getByText(/876/)).toHaveCount(0);
  for (const path of ['/p/OFC4M8T/codes', '/p/OFC4M8T/member/andre']) {
    await visit(page, path);
    await h1(page, 'For the banker');
  }
});
