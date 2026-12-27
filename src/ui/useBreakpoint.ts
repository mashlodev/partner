import { useSyncExternalStore } from 'react';
import { BREAKPOINTS } from './tokens/breakpoints';

/**
 * phone: bottom tabs and sheets. tablet: a rail and drawers. wide: a rail with panels beside the
 * content (an iPad on its side). desktop: the sidebar.
 */
export type Breakpoint = 'phone' | 'tablet' | 'wide' | 'desktop';

const from = (width: number) => `(min-width: ${String(width)}rem)`;
const matches = (width: number) => window.matchMedia(from(width)).matches;

function read(): Breakpoint {
  // Tests without a browser have no widths. Phones come first.
  if (typeof window.matchMedia !== 'function') return 'phone';
  if (matches(BREAKPOINTS.desktop)) return 'desktop';
  if (matches(BREAKPOINTS.panelInline)) return 'wide';
  return matches(BREAKPOINTS.tablet) ? 'tablet' : 'phone';
}

function subscribe(changed: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const lists = Object.values(BREAKPOINTS).map((width) => window.matchMedia(from(width)));
  for (const list of lists) list.addEventListener('change', changed);
  return () => {
    for (const list of lists) list.removeEventListener('change', changed);
  };
}

export const useBreakpoint = (): Breakpoint => useSyncExternalStore(subscribe, read);

/** Whether panels sit beside the content instead of over it. */
export const hasInlinePanel = (size: Breakpoint): boolean => size === 'wide' || size === 'desktop';
