import { type ReactNode, createContext, useContext, useEffect, useRef } from 'react';
import { formatDate, formatTime } from '../format';
import { jamaicaDate } from '../../core/dates';
import type { Instant } from '../../core/types';
import { Hint } from '../molecules';
import { BottomNav, type Tab } from '../organisms';
import styles from './Screen.module.css';

interface ScreenProps {
  /** The browser tab's title. */
  readonly title: string;
  readonly children: ReactNode;
  /** The main action, kept at the bottom of the screen. */
  readonly footer?: ReactNode;
  readonly nav?: { readonly current: Tab; readonly partnerCode: string } | undefined;
}

/** When what's on screen was last up to date, while there is no connection. */
export const OfflineContext = createContext<Instant | null>(null);

/** False until the first screen is up. Focus only moves when someone goes from one to another. */
let hasShownOne = false;

/** Template. One column that fits a 320px phone, with a main landmark and a way to skip to it. */
export function Screen({ title, children, footer, nav }: ScreenProps) {
  const main = useRef<HTMLElement>(null);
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

  return (
    <div className={styles.screen}>
      <a
        href="#main"
        className={styles.skip}
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        Skip to main content
      </a>
      <main ref={main} id="main" tabIndex={-1} className={styles.main}>
        {since !== null && (
          <div role="status">
            <Hint icon="alert">
              You’re offline. This is from {formatDate(jamaicaDate(since), 'day')},{' '}
              {formatTime(since)}.
            </Hint>
          </div>
        )}
        <div className={styles.content}>{children}</div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </main>
      {nav && <BottomNav {...nav} />}
    </div>
  );
}
