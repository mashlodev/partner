import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router';
import { findMember } from '../../core/ledger';
import { jamaicaDate } from '../../core/dates';
import type { PayMethod } from '../../core/types';
import { links } from '../../shell/links';
import { Avatar, Button, Card, Chips, Icon, Tag, TextField } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatMoney, formatTime } from '../format';
import { Amount, Hint, KVRow, Notice } from '../molecules';
import { Hero, HeroText, ReasonSheet } from '../organisms';
import {
  METHODS,
  bankerFirstName,
  bankerOf,
  methodName,
  payoutView,
  periodMonth,
} from '../selectors/partner';
import { drawStatus, payoutToAnswer } from '../selectors/receipt';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { TopBar } from '../templates/TopBar';
import styles from './PayPage.module.css';

function PayDraw({ board, code, today, sender }: PartnerContext) {
  const navigate = useNavigate();
  const { partner } = board;
  const view = payoutView(board, today);
  const [method, setMethod] = useState<PayMethod>('lynk');
  const [ref, setRef] = useState('');
  const [shortReason, setShortReason] = useState('');
  const { send, busy, error, clearError } = sender;
  const drawer = firstName(view.names);
  const canPay = view.grossMinor > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await send({
      type: 'pay-draw',
      period: view.period,
      method,
      ...(ref.trim() && { ref: ref.trim() }),
      ...(view.isShort && { shortReason: shortReason.trim() }),
    });
    const paid = sent?.board.partner.draws.at(-1);
    if (paid) void navigate(`/p/${code}/draw/${paid.id}`, { replace: true });
  }

  // Already paid this month: show the latest payment rather than an empty form.
  const last = partner.draws.findLast((d) => d.period === view.period);
  if (!canPay && last && drawStatus(board, last) !== 'Reversed')
    return (
      <MessageScreen
        title="Already paid out"
        text={`The ${view.month} draw went to ${view.names} on ${formatDate(jamaicaDate(last.paidAt))}.`}
        href={links.drawReceipt(code, last.id)}
        action="See the receipt"
      />
    );

  return (
    <form noValidate onSubmit={(event) => void submit(event)}>
      <Screen
        title={`Pay the ${view.month} draw`}
        top={
          <>
            {' '}
            <TopBar title={`Pay the ${view.month} draw`} backHref={links.board(code)} />
          </>
        }
        aside={
          <>
            {' '}
            {view.isShort && canPay && (
              <TextField
                label="Why are you paying it short?"
                hint="Everyone sees this"
                value={shortReason}
                error={error?.field === 'shortReason' ? errorText(error) : undefined}
                onChange={(event) => {
                  setShortReason(event.currentTarget.value);
                  clearError();
                }}
              />
            )}
            <Card>
              <Chips
                label={`How you’re paying ${drawer}`}
                options={METHODS}
                value={method}
                onChange={setMethod}
              />
            </Card>
            <TextField
              label="Reference"
              hint="Optional · from the transfer"
              autoComplete="off"
              value={ref}
              onChange={(event) => {
                setRef(event.currentTarget.value);
              }}
            />
            {error && error.field !== 'shortReason' && (
              <Notice title="The draw wasn’t recorded">{errorText(error)}</Notice>
            )}
          </>
        }
        footer={
          <>
            <Button type="submit" busy={busy} disabled={!canPay}>
              {view.isShort ? 'Pay it short' : 'Mark draw as paid'}
            </Button>
            <Hint>
              {canPay
                ? `This records the payment, it doesn’t send money. ${drawer} is asked to confirm it, and everyone sees it on the board.`
                : 'Confirm some throws first. There’s nothing to pay out yet.'}
            </Hint>
          </>
        }
      >
        <Hero align="start">
          <div className={styles.top}>
            <HeroText>
              {partner.terms.name} · Period {String(view.period)} of {String(partner.terms.nHands)}
            </HeroText>
            {view.isTopUp ? (
              <Tag>Top-up</Tag>
            ) : view.isShort ? (
              <Tag>Pot short</Tag>
            ) : (
              <Tag tone="paid">
                <Icon name="check" size={12} />
                Pot complete
              </Tag>
            )}
          </div>
          <Amount minor={view.netMinor} size="display" tone="hero" />
          <div className={styles.drawer}>
            <Avatar name={view.names} tone="hero" />
            <div>
              <p className={styles.name}>To {view.names}</p>
              <HeroText>
                Slot {String(view.period).padStart(2, '0')} · draw day{' '}
                {formatDate(view.drawDate, 'day')}
              </HeroText>
            </div>
          </div>
        </Hero>
        <Card layout="rows">
          <dl style={{ margin: 0 }}>
            <KVRow label="Throws confirmed" value={view.confirmedCount} />
            <KVRow label="Full pot" value={formatMoney(view.potMinor)} />
            <KVRow label="Collected" value={formatMoney(view.collectedMinor)} />
            <KVRow label="Banker’s fee" value={formatMoney(view.feeMinor)} />
            <KVRow label="Net draw" value={formatMoney(view.netMinor)} />
          </dl>
        </Card>
      </Screen>
    </form>
  );
}

function ConfirmDraw({ board, code, sender }: PartnerContext) {
  const navigate = useNavigate();
  const [isWrong, setIsWrong] = useState(false);
  const { partner } = board;
  const answer = payoutToAnswer(board);
  const { send, busy, error } = sender;
  if (!answer)
    return (
      <MessageScreen
        title="Nothing to confirm"
        text="When the banker pays your draw, you’ll be asked to confirm it here."
        href={links.partner(code)}
        action="Back to the partner"
      />
    );
  const { draw, amountMinor, memberId } = answer;
  const month = periodMonth(partner.terms, draw.period);
  const banker = bankerFirstName(partner);
  const receipt = `/p/${code}/draw/${draw.id}`;
  const problem = draw.payouts.find((p) => p.memberId === memberId)?.problem;

  return (
    <Screen
      title="Your draw"
      aside={
        <>
          {' '}
          <Card layout="rows">
            <dl style={{ margin: 0 }}>
              <KVRow label="Paid via" value={methodName(draw.method)} />
              <KVRow
                label="Sent"
                value={`${formatDate(jamaicaDate(draw.paidAt), 'day')} · ${formatTime(draw.paidAt)}`}
              />
              <KVRow label="Reference" value={draw.ref ?? 'None given'} />
              <KVRow label="From" value={`${bankerOf(partner)?.name ?? ''} (banker)`} />
              {draw.shortReason !== undefined && (
                <KVRow label="Paid short" value={draw.shortReason} />
              )}
            </dl>
          </Card>
          {problem !== undefined && (
            <Hint icon="alert">
              You told {banker}: “{problem}”. Confirm once it’s sorted out.
            </Hint>
          )}
          <Hint icon="wallet">
            Check that the money has reached you before you confirm. This closes the {month} draw.
          </Hint>
          {error && !isWrong && <Notice title="That wasn’t saved">{errorText(error)}</Notice>}
        </>
      }
      footer={
        <>
          <Button
            busy={busy}
            onClick={() =>
              void send({ type: 'acknowledge-draw', drawId: draw.id, memberId }).then((sent) => {
                if (sent) void navigate(receipt, { replace: true });
              })
            }
          >
            Yes, I got it
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setIsWrong(true);
            }}
          >
            Something’s wrong
          </Button>
        </>
      }
    >
      <Hero>
        <TopBar title="Your draw" backHref={links.partner(code)} tone="hero" />
        <span className={styles.badge}>
          <Icon name="arrow-down-left" size={20} />
        </span>
        <div className={styles.paid}>
          <HeroText>{banker} says they paid you</HeroText>
          <Amount minor={amountMinor} size="display" tone="hero" />
          <HeroText>
            {partner.terms.name} · {month} draw
          </HeroText>
        </div>
      </Hero>
      {isWrong && (
        <ReasonSheet
          title="What’s wrong?"
          description={`${banker} and the other members will see this. The draw stays open until it’s fixed.`}
          confirmLabel={`Tell ${banker}`}
          busy={busy}
          error={error}
          onClose={() => {
            setIsWrong(false);
          }}
          onConfirm={(reason) =>
            void send({ type: 'dispute-draw', drawId: draw.id, memberId, reason }).then((sent) => {
              if (sent) setIsWrong(false);
            })
          }
        />
      )}
    </Screen>
  );
}

export const PayPage = () => (
  <PartnerScreen>
    {(context) => {
      const { partner, viewer } = context.board;
      if (partner.status === 'draft')
        return (
          <MessageScreen
            title="Not started yet"
            text="Draws are paid once the partner starts."
            href={links.partner(context.code)}
            action="Back to the partner"
          />
        );
      return viewer.role === 'banker' ? <PayDraw {...context} /> : <ConfirmDraw {...context} />;
    }}
  </PartnerScreen>
);

/** For a drawer with no app, the banker confirms on their word. */
export function AcknowledgeForThem({ board, sender }: PartnerContext) {
  const waiting = board.partner.draws.flatMap((draw) =>
    drawStatus(board, draw) === 'Reversed'
      ? []
      : draw.payouts.flatMap((p) => {
          const member = findMember(board.partner, p.memberId);
          const canAnswer = member && (member.isBanker || !member.hasApp);
          return canAnswer && p.acknowledgedAt === undefined ? [{ draw, member }] : [];
        }),
  );
  return waiting.map(({ draw, member }) => (
    <Card key={`${draw.id}-${member.id}`}>
      <p className={styles.ask}>
        {member.isBanker
          ? 'Did you take your own draw?'
          : `${member.name} has no app. Did they tell you they got their ${periodMonth(board.partner.terms, draw.period)} draw?`}
      </p>
      <Button
        size="medium"
        busy={sender.busy}
        onClick={() =>
          void sender.send({ type: 'acknowledge-draw', drawId: draw.id, memberId: member.id })
        }
      >
        Yes, it was received
      </Button>
    </Card>
  ));
}
