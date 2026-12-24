import { check, expect, h1, openAs, test, visit } from './app';
import { SERVER } from './server';

test.use({ serviceWorkers: 'allow' });

test('Offline · the app opens again with no connection', async ({ page, context }) => {
  test.skip(!!SERVER, 'the sample data is on the phone, so only the app itself is tested here');
  await openAs(page, 'member');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // The page and its files are kept before the worker is ready.
  const kept = await page.evaluate(async () =>
    (await (await caches.open('partner-app-1')).keys()).map((r) => new URL(r.url).pathname),
  );
  expect(kept.some((path) => /index-.*\.js$/.test(path))).toBe(true);
  // Opening an icon by itself doesn't replace the kept app.
  const home = page.url();
  await page.goto('./icon-192.png');
  await page.goto(home);
  await h1(page, 'Good evening');
  await context.setOffline(true);
  await page.reload();
  await h1(page, 'Good evening');
  await visit(page, '/p/OFC4M8T/board');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await check(page);
  await context.setOffline(false);
});

test('Install · the browser finds a complete manifest', async ({ page, request }) => {
  await page.goto('./');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const address = new URL(href ?? '', page.url());
  const manifest = (await (await request.get(address.href)).json()) as {
    start_url: string;
    display: string;
    icons: { src: string }[];
  };
  expect(manifest.display).toBe('standalone');
  expect(new URL(manifest.start_url, address).href).toBe(new URL('./', page.url()).href);
  for (const { src } of manifest.icons)
    expect((await request.get(new URL(src, address).href)).headers()['content-type']).toBe(
      'image/png',
    );
});
