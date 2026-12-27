import { type FormEvent, type ReactNode, useState } from 'react';
import { useNavigate } from 'react-router';
import { findMember } from '../../core/ledger';
import { links, whatsApp } from '../../shell/links';
import { useServices } from '../../shell/services';
import { Button, ButtonLink, Card, StatusChip, TextField, Toggle } from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatMoney } from '../format';
import { Amount, Hint, ListRow, Notice, StatTile } from '../molecules';
import { Hero, HeroStats, HeroText, ReasonSheet, Sheet } from '../organisms';
import { type MemberView, memberView } from '../selectors/member';
import { bankerFirstName, nextThrow, viewerOf } from '../selectors/partner';
import type { PartnerContext } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import { ShareCode } from './ShareCode';
import styles from './MemberPage.module.css';

const CANNOT_REPLACE = {
  'has-drawn':
    'They have already drawn, so nobody can take their place. What they owe shows as arrears, and everyone sees the shortfall.',
  'all-paid':
    'They have thrown for the final month, so there is nothing left for a new member to throw.',
  'is-banker': 'The banker can’t be replaced.',
} as const;

interface ReplaceProps extends PartnerContext {
  readonly member: MemberView;
  readonly onClose: () => void;
  readonly onDone: (memberId: string, code: string | undefined) => void;
}

/** Nobody leaves a running partner without someone to take over (BR-7). */
function ReplaceSheet({ member, sender, onClose, onDone }: ReplaceProps) {
  const { newId } = useServices();
  const [memberId] = useState(newId);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hasApp, setHasApp] = useState(true);
  const [reason, setReason] = useState('');
  const { send, busy, error, clearError } = sender;
  const first = firstName(member.name);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = await send({
      type: 'replace-member',
      oldMemberId: member.id,
      memberId,
      name,
      ...(phone.trim() && { phone: phone.trim() }),
      hasApp,
      reason,
    });
    if (sent) onDone(memberId, sent.memberCode);
  }
  const errorFor = (field: string) => (error?.field === field ? errorText(error) : undefined);

  return (
    <Sheet
      title={`Replace ${first}`}
      description={`The new member takes slot ${member.slot} and throws from ${member.replaceFrom}.`}
      onClose={onClose}
    >
      <form noValidate className="stack" onSubmit={(event) => void submit(event)}>
        <Hint icon="banknote">
          {first} has paid in {formatMoney(member.paidInMinor)}. The two of them settle that between
          themselves. The app doesn’t track it.
        </Hint>
        {member.owedMinor > 0 && (
          <Hint icon="alert">
            {first} still owes {formatMoney(member.owedMinor)} for {member.owedFor}. That stays on{' '}
            {first}’s record.
          </Hint>
        )}
        <TextField
          label="New member’s full name"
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
          hint="Optional · only you see it"
          icon="phone"
          type="tel"
          autoComplete="off"
          value={phone}
          onChange={(event) => {
            setPhone(event.currentTarget.value);
          }}
        />
        <TextField
          label="Reason"
          hint="Everyone in the partner sees this"
          value={reason}
          error={errorFor('reason')}
          onChange={(event) => {
            setReason(event.currentTarget.value);
            clearError();
          }}
        />
        <Card>
          <div className={styles.toggle}>
            <span id="replace-app">They’ll use the app</span>
            <Toggle label="They’ll use the app" checked={hasApp} onChange={setHasApp} />
          </div>
        </Card>
        {error && error.field !== 'name' && error.field !== 'reason' && (
          <Notice title={`${first} wasn’t replaced`}>{errorText(error)}</Notice>
        )}
        <Button type="submit" busy={busy}>
          Replace {first}
        </Button>
      </form>
    </Sheet>
  );
}

/** Everything the banker can see and do about one member. Fills a phone's screen, or a panel. */
export function MemberDetail({
  id,
  top,
  ...context
}: PartnerContext & { readonly id: string; readonly top?: ReactNode }) {
  const { board, code, today, sender } = context;
  const navigate = useNavigate();
  const [showing, setShowing] = useState<'replace' | 'default' | null>(null);
  const [reversing, setReversing] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ memberId: string; memberCode: string } | null>(null);
  const member = memberView(board.partner, id, today);

  if (!member)
    return (
      <>
        {top}
        <Hint>We can’t find them. They may have been removed from this partner.</Hint>
      </>
    );
  const { send, busy, error } = sender;
  const first = firstName(member.name);
  const next = nextThrow(board.partner, id, today);
  const isMe = viewerOf(board)?.id === id;
  const isLate = member.owedMinor > 0;
  const hasLeft = board.partner.members.find((m) => m.id === id)?.status === 'replaced';
  const close = () => {
    sender.clearError();
    setShowing(null);
    setReversing(null);
  };

  return (
    <>
      <Hero align="start">
        {top}
        <div className={styles.top}>
          <div>
            <HeroText>
              {isLate
                ? `Owes for ${member.owedFor}`
                : member.leftMinor > 0
                  ? `To throw for ${next?.month ?? ''}`
                  : 'Left to throw'}
            </HeroText>
            <Amount
              minor={isLate ? member.owedMinor : member.leftMinor}
              size="display"
              tone="hero"
            />
            <HeroText>{hasLeft ? 'Replaced by another member' : member.headline}</HeroText>
          </div>
          <StatusChip status={member.status} />
        </div>
        <HeroStats>
          <StatTile label="Slot" value={member.slot} />
          <StatTile label="On time" value={member.onTime} />
          <StatTile label="Paid in" value={formatMoney(member.paidInMinor)} />
        </HeroStats>
      </Hero>

      {!hasLeft && (
        <Section title="What do you want to do?">
          <Card layout="rows">
            {next && (
              <ListRow
                icon="banknote"
                tone="sunken"
                title={isMe ? 'Record my throw' : 'Record a throw for them'}
                meta={`${formatMoney(next.amountMinor)} for ${next.month}`}
                href={links.throwHand(code, id)}
                chevron
              />
            )}
            {member.replaceable === 'yes' && (
              <ListRow
                icon="users"
                tone="sunken"
                title="Replace member"
                meta={`A new member takes the slot and throws from ${member.replaceFrom}`}
                onClick={() => {
                  sender.clearError();
                  setShowing('replace');
                }}
                chevron
              />
            )}
            {isLate && !member.isDefaulted && (
              <ListRow
                icon="alert"
                tone="late"
                title="Mark in default"
                meta="Shows on the board and on their record"
                onClick={() => {
                  sender.clearError();
                  setShowing('default');
                }}
                chevron
              />
            )}
          </Card>
          {next && !isMe && (
            <ButtonLink
              variant="secondary"
              size="medium"
              icon="message"
              target="_blank"
              rel="noopener noreferrer"
              href={whatsApp(
                `Hi ${first}, a reminder from ${board.partner.terms.name}: your ${next.month} throw of ${formatMoney(next.amountMinor)} ${next.daysLeft < 0 ? 'was' : 'is'} due ${formatDate(next.dueDate, 'day')}. – ${bankerFirstName(board.partner)}`,
              )}
            >
              Send a reminder on WhatsApp
            </ButtonLink>
          )}
          {member.replaceable !== 'yes' && !isMe && (
            <Hint icon="lock">{CANNOT_REPLACE[member.replaceable]}</Hint>
          )}
        </Section>
      )}

      <Section title="Throws">
        <Card layout="rows">
          {member.history.map((item) => (
            <div key={item.period} className={styles.item}>
              <div className={styles.words}>
                <p className={styles.month}>{item.month}</p>
                <p className={styles.text}>{item.text}</p>
              </div>
              {item.throwId !== undefined && (
                <Button
                  variant="link"
                  size="small"
                  aria-label={`Reverse the ${item.month} throw`}
                  onClick={() => {
                    sender.clearError();
                    setReversing(item.throwId ?? null);
                  }}
                >
                  Reverse
                </Button>
              )}
              <StatusChip status={item.status} />
            </div>
          ))}
        </Card>
      </Section>
      <Card layout="rows">
        <ListRow
          icon="lock"
          tone="sunken"
          title={isMe ? 'My details' : 'Their details'}
          meta="Edit or delete the name and phone number"
          href={links.details(code, id)}
          chevron
        />
      </Card>
      <Hint icon="lock">Every step is logged and visible to the partner.</Hint>

      {showing === 'default' && (
        <ReasonSheet
          title={`Mark ${first} in default`}
          description="Everyone sees this, and it stays on their record. You can still replace them afterwards."
          confirmLabel="Mark in default"
          busy={busy}
          error={error}
          onClose={close}
          onConfirm={(reason) =>
            void send({ type: 'mark-default', memberId: id, reason }).then((sent) => {
              if (sent) close();
            })
          }
        />
      )}
      {reversing !== null && (
        <ReasonSheet
          title="Reverse this throw"
          description="The throw stays on the record, marked as reversed, and the hand shows as unpaid again."
          confirmLabel="Reverse throw"
          busy={busy}
          error={error}
          onClose={close}
          onConfirm={(reason) =>
            void send({ type: 'reverse-throw', throwId: reversing, reason }).then((sent) => {
              if (sent) close();
            })
          }
        />
      )}
      {showing === 'replace' && (
        <ReplaceSheet
          {...context}
          member={member}
          onClose={close}
          onDone={(memberId, memberCode) => {
            close();
            if (memberCode === undefined) void navigate(`/p/${code}/member/${memberId}`);
            else setIssued({ memberId, memberCode });
          }}
        />
      )}
      {issued && (
        <ShareCode
          board={board}
          memberId={issued.memberId}
          memberCode={issued.memberCode}
          onClose={() => {
            void navigate(`/p/${code}/member/${issued.memberId}`);
            setIssued(null);
          }}
        />
      )}
    </>
  );
}

/** One member on a phone, where there is no room for the board beside them. */
export function MemberScreen({ id, ...context }: PartnerContext & { readonly id: string }) {
  const { board, code } = context;
  const name = findMember(board.partner, id)?.name ?? 'Member not found';
  return (
    <Screen title={name} nav={{ current: 'partners', partnerCode: code }}>
      <MemberDetail
        {...context}
        id={id}
        top={
          <TopBar
            title={name}
            backHref={links.board(code)}
            backLabel="Back to the board"
            tone={memberView(board.partner, id, context.today) ? 'hero' : 'surface'}
          />
        }
      />
    </Screen>
  );
}
