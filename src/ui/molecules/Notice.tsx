import type { ReactNode } from 'react';
import { Icon } from '../atoms';
import styles from './Notice.module.css';

interface NoticeProps {
  readonly title: string;
  /** What to do about it. */
  readonly children?: ReactNode;
}

/** Molecule. A problem with the whole screen and how to fix it, read out when it appears. */
export function Notice({ title, children }: NoticeProps) {
  return (
    <div role="alert" className={styles.notice}>
      <Icon name="alert" size={16} />
      <div className={styles.words}>
        <p className={styles.title}>{title}</p>
        {children && <p className={styles.text}>{children}</p>}
      </div>
    </div>
  );
}
