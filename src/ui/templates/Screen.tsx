import { type ReactNode, createContext, useContext, useEffect, useRef } from 'react';
import { classes } from '../classes';
import { formatDate, formatTime } from '../format';
import { jamaicaDate } from '../../core/dates';
import type { Instant } from '../../core/types';
import { Hint } from '../molecules';
import { BottomNav, type Tab } from '../organisms';
import { useBreakpoint } from '../useBreakpoint';
import styles from './Screen.module.css';

interface ScreenProps {
  /** The browser tab's title. */
  readonly title: string;
  readonly children: ReactNode;
  /** Across both columns, above them. Only needed with an aside. */
  readonly top?: ReactNode;
  /**
   * The second half. It follows the first on a phone or an upright tablet, and stands beside it,
   * with the main action below it, once there is room for two columns.
   */
  readonly aside?: ReactNode;
  /** The main action, kept at the bottom of the screen. */
  readonly footer?: ReactNode;
  /** wide: uses all the room beside the rail or sidebar, in place of one centred column. */
  readonly layout?: 'form' | 'wide';
  /** The tab this screen belongs to. Only main screens show tabs on a phone. */
  readonly nav?: { readonly current: Tab; readonly partnerCode: string } | undefined;
}

/** When what's on screen was last up to date, while there is no connection. */
export const OfflineContext = createContext<Instant | null>(null);

/** False until the first screen is up. Focus only moves when someone goes from one to another. */
let hasShownOne = false;

/** Template. One column that fits a 320px phone, in the main landmark. */
export function Screen({ title, children, top, aside, footer, nav, layout = 'form' }: ScreenProps) {
  const main = useRef<HTMLElement>(null);
  const size = useBreakpoint();
  const since = useContext(OfflineContext);

  useEffect(() => {
    document.title = `${title} · Partner`;
  }, [title]);
  useEffect(() => {
    window.scrollTo(0, 0);
    // Otherwise a screen reader would still be on the link that was pressed.
    if (hasShownOne) main.current?.focus({ preventScroll: true });
    hasShownOne = true;
  }, []);

  const lastFocused = useRef<EventTarget | null>(null);
  useEffect(() => {
    const remember = (event: FocusEvent) => {
      lastFocused.current = event.target;
    };
    document.addEventListener('focusin', remember);
    return () => {
      document.removeEventListener('focusin', remember);
    };
  }, []);
  // After each change: when the focused control has gone, such as "Confirm" on a throw that is now
  // confirmed, carry on from the top of the content instead of losing the person's place.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    const last = lastFocused.current;
    if (last instanceof Element && !last.isConnected) main.current?.focus({ preventScroll: true });
  });

  const action = footer && <div className={styles.footer}>{footer}</div>;
  return (
    <div
      className={classes(
        styles.screen,
        layout === 'wide' && styles.wide,
        aside !== undefined && styles.split,
      )}
    >
      <main ref={main} id="main" tabIndex={-1} className={styles.main}>
        {since !== null && (
          <div role="status" className={styles.top}>
            <Hint icon="alert">
              You’re offline. This is from {formatDate(jamaicaDate(since), 'day')},{' '}
              {formatTime(since)}.
            </Hint>
          </div>
        )}
        {top && <div className={classes(styles.content, styles.top)}>{top}</div>}
        <div className={styles.content}>{children}</div>
        {aside === undefined ? (
          action
        ) : (
          <div className={styles.aside}>
            <div className={styles.content}>{aside}</div>
            {action}
          </div>
        )}
      </main>
      {nav && size === 'phone' && <BottomNav {...nav} />}
    </div>
  );
}
