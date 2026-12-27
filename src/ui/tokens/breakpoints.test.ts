import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BREAKPOINTS } from './breakpoints';

it('has the same widths in the tokens, the code and every media query', () => {
  const tokens = readFileSync('src/ui/tokens/tokens.css', 'utf8');
  const inCss = [...tokens.matchAll(/--bp-[\w-]+: (\d+)rem/g)].map((m) => Number(m[1]));
  const allowed: number[] = Object.values(BREAKPOINTS);
  expect(inCss).toEqual(allowed);

  const files = readdirSync('src/ui', { recursive: true, encoding: 'utf8' });
  const used = files
    .filter((f) => f.endsWith('.css'))
    .flatMap((f) => [
      ...readFileSync(`src/ui/${f}`, 'utf8').matchAll(/@media[^{]*\((?:min|max)-width: ([^)]+)\)/g),
    ])
    .map((m) => m[1]);
  // "Below" is a hair under, so exactly one side of each width applies.
  const names = allowed.flatMap((width) => [`${width}rem`, `${width - 0.01}rem`]);
  expect(used.filter((width) => !names.includes(width ?? ''))).toEqual([]);
});
