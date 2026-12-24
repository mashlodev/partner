import { type FormEvent, useState } from 'react';
import type { PortError } from '../../shell/dataPort';
import { Button, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { Sheet } from './Sheet';

interface ReasonSheetProps {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly onConfirm: (reason: string) => void;
  readonly onClose: () => void;
  readonly busy: boolean;
  readonly error: PortError | null;
}

/** Organism. Asks for a reason before something that can't be undone quietly. */
export function ReasonSheet({
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
  busy,
  error,
}: ReasonSheetProps) {
  const [reason, setReason] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onConfirm(reason);
  };
  return (
    <Sheet title={title} description={description} onClose={onClose}>
      <form noValidate onSubmit={submit} className="stack">
        <TextField
          label="Reason"
          hint="Everyone in the partner sees this"
          value={reason}
          error={error ? errorText(error) : undefined}
          onChange={(event) => {
            setReason(event.currentTarget.value);
          }}
        />
        <Button type="submit" busy={busy}>
          {confirmLabel}
        </Button>
      </form>
    </Sheet>
  );
}
