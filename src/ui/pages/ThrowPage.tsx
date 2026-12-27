import { type FormEvent, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { links } from '../../shell/links';
import { useWaitingThrows } from '../../shell/services';
import type { PayMethod } from '../../core/types';
import { Button, Card, Chips, StatusChip, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney, parseMoney } from '../format';
import { Amount, Hint, Notice } from '../molecules';
import { Hero, HeroText } from '../organisms';
import {
  METHODS,
  type NextThrow,
  bankerFirstName,
  bankerOf,
  nextThrow,
  viewerOf,
} from '../selectors/partner';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import { findMember } from '../../core/ledger';
import styles from './ThrowPage.module.css';

interface FormProps extends PartnerContext {
  readonly memberId: string;
  readonly next: NextThrow;
}

function ThrowForm({ board, code, today, sender, memberId, next }: FormProps) {
  const { partner } = board;
  const navigate = useNavigate();
  const [amount, setAmount] = useState(formatMoney(next.amountMinor).replace('J$', ''));
  const [method, setMethod] = useState<PayMethod>('bank');
  const [paidOn, setPaidOn] = useState(today);
  const [ref, setRef] = useState('');
  const { recordThrow, busy, error, clearError } = sender;
  const isBanker = board.viewer.role === 'banker';
  const isMine = viewerOf(board)?.id === memberId;
  const name = firstName(findMember(partner, memberId)?.name ?? '');
  const banker = bankerFirstName(partner);
  const minor = parseMoney(amount);
  const back = isMine ? links.partner(code) : links.member(code, memberId);
  const errorFor = (field: string) => (error?.field === field ? errorText(error) : undefined);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await recordThrow({
      type: 'record-throw',
      memberId,
      period: next.period,
      amountMinor: minor ?? 0,
      method,
      paidOn,
      ...(ref.trim() && { ref: ref.trim() }),
    });
    if (!sent) return;
    if ('kept' in sent) {
      void navigate(`/p/${code}`, { replace: true });
      return;
    }
    const recorded = sent.board.partner.throws.findLast((t) => t.memberId === memberId);
    if (recorded) void navigate(`/p/${code}/receipt/${recorded.id}`, { replace: true });
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Screen
        title={`Throw for ${next.month}`}
        top={
          <>
            {' '}
            <TopBar
              title={isMine ? `Throw for ${next.month}` : `${name}’s throw for ${next.month}`}
              backHref={back}
            />
          </>
        }
        aside={
          <>
            {' '}
            <Card>
              <Chips
                label={isMine ? 'How you paid' : `How ${name} paid`}
                options={METHODS}
                value={method}
                onChange={setMethod}
              />
            </Card>
            <TextField
              label="Date paid"
              type="date"
              max={today}
              value={paidOn}
              error={errorFor('paidOn')}
              onChange={(event) => {
                setPaidOn(event.currentTarget.value);
                clearError();
              }}
            />
            <TextField
              label="Reference"
              hint="Optional · from the transfer or receipt"
              autoComplete="off"
              value={ref}
              onChange={(event) => {
                setRef(event.currentTarget.value);
              }}
            />
            {error && error.field !== 'amountMinor' && error.field !== 'paidOn' && (
              <Notice title="Your throw wasn’t recorded">{errorText(error)}</Notice>
            )}
          </>
        }
        footer={
          <>
            <Button type="submit" busy={busy}>
              {isBanker ? 'Record as confirmed' : 'Send to banker to confirm'}
            </Button>
            <Hint>
              {isBanker
                ? 'You’re the banker, so this counts straight away. Everyone sees that you entered it.'
                : `${banker} confirms it on the board, then everyone sees it as paid.`}
            </Hint>
          </>
        }
      >
        <Hero align="start">
          <div className={styles.top}>
            <HeroText>
              {partner.terms.name} · {formatHands(next.halves)}
            </HeroText>
            <StatusChip status={next.status} />
          </div>
          <Amount minor={next.amountMinor} size="display" tone="hero" />
          <HeroText>
            To {isBanker ? 'you' : (bankerOf(partner)?.name ?? 'the banker')} (banker) · due{' '}
            {formatDate(next.dueDate, 'day')}
          </HeroText>
        </Hero>
        <TextField
          label="Amount thrown"
          hint={
            minor === next.amountMinor
              ? 'Matches the hand'
              : minor !== null && minor < next.amountMinor
                ? 'Part of the hand'
                : undefined
          }
          inputMode="decimal"
          value={amount}
          error={errorFor('amountMinor')}
          onChange={(event) => {
            setAmount(event.currentTarget.value);
            clearError();
          }}
        />
      </Screen>
    </form>
  );
}

function ThrowFor(context: PartnerContext) {
  const { board, code, today } = context;
  const [params] = useSearchParams();
  const mine = viewerOf(board)?.id ?? '';
  // Only the banker can record a throw for someone else.
  const memberId = board.viewer.role === 'banker' ? (params.get('for') ?? mine) : mine;
  const next = nextThrow(board.partner, memberId, today);
  const isWaiting = useWaitingThrows(code).some((t) => t.event.memberId === memberId && !t.error);
  if (isWaiting)
    return (
      <MessageScreen
        title="Waiting to send"
        text="A throw is already saved on this phone. It goes to the partner when you’re back online."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  if (!next)
    return (
      <MessageScreen
        title="Nothing to throw"
        text={
          board.partner.status === 'draft'
            ? 'This partner hasn’t started yet.'
            : 'Every hand up to this month is already recorded.'
        }
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  return <ThrowForm {...context} memberId={memberId} next={next} />;
}

export const ThrowPage = () => (
  <PartnerScreen>{(context) => <ThrowFor {...context} />}</PartnerScreen>
);
