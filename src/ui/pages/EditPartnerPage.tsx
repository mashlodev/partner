import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { links } from '../../shell/links';
import { Button, Card, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, KVRow, ListRow, Notice, Stepper } from '../molecules';
import { canEditTerms, daysPreview, fixedRows } from '../selectors/edit';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';

/** What can still change once a partner is running: its name, and its days from next month (BR-10). */
function EditPartner({ board, code, today, sender }: PartnerContext) {
  const navigate = useNavigate();
  const { partner } = board;
  const { terms } = partner;
  const [name, setName] = useState(terms.name);
  const [days, setDays] = useState({
    dueDay: terms.dueDay,
    drawDay: terms.drawDay,
    graceDays: terms.graceDays,
  });
  const { send, busy, error, clearError } = sender;
  if (partner.status === 'draft') return <Navigate to={`/new/2/${code}`} replace />;
  if (!canEditTerms(board))
    return (
      <MessageScreen
        title="This partner has ended"
        text="Its terms are part of the record now, so they stay as they are."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  const preview = daysPreview(partner, days, today);
  const isSame = name.trim() === terms.name && preview.kind !== 'changes';
  const change = (next: Partial<typeof days>) => {
    setDays({ ...days, ...next });
    clearError();
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (preview.kind === 'refused') return;
    if (!isSame && !(await send({ type: 'change-terms', name, ...days }))) return;
    void navigate(`/p/${code}/board`);
  }

  return (
    <form noValidate onSubmit={(event) => void save(event)}>
      <Screen
        title="Edit partner"
        footer={
          <Button type="submit" busy={busy}>
            {isSame ? 'Done' : 'Save changes'}
          </Button>
        }
      >
        <TopBar title="Edit partner" backHref={links.board(code)} />
        <TextField
          label="Partner name"
          autoComplete="off"
          value={name}
          error={error?.field === 'name' ? errorText(error) : undefined}
          onChange={(event) => {
            setName(event.currentTarget.value);
            clearError();
          }}
        />
        <Section title="Days">
          {preview.kind === 'last-month' ? (
            <Hint icon="lock">This is the last month, so its days stay as they are.</Hint>
          ) : (
            <>
              <Card layout="rows">
                <Stepper
                  label="Throw due, day of the month"
                  value={days.dueDay}
                  min={1}
                  max={31}
                  onChange={(dueDay) => {
                    change({ dueDay });
                  }}
                />
                <Stepper
                  label="Draw, day of the month"
                  value={days.drawDay}
                  min={1}
                  max={31}
                  onChange={(drawDay) => {
                    change({ drawDay });
                  }}
                />
                <Stepper
                  label="Days of grace"
                  value={days.graceDays}
                  min={0}
                  max={27}
                  onChange={(graceDays) => {
                    change({ graceDays });
                  }}
                />
              </Card>
              <div role="status">
                {preview.kind === 'refused' ? (
                  <Notice title="Those days don’t work">{errorText(preview.error)}</Notice>
                ) : (
                  <Hint icon="calendar">
                    {preview.kind === 'changes'
                      ? `${preview.text} Members are asked to accept the new days.`
                      : 'New days start next month. This month and every month before it stay as they are.'}
                  </Hint>
                )}
              </div>
            </>
          )}
        </Section>
        {error && error.field !== 'name' && (
          <Notice title="Nothing changed">{errorText(error)}</Notice>
        )}
        <Section title="Agreed at the start">
          <Card layout="rows">
            <dl style={{ margin: 0 }}>
              {fixedRows(partner).map((row) => (
                <KVRow key={row.label} {...row} />
              ))}
            </dl>
          </Card>
          <Hint icon="lock">
            Money has already moved on these, so they stay until the partner ends.
          </Hint>
        </Section>
        <Card layout="rows">
          <ListRow
            icon="users"
            tone="sunken"
            title="Members’ names and numbers"
            meta="Open a member on the board, then their details"
            href={links.board(code)}
            chevron
          />
        </Card>
      </Screen>
    </form>
  );
}

export const EditPartnerPage = () => (
  <PartnerScreen bankerOnly>{(context) => <EditPartner {...context} />}</PartnerScreen>
);
