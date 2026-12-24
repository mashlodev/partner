import { Fragment, useId, useLayoutEffect, useRef, useState } from 'react';
import { classes } from '../classes';
import styles from './CodeInput.module.css';
import { FieldError } from './FieldError';

interface CodeInputProps {
  readonly label: string;
  /** Characters in each part: [3, 4] for a partner code, [3, 3] for a member code. */
  readonly groups: readonly number[];
  /** Capital letters and digits only, with no dash. */
  readonly value: string;
  readonly onChange: (code: string) => void;
  /** Called when the last character goes in. */
  readonly onComplete?: ((code: string) => void) | undefined;
  readonly error?: string | undefined;
  /** The code was recognised. Say so in words nearby as well. */
  readonly accepted?: boolean;
}

/**
 * Atom. A code shown one character to a box. Underneath it is a single text field, so pasting,
 * deleting, voice typing and screen readers all work as they do anywhere else.
 */
export function CodeInput({
  label,
  groups,
  value,
  onChange,
  onComplete,
  error,
  accepted = false,
}: CodeInputProps) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const length = groups.reduce((sum, size) => sum + size, 0);
  const [caret, setCaret] = useState(value.length);
  // At the end of a full code there is no next box, so keep the last one marked.
  const active = Math.min(caret, value.length, length - 1);

  // Rewriting what was typed (capitals, no dashes) sends the cursor to the end, so put it back.
  const typedAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (typedAt.current !== null)
      field.current?.setSelectionRange(typedAt.current, typedAt.current);
    typedAt.current = null;
  }, [value]);

  const toCode = (text: string) =>
    text
      .replace(/[^a-z0-9]/gi, '')
      .toUpperCase()
      .slice(0, length);
  const change = (input: HTMLInputElement) => {
    const code = toCode(input.value);
    const at = toCode(input.value.slice(0, input.selectionStart ?? input.value.length)).length;
    setCaret(at);
    if (code === value) return;
    typedAt.current = at;
    onChange(code);
    if (code.length === length) onComplete?.(code);
  };

  const starts = groups.map((_, i) => groups.slice(0, i).reduce((sum, size) => sum + size, 0));
  return (
    <div className={styles.field}>
      <div className={styles.control}>
        <input
          ref={field}
          id={id}
          type="text"
          aria-label={label}
          aria-invalid={error !== undefined}
          aria-describedby={error === undefined ? undefined : `${id}-error`}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          className={styles.input}
          value={value}
          onChange={(event) => {
            change(event.currentTarget);
          }}
          onSelect={(event) => {
            setCaret(event.currentTarget.selectionStart ?? value.length);
          }}
        />
        <div aria-hidden="true" className={styles.boxes}>
          {groups.map((size, group) => (
            <Fragment key={group}>
              {group > 0 && <span data-dash className={styles.dash} />}
              {Array.from({ length: size }, (_, i) => {
                const at = (starts[group] ?? 0) + i;
                return (
                  <span
                    key={at}
                    data-box
                    className={classes(
                      styles.box,
                      at === active && styles.active,
                      accepted && styles.accepted,
                      error !== undefined && styles.invalid,
                    )}
                  >
                    {value.charAt(at)}
                  </span>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      {error !== undefined && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
