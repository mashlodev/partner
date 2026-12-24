import { axe } from 'vitest-axe';

/** Accessibility problems in a rendered component. jsdom has no layout, so Playwright checks contrast. */
export async function violations(container: Element): Promise<string[]> {
  const results = await axe(container, {
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}
