import { type SelectHTMLAttributes, useId } from 'react';
import { classes } from '../classes';
import { FieldError } from './FieldError';
import { Icon } from './Icon';
import styles from './TextField.module.css';

interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly error?: string | undefined;
  /** A pill for toolbars, with the label only read out. */
  readonly compact?: boolean;
}

/** Atom. A native list to choose from, so it opens the phone's own picker. */
export function Select({
  label,
  options,
  error,
  compact = false,
  className,
  ...select
}: SelectProps) {
  const id = useId();
  return (
    <div
      className={classes(
        styles.field,
        compact && styles.compact,
        error !== undefined && styles.invalid,
        className,
      )}
    >
      <div className={styles.top}>
        <label htmlFor={id} className={styles.label}>
          {label}
        </label>
      </div>
      <div className={styles.row}>
        <select
          {...select}
          id={id}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          className={classes(styles.input, styles.select)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <Icon name="chevron-down" size={16} />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
