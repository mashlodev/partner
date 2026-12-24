import styles from './FieldError.module.css';
import { Icon } from './Icon';

/** Atom. What is wrong with a field and how to fix it, read out as soon as it appears. */
export function FieldError({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <p id={id} role="alert" className={styles.error}>
      <Icon name="alert" size={14} />
      {children}
    </p>
  );
}
