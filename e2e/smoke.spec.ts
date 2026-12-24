import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the built site loads under its base path, with no errors or outside requests', async ({
  page,
  baseURL,
}) => {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin)
      problems.push(`outside request: ${url.origin}`);
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Hello' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(problems).toEqual([]);
});
