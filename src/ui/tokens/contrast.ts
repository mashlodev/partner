export type Palette = ReadonlyMap<string, string>;

const COLOUR = /--([\w-]+):\s*(#[0-9a-f]{6});/gi;
const read = (css: string): Palette =>
  new Map([...css.matchAll(COLOUR)].map((m) => [m[1] ?? '', m[2] ?? '']));

/** The light palette, and the dark one with light values where dark sets none. */
export function readPalettes(css: string): { readonly light: Palette; readonly dark: Palette } {
  const [light = '', dark = ''] = css.split('@media (prefers-color-scheme: dark)');
  const base = read(light);
  return { light: base, dark: new Map([...base, ...read(dark)]) };
}

function luminance(hex: string): number {
  const channel = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
