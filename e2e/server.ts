import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { DEMO_START } from '../src/shell/demo';
import { API_URL } from '../supabase/tests/database';
import { seedDemo } from '../supabase/tests/seed';

/** The local database's address, when the tests should use it. */
export const SERVER = process.env.E2E_SERVER ? API_URL : undefined;

/**
 * Gives one test its own copy of the sample partners, at the demo's date. Each copy has new partner
 * codes, so tests can't disturb each other. They are swapped for the demo's codes on the way in and
 * out, and everything else is the real app talking to the real database.
 */
export async function sampleServer(page: Page) {
  const codes = await seedDemo();
  const network = randomUUID();
  const started = Date.now();
  await page.clock.setSystemTime(new Date(DEMO_START));

  await page.route(`${API_URL}/rest/v1/rpc/*`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.continue();
    let body = request.postData() ?? '';
    for (const [demo, real] of codes) body = body.replaceAll(demo, real);
    const now = new Date(Date.parse(DEMO_START) + Date.now() - started).toISOString();
    const answer = await route.fetch({
      postData: body,
      headers: { ...request.headers(), 'x-test-clock': now, 'cf-connecting-ip': network },
    });
    // The page moved on before the answer arrived, so nobody is waiting for it.
    const isGone = (error: Error) => {
      if (error.message.includes('Response has been disposed')) return null;
      throw error;
    };
    let text = await answer.text().catch(isGone);
    if (text === null) return;
    for (const [demo, real] of codes) text = text.replaceAll(real, demo);
    await route.fulfill({ response: answer, body: text });
  });
}
