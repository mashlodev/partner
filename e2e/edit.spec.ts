import { check, expect, follow, h1, isPhone, openAs, press, test, visit } from './app';

test('Banker · edits a partner that has started', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await follow(page, 'Edit partner');
  await h1(page, 'Edit partner');
  await check(page);
  // What money has already moved under can be read here, not changed.
  await expect(page.getByText('Hand amount')).toBeVisible();
  await expect(page.getByLabel('Hand amount')).toHaveCount(0);

  await page.getByLabel('Partner name').fill('');
  await page.getByRole('button', { name: /^(Save|Done)/ }).click();
  await expect(page.getByLabel('Partner name')).toHaveAttribute('aria-invalid', 'true');
  await page.getByLabel('Partner name').fill('Head Office Partner');
  await page
    .getByRole('button', { name: /^(More|Increase|Later)/ })
    .last()
    .click();
  await check(page);
  await page.getByRole('button', { name: /^Save/ }).click();

  await visit(page, '/p/OFC4M8T/activity');
  await expect(page.getByText(/Head Office Partner/).first()).toBeVisible();
  await check(page);
  await visit(page, '/p/OFC4M8T');
  await h1(page, 'Head Office Partner');
});

test('Banker · changes the draw order after the start', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/edit');
  const slots = page.locator('[data-slot]');
  await expect(slots).toHaveCount(12);
  const nameIn = async (slot: number) =>
    (await slots
      .nth(slot - 1)
      .getByRole('button', { name: /^Move .*, slot/ })
      .getAttribute('aria-label'))!.replace(/^Move (.*), slot.*$/, '$1');
  const [moving, next] = [await nameIn(6), await nameIn(7)];
  // Someone who has drawn stays, so there is nothing to press.
  await expect(slots.first().getByRole('button')).toHaveCount(0);
  await expect(page.getByLabel('Why is the order changing?')).toHaveCount(0);

  const row = slots.nth(5);
  if (isPhone(page)) await press(row, /^Move .*, slot/);
  await press(row, `Move ${moving} down`);
  await expect(slots.nth(6)).toContainText(moving);
  await expect(slots.nth(5)).toContainText(next);
  await expect(slots.nth(6)).toContainText('Was February');
  await expect(slots.nth(6).getByRole('button', { name: `Move ${moving} down` })).toBeFocused();
  await check(page);

  const reason = page.getByLabel('Why is the order changing?');
  await press(page, 'Save changes');
  await expect(reason).toHaveAttribute('aria-invalid', 'true');
  await reason.fill('School fees are due');
  await press(page, 'Save changes');
  await expect(page).toHaveURL(/\/board$/);

  await visit(page, '/p/OFC4M8T/activity');
  await expect(page.getByText('You changed the draw order')).toBeVisible();
  await expect(page.getByText(/School fees are due/)).toBeVisible();
  await visit(page, '/p/OFC4M8T/edit');
  await expect(slots.nth(6)).toContainText(moving);
});

test('Banker · corrects a member’s name after the start', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/details/andre');
  await page.getByRole('button', { name: /^Edit/ }).click();
  const sheet = page.getByRole('dialog');
  await check(page);
  await sheet.getByLabel(/name/i).fill('Andre Thomson');
  await sheet.getByRole('button', { name: /^Save/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await visit(page, '/p/OFC4M8T/board');
  await expect(page.getByText('Andre Thomson').first()).toBeVisible();
});

test('a member can’t edit a partner', async ({ page }) => {
  await openAs(page, 'member');
  await visit(page, '/p/OFC4M8T/edit');
  await h1(page, 'For the banker');
  await visit(page, '/p/OFC4M8T/board');
  await expect(page.getByRole('link', { name: 'Edit partner' })).toHaveCount(0);
});
