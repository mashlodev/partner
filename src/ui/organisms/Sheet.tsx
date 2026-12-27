import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';
import { IconButton } from '../atoms';
import { classes } from '../classes';
import styles from './Sheet.module.css';

interface SheetProps {
  readonly title: string;
  readonly description?: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** From a tablet up: a centred box, a drawer at the side, or only what's inside it. */
  readonly shape?: 'modal' | 'drawer' | 'ticket';
}

/**
 * Organism. Rises from the bottom of a phone, and opens over the page on anything wider. It is a
 * native modal dialog, so the browser keeps focus inside and hands it back to the button that
 * opened it. Show it by rendering it.
 */
export function Sheet({ title, description, onClose, children, shape = 'modal' }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const close = useRef(onClose);
  useLayoutEffect(() => {
    close.current = onClose;
  });

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    // Escape and the phone's back gesture close the dialog themselves. Tell the page.
    const closed = () => {
      if (!element.open) close.current();
    };
    // The dialog's own box is filled by its content, so a press on the dialog is a press outside.
    const pressed = (event: PointerEvent) => {
      if (event.target === element) element.close();
    };
    element.addEventListener('close', closed);
    element.addEventListener('pointerdown', pressed);
    element.showModal();
    return () => {
      element.removeEventListener('close', closed);
      element.removeEventListener('pointerdown', pressed);
      element.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-text` : undefined}
      className={classes(styles.sheet, styles[shape])}
    >
      <div className={styles.content}>
        <span aria-hidden="true" className={styles.handle} />
        <div className={styles.top}>
          <div className={styles.words}>
            <h2 id={`${id}-title`} className={styles.title}>
              {title}
            </h2>
            {description && (
              <p id={`${id}-text`} className={styles.text}>
                {description}
              </p>
            )}
          </div>
          <IconButton
            icon="x"
            label="Close"
            size="compact"
            onClick={() => dialog.current?.close()}
          />
        </div>
        {children}
      </div>
    </dialog>
  );
}
