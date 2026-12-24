import { useId } from 'react';
import { classes } from '../classes';
import styles from './Choices.module.css';

export interface Choice<T extends string> {
  readonly value: T;
  readonly label: string;
}

interface ChoicesProps<T extends string> {
  readonly label: string;
  readonly options: readonly Choice<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  readonly hideLabel?: boolean;
}

/** Native radio buttons underneath, so arrow keys, one tab stop and screen readers just work. */
function Choices<T extends string>({
  look,
  label,
  options,
  value,
  onChange,
  hideLabel = false,
}: ChoicesProps<T> & { readonly look: 'segmented' | 'chips' }) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className={hideLabel ? 'visually-hidden' : styles.legend}>{label}</legend>
      <div className={styles[look]}>
        {options.map((option) => (
          <label key={option.value} className={styles.choice}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              className={styles.input}
              onChange={() => {
                onChange(option.value);
              }}
            />
            <span className={classes(styles.text, option.value === value && styles.chosen)}>
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Atom. One choice from a few short ones, side by side in one track. */
export function Segmented<T extends string>(props: ChoicesProps<T>) {
  return <Choices look="segmented" {...props} />;
}

/** Atom. One choice from a few, as separate pills that wrap onto more lines. */
export function Chips<T extends string>(props: ChoicesProps<T>) {
  return <Choices look="chips" {...props} />;
}
