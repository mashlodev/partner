import styles from './Toggle.module.css';

interface ToggleProps {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  /** The id of text that explains the setting. */
  readonly describedBy?: string;
}

/** Atom. Turns one setting on or off at once. Space and Enter both work. */
export function Toggle({ label, checked, onChange, disabled, describedBy }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-describedby={describedBy}
      disabled={disabled}
      className={styles.toggle}
      onClick={() => {
        onChange(!checked);
      }}
    >
      <span className={styles.track}>
        <span className={styles.knob} />
      </span>
    </button>
  );
}
