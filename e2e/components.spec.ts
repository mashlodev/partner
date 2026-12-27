import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('./#/components');
  await expect(page.getByRole('heading', { name: 'Components' })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
});

const sidewaysScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('has no accessibility violations', async ({ page }) => {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('fits the screen, also with text at 200%', async ({ page }) => {
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.addStyleTag({ content: 'html { font-size: 200% }' });
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});

test('keeps text at 11px or more', async ({ page }) => {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('main *')]
      .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 11)
      .map((e) => e.textContent),
  );
  expect(small).toEqual([]);
});

test('makes every target big enough: 32px for compact ones, 44px for the rest', async ({
  page,
}) => {
  const sizes = await page.evaluate(() =>
    [...document.querySelectorAll('main :is(a, button, input)')].map((e) => {
      // A radio's label is its target, and so is a field's card.
      const box = (e.closest('label') ?? e).getBoundingClientRect();
      const compact =
        /small|compact/.test(e.className) ||
        (e as HTMLInputElement).type === 'radio' ||
        e.tagName === 'INPUT';
      const name = e.getAttribute('aria-label') ?? e.textContent;
      return { name, width: box.width, height: box.height, least: compact ? 32 : 44 };
    }),
  );
  expect(sizes.length).toBeGreaterThan(40);
  expect(sizes.filter((s) => s.width < s.least - 0.5 || s.height < s.least - 0.5)).toEqual([]);
});

test('can be used by keyboard alone, with focus always visible', async ({ page }) => {
  const stops = await page.evaluate(() => {
    const radios = new Set<string>();
    return [...document.querySelectorAll<HTMLInputElement>('main :is(a, button, input)')].filter(
      (e) => {
        if (e.disabled) return false;
        if (e.type !== 'radio') return true;
        const first = !radios.has(e.name);
        radios.add(e.name);
        return first;
      },
    ).length;
  });
  const unmarked: string[] = [];
  // Past the link that skips to the content, which comes first.
  await page.keyboard.press('Tab');
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    const seen = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return 'focus left the page';
      const near = [e, e.nextElementSibling, e.closest('label'), e.parentElement?.parentElement];
      const inside = [...(e.nextElementSibling?.querySelectorAll('*') ?? [])];
      const ring = [...near, ...inside].some((x) => {
        const s = x && getComputedStyle(x);
        return (
          s && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2 && s.opacity !== '0'
        );
      });
      return ring ? '' : (e.getAttribute('aria-label') ?? e.tagName);
    });
    if (seen) unmarked.push(seen);
  }
  expect(unmarked).toEqual([]);
  // One more Tab leaves the page, so nothing traps focus and nothing was missed.
  await page.keyboard.press('Tab');
  expect(
    await page.evaluate(() => document.querySelector('main')?.contains(document.activeElement)),
  ).toBe(false);
});

test('types and corrects a code in a real browser', async ({ page }) => {
  const field = page.getByRole('textbox', { name: 'Member code', exact: true });
  await field.click();
  await page.keyboard.press('End');
  await page.keyboard.type('-42q');
  await expect(field).toHaveValue('K7M42Q');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Delete');
  await expect(field).toHaveValue('KM42Q');
  // The next character goes where the cursor is, not at the end.
  await page.keyboard.type('n');
  await expect(field).toHaveValue('KNM42Q');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('7');
  await expect(field).toHaveValue('K7M42Q');
});

test('draws a line between members on the board', async ({ page }) => {
  const rows = page.locator('section', { has: page.getByRole('heading', { name: 'Board' }) });
  const lines = await rows
    .getByText(/^(Andre Thompson|Kemar Williams|Odane Grant|Rushane Clarke)$/)
    .evaluateAll((names) =>
      names.map((n) => {
        const row = n.parentElement?.parentElement;
        return row ? getComputedStyle(row).borderTopWidth : 'no row';
      }),
    );
  expect(lines).toEqual(['0px', '1px', '1px', '1px']);
});

test('spaces code boxes evenly on both sides of the dash', async ({ page }) => {
  const gaps = await page.evaluate(() =>
    [...document.querySelectorAll('[data-dash]')].map((dash) => {
      const root = dash.closest('[aria-hidden]');
      const boxes = [...(root?.querySelectorAll('[data-box]') ?? [])].map((b) =>
        b.getBoundingClientRect(),
      );
      const at = dash.getBoundingClientRect();
      const before = Math.max(...boxes.filter((b) => b.right <= at.left + 1).map((b) => b.right));
      const after = Math.min(...boxes.filter((b) => b.left >= at.right - 1).map((b) => b.left));
      return {
        uneven: Math.abs(at.left - before - (after - at.right)),
        widths: new Set(boxes.map((b) => Math.round(b.width))).size,
      };
    }),
  );
  expect(gaps).toHaveLength(3);
  for (const gap of gaps) {
    expect(gap.uneven).toBeLessThan(1);
    expect(gap.widths).toBe(1);
  }
});

test('works in high-contrast mode: icons and choices stay visible', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  const look = await page.evaluate(() => {
    // The option cards also have radios, but theirs show their own ring.
    const segment = 'fieldset > div input[type=radio]';
    const style = (selector: string) => {
      const e = document.querySelector(selector);
      return e ? getComputedStyle(e).backgroundColor : 'missing';
    };
    return {
      page: getComputedStyle(document.body).backgroundColor,
      icon: style('main button [data-icon]'),
      chosen: style(`${segment}:checked + span`),
      other: style(`${segment}:not(:checked) + span`),
      on: style('[role=switch][aria-checked=true] > span'),
      off: style('[role=switch][aria-checked=false] > span'),
    };
  });
  expect(Object.values(look)).not.toContain('missing');
  expect(look.icon).not.toBe(look.page);
  expect(look.chosen).not.toBe(look.other);
  expect(look.on).not.toBe(look.off);
});

test('does not animate when the phone asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const moving = await page.evaluate(
    () =>
      [...document.querySelectorAll('main *')].filter((e) =>
        getComputedStyle(e)
          .transitionDuration.split(', ')
          .some((d) => parseFloat(d) > 0),
      ).length,
  );
  expect(moving).toBe(0);
});
