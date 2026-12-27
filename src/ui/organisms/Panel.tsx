import { type KeyboardEvent, type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { Avatar, IconButton } from '../atoms';
import { hasInlinePanel, useBreakpoint } from '../useBreakpoint';
import styles from './Panel.module.css';
import { Sheet } from './Sheet';

interface PanelProps {
  readonly title: string;
  /** What the panel is for, above the title once it is wider than a phone's sheet. */
  readonly task?: string;
  readonly description?: ReactNode;
  readonly children: ReactNode;
  /** Left out for a panel that is always there beside the content. */
  readonly onClose?: (() => void) | undefined;
  /** What Enter does while the panel itself has focus. */
  readonly onEnter?: (() => void) | undefined;
  /** The keys that work here, in words. Shown where there is likely to be a keyboard. */
  readonly keys?: string;
  /** form: a centred box on a small tablet, where a task opens as a drawer. */
  readonly variant?: 'task' | 'form';
}

/**
 * Organism. One task beside what it is about. A sheet on a phone, a drawer or a box on a tablet,
 * and part of the page on anything wider, where the list next to it stays usable. What's inside
 * doesn't know which.
 */
export function Panel({ variant = 'task', onEnter, keys, onClose, task, ...about }: PanelProps) {
  const size = useBreakpoint();
  const rest =
    task === undefined || size === 'phone'
      ? about
      : {
          title: task,
          children: (
            <>
              <div className={styles.person}>
                <Avatar name={about.title} />
                <div>
                  <p className={styles.name}>{about.title}</p>
                  {about.description && <p className={styles.text}>{about.description}</p>}
                </div>
              </div>
              {about.children}
            </>
          ),
        };
  if (hasInlinePanel(size))
    return (
      <InlinePanel
        {...rest}
        onClose={onClose}
        onEnter={onEnter}
        keys={size === 'desktop' ? keys : undefined}
      />
    );
  return (
    <Sheet
      {...rest}
      shape={variant === 'form' ? 'modal' : 'drawer'}
      onClose={onClose ?? (() => undefined)}
    />
  );
}

function InlinePanel({
  title,
  description,
  children,
  onClose,
  onEnter,
  keys,
}: Omit<PanelProps, 'variant' | 'keys'> & { readonly keys?: string | undefined }) {
  const id = useId();
  const panel = useRef<HTMLElement>(null);
  const opens = onClose !== undefined;

  // Focus goes to a panel someone opened, and back to where they were once it closes.
  useLayoutEffect(() => {
    const element = panel.current;
    if (!opens || !element) return;
    const opener = document.activeElement;
    element.focus({ preventScroll: true });
    return () => {
      const isHere = element.contains(document.activeElement);
      if (isHere && opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, [opens]);

  useLayoutEffect(() => {
    if (!onClose) return;
    const pressed = (event: globalThis.KeyboardEvent) => {
      // A dialog on top closes first.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    document.addEventListener('keydown', pressed);
    return () => {
      document.removeEventListener('keydown', pressed);
    };
  });

  const enter = (event: KeyboardEvent) => {
    // Not on a button inside, and not from holding down the key that opened this.
    if (event.key === 'Enter' && event.target === panel.current && !event.repeat) onEnter?.();
  };
  return (
    // A region and not an <aside>: it sits inside <main>, next to the list it belongs to.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={panel}
      tabIndex={opens ? -1 : undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-text` : undefined}
      className={styles.panel}
      onKeyDown={onEnter && enter}
    >
      <div className={styles.top}>
        <h2 id={`${id}-title`} className={styles.title}>
          {title}
        </h2>
        {onClose && (
          <IconButton icon="x" label="Close" size="compact" tone="sunken" onClick={onClose} />
        )}
      </div>
      {description && (
        <p id={`${id}-text`} className={styles.text}>
          {description}
        </p>
      )}
      {children}
      {keys && <p className={styles.text}>{keys}</p>}
    </section>
  );
}
