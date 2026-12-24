/** "J$10,000", or "J$10,000.50" when there are cents to show. */
export function formatMoney(minor: number, { cents = false } = {}): string {
  const dollars = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+$)/g, ',');
  const part = minor % 100;
  return `J$${dollars}${cents || part > 0 ? `.${String(part).padStart(2, '0')}` : ''}`;
}

/** First letters of the first and last names, or the first two letters of a single name. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const [first = ''] = words;
  const last = words.length > 1 ? (words.at(-1) ?? '') : '';
  return (last ? first.charAt(0) + last.charAt(0) : first.slice(0, 2)).toUpperCase();
}
