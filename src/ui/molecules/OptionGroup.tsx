import { useId } from 'react';
import { classes } from '../classes';
import styles from './OptionGroup.module.css';

export interface Option<T extends string> {
  readonly value: T;
  readonly title: string;
  readonly description: string;
}

interface OptionGroupProps<T extends string> {
  readonly label: string;
  readonly options: readonly Option<T>[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}

function OptionRow({
  name,
  option,
  checked,
  onChoose,
}: {
  readonly name: string;
  readonly option: Option<string>;
  readonly checked: boolean;
  readonly onChoose: () => void;
}) {
  const id = useId();
  return (
    <label className={classes(styles.option, checked && styles.chosen)}>
      <input
        type="radio"
        name={name}
        value={option.value}
        checked={checked}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        className={styles.radio}
        onChange={onChoose}
      />
      <span className={styles.words}>
        <span id={`${id}-title`} className={styles.title}>
          {option.title}
        </span>
        <span id={`${id}-text`} className={styles.description}>
          {option.description}
        </span>
      </span>
    </label>
  );
}

/** Molecule. One choice from several that each need a sentence to explain them. */
export function OptionGroup<T extends string>({
  label,
  options,
  value,
  onChange,
}: OptionGroupProps<T>) {
  const name = useId();
  return (
    <fieldset className={styles.group}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((option) => (
        <OptionRow
          key={option.value}
          name={name}
          option={option}
          checked={option.value === value}
          onChoose={() => {
            onChange(option.value);
          }}
        />
      ))}
    </fieldset>
  );
}
