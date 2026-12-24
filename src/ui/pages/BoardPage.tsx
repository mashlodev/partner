import { useState } from 'react';
import { findMember } from '../../core/ledger';
import { periodDates } from '../../core/dates';
import { links, whatsApp } from '../../shell/links';
import {
  Button,
  ButtonLink,
  Card,
  IconButton,
  IconLink,
  Segmented,
  Select,
  StatusChip,
  TextField,
} from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney } from '../format';
import { Amount, Hint, KVRow, ListRow, MemberRow, Notice } from '../molecules';
import { PotCard, ReasonSheet, Sheet, SwapCard } from '../organisms';
import {
  type BoardFilter,
  type BoardRow,
  bankerFirstName,
  boardRows,
  filterRows,
  leftToThrow,
  methodName,
  nextThrow,
  periodMonth,
  potView,
  progressOf,
  viewerOf,
} from '../selectors/partner';
import { drawStatus } from '../selectors/receipt';
import { openSwaps } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle, TopBar } from '../templates/TopBar';
import styles from './BoardPage.module.css';
import { AcknowledgeForThem } from './PayPage';

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'To confirm' },
  { value: 'unpaid', label: 'Unpaid' },
] as const;

/** The banker checks one throw, then confirms or rejects it. */
function ConfirmSheet({
  throwId,
  board,
  sender,
  onClose,
}: PartnerContext & { readonly throwId: string; readonly onClose: () => void }) {
  const [isRejecting, setIsRejecting] = useState(false);
  const { partner } = board;
  const found = partner.throws.find((t) => t.id === throwId);
  const member = found && findMember(partner, found.memberId);
  if (!found || !member) return null;
  const { send, busy, error } = sender;
  const month = periodMonth(partner.terms, found.period);
  const finish = async (work: Promise<object | null>) => {
    if (await work) onClose();
  };

  if (isRejecting)
    return (
      <ReasonSheet
        title={`Reject ${firstName(member.name)}’s throw`}
        description={`${formatMoney(found.amountMinor)} for ${month} goes back to unpaid, and they can send it again.`}
        confirmLabel="Reject throw"
        busy={busy}
        error={error}
        onClose={onClose}
        onConfirm={(reason) => void finish(send({ type: 'reject-throw', throwId, reason }))}
      />
    );
  const matches = leftToThrow(partner, member, found.period) === 0;
  return (
    <Sheet title={member.name} description={`Recorded a throw for ${month}`} onClose={onClose}>
      <div className={styles.amount}>
        <Amount minor={found.amountMinor} />
        <StatusChip status="pending" />
      </div>
      <Card layout="rows">
        <dl style={{ margin: 0 }}>
          <KVRow
            label="Hand"
            value={`${formatHands(member.halves)} · ${matches ? 'matches' : 'part payment'}`}
          />
          <KVRow label="Paid via" value={methodName(found.method)} />
          <KVRow label="Date paid" value={formatDate(found.paidOn, 'full')} />
          <KVRow label="Reference" value={found.ref ?? 'None given'} />
        </dl>
      </Card>
      {error && <Notice title="The throw wasn’t confirmed">{errorText(error)}</Notice>}
      <div className="side-by-side">
        <Button
          variant="secondary"
          icon="x"
          onClick={() => {
            setIsRejecting(true);
          }}
        >
          Reject
        </Button>
        <Button
          icon="check"
          busy={busy}
          onClick={() => void finish(send({ type: 'confirm-throw', throwId }))}
        >
          Confirm throw
        </Button>
      </div>
      <Hint>Confirmed throws can’t be edited, only reversed with a reason.</Hint>
    </Sheet>
  );
}

/** Pick who handed over money. The next screen records it. */
function RecordSheet({
  board,
  code,
  today,
  onClose,
}: PartnerContext & { readonly onClose: () => void }) {
  const owing = board.partner.members.flatMap((member) => {
    const next = nextThrow(board.partner, member.id, today);
    return next ? [{ member, next }] : [];
  });
  return (
    <Sheet
      title="Record a throw"
      description="For money handed to you, or for someone with no app."
      onClose={onClose}
    >
      {owing.length === 0 ? (
        <Hint>Everyone has thrown for this month.</Hint>
      ) : (
        <Card layout="rows">
          {owing.map(({ member, next }) => (
            <ListRow
              key={member.id}
              icon="user"
              tone="sunken"
              title={member.id === viewerOf(board)?.id ? 'You' : member.name}
              meta={next.month}
              amount={formatMoney(next.amountMinor)}
              status={next.status}
              href={links.throwHand(code, member.id)}
            />
          ))}
        </Card>
      )}
    </Sheet>
  );
}

function BoardView(context: PartnerContext) {
  const { board, code, today, sender } = context;
  const { partner } = board;
  const progress = progressOf(partner, today);
  const [period, setPeriod] = useState(progress.period);
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  if (partner.status === 'draft')
    return (
      <MessageScreen
        title="Not started yet"
        text="The board opens when the partner starts."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );

  const isBanker = board.viewer.role === 'banker';
  const { terms } = partner;
  const month = periodMonth(terms, period);
  const rows = boardRows(board, period, today);
  const shown = filterRows(rows, filter, search);
  const waiting = rows.filter((row) => row.status === 'pending').length;
  const unpaid = rows.filter((row) => row.status !== 'paid' && row.status !== 'pending').length;
  const { dueDate, drawDate } = periodDates(terms, period);
  const wrong = partner.draws.filter((d) => drawStatus(board, d) === 'Something’s wrong');
  const reminder = `Hi all, a reminder from ${terms.name}: ${month} throws of ${formatMoney(terms.handMinor)} a hand are due ${formatDate(dueDate, 'day')}. – ${bankerFirstName(partner)}`;
  const memberId = viewerOf(board)?.id ?? '';
  const row = (item: BoardRow) => (
    <MemberRow
      key={item.memberId}
      name={item.name}
      fullName={item.fullName}
      meta={item.meta}
      amount={item.amount}
      status={item.status}
      href={isBanker ? links.member(code, item.memberId) : undefined}
      onConfirm={
        isBanker && item.pendingId !== undefined
          ? () => {
              sender.clearError();
              setConfirming(item.pendingId ?? null);
            }
          : undefined
      }
    />
  );

  return (
    <Screen title={`${month} throws`} nav={{ current: 'partners', partnerCode: code }}>
      {!isBanker && <TopBar title={terms.name} backHref={links.partner(code)} isHeading={false} />}
      <PageTitle
        title={`${month} throws`}
        text={`${terms.name} · Period ${String(period)} of ${String(terms.nHands)}`}
        end={
          isBanker && (
            <>
              <IconLink icon="key" label="Codes and access" href={links.codes(code)} />
              <IconButton
                icon="plus"
                label="Record a throw"
                onClick={() => {
                  setIsRecording(true);
                }}
              />
            </>
          )
        }
      />
      <div className={styles.find}>
        <TextField
          label="Search members"
          type="search"
          icon="search"
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
          }}
        />
        <Select
          label="Month"
          value={String(period)}
          options={Array.from({ length: progress.period }, (_, i) => ({
            value: String(progress.period - i),
            label: periodMonth(terms, progress.period - i),
          }))}
          onChange={(event) => {
            setPeriod(Number(event.currentTarget.value));
          }}
        />
      </div>
      <Segmented label="Show" hideLabel options={FILTERS} value={filter} onChange={setFilter} />
      {isBanker &&
        wrong.map((draw) => (
          <Notice
            key={draw.id}
            title={`Something’s wrong with the ${periodMonth(terms, draw.period)} draw`}
          >
            {draw.payouts.find((p) => p.problem)?.problem}{' '}
            <a href={links.drawReceipt(code, draw.id)} className={styles.link}>
              See the payment
            </a>
          </Notice>
        ))}
      {isBanker &&
        openSwaps(board).map((swap) => (
          <SwapCard key={swap.id} swap={swap} sender={sender} memberId={memberId} />
        ))}
      {isBanker && <AcknowledgeForThem {...context} />}
      <PotCard
        pot={potView(partner, period, today)}
        drawText={`Draw ${formatDate(drawDate, 'day')}`}
        payHref={isBanker ? links.pay(code) : undefined}
      />
      <div className={styles.summary}>
        <h2 className={styles.count}>
          <span role="status">
            {shown.length === rows.length
              ? `${String(rows.length)} members · ${String(waiting)} to confirm`
              : `Showing ${String(shown.length)} of ${String(rows.length)}`}
          </span>
        </h2>
        {isBanker && unpaid > 0 && (
          <ButtonLink
            variant="link"
            size="small"
            target="_blank"
            rel="noopener noreferrer"
            href={whatsApp(reminder)}
          >
            Remind unpaid
          </ButtonLink>
        )}
      </div>
      {shown.length > 0 ? (
        <Card layout="rows">{shown.map(row)}</Card>
      ) : (
        <Hint>No members match. Try another name or filter.</Hint>
      )}
      {confirming !== null && (
        <ConfirmSheet
          {...context}
          throwId={confirming}
          onClose={() => {
            setConfirming(null);
          }}
        />
      )}
      {isRecording && (
        <RecordSheet
          {...context}
          onClose={() => {
            setIsRecording(false);
          }}
        />
      )}
    </Screen>
  );
}

export const BoardPage = () => (
  <PartnerScreen>{(context) => <BoardView {...context} />}</PartnerScreen>
);
