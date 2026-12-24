import { IconButton } from '../atoms';
import styles from './Stepper.module.css';

interface StepperProps {
  readonly label: string;
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly onChange: (value: number) => void;
}

/** Molecule. Changes a small whole number one at a time. */
export function Stepper({ label, value, min, max, onChange }: StepperProps) {
  // aria-disabled, not disabled: a disabled button would drop keyboard focus at the limit.
  const step = (by: number) => ({
    size: 'compact' as const,
    tone: 'sunken' as const,
    'aria-disabled': value + by < min || value + by > max,
    onClick: () => {
      if (value + by >= min && value + by <= max) onChange(value + by);
    },
  });
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <span className={styles.control}>
        <IconButton icon="minus" label={`Fewer: ${label}`} {...step(-1)} />
        <output className={styles.value}>{value}</output>
        <IconButton icon="plus" label={`More: ${label}`} {...step(1)} />
      </span>
    </div>
  );
}
