import { type FormEvent, useState } from 'react';
import type { Member } from '../../core/types';
import type { Sender } from '../../shell/services';
import { Button, Card, TextField, Toggle } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, Notice } from '../molecules';
import { Sheet } from '../organisms';
import styles from './SetupMembersPage.module.css';

/** The banker puts right someone's name or number, before or after the start. */
export function EditDetailsSheet({
  member,
  whose,
  sender,
  onClose,
}: {
  readonly member: Member;
  readonly whose: string;
  readonly sender: Sender;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState(member.name);
  const [phone, setPhone] = useState(member.phone ?? '');
  const [hasApp, setHasApp] = useState(member.hasApp);
  const { send, busy, error, clearError } = sender;

  async function save(event: FormEvent) {
    event.preventDefault();
    const typed = phone.trim();
    // Nothing to send, so there is nothing to log either.
    if (name.trim() === member.name && typed === (member.phone ?? '') && hasApp === member.hasApp) {
      onClose();
      return;
    }
    const sent = await send({
      type: 'update-member',
      memberId: member.id,
      name,
      ...(typed && { phone: typed }),
      hasApp,
    });
    if (sent) onClose();
  }
  const errorFor = (field: string) => (error?.field === field ? errorText(error) : undefined);

  return (
    <Sheet
      title={`Edit ${whose} details`}
      description="For a wrong spelling or a new number. Payments and slots stay as they are."
      onClose={onClose}
    >
      <form noValidate className="stack" onSubmit={(event) => void save(event)}>
        <TextField
          label="Full name"
          autoComplete="off"
          value={name}
          error={errorFor('name')}
          onChange={(event) => {
            setName(event.currentTarget.value);
            clearError();
          }}
        />
        <TextField
          label="Phone number"
          hint="Optional · only you and they see it"
          icon="phone"
          type="tel"
          autoComplete="off"
          value={phone}
          error={errorFor('phone')}
          onChange={(event) => {
            setPhone(event.currentTarget.value);
            clearError();
          }}
        />
        {!member.hasApp && (
          <Card>
            <div className={styles.setting}>
              <div>
                <p className={styles.name}>They use the app now</p>
                <p id="uses-app" className={styles.meta}>
                  They’ll answer for themselves from then on. This can’t be turned off again.
                </p>
              </div>
              <Toggle
                label="They use the app now"
                describedBy="uses-app"
                checked={hasApp}
                onChange={setHasApp}
              />
            </div>
          </Card>
        )}
        {error && error.field !== 'name' && error.field !== 'phone' && (
          <Notice title="Nothing changed">{errorText(error)}</Notice>
        )}
        <Button type="submit" busy={busy}>
          Save details
        </Button>
        <Hint>
          Someone new taking the slot? Use Replace member, so the record shows who threw what.
        </Hint>
      </form>
    </Sheet>
  );
}
