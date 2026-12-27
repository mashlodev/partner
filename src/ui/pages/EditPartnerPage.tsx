import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import type { CoreError, EventBody } from '../../core/types';
import { links } from '../../shell/links';
import { useServices } from '../../shell/services';
import { Button, Card, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { Hint, KVRow, ListRow, Notice, Stepper } from '../molecules';
import { SlotList } from '../organisms';
import {
  canEditTerms,
  canReorder,
  daysPreview,
  fixedRows,
  isReordered,
  orderNow,
  orderRows,
  slotsKey,
  tryMove,
} from '../selectors/edit';
import { withChanges } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';

/** What can still change once a partner is running: its name, its days and its draw order (BR-10). */
function EditPartner({ board, code, today, sender }: PartnerContext) {
  const navigate = useNavigate();
  const isPhone = useBreakpoint() === 'phone';
  const { partner } = board;
  const { terms } = partner;
  const [name, setName] = useState(terms.name);
  const [days, setDays] = useState({
    dueDay: terms.dueDay,
    drawDay: terms.drawDay,
    graceDays: terms.graceDays,
  });
  const { clock } = useServices();
  const places = slotsKey(partner);
  const [moved, setMoved] = useState({ places, order: orderNow(partner) });
  const [reason, setReason] = useState('');
  /** Why something wasn't allowed, found here before anything was sent. */
  const [refused, setRefused] = useState<CoreError | null>(null);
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
  // Someone drew or swapped while this was open: start again from where everyone is now.
  const order = moved.places === places ? moved.order : orderNow(partner);
  const hasNewOrder = isReordered(order);
  const hasNewTerms = name.trim() !== terms.name || preview.kind === 'changes';
  const isSame = !hasNewTerms && !hasNewOrder;
  const problem = refused ?? error;
  const errorFor = (field: string) => (problem?.field === field ? errorText(problem) : undefined);
  const isShown = problem?.field === 'name' || (hasNewOrder && problem?.field === 'reason');
  const clear = () => {
    setRefused(null);
    clearError();
  };
  const change = (next: Partial<typeof days>) => {
    setDays({ ...days, ...next });
    clear();
  };
  const setOrder = (next: readonly number[]) => {
    setMoved({ places, order: next });
    clear();
  };
  const move = (from: number, to: number) => {
    const next = tryMove(partner, order, from, to, clock.now());
    if (!next) return false;
    if ('error' in next) {
      setRefused(next.error);
      return false;
    }
    setOrder(next.order);
    return true;
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (preview.kind === 'refused') return;
    const changes: EventBody[] = [
      ...(hasNewTerms ? [{ type: 'change-terms', name, ...days } as const] : []),
      ...(hasNewOrder ? [{ type: 'change-order', order, reason: reason.trim() } as const] : []),
    ];
    // Checked together first, so a missing reason doesn't leave half of it saved.
    const checked = withChanges(partner, changes, clock.now());
    if ('error' in checked) {
      setRefused(checked.error);
      return;
    }
    for (const event of changes) if (!(await send(event))) return;
    void navigate(`/p/${code}/board`);
  }

  return (
    <form noValidate onSubmit={(event) => void save(event)}>
      <Screen
        title="Edit partner"
        top={<TopBar title="Edit partner" backHref={links.board(code)} />}
        aside={
          <>
            <Section
              title="Draw order"
              end={
                hasNewOrder && (
                  <Button
                    variant="link"
                    size="small"
                    onClick={() => {
                      setOrder(orderNow(partner));
                    }}
                  >
                    Reset
                  </Button>
                )
              }
            >
              {canReorder(partner) ? (
                <>
                  <Hint icon="shuffle">
                    {isPhone
                      ? 'Drag a member by the dots, or press the dots for arrows.'
                      : 'Drag a member by the dots, or use the arrows.'}{' '}
                    Anyone who has drawn stays where they are.
                  </Hint>
                  <SlotList rows={orderRows(board, order)} onMove={move} />
                </>
              ) : (
                <Hint icon="lock">There’s nobody left to change places with.</Hint>
              )}
            </Section>
            {hasNewOrder && (
              <>
                <TextField
                  label="Why is the order changing?"
                  hint="Everyone sees this"
                  autoComplete="off"
                  value={reason}
                  error={errorFor('reason')}
                  onChange={(event) => {
                    setReason(event.currentTarget.value);
                    clear();
                  }}
                />
                <Hint icon="calendar">
                  Members whose draw moves are asked to accept their new date. Any open swap for
                  those draws closes.
                </Hint>
              </>
            )}
            {problem && !isShown && (
              <Notice title="That change isn’t allowed">{errorText(problem)}</Notice>
            )}
          </>
        }
        footer={
          <Button type="submit" busy={busy}>
            {isSame ? 'Done' : 'Save changes'}
          </Button>
        }
      >
        <TextField
          label="Partner name"
          autoComplete="off"
          value={name}
          error={errorFor('name')}
          onChange={(event) => {
            setName(event.currentTarget.value);
            clear();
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
