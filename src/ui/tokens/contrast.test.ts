import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, readPalettes } from './contrast';

const css = readFileSync('src/ui/tokens/tokens.css', 'utf8');
const palettes = readPalettes(css);

/** Every text colour and the backgrounds it is used on. */
const TEXT: Record<string, string[]> = {
  'ink-primary': [
    'bg-canvas',
    'bg-surface',
    'bg-sunken',
    'bg-selected',
    'status-late-tint',
    'accent-tint',
  ],
  'ink-secondary': ['bg-canvas', 'bg-surface', 'bg-sunken', 'accent-tint'],
  'ink-tertiary': ['bg-surface'],
  'ink-inverse': ['ink-primary'],
  'accent-text': ['bg-canvas', 'bg-surface', 'bg-sunken', 'accent-tint'],
  'hero-ink': ['hero-base', 'hero-raised'],
  'hero-ink-muted': ['hero-base', 'hero-raised'],
  'hero-on-action': ['hero-action'],
  'status-paid': ['status-paid-tint', 'bg-surface', 'bg-canvas'],
  'status-pending': ['status-pending-tint', 'bg-surface'],
  'status-due': ['status-due-tint'],
  'status-late': ['status-late-tint', 'bg-surface', 'bg-canvas'],
  'status-default': ['status-default-fill', 'status-paid-fill'],
};
/** Control edges, focus rings and icons that carry meaning. */
const PARTS: Record<string, string[]> = {
  'line-control': ['bg-canvas', 'bg-surface'],
  'ink-primary': ['bg-canvas', 'bg-surface', 'bg-sunken'],
  'hero-ink': ['hero-base', 'hero-raised'],
  'hero-action': ['hero-base'],
  'accent-fill': ['bg-surface'],
};
const DECORATIVE = ['line-default', 'line-decorative', 'hero-line'];

const pairs = (uses: Record<string, string[]>) =>
  Object.entries(uses).flatMap(([front, backs]) =>
    backs.map((back): [string, string] => [front, back]),
  );

describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
  const ratio = (front: string, back: string) => {
    const [a, b] = [palettes[theme].get(front), palettes[theme].get(back)];
    if (!a || !b) throw new Error(`Missing colour: ${a ? back : front}`);
    return contrast(a, b);
  };
  it.each(pairs(TEXT))('%s text on %s is at least 4.5:1', (front, back) => {
    expect(ratio(front, back)).toBeGreaterThanOrEqual(4.5);
  });
  it.each(pairs(PARTS))('%s on %s is at least 3:1', (front, back) => {
    expect(ratio(front, back)).toBeGreaterThanOrEqual(3);
  });
});

it('makes the chosen segment lighter than its track in both themes', () => {
  for (const colours of Object.values(palettes)) {
    const step =
      contrast(colours.get('bg-selected') ?? '', '#000000') /
      contrast(colours.get('bg-sunken') ?? '', '#000000');
    expect(step).toBeGreaterThan(1.05);
  }
});

it('matches known WCAG ratios', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
  expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
});

it('covers every colour token', () => {
  const checked = new Set([...pairs(TEXT), ...pairs(PARTS)].flat().concat(DECORATIVE));
  expect([...palettes.light.keys()].filter((name) => !checked.has(name))).toEqual([]);
});

it('is the only place colours and font sizes are set', () => {
  const files = readdirSync('src/ui', { recursive: true, encoding: 'utf8' });
  const raw = files
    .filter((f) => f.endsWith('.css') && !f.endsWith('tokens.css'))
    .filter((f) =>
      /#[0-9a-f]{3,8}\b|rgba?\(|font-size:\s*[\d.]/i.test(readFileSync(`src/ui/${f}`, 'utf8')),
    );
  expect(raw).toEqual([]);
});
