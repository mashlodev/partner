import type { ReactNode } from 'react';
import { Icon, type IconName } from '../atoms';
import styles from './Hint.module.css';

/** Molecule. A quiet line that explains what happens next. */
export function Hint({
  icon,
  align = 'centre',
  children,
}: {
  readonly icon?: IconName;
  /** For a line under a heading, rather than under a button. */
  readonly align?: 'centre' | 'start';
  readonly children: ReactNode;
}) {
  return (
    <p className={icon ? styles.withIcon : styles[align]}>
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
    </p>
  );
}
