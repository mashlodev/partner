import { chromium, expect, test } from '@playwright/test';
import lighthouse from 'lighthouse';

const RUNS = 3;
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(RUNS / 2)] ?? NaN;

test('Lighthouse, as a mid-range phone on slow 4G', async ({ baseURL }) => {
  const port = 9333;
  const browser = await chromium.launch({ args: [`--remote-debugging-port=${port}`] });
  const seen: Record<string, number[]> = {};
  const add = (name: string, value: number | null | undefined) =>
    (seen[name] ??= []).push(value ?? NaN);
  try {
    for (let i = 0; i < RUNS; i++) {
      const result = await lighthouse(baseURL, {
        port,
        logLevel: 'error',
        onlyCategories: ['performance', 'accessibility', 'best-practices'],
      });
      if (!result) throw new Error('Lighthouse gave no result');
      const { categories, audits } = result.lhr;
      for (const [name, category] of Object.entries(categories))
        add(name, (category.score ?? 0) * 100);
      add('lcp', audits['largest-contentful-paint']?.numericValue);
      add('blocked', audits['total-blocking-time']?.numericValue);
      add('shift', audits['cumulative-layout-shift']?.numericValue);
    }
  } finally {
    await browser.close();
  }
  const result = Object.fromEntries(Object.entries(seen).map(([name, v]) => [name, middle(v)]));
  console.log(result);
  expect.soft(result.lcp).toBeLessThanOrEqual(2000);
  expect.soft(result.shift).toBeLessThanOrEqual(0.05);
  expect.soft(result.performance).toBeGreaterThanOrEqual(90);
  expect.soft(result.accessibility).toBe(100);
  expect.soft(result['best-practices']).toBe(100);
});
