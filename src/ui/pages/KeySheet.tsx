import type { ReactNode } from 'react';
import { formatBankerKey } from '../../core/codes';
import { useCopy } from '../../shell/share';
import { Button } from '../atoms';
import { Hint } from '../molecules';
import { Sheet } from '../organisms';
import styles from './ReviewPage.module.css';

interface KeySheetProps {
  readonly title: string;
  readonly description: string;
  /** Printed above the key, so a slip found later still makes sense. */
  readonly label: string;
  readonly bankerKey: string;
  readonly done?: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/** A key to save, with ways to copy or print it. */
export function KeySheet({
  title,
  description,
  label,
  bankerKey,
  done = 'I’ve saved it',
  onClose,
  children,
}: KeySheetProps) {
  const { said, copyText } = useCopy();
  return (
    <Sheet title={title} description={description} onClose={onClose}>
      <div data-print className={styles.key}>
        <p className={styles.keyLabel}>{label}</p>
        <p className={styles.keyValue}>{formatBankerKey(bankerKey)}</p>
      </div>
      <div className="side-by-side">
        <Button
          variant="secondary"
          size="medium"
          icon="copy"
          onClick={() => void copyText(formatBankerKey(bankerKey), 'Key')}
        >
          Copy
        </Button>
        <Button
          variant="secondary"
          size="medium"
          icon="printer"
          onClick={() => {
            window.print();
          }}
        >
          Print
        </Button>
      </div>
      <p role="status" className={styles.said}>
        {said}
      </p>
      <Button onClick={onClose}>{done}</Button>
      <Hint icon="lock">{children}</Hint>
    </Sheet>
  );
}
