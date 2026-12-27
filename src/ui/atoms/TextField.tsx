import { type InputHTMLAttributes, useId } from 'react';
import { classes } from '../classes';
import { FieldError } from './FieldError';
import { Icon, type IconName } from './Icon';
import styles from './TextField.module.css';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  readonly label: string;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
  readonly icon?: IconName;
  /** A pill for toolbars, with the label only read out. */
  readonly compact?: boolean;
}

/** Atom. A labelled text box on its own card, with a hint beside the label and any error below. */
export function TextField({
  label,
  hint,
  error,
  icon,
  compact = false,
  className,
  ...input
}: TextFieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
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
        {hint && (
          <span id={`${id}-hint`} className={styles.hint}>
            {hint}
          </span>
        )}
      </div>
      <div className={styles.row}>
        {icon && <Icon name={icon} size={16} />}
        <input
          type="text"
          {...input}
          id={id}
          aria-invalid={error !== undefined}
          aria-describedby={describedBy || undefined}
          className={styles.input}
        />
      </div>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
