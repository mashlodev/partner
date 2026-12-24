import { type Page, expect, test } from '@playwright/test';
import { follow, h1, press, visit } from '../e2e/app';
import { bigPartner } from '../src/core/sample/bigPartner';
import { DEMO_BANKER, DEMO_MEMBER } from '../src/shell/demo';
import type { SavedPartner } from '../src/shell/device';
import type { ServerData } from '../src/shell/memoryAdapter';

const LCP_MS = 2000;
const TAP_MS = 150;
/** Google calls up to 0.1 good. */
const SHIFT = 0.05;

const BIG = 'BGP2345';
const big = (hands: number): ServerData => ({
  partners: {
    [BIG]: {
      partner: bigPartner(hands, 12, '2026-01-30'),
      bankerKey: 'BGPARTNER234',
      createdBy: '',
      codes: [],
      retired: [],
      resets: {},
    },
  },
  guesses: {},
});
const BIG_BANKER = [{ partnerCode: BIG, bankerKey: 'BGPARTNER234', role: 'banker' }] as const;

interface Seen {
  lcp: number;
  shift: number;
  taps: { name: string; ms: number }[];
}
declare global {
  interface Window {
    seen: Seen;
  }
}

/** Opens a page on a slowed phone, with these partners already saved on it. */
async function phone(page: Page, saved: readonly SavedPartner[], data?: ServerData) {
  await page.addInitScript(
    ([partners, demo]) => {
      if (!localStorage.getItem('partner.saved')) {
        localStorage.setItem('partner.saved', JSON.stringify(partners));
        if (demo) localStorage.setItem('partner.demo', JSON.stringify(demo));
      }
      window.seen = { lcp: 0, shift: 0, taps: [] };
      const watch = (type: string, each: (entry: never) => void, more = {}) => {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) each(entry as never);
        }).observe({ type, buffered: true, ...more });
      };
      watch('largest-contentful-paint', (e: PerformanceEntry) => {
        window.seen.lcp = e.startTime;
      });
      watch('layout-shift', (e: PerformanceEntry & { value: number; hadRecentInput: boolean }) => {
        if (!e.hadRecentInput) window.seen.shift += e.value;
      });
      watch(
        'event',
        (e: PerformanceEventTiming & { interactionId: number }) => {
          if (e.interactionId) window.seen.taps.push({ name: e.name, ms: e.duration });
        },
        { durationThreshold: 16 },
      );
      // Opening a screen paints the press first and builds the screen after, so count that work too.
      watch('longtask', (e: PerformanceEntry) => {
        window.seen.taps.push({ name: 'work', ms: Math.round(e.duration) });
      });
    },
    [saved, data] as const,
  );
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  // Lighthouse's slow 4G.
  await client.send('Network.enable');
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1638.4 * 1024) / 8,
    uploadThroughput: (675 * 1024) / 8,
  });
}

/** Does something and returns the slowest answer to a tap, or the longest the phone was stuck. */
async function timed(page: Page, name: string, act: () => Promise<unknown>) {
  await page.evaluate(() => {
    window.seen.taps = [];
  });
  await act();
  await page.waitForTimeout(250);
  const taps = await page.evaluate(() => window.seen.taps);
  return { name, ms: Math.max(0, ...taps.map((tap) => tap.ms)) };
}

const LOADS: [string, string, readonly SavedPartner[], ServerData?][] = [
  ['first visit', '/', []],
  ['home', '/', DEMO_MEMBER],
  ['a partner', '/p/OFC4M8T', DEMO_MEMBER],
  ['banker’s board', '/p/OFC4M8T/board', DEMO_BANKER],
  ['board of 100', `/p/${BIG}/board`, BIG_BANKER, big(100)],
];
for (const [name, path, saved, data] of LOADS)
  test(`opens quickly · ${name}`, async ({ page }) => {
    await phone(page, saved, data);
    await visit(page, path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const { lcp, shift } = await page.evaluate(() => window.seen);
    console.log(`  ${name}: main content ${Math.round(lcp)} ms, shift ${shift.toFixed(3)}`);
    expect(lcp).toBeGreaterThan(0);
    expect.soft(lcp).toBeLessThanOrEqual(LCP_MS);
    expect.soft(shift).toBeLessThanOrEqual(SHIFT);
  });

for (const hands of [12, 100])
  test(`answers taps quickly · ${hands} hands, a year in`, async ({ page }) => {
    await phone(page, BIG_BANKER, big(hands));
    await visit(page, '/');
    await h1(page, 'Good evening');
    const results: { name: string; ms: number }[] = [];
    const time = async (name: string, act: () => Promise<unknown>) => {
      results.push(await timed(page, name, act));
    };
    const open = async (name: string, path: string) => {
      await time(name, () =>
        page
          .evaluate((hash) => {
            const link = document.createElement('a');
            link.href = hash;
            link.textContent = 'test link';
            link.style.cssText = 'position:fixed;inset:0 auto auto 0;z-index:9;padding:20px';
            link.addEventListener('click', () => {
              setTimeout(() => {
                link.remove();
              });
            });
            document.body.append(link);
          }, `#${path}`)
          .then(() => page.getByRole('link', { name: 'test link' }).click()),
      );
    };
    await open('open partner', `/p/${BIG}`);
    await open('open board', `/p/${BIG}/board`);
    await h1(page, /throws$/);
    await time('search', () =>
      page.getByLabel('Search members').pressSequentially('member 1', { delay: 60 }),
    );
    await time('clear search', async () => {
      await page.getByLabel('Search members').press('ControlOrMeta+a');
      await page.getByLabel('Search members').press('Delete');
    });
    await time('open a throw', () => press(page, 'Confirm throw from Member 2'));
    await time('confirm it', () => press(page, 'Confirm throw'));
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await time('record a throw', () => press(page, 'Record a throw'));
    await time('close', () => page.keyboard.press('Escape'));
    await open('open activity', `/p/${BIG}/activity`);
    await open('open pay', `/p/${BIG}/pay`);
    await open('open codes', `/p/${BIG}/codes`);
    await open('open member', `/p/${BIG}/member/m2`);
    await open('open swap', `/p/${BIG}/swap`);
    await time('back', () => follow(page, 'Back').catch(() => undefined));
    results.sort((a, b) => b.ms - a.ms);
    console.log(results.map((r) => `  ${String(r.ms).padStart(4)} ms  ${r.name}`).join('\n'));
    expect(results.filter((r) => r.ms > TAP_MS)).toEqual([]);
  });
