import {
  check,
  confirming,
  expect,
  h1,
  hasSidePanel,
  inMain,
  isDesktop,
  isPhone,
  openAs,
  panel,
  press,
  test,
  visit,
} from './app';

test('Layout · one way to get around at each width', async ({ page }) => {
  await openAs(page, 'member');
  const nav = page.getByRole('navigation');
  await expect(nav.locator('[aria-current=page]')).toHaveText('Home');
  // The sidebar lists partners by name. A rail and the bottom tabs have no room to.
  await expect(nav.getByText('Family Pardna')).toHaveCount(isDesktop(page) ? 1 : 0);
  const box = (await nav.first().boundingBox())!;
  const { width, height } = page.viewportSize()!;
  if (isPhone(page)) expect(box.y).toBeGreaterThan(height / 2);
  else expect(box.x + box.width).toBeLessThan(width / 4);
});

test('Layout · search on Home finds partners and members', async ({ page }) => {
  test.skip(!isDesktop(page), 'Only a desktop has the search');
  await openAs(page, 'member');
  await page.keyboard.press('/');
  const search = page.getByLabel('Search partners or members');
  await expect(search).toBeFocused();
  await search.fill('pearl');
  await expect(
    inMain(page)
      .getByText(/Pearl Johnson/)
      .first(),
  ).toBeVisible();
  await check(page);
  await search.fill('nobody at all');
  await expect(page.getByText('No partner or member has that name.')).toBeVisible();
});

test('Layout · a throw can be linked to, refreshed and closed', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  const open = page.getByRole('button', { name: 'Confirm throw from Andre Thompson' });
  await open.click();
  await expect(page).toHaveURL(/\/board\/throw\//);
  await page.reload();
  const throwPanel = confirming(page, 'Andre Thompson');
  await expect(throwPanel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(throwPanel).toHaveCount(0);
  await expect(page).toHaveURL(/\/board$/);

  // The back button closes it as well, and focus goes back to where it was opened.
  await open.click();
  await expect(throwPanel).toBeVisible();
  await page.goBack();
  await expect(throwPanel).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('Layout · beside a panel, the board still works, and Enter confirms', async ({ page }) => {
  test.skip(!hasSidePanel(page), 'On anything narrower the panel is a dialog');
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await expect(panel(page, 'Select a throw to confirm')).toBeVisible();
  await press(page, 'Confirm throw from Andre Thompson');
  await press(page, 'Confirm throw from Tashana Reid');
  await expect(panel(page, 'Confirm throw')).toContainText('Tashana Reid');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(page.getByText('13 members · 1 to confirm')).toBeVisible();
  await expect(panel(page, 'Select a throw to confirm')).toBeVisible();
});

test('Layout · turning a tablet keeps what was typed', async ({ page }) => {
  test.skip(isPhone(page) || isDesktop(page), 'Only tablets turn between these layouts');
  await openAs(page, 'banker');
  await visit(page, '/new/3/OFC7Q2K/add/10');
  await h1(page, 'Members & draw order');
  await visit(page, '/p/OFC4M8T/board');
  await page.getByLabel('Search members').fill('pearl');
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: height, height: width });
  await expect(page.getByLabel('Search members')).toHaveValue('pearl');
  await expect(page.getByText('Showing 1 of 13')).toBeVisible();
  await check(page);
});
