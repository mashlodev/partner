import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { findMember } from '../../core/ledger';
import { periodDates } from '../../core/dates';
import { links, whatsApp } from '../../shell/links';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  IconButton,
  IconLink,
  Segmented,
  Select,
  StatusChip,
  Tag,
  TextField,
} from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney } from '../format';
import { Amount, Hint, KVRow, ListRow, MemberRow, Notice } from '../molecules';
import { BoardTable, Panel, PotBar, PotCard, PotLines, ReasonSheet, SwapCard } from '../organisms';
import { canEditTerms } from '../selectors/edit';
import {
  type BoardFilter,
  type BoardRow,
  type BoardStats,
  bankerFirstName,
  boardRows,
  boardStats,
  filterRows,
  isUnpaid,
  leftToThrow,
  methodName,
  nextThrow,
  periodMonth,
  progressOf,
  viewerOf,
} from '../selectors/partner';
import { drawStatus } from '../selectors/receipt';
import { openSwaps } from '../selectors/setup';
import { Columns } from '../templates/Columns';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { HeaderAction, PageTitle, TopBar, WideHeader } from '../templates/TopBar';
import { hasInlinePanel, useBreakpoint } from '../useBreakpoint';
import { useShortcut } from '../useShortcut';
import styles from './BoardPage.module.css';
import { MemberDetail, MemberScreen } from './MemberPage';
import { AcknowledgeForThem } from './PayPage';
import { usePanel } from './usePanel';

const FILTERS: readonly { readonly value: BoardFilter; readonly label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'To confirm' },
  { value: 'unpaid', label: 'Unpaid' },
];

/** The banker checks one throw, then confirms or rejects it. */
function ConfirmPanel({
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
  const { send, busy, error, clearError } = sender;
  const month = periodMonth(partner.terms, found.period);
  const finish = async (work: Promise<object | null>) => {
    if (await work) onClose();
  };
  const confirm = () => void finish(send({ type: 'confirm-throw', throwId }));
  const matches = leftToThrow(partner, member, found.period) === 0;
  return (
    <Panel
      task="Confirm throw"
      title={member.name}
      description={`Recorded a throw for ${month}`}
      onClose={onClose}
      onEnter={isRejecting ? undefined : confirm}
      keys="Shortcuts: Enter to confirm, Esc to close, / to search."
    >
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
      <div className={styles.decide}>
        {error && !isRejecting && (
          <Notice title="The throw wasn’t confirmed">{errorText(error)}</Notice>
        )}
        <div className="side-by-side">
          <Button
            variant="secondary"
            icon="x"
            onClick={() => {
              clearError();
              setIsRejecting(true);
            }}
          >
            Reject
          </Button>
          <Button icon="check" busy={busy} onClick={confirm}>
            Confirm throw
          </Button>
        </div>
        <Hint>Confirmed throws can’t be edited, only reversed with a reason.</Hint>
      </div>
      {isRejecting && (
        <ReasonSheet
          title={`Reject ${firstName(member.name)}’s throw`}
          description={`${formatMoney(found.amountMinor)} for ${month} goes back to unpaid, and they can send it again.`}
          confirmLabel="Reject throw"
          busy={busy}
          error={error}
          onClose={() => {
            clearError();
            setIsRejecting(false);
          }}
          onConfirm={(reason) => void finish(send({ type: 'reject-throw', throwId, reason }))}
        />
      )}
    </Panel>
  );
}

/** Pick who handed over money. The next screen records it. */
function RecordPanel({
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
    <Panel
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
    </Panel>
  );
}

/** What the panel's place shows until something is picked. */
function MonthPanel({
  stats,
  month,
  isBanker,
}: {
  readonly stats: BoardStats;
  readonly month: string;
  readonly isBanker: boolean;
}) {
  const isWaiting = stats.waitingNames !== '';
  return (
    <Panel
      title={
        !isBanker
          ? `${month} so far`
          : isWaiting
            ? 'Select a throw to confirm'
            : 'Nothing to confirm'
      }
      description={
        !isBanker
          ? 'Everyone sees the same figures.'
          : isWaiting
            ? 'Press Confirm beside a name to check it here, or open a member to see their record.'
            : 'New throws show up here when members send them.'
      }
      keys="Shortcut: / to search."
    >
      <PotBar pot={stats.pot} />
      <PotLines lines={stats.lines} />
    </Panel>
  );
}

/** The month in four figures, for screens with room to show them side by side. */
function StatCards({ stats, month }: { readonly stats: BoardStats; readonly month: string }) {
  const [, waiting, unpaid] = stats.lines;
  return (
    <div className={styles.stats}>
      <Card>
        <p className={styles.statLabel}>Collected for the draw</p>
        <p className={styles.statValue}>
          <strong>{stats.pot.confirmed}</strong> of {stats.pot.pot}
        </p>
        <PotBar pot={stats.pot} />
      </Card>
      <Card>
        <p className={styles.statLabel}>To confirm</p>
        <p className={styles.statValue}>
          <strong>{waiting?.amount}</strong> {waiting?.members}
        </p>
        <p className={styles.waiting}>{stats.waitingNames || 'Nothing waiting'}</p>
      </Card>
      <Card>
        <p className={styles.statLabel}>Not thrown yet</p>
        <p className={styles.statValue}>
          <strong>{unpaid?.amount}</strong> {unpaid?.members}
        </p>
        <p className={styles.statText}>{stats.dueText}</p>
      </Card>
      <Card>
        <p className={styles.statLabel}>
          {month} draw · {stats.drawText}
        </p>
        <p className={styles.statValue}>
          <strong>{stats.drawAmount}</strong>
        </p>
        <p className={styles.drawer}>
          <Avatar name={stats.drawer} /> {stats.drawer} · {stats.drawSlot}
        </p>
      </Card>
    </div>
  );
}

/** The list of members, drawn again only when something in it changes. It can be 100 rows long. */
const MemberRows = memo(function MemberRows({
  rows,
  code,
  isBanker,
  selectedId,
  onConfirm,
}: {
  readonly rows: readonly BoardRow[];
  readonly code: string;
  readonly isBanker: boolean;
  readonly selectedId: string | undefined;
  readonly onConfirm: (throwId: string) => void;
}) {
  return (
    <Card layout="rows">
      {rows.map(({ memberId, pendingId, ...row }) => (
        <MemberRow
          key={memberId}
          name={row.name}
          fullName={row.fullName}
          meta={row.meta}
          amount={row.amount}
          status={row.status}
          isSelected={memberId === selectedId}
          href={isBanker ? links.member(code, memberId) : undefined}
          onConfirm={
            isBanker && pendingId !== undefined
              ? () => {
                  onConfirm(pendingId);
                }
              : undefined
          }
        />
      ))}
    </Card>
  );
});

interface BoardViewProps extends PartnerContext {
  /** What is open beside the board, or over it. */
  readonly throwId?: string | undefined;
  readonly memberId?: string | undefined;
  readonly isRecording?: boolean;
}

export function BoardView({ throwId, memberId, isRecording = false, ...context }: BoardViewProps) {
  const { board, code, today, sender } = context;
  const { partner } = board;
  const size = useBreakpoint();
  const panel = usePanel(`/p/${code}/board`);
  const progress = progressOf(partner, today);
  const openThrow = partner.throws.find((t) => t.id === throwId && t.status === 'pending');
  const [period, setPeriod] = useState(openThrow?.period ?? progress.period);
  const [filter, setFilter] = useState<BoardFilter>('all');
  const [search, setSearch] = useState('');
  useShortcut('/', () => {
    document.querySelector<HTMLElement>('[data-search]')?.focus();
  });

  const latest = useRef<(id: string) => void>(() => undefined);
  useLayoutEffect(() => {
    latest.current = (id) => {
      sender.clearError();
      panel.open(links.confirm(code, id));
    };
  });
  // Always the same function, so the list isn't drawn again for a new one.
  const openConfirm = useCallback((id: string) => {
    latest.current(id);
  }, []);

  const isPhone = size === 'phone';
  const isBanker = board.viewer.role === 'banker';
  const { terms } = partner;
  const month = periodMonth(terms, period);
  // Kept until the board changes. With 100 hands, working it out at every redraw can be felt.
  const { rows, stats } = useMemo(() => {
    const worked = boardRows(board, period, today);
    return { rows: worked, stats: boardStats(board, period, today, worked) };
  }, [board, period, today]);
  const shown = useMemo(() => filterRows(rows, filter, search), [rows, filter, search]);
  const waiting = rows.filter((row) => row.status === 'pending').length;
  const hasUnpaid = rows.some(isUnpaid);
  const { dueDate } = periodDates(terms, period);
  const wrong = partner.draws.filter((d) => drawStatus(board, d) === 'Something’s wrong');
  const reminder = whatsApp(
    `Hi all, a reminder from ${terms.name}: ${month} throws of ${formatMoney(terms.handMinor)} a hand are due ${formatDate(dueDate, 'day')}. – ${bankerFirstName(partner)}`,
  );
  const me = viewerOf(board)?.id ?? '';
  const close = () => {
    sender.clearError();
    panel.close();
  };
  const selectedId = isBanker ? (memberId ?? openThrow?.memberId) : undefined;
  const months = Array.from({ length: progress.period }, (_, i) => ({
    value: String(progress.period - i),
    label: periodMonth(terms, progress.period - i),
  }));
  const text = `${terms.name} · Period ${String(period)} of ${String(terms.nHands)}`;

  const findBy = (
    <>
      <TextField
        label="Search members"
        type="search"
        icon="search"
        data-search
        compact={!isPhone}
        {...(!isPhone && { placeholder: 'Search members' })}
        value={search}
        onChange={(event) => {
          setSearch(event.currentTarget.value);
        }}
      />
      <Select
        label="Month"
        compact={!isPhone}
        value={String(period)}
        options={months}
        onChange={(event) => {
          setPeriod(Number(event.currentTarget.value));
        }}
      />
    </>
  );
  const count = (value: BoardFilter) => String(filterRows(rows, value, '').length);
  const filters = (
    <Segmented
      label="Show"
      hideLabel
      options={
        isPhone
          ? FILTERS
          : FILTERS.map(({ value, label }) => ({ value, label: `${label} ${count(value)}` }))
      }
      value={filter}
      onChange={setFilter}
    />
  );
  const notices = isBanker && (
    <>
      {wrong.map((draw) => (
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
      {openSwaps(board).map((swap) => (
        <SwapCard key={swap.id} swap={swap} sender={sender} memberId={me} />
      ))}
      <AcknowledgeForThem {...context} />
    </>
  );
  const said = (
    <span role="status">
      {shown.length === rows.length
        ? `${String(rows.length)} members · ${String(waiting)} to confirm`
        : `Showing ${String(shown.length)} of ${String(rows.length)}`}
    </span>
  );
  const nobody = <Hint>No members match. Try another name or filter.</Hint>;
  const list = (
    <MemberRows
      rows={shown}
      code={code}
      isBanker={isBanker}
      // A phone covers the list with the sheet, so there is nothing to mark.
      selectedId={isPhone ? undefined : selectedId}
      onConfirm={openConfirm}
    />
  );
  const task = !isBanker ? null : openThrow ? (
    <ConfirmPanel key={openThrow.id} {...context} throwId={openThrow.id} onClose={close} />
  ) : isRecording ? (
    <RecordPanel {...context} onClose={close} />
  ) : memberId !== undefined ? (
    <Panel
      key={memberId}
      title={findMember(partner, memberId)?.name ?? 'Member not found'}
      onClose={close}
    >
      <MemberDetail {...context} id={memberId} />
    </Panel>
  ) : null;

  if (isPhone)
    return (
      <Screen title={`${month} throws`} nav={{ current: 'partners', partnerCode: code }}>
        {!isBanker && (
          <TopBar title={terms.name} backHref={links.partner(code)} isHeading={false} />
        )}
        <PageTitle
          title={`${month} throws`}
          text={text}
          end={
            isBanker && (
              <>
                {canEditTerms(board) && (
                  <IconLink icon="pencil" label="Edit partner" href={links.edit(code)} />
                )}
                <IconLink icon="key" label="Codes and access" href={links.codes(code)} />
                <IconButton
                  icon="plus"
                  label="Record a throw"
                  onClick={() => {
                    panel.open(links.record(code));
                  }}
                />
              </>
            )
          }
        />
        <div className={styles.find}>{findBy}</div>
        {filters}
        {notices}
        <PotCard
          pot={stats.pot}
          drawText={`Draw ${stats.drawText}`}
          payHref={isBanker ? links.pay(code) : undefined}
        />
        <div className={styles.summary}>
          <h2 className={styles.count}>{said}</h2>
          {isBanker && hasUnpaid && (
            <ButtonLink
              variant="link"
              size="small"
              target="_blank"
              rel="noopener noreferrer"
              href={reminder}
            >
              Remind unpaid
            </ButtonLink>
          )}
        </div>
        {shown.length > 0 ? list : nobody}
        {task}
      </Screen>
    );

  return (
    <Screen
      title={`${month} throws`}
      layout="wide"
      nav={{ current: 'partners', partnerCode: code }}
    >
      <WideHeader
        title={`${month} throws`}
        tag={<Tag tone={isBanker ? 'ink' : 'outline'}>{isBanker ? 'Banker' : 'Member'}</Tag>}
        text={`${text} · draw on ${stats.drawText}`}
        backHref={links.partner(code)}
        backLabel="Back to the partner"
      >
        {isBanker && (
          <>
            {canEditTerms(board) && (
              <HeaderAction icon="pencil" label="Edit partner" href={links.edit(code)} />
            )}
            <HeaderAction icon="key" label="Codes & access" href={links.codes(code)} />
            {hasUnpaid && (
              <HeaderAction icon="bell" label="Remind unpaid" href={reminder} outside />
            )}
            <HeaderAction
              icon="plus"
              label="Record a throw"
              onClick={() => {
                panel.open(links.record(code));
              }}
            />
            <HeaderAction
              icon="arrow-down-left"
              label="Pay the draw"
              href={links.pay(code)}
              primary
            />
          </>
        )}
      </WideHeader>
      <StatCards stats={stats} month={month} />
      <Columns
        side={
          task ??
          (hasInlinePanel(size) && <MonthPanel stats={stats} month={month} isBanker={isBanker} />)
        }
      >
        {notices}
        <section aria-label="Members" className={styles.list}>
          <h2 className="visually-hidden">{said}</h2>
          <div className={styles.tools}>
            {filters}
            <div className={styles.toolFind}>{findBy}</div>
          </div>
          {shown.length === 0 ? (
            nobody
          ) : size === 'desktop' ? (
            <BoardTable
              label={`${month} throws`}
              rows={shown}
              selectedId={selectedId}
              hrefFor={isBanker ? (id) => links.member(code, id) : undefined}
              onConfirm={isBanker ? openConfirm : undefined}
            />
          ) : (
            list
          )}
        </section>
      </Columns>
    </Screen>
  );
}

/** The payment board, with a throw or a member open beside it when the address names one. */
export function BoardPage({ isRecording = false }: { readonly isRecording?: boolean }) {
  const { throwId, memberId } = useParams();
  const isPhone = useBreakpoint() === 'phone';
  return (
    <PartnerScreen bankerOnly={memberId !== undefined}>
      {(context) => {
        if (context.board.partner.status === 'draft')
          return (
            <MessageScreen
              title="Not started yet"
              text="The board opens when the partner starts."
              href={links.partner(context.code)}
              action="Back to the partner"
            />
          );
        if (isPhone && memberId !== undefined) return <MemberScreen {...context} id={memberId} />;
        return (
          <BoardView {...context} throwId={throwId} memberId={memberId} isRecording={isRecording} />
        );
      }}
    </PartnerScreen>
  );
}
