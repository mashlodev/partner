import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router';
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
import { Panel, ReasonSheet, Sheet, SlotList } from '../organisms';
import {
  filledText,
  halvesToPair,
  isTrusted,
  joinRequests,
  openSlots,
  requestText,
  type SetupRow,
  setupRows,
  suggestedSlot,
} from '../selectors/setup';
import { Columns } from '../templates/Columns';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { PageTitle, Section } from '../templates/TopBar';
import { hasInlinePanel, useBreakpoint } from '../useBreakpoint';
import { OrderTools } from './ArrangePage';
import { HAND_CHOICES, type HandChoice } from './JoinPage';
import { SetupBar } from './SetupBar';
import styles from './SetupMembersPage.module.css';
import { ShareCode } from './ShareCode';
import { useDrawOrder } from './useDrawOrder';
import { usePanel } from './usePanel';

interface Issued {
  readonly memberId: string;
  readonly memberCode: string;
}

/** Add someone by hand. Then either send them their code, or go straight on to the next person. */
function AddPanel({
  board,
  sender,
  slot: asked,
  onClose,
  onAdded,
}: PartnerContext & {
  readonly slot?: number | undefined;
  /** Left out while the panel is always there beside the list. */
  readonly onClose?: (() => void) | undefined;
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
  const [lastAsked, setLastAsked] = useState(asked);
  if (asked !== lastAsked) {
    // "Add" on another slot, with the panel already open: keep what's typed, change the slot.
    setLastAsked(asked);
    if (asked !== undefined) setChosen(asked);
  }
  const form = useRef<HTMLFormElement>(null);
  const { key: visit, pathname } = useLocation();
  const isAskedFor = pathname.includes('/add');
  useEffect(() => {
    // A dialog sees to its own focus. Beside the list, go to the form when someone asks for it.
    if (isAskedFor && !form.current?.closest('dialog'))
      form.current?.querySelector('input')?.focus();
  }, [isAskedFor, visit]);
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
    setMemberId(newId());
    setName('');
    setPhone('');
    setChosen(undefined);
    if (another) setSaid(`${name.trim()} added. Send their code later from Codes & access.`);
    else onAdded({ memberId, memberCode: sent.memberCode ?? '' });
  }
  const isNameError = error?.field === 'name';
  const isSlotError = error?.field.startsWith('slot-') ?? false;

  return (
    <Panel
      variant="form"
      title="Add a member"
      description="For anyone, even people who won’t use the app."
      onClose={onClose}
    >
      <form
        ref={form}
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
    </Panel>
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
      <ButtonLink
        variant="secondary"
        size="medium"
        href={links.details(board.partnerCode, memberId)}
      >
        Edit {first}’s name or number
      </ButtonLink>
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
  | { readonly kind: 'invite' }
  | { readonly kind: 'member'; readonly id: string }
  | { readonly kind: 'share'; readonly issued: Issued };

function Members(context: PartnerContext) {
  const { board, code, sender } = context;
  const { partner } = board;
  const size = useBreakpoint();
  const { pathname } = useLocation();
  const { slot } = useParams();
  const panel = usePanel(`/new/3/${code}`);
  const [showing, setShowing] = useState<Showing | null>(null);
  const isPhone = size === 'phone';
  const order = useDrawOrder(partner, sender, true);
  if (partner.status !== 'draft')
    return (
      <MessageScreen
        title="Already started"
        text="The draw order is locked once a partner starts. You can still change people’s names and numbers from the board."
        href={links.board(code)}
        action="Go to the board"
      />
    );
  const rows = setupRows(board, order.partner);
  const filled = filledText(partner);
  const requests = joinRequests(partner);
  const { send, busy, error, clearError } = sender;
  const open = (next: Showing) => {
    clearError();
    setShowing(next);
  };
  const add = (position?: number) => {
    clearError();
    panel.open(links.addMember(code, position));
  };
  const close = () => {
    clearError();
    setShowing(null);
  };
  const member = showing?.kind === 'member' ? findMember(partner, showing.id) : undefined;
  const isAlwaysOpen = hasInlinePanel(size);
  const isAdding = pathname.includes('/add');
  const isFull = rows.every((row) => row.freeHalves === 0);

  const addPanel = (isAdding || isAlwaysOpen) && (
    <AddPanel
      {...context}
      slot={slot === undefined ? undefined : Number(slot)}
      onClose={isAlwaysOpen ? undefined : panel.close}
      onAdded={(issued) => {
        panel.close();
        open({ kind: 'share', issued });
      }}
    />
  );
  const asked = requests.length > 0 && (
    <Section title={`Asked to join (${String(requests.length)})`}>
      {isPhone && error && !showing && !isAdding && (
        <Notice title="They weren’t approved">{errorText(error)}</Notice>
      )}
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
  );
  const actionsFor = (row: SetupRow) => (
    <>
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
            {row.memberIds.length > 1 ? firstName(findMember(partner, id)?.name ?? '') : 'Change'}
          </Button>
        ))}
      {row.freeHalves > 0 && (
        <Button
          variant="link"
          size="small"
          icon="plus"
          aria-label={`Add someone to slot ${String(row.position)}`}
          onClick={() => {
            add(row.position);
          }}
        >
          Add
        </Button>
      )}
    </>
  );
  const sheets = (
    <>
      {showing?.kind === 'invite' && <InviteSheet {...context} onClose={close} />}
      {member && <MemberSheet {...context} member={member} onClose={close} />}
      {/* Not until the panel has gone, so focus has somewhere to come back to. */}
      {showing?.kind === 'share' && !isAdding && (
        <ShareCode board={board} {...showing.issued} onClose={close} />
      )}
    </>
  );
  const everyoneIn = isFull && (
    <Hint icon="check">Every hand is filled. Review the partner next.</Hint>
  );

  if (isPhone)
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
              add();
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
        {asked}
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
              {actionsFor(row)}
            </div>
          ))}
        </Card>
        <ButtonLink variant="link" icon="key" href={links.codes(code)}>
          Codes &amp; access
        </ButtonLink>
        {addPanel}
        {sheets}
        {everyoneIn}
      </Screen>
    );

  const problem = order.refused ?? (!showing && !isAdding ? error : null);
  return (
    <Screen title="Members and draw order" layout="wide">
      <SetupBar step={3} backHref={links.setup(2, code)} name={partner.terms.name} />
      <Columns side={addPanel}>
        <Card>
          <div className={styles.board}>
            <div className={styles.head}>
              <PageTitle
                title="Members & draw order"
                text="Drag rows or use the arrows. Dates update as you move people."
              />
              <div className={styles.actions}>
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
                <ButtonLink variant="secondary" size="medium" icon="key" href={links.codes(code)}>
                  Codes
                </ButtonLink>
                {/* Beside the list, only for someone tabbing, who would have the whole list to pass. */}
                <Button
                  icon="user-plus"
                  size="medium"
                  className={isAlwaysOpen ? styles.onFocus : undefined}
                  onClick={() => {
                    add();
                  }}
                >
                  Add member
                </Button>
              </div>
            </div>
            <OrderTools order={order} />
            <div className={styles.filled}>
              <h2 className={styles.count}>
                <span role="status">{filled.text}</span>
              </h2>
              {requests.length > 0 && (
                <span className={styles.waiting}>
                  {String(requests.length)} waiting for approval
                </span>
              )}
            </div>
            <Steps total={partner.terms.nHands} done={filled.filled} />
            {asked}
            {problem && <Notice title="That didn’t change">{errorText(problem)}</Notice>}
            <SlotList
              rows={rows}
              onMove={(from, to) => order.attempt({ type: 'move-slot', from, to })}
              endOf={actionsFor}
            />
            {size === 'desktop' && (
              <Hint align="start">
                Shortcut: Alt+↑ or Alt+↓ moves the row whose handle or arrows have focus.
              </Hint>
            )}
            {everyoneIn}
            <div className={styles.end}>
              <ButtonLink variant="secondary" size="medium" href={links.setup(2, code)}>
                Back to terms
              </ButtonLink>
              <ButtonLink size="medium" icon="chevron-right" href={links.setup(4, code)}>
                Review partner
              </ButtonLink>
            </div>
          </div>
        </Card>
      </Columns>
      {sheets}
    </Screen>
  );
}

export const SetupMembersPage = () => (
  <PartnerScreen bankerOnly>{(context) => <Members {...context} />}</PartnerScreen>
);
