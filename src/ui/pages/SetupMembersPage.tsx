import { type FormEvent, useState } from 'react';
import { findMember } from '../../core/ledger';
import type { Member } from '../../core/types';
import { formatPartnerCode } from '../../core/codes';
import { links, shareable, whatsApp } from '../../shell/links';
import { useServices } from '../../shell/services';
import { useCopy } from '../../shell/share';
import {
  Button,
  ButtonLink,
  Card,
  Icon,
  Segmented,
  Select,
  SlotTile,
  Steps,
  Tag,
  TextField,
  Toggle,
} from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatMoney } from '../format';
import { Hint, KVRow, Notice } from '../molecules';
import { ReasonSheet, Sheet } from '../organisms';
import {
  filledText,
  halvesToPair,
  isTrusted,
  joinRequests,
  openSlots,
  requestText,
  setupRows,
  suggestedSlot,
} from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle, Section } from '../templates/TopBar';
import { HAND_CHOICES, type HandChoice } from './JoinPage';
import { SetupBar } from './SetupBar';
import styles from './SetupMembersPage.module.css';
import { ShareCode } from './ShareCode';

interface Issued {
  readonly memberId: string;
  readonly memberCode: string;
}

/** Add someone by hand. Then either send them their code, or go straight on to the next person. */
function AddSheet({
  board,
  sender,
  slot: asked,
  onClose,
  onAdded,
}: PartnerContext & {
  readonly slot?: number | undefined;
  readonly onClose: () => void;
  readonly onAdded: (issued: Issued) => void;
}) {
  const { newId } = useServices();
  const { partner } = board;
  const [memberId, setMemberId] = useState(newId);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [hands, setHands] = useState<HandChoice>('2');
  const [hasApp, setHasApp] = useState(true);
  const [chosen, setChosen] = useState(asked);
  const [said, setSaid] = useState('');
  const { send, busy, error, clearError } = sender;
  const slots = openSlots(partner);
  const slot = slots.find((s) => s.value === chosen)?.value ?? suggestedSlot(partner);

  async function add(another: boolean) {
    const sent = await send({
      type: 'add-member',
      memberId,
      name,
      ...(phone.trim() && { phone: phone.trim() }),
      halves: Number(hands),
      hasApp,
      ...(slot !== undefined && { slot }),
    });
    if (!sent) return;
    if (another) {
      setSaid(`${name.trim()} added. Send their code later from Codes & access.`);
      setMemberId(newId());
      setName('');
      setPhone('');
    } else onAdded({ memberId, memberCode: sent.memberCode ?? '' });
  }
  const isNameError = error?.field === 'name';
  const isSlotError = error?.field.startsWith('slot-') ?? false;

  return (
    <Sheet
      title="Add a member"
      description="For anyone, even people who won’t use the app."
      onClose={onClose}
    >
      <form
        noValidate
        className="stack"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void add(false);
        }}
      >
        <TextField
          label="Full name"
          autoComplete="off"
          value={name}
          error={isNameError ? errorText(error) : undefined}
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
        <Card>
          <Segmented label="Hands" options={HAND_CHOICES} value={hands} onChange={setHands} />
        </Card>
        {slots.length > 0 && (
          <Select
            label="Draw slot"
            value={String(slot)}
            options={slots.map((s) => ({
              value: String(s.value),
              label: `${s.label}${s.isLocked ? ' · trusted only' : ''}`,
            }))}
            error={isSlotError && error ? errorText(error) : undefined}
            onChange={(event) => {
              setChosen(Number(event.currentTarget.value));
              clearError();
            }}
          />
        )}
        <Card>
          <div className={styles.setting}>
            <div>
              <p className={styles.name}>They’ll use the app</p>
              <p id="has-app" className={styles.meta}>
                Turn this off if you’ll record their throws for them.
              </p>
            </div>
            <Toggle
              label="They’ll use the app"
              describedBy="has-app"
              checked={hasApp}
              onChange={setHasApp}
            />
          </div>
        </Card>
        {error && !isNameError && !isSlotError && (
          <Notice title="They weren’t added">{errorText(error)}</Notice>
        )}
        <Hint>
          Ask them first. Their name is seen by the other members and stored in the United States.
        </Hint>
        <Button type="submit" busy={busy}>
          {slot === undefined ? 'Add member' : `Add to slot ${String(slot)}`}
        </Button>
        <Button
          variant="link"
          busy={busy}
          onClick={() => void add(true)}
          style={{ justifySelf: 'center' }}
        >
          Add and add another
        </Button>
        <p role="status" className={styles.said}>
          {said}
        </p>
      </form>
    </Sheet>
  );
}

/** What the banker can change about one member before the start. */
function MemberSheet({
  board,
  sender,
  member,
  onClose,
}: PartnerContext & { readonly member: Member; readonly onClose: () => void }) {
  const [isVouching, setIsVouching] = useState(false);
  const { send, busy, error } = sender;
  const memberId = member.id;
  const pair = halvesToPair(board, memberId);
  const first = firstName(member.name);
  const finish = async (work: Promise<object | null>) => {
    if (await work) onClose();
  };
  if (isVouching)
    return (
      <ReasonSheet
        title={`Vouch for ${first}`}
        description="They can then draw in the early slots, even if this is their first partner."
        confirmLabel={`Vouch for ${first}`}
        busy={busy}
        error={error}
        onClose={onClose}
        onConfirm={(reason) => void finish(send({ type: 'trust-member', memberId, reason }))}
      />
    );
  return (
    <Sheet title={member.name} onClose={onClose}>
      <Card layout="rows">
        <dl style={{ margin: 0 }}>
          <KVRow label="Phone number" value={member.phone ?? 'Not given'} />
          <KVRow
            label="Terms"
            value={member.termsAcceptedAt === undefined ? 'Not accepted yet' : 'Accepted'}
          />
        </dl>
      </Card>
      {error && <Notice title="Nothing changed">{errorText(error)}</Notice>}
      {pair?.others.map((other) => (
        <Button
          key={other.position}
          variant="secondary"
          size="medium"
          busy={busy}
          onClick={() =>
            void finish(send({ type: 'pair-halves', from: pair.from, to: other.position }))
          }
        >
          Share slot {String(other.position)} with {other.name}
        </Button>
      ))}
      {!member.hasApp && member.termsAcceptedAt === undefined && (
        <Button
          variant="secondary"
          size="medium"
          busy={busy}
          onClick={() => void finish(send({ type: 'accept-terms', memberId }))}
        >
          {first} told me they accept the terms
        </Button>
      )}
      {!isTrusted(board.partner, memberId) && (
        <Button
          variant="secondary"
          size="medium"
          onClick={() => {
            setIsVouching(true);
          }}
        >
          Vouch for {first}
        </Button>
      )}
      <Button
        variant="secondary"
        size="medium"
        busy={busy}
        onClick={() => void finish(send({ type: 'remove-member', memberId }))}
      >
        Remove {first} from this partner
      </Button>
    </Sheet>
  );
}

function InviteSheet({ board, onClose }: PartnerContext & { readonly onClose: () => void }) {
  const { said, copyText } = useCopy();
  const { partner, partnerCode } = board;
  const link = shareable(links.join(partnerCode));
  const message = `Join ${partner.terms.name}: ${formatMoney(partner.terms.handMinor)} a hand. See the terms and ask to join: ${link}`;
  return (
    <Sheet
      title="Invite link"
      description="Anyone with it can read the terms and ask to join. You approve each person."
      onClose={onClose}
    >
      <Card layout="rows">
        <dl style={{ margin: 0 }}>
          <KVRow label="Partner code" value={formatPartnerCode(partnerCode)} />
        </dl>
        <p className={styles.address}>{link}</p>
      </Card>
      <ButtonLink icon="message" target="_blank" rel="noopener noreferrer" href={whatsApp(message)}>
        Share on WhatsApp
      </ButtonLink>
      <Button variant="secondary" icon="copy" onClick={() => void copyText(message, 'Message')}>
        Copy message
      </Button>
      <p role="status" className={styles.said}>
        {said}
      </p>
    </Sheet>
  );
}

type Showing =
  | { readonly kind: 'add'; readonly slot?: number }
  | { readonly kind: 'invite' }
  | { readonly kind: 'member'; readonly id: string }
  | { readonly kind: 'share'; readonly issued: Issued };

function Members(context: PartnerContext) {
  const { board, code, sender } = context;
  const { partner } = board;
  const [showing, setShowing] = useState<Showing | null>(null);
  if (partner.status !== 'draft')
    return (
      <MessageScreen
        title="Already started"
        text="Members and the draw order are locked once a partner starts."
        href={links.board(code)}
        action="Go to the board"
      />
    );
  const rows = setupRows(board);
  const filled = filledText(partner);
  const requests = joinRequests(partner);
  const { send, busy, error, clearError } = sender;
  const open = (next: Showing) => {
    clearError();
    setShowing(next);
  };
  const close = () => {
    clearError();
    setShowing(null);
  };
  const member = showing?.kind === 'member' ? findMember(partner, showing.id) : undefined;

  return (
    <Screen
      title="Members and draw order"
      footer={<ButtonLink href={links.setup(4, code)}>Review partner</ButtonLink>}
    >
      <SetupBar step={3} backHref={links.setup(2, code)} />
      <PageTitle
        title="Members & draw order"
        text="Add people yourself or share a link. You decide who draws in which month."
      />
      <div className="side-by-side">
        <Button
          icon="user-plus"
          size="medium"
          onClick={() => {
            open({ kind: 'add' });
          }}
        >
          Add member
        </Button>
        <Button
          variant="secondary"
          icon="link"
          size="medium"
          onClick={() => {
            open({ kind: 'invite' });
          }}
        >
          Invite link
        </Button>
      </div>
      {requests.length > 0 && (
        <Section title={`Asked to join (${String(requests.length)})`}>
          {error && !showing && <Notice title="They weren’t approved">{errorText(error)}</Notice>}
          <Card layout="rows">
            {requests.map((person) => (
              <div key={person.id} className={styles.row}>
                <div className={styles.words}>
                  <p className={styles.name}>{person.name}</p>
                  <p className={styles.meta}>{requestText(partner, person)}</p>
                </div>
                <Button
                  variant="link"
                  size="small"
                  busy={busy}
                  aria-label={`Decline ${person.name}`}
                  onClick={() => void send({ type: 'remove-member', memberId: person.id })}
                >
                  Decline
                </Button>
                <Button
                  size="small"
                  icon="check"
                  busy={busy}
                  aria-label={`Approve ${person.name}`}
                  onClick={() => void send({ type: 'approve-join', memberId: person.id })}
                >
                  Approve
                </Button>
              </div>
            ))}
          </Card>
        </Section>
      )}
      <div className={styles.filled}>
        <h2 className={styles.count}>
          <span role="status">{filled.text}</span>
        </h2>
        <ButtonLink variant="link" size="small" icon="shuffle" href={links.arrange(code)}>
          Arrange order
        </ButtonLink>
      </div>
      <Steps total={partner.terms.nHands} done={filled.filled} />
      <Card layout="rows">
        {rows.map((row) => (
          <div key={row.position} className={styles.row}>
            <SlotTile
              position={row.position}
              month={row.month}
              state={row.memberIds.length === 0 ? 'open' : 'taken'}
            />
            <div className={styles.words}>
              <p className={styles.name}>
                {row.names}{' '}
                {row.isLocked && (
                  <span className={styles.lock}>
                    <Icon name="lock" size={12} />
                    <span className="visually-hidden">Trusted members only</span>
                  </span>
                )}{' '}
                {row.isNoApp && <Tag>No app</Tag>}
              </p>
              <p className={styles.meta}>{row.meta}</p>
            </div>
            {row.memberIds
              .filter((id) => !findMember(partner, id)?.isBanker)
              .map((id) => (
                <Button
                  key={id}
                  variant="link"
                  size="small"
                  aria-label={`Change ${findMember(partner, id)?.name ?? ''}`}
                  onClick={() => {
                    open({ kind: 'member', id });
                  }}
                >
                  {row.memberIds.length > 1
                    ? firstName(findMember(partner, id)?.name ?? '')
                    : 'Change'}
                </Button>
              ))}
            {row.freeHalves > 0 && (
              <Button
                variant="link"
                size="small"
                icon="plus"
                aria-label={`Add someone to slot ${String(row.position)}`}
                onClick={() => {
                  open({ kind: 'add', slot: row.position });
                }}
              >
                Add
              </Button>
            )}
          </div>
        ))}
      </Card>
      <ButtonLink variant="link" icon="key" href={links.codes(code)}>
        Codes &amp; access
      </ButtonLink>
      {showing?.kind === 'add' && (
        <AddSheet
          {...context}
          slot={showing.slot}
          onClose={close}
          onAdded={(issued) => {
            open({ kind: 'share', issued });
          }}
        />
      )}
      {showing?.kind === 'invite' && <InviteSheet {...context} onClose={close} />}
      {member && <MemberSheet {...context} member={member} onClose={close} />}
      {showing?.kind === 'share' && <ShareCode board={board} {...showing.issued} onClose={close} />}
      {rows.every((row) => row.freeHalves === 0) && (
        <Hint icon="check">Every hand is filled. Review the partner next.</Hint>
      )}
    </Screen>
  );
}

export const SetupMembersPage = () => (
  <PartnerScreen bankerOnly>{(context) => <Members {...context} />}</PartnerScreen>
);
