import AxeBuilder from '@axe-core/playwright';
import { type Locator, type Page, test as base, expect } from '@playwright/test';
import { DEMO_BANKER, DEMO_MEMBER } from '../src/shell/demo';
import { SERVER, sampleServer } from './server';

/** Fails a test on any error, failed request or request to another site. */
export const test = base.extend<{ problems: string[]; server: undefined }>({
  // With E2E_SERVER set, the same tests run on the local database instead of the demo.
  server: [
    async ({ page }, use) => {
      if (SERVER) await sampleServer(page);
      await use(undefined);
      // A board may still be on its way when the test ends.
      if (SERVER) await page.unrouteAll({ behavior: 'ignoreErrors' });
    },
    { auto: true },
  ],
  problems: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.message));
      page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
      page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
      page.on('request', (r) => {
        const url = new URL(r.url());
        if (
          url.protocol.startsWith('http') &&
          ![new URL(baseURL!).origin, SERVER].includes(url.origin)
        )
          problems.push(`outside request: ${url.origin}`);
      });
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const h1 = (page: Page, name: string | RegExp) =>
  expect(
    page.getByRole('heading', { level: 1, name, exact: typeof name === 'string' }),
  ).toBeVisible();

export const press = (within: Page | Locator, name: string | RegExp) =>
  within.getByRole('button', { name, exact: typeof name === 'string' }).click();
export const follow = (within: Page | Locator, name: string | RegExp) =>
  within.getByRole('link', { name, exact: typeof name === 'string' }).click();

const widthOf = (page: Page) => page.viewportSize()!.width;
export const isPhone = (page: Page) => widthOf(page) < 768;
/** Panels are part of the page from here up, and dialogs on anything narrower. */
export const hasSidePanel = (page: Page) => widthOf(page) >= 1024;
export const isDesktop = (page: Page) => widthOf(page) >= 1280;
export const inMain = (page: Page) => page.getByRole('main');

/** A panel beside the content, or the dialog that stands in for it on a smaller screen. */
export const panel = (page: Page, name?: string | RegExp) =>
  page.getByRole(hasSidePanel(page) ? 'region' : 'dialog', name === undefined ? {} : { name });
/** The throw being confirmed. A phone's sheet is named after the person. */
export const confirming = (page: Page, person: string) =>
  panel(page, isPhone(page) ? person : 'Confirm throw');

/** A receipt fills a phone's screen, and opens over the page on anything wider. */
export const receipt = (page: Page, name: string) =>
  isPhone(page) ? h1(page, name) : expect(page.getByRole('dialog', { name })).toBeVisible();
export const closeReceipt = (page: Page) =>
  isPhone(page) ? follow(page, 'Close') : press(page.getByRole('dialog'), 'Close');

/** What every screen must pass: axe, no sideways scrolling, and one main heading. */
export async function check(page: Page) {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );
  const screen = page.url().split('#')[1];
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
    `axe on ${screen}`,
  ).toEqual([]);
  expect(
    await page.evaluate(() => {
      // The page clips its own sides, so lift that for a moment or nothing could ever fail this.
      const screen = document.querySelector<HTMLElement>('main')!.parentElement!;
      screen.style.overflowX = 'visible';
      const extra = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      screen.style.overflowX = '';
      return extra;
    }),
    `sideways scrolling on ${screen}`,
  ).toBeLessThanOrEqual(0);
  // Browsers don't pass on a submit from a form inside a form, so the page would reload.
  await expect(page.locator('form form'), `form inside a form on ${screen}`).toHaveCount(0);
  // A dialog hides the page behind it, so count headings only without one.
  if ((await page.getByRole('dialog').count()) === 0)
    await expect(page.getByRole('heading', { level: 1 }), `h1 on ${screen}`).toHaveCount(1);
}

/** Presses the demo's button, or saves the same partners on this phone as it would. */
export async function viewAs(page: Page, role: 'member' | 'banker') {
  if (!SERVER) return press(page, role === 'member' ? 'View as a member' : 'View as the banker');
  await page.evaluate(
    (saved) => {
      localStorage.setItem('partner.saved', JSON.stringify(saved));
    },
    role === 'member' ? DEMO_MEMBER : DEMO_BANKER,
  );
  await page.reload();
}

export async function openAs(page: Page, role: 'member' | 'banker') {
  await page.goto('./');
  await viewAs(page, role);
  await h1(page, 'Good evening');
}
export const visit = (page: Page, path: string) => page.goto(`./#${path}`);

/** Tabs until something is focused, as someone without a mouse would. */
export async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 60; i++) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab never reached ${String(target)}`);
}
