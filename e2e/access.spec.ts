import {
  check,
  confirming,
  expect,
  h1,
  hasSidePanel,
  isDesktop,
  openAs,
  panel,
  tabTo,
  test,
  visit,
} from './app';

test('Keyboard only · open with codes', async ({ page }) => {
  await page.goto('./');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await tabTo(page, page.getByRole('link', { name: /^Open a partner I’m in/ }));
  await page.keyboard.press('Enter');
  // A desktop asks for both codes on one screen.
  await h1(page, isDesktop(page) ? 'Open a partner' : 'Enter the partner code');
  await expect(page.getByRole('main')).toBeFocused();
  await tabTo(page, page.getByLabel('Partner code'));
  await page.keyboard.type('OFC7Q2K');
  await expect(page.getByText('Office Partner 2027')).toBeVisible();
  if (!isDesktop(page)) {
    await page.keyboard.press('Enter');
    await h1(page, 'Enter your member code');
  }
  await tabTo(page, page.getByLabel('Member code'));
  await page.keyboard.type('K7M42Q');
  await expect(page.getByText('You’re Devon Edwards')).toBeVisible();
  await page.keyboard.press('Enter');
  await h1(page, 'Office Partner 2027');
});

test('Keyboard only · add a member and share their code', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/new/3/OFC7Q2K');
  const add = page.getByRole('button', { name: 'Add member' });
  // With room for it, the form is always there beside the list.
  const isBeside = hasSidePanel(page);
  await tabTo(page, add);
  await page.keyboard.press('Enter');
  const sheet = panel(page, 'Add a member');
  if (isBeside) await expect(sheet.getByLabel('Full name')).toBeFocused();
  await tabTo(page, sheet.getByLabel('Full name'));
  await page.keyboard.type('Simone Palmer');
  // Focus goes round inside the sheet, never to the page behind.
  for (let i = 0; i < 20 && !isBeside; i++) {
    await page.keyboard.press('Tab');
    expect(
      await page.evaluate(
        () =>
          document.activeElement === document.body || !!document.activeElement?.closest('dialog'),
      ),
    ).toBe(true);
  }
  await tabTo(page, sheet.getByRole('button', { name: 'Add to slot 10' }));
  await page.keyboard.press('Enter');
  const share = page.getByRole('dialog', { name: 'Simone is in slot 10' });
  await expect(share).toBeVisible();
  await tabTo(page, share.getByRole('link', { name: 'Share on WhatsApp' }));
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  if (isBeside) await expect(sheet.getByLabel('Full name')).toHaveValue('');
  else await expect(add).toBeFocused();
});

test('Keyboard only · confirm a throw', async ({ page }) => {
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await tabTo(page, page.getByRole('button', { name: 'Confirm throw from Andre Thompson' }));
  await page.keyboard.press('Enter');
  await tabTo(
    page,
    confirming(page, 'Andre Thompson').getByRole('button', { name: 'Confirm throw' }),
  );
  await page.keyboard.press('Enter');
  await expect(confirming(page, 'Andre Thompson')).toHaveCount(0);
  await expect(page.getByText('13 members · 1 to confirm')).toBeVisible();
  // The button that opened the sheet is gone, so focus must not be lost with it.
  await expect(page.getByRole('main')).toBeFocused();
});

const SCREENS = [
  '/',
  '/partners',
  '/profile',
  '/open',
  '/open/OFC7Q2K',
  '/open-banker',
  '/join/OFC7Q2K',
  '/new/1',
  '/new/2/OFC7Q2K',
  '/new/3/OFC7Q2K',
  '/arrange/OFC7Q2K',
  '/new/4/OFC7Q2K',
  '/p/OFC4M8T',
  '/p/OFC4M8T/board',
  '/p/OFC4M8T/pay',
  '/p/OFC4M8T/edit',
  '/p/OFC4M8T/codes',
  '/p/OFC4M8T/activity',
];

test('every screen still fits with text at 200%', async ({ page }) => {
  await openAs(page, 'banker');
  await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
  for (const path of SCREENS) {
    await page.evaluate((hash) => {
      location.hash = hash;
    }, path);
    await expect(page).toHaveURL(new RegExp(`#${path}$`));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Two frames, so the screen being left has gone and the new one's slide has begun.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    await check(page);
  }
});

test('reduced motion turns every movement off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openAs(page, 'banker');
  await visit(page, '/p/OFC4M8T/board');
  await page.getByRole('button', { name: 'Record a throw' }).click();
  await expect(panel(page, 'Record a throw')).toBeVisible();
  const moving = await page.evaluate(
    () =>
      document.getAnimations().filter((a) => Number(a.effect?.getTiming().duration ?? 0) > 1)
        .length,
  );
  expect(moving).toBe(0);
});

test('high contrast mode keeps the current tab and its icon visible', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openAs(page, 'banker');
  // axe can't be used here: it reads the page's own colours, not the ones this mode puts on screen.
  const [tab, icon, idle] = await page.evaluate(() => {
    const current = document.querySelector('nav [aria-current]')!;
    const colour = (element: Element) => getComputedStyle(element).backgroundColor;
    return [
      colour(current),
      colour(current.querySelector('[data-icon]')!),
      colour(document.querySelector('nav a:not([aria-current])')!),
    ];
  });
  expect(icon).not.toBe(tab);
  expect(tab).not.toBe(idle);
  await expect(page.getByRole('navigation').locator('[aria-current]').first()).toHaveCSS(
    'color',
    icon,
  );
});
