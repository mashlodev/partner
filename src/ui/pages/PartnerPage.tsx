import { useState } from 'react';
import { links } from '../../shell/links';
import {
  Avatar,
  Button,
  ButtonLink,
  Card,
  Icon,
  IconButton,
  StatusChip,
  Steps,
  Tag,
} from '../atoms';
import { errorText } from '../copy/errors';
import { firstName, formatDate, formatHands, formatMoney, plural } from '../format';
import { Amount, HeroAction, Hint, KVRow, ListRow, Notice } from '../molecules';
import { Hero, HeroActions, HeroText, Sheet, SwapCard } from '../organisms';
import {
  bankerFirstName,
  bankerOf,
  myDraw,
  nextThrow,
  potView,
  progressOf,
  runsText,
  scheduleHighlights,
  scheduleItems,
  termsRows,
  viewerOf,
} from '../selectors/partner';
import { canEditTerms } from '../selectors/edit';
import { memberView } from '../selectors/member';
import { payoutToAnswer } from '../selectors/receipt';
import { mustAcceptTerms, openSwaps } from '../selectors/setup';
import { type PartnerContext, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { HeaderAction, Section, TopBar, WideHeader } from '../templates/TopBar';
import { useBreakpoint } from '../useBreakpoint';
import { WaitingThrows } from './WaitingThrows';
import styles from './PartnerPage.module.css';
import { KeyRequests } from './KeyRequests';
import { Schedule, ShortSchedule } from './Schedule';

const Terms = ({ board, today }: Pick<PartnerContext, 'board' | 'today'>) => (
  <Card layout="rows">
    <dl style={{ margin: 0 }}>
      {termsRows(board.partner.terms, today).map((row) => (
        <KVRow key={row.label} {...row} />
      ))}
    </dl>
  </Card>
);

/** Asked once of someone the banker added by hand (FR-04). */
function AcceptTerms({ board, today, sender }: PartnerContext) {
  const me = viewerOf(board);
  if (!me) return null;
  const draw = myDraw(board.partner, me.id);
  return (
    <Section title="Do you accept these terms?">
      <Terms board={board} today={today} />
      {draw && <Hint icon="calendar">Your draw is {formatDate(draw.drawDate, 'full')}.</Hint>}
      {sender.error && <Notice title="That wasn’t saved">{errorText(sender.error)}</Notice>}
      <Button
        busy={sender.busy}
        onClick={() => void sender.send({ type: 'accept-terms', memberId: me.id })}
      >
        Accept the terms
      </Button>
      <Hint>
        This also agrees to the <a href={links.privacy}>privacy notice</a> and your details being
        stored in the United States. Your acceptance is saved with the date, and the banker can see
        it.
      </Hint>
    </Section>
  );
}

function BankerCard({ board, today }: PartnerContext) {
  const { partner } = board;
  const { terms } = partner;
  const progress = progressOf(partner, today);
  const hasStarted = partner.status !== 'draft';
  const banker = bankerOf(partner)?.name ?? '';
  return (
    <div className={styles.banker}>
      <div className={styles.bankerTop}>
        <Avatar name={banker} tone="hero" />
        <div className={styles.who}>
          <span className={styles.role}>Banker</span>
          <span className={styles.name}>{board.viewer.role === 'banker' ? 'You' : banker}</span>
        </div>
        <span className={styles.pill}>Monthly</span>
      </div>
      <HeroText>
        {formatMoney(terms.handMinor)} hand · {plural(terms.nHands, 'hand')} · {runsText(terms)}
      </HeroText>
      <Steps
        total={terms.nHands}
        done={hasStarted ? progress.done : 0}
        showCurrent={hasStarted}
        tone="hero"
      />
      <div className={styles.progress}>
        <span>
          {hasStarted
            ? `${progress.text} · ${progress.month}`
            : `Starts ${formatDate(terms.startDate, 'full')}`}
        </span>
        {hasStarted && <span className={styles.left}>{progress.left}</span>}
      </div>
    </div>
  );
}

export function PartnerDetail(context: PartnerContext) {
  const { board, code, today, sender } = context;
  const { partner } = board;
  const [showing, setShowing] = useState<'more' | 'schedule' | 'terms' | null>(null);
  const isPhone = useBreakpoint() === 'phone';
  const me = viewerOf(board);
  const hasStarted = partner.status !== 'draft';
  const items = scheduleItems(board, today);
  const progress = progressOf(partner, today);
  const next = me && nextThrow(partner, me.id, today);
  const draw = me && myDraw(partner, me.id);
  const answer = payoutToAnswer(board);
  const swaps = openSwaps(board);
  const currentRow = items[progress.period - 1];
  const close = () => {
    setShowing(null);
  };

  const drawsTo = (
    <p className={styles.draws}>
      <Icon name="calendar" size={14} />
      {currentRow?.state === 'Drawn' ? 'Drawn by' : 'Draws to'}{' '}
      {currentRow?.names === 'You' ? 'you' : currentRow?.names} · {currentRow?.day}
    </p>
  );
  const notices = (
    <>
      {answer && (
        <Card>
          <div className={styles.alert}>
            <p className={styles.alertText}>
              <strong>{bankerFirstName(partner)} says they paid you</strong>
              <br />
              {formatMoney(answer.amountMinor)}. Check that you got it, then say so.
            </p>
            <ButtonLink size="medium" href={links.pay(code)}>
              Check my draw
            </ButtonLink>
          </div>
        </Card>
      )}
      <WaitingThrows board={board} />
      <KeyRequests board={board} sender={sender} />
      {me &&
        swaps.map((swap) => (
          <SwapCard key={swap.id} swap={swap} sender={sender} memberId={me.id} />
        ))}
      {mustAcceptTerms(board) && <AcceptTerms {...context} />}
    </>
  );
  const fullSchedule = (
    <Button
      variant="link"
      size="small"
      onClick={() => {
        setShowing('schedule');
      }}
    >
      Full schedule
    </Button>
  );
  const phone = (
    <>
      <Hero>
        <TopBar
          title={partner.terms.name}
          backHref={links.home}
          backLabel="Home"
          tone="hero"
          end={
            <IconButton
              icon="more"
              label="More about this partner"
              tone="hero"
              onClick={() => {
                setShowing('more');
              }}
            />
          }
        />
        <BankerCard {...context} />
        {hasStarted ? (
          <>
            <div className={styles.pot}>
              <HeroText>Pot this month</HeroText>
              <Amount
                minor={potView(partner, progress.period, today).potMinor}
                size="display"
                tone="hero"
              />
              {drawsTo}
            </div>
            <HeroActions>
              {next && (
                <HeroAction
                  icon="arrow-up-right"
                  label="Throw"
                  primary
                  href={links.throwHand(code)}
                />
              )}
              {draw && !draw.hasDrawn && (
                <HeroAction icon="shuffle" label="Swap draw" href={links.swap(code)} />
              )}
              <HeroAction
                icon="more"
                label="More"
                onClick={() => {
                  setShowing('more');
                }}
              />
            </HeroActions>
          </>
        ) : (
          draw && (
            <div className={styles.pot}>
              <HeroText>
                Your draw · slot {String(draw.position)} · {formatDate(draw.drawDate, 'month-year')}
              </HeroText>
              <Amount minor={draw.amountMinor} size="display" tone="hero" />
              <HeroText>
                {formatHands(me.halves)} · {formatDate(draw.drawDate, 'full')}
              </HeroText>
            </div>
          )
        )}
      </Hero>

      {notices}
      <Section title="Draw schedule" end={fullSchedule}>
        <Schedule items={scheduleHighlights(items)} />
      </Section>
    </>
  );
  const { terms } = partner;
  const isBanker = board.viewer.role === 'banker';
  const history = hasStarted && me ? (memberView(partner, me.id, today)?.history ?? []) : [];
  const wide = (
    <>
      <WideHeader
        title={terms.name}
        tag={<Tag tone={isBanker ? 'ink' : 'outline'}>{isBanker ? 'Banker' : 'Member'}</Tag>}
        text={`Banker: ${isBanker ? 'you' : (bankerOf(partner)?.name ?? '')} · ${formatMoney(terms.handMinor)} hand · ${plural(terms.nHands, 'hand')} · ${runsText(terms)}`}
        backHref={links.home}
        backLabel="Home"
      >
        <HeaderAction
          icon="more"
          label="More"
          onClick={() => {
            setShowing('more');
          }}
        />
        {hasStarted && <HeaderAction icon="users" label="Board" href={links.board(code)} />}
        {hasStarted && draw && !draw.hasDrawn && (
          <HeaderAction icon="shuffle" label="Swap draw" href={links.swap(code)} />
        )}
        {hasStarted && next && (
          <HeaderAction
            icon="arrow-up-right"
            label={`Throw for ${next.month}`}
            href={links.throwHand(code)}
            primary
          />
        )}
      </WideHeader>
      <div className={styles.layout}>
        <div className={styles.lead}>
          <Hero align="start">
            <div className={styles.potLine}>
              <div>
                <HeroText>{hasStarted ? 'Pot this month' : 'Your draw'}</HeroText>
                <Amount
                  minor={
                    hasStarted
                      ? potView(partner, progress.period, today).potMinor
                      : (draw?.amountMinor ?? 0)
                  }
                  size="display"
                  tone="hero"
                />
              </div>
              {hasStarted ? drawsTo : <span className={styles.pill}>Monthly</span>}
            </div>
            <Steps
              total={terms.nHands}
              done={hasStarted ? progress.done : 0}
              showCurrent={hasStarted}
              tone="hero"
            />
            <div className={styles.progress}>
              <span>
                {hasStarted
                  ? `${progress.text} · ${progress.month}`
                  : `Starts ${formatDate(terms.startDate, 'full')}`}
              </span>
              {draw && (
                <span className={styles.left}>
                  {draw.hasDrawn ? 'You drew on' : 'Your draw:'} {formatDate(draw.drawDate, 'full')}
                </span>
              )}
            </div>
          </Hero>
          {notices}
        </div>
        {history.length > 0 && (
          <div className={styles.throws}>
            <Card>
              <section aria-labelledby="throws" className={styles.panel}>
                <h2 id="throws" className={styles.panelTitle}>
                  Your throws
                </h2>
                <ul className="plain-list">
                  {history.map((item) => (
                    <li key={item.period} className={styles.thrown}>
                      <div>
                        <p className={styles.month}>{item.month}</p>
                        <p className={styles.thrownText}>{item.text}</p>
                      </div>
                      {item.receiptId !== undefined && (
                        <a
                          href={links.receipt(code, item.receiptId)}
                          aria-label={`Receipt for ${item.month}`}
                          className={styles.receipt}
                        >
                          Receipt
                        </a>
                      )}
                      <StatusChip status={item.status} />
                    </li>
                  ))}
                </ul>
              </section>
            </Card>
            <Card>
              <section aria-labelledby="terms" className={styles.panel}>
                <h2 id="terms" className={styles.panelTitle}>
                  Terms
                </h2>
                <dl style={{ margin: 0 }}>
                  {termsRows(terms, today).map((row) => (
                    <KVRow key={row.label} {...row} />
                  ))}
                </dl>
              </section>
            </Card>
          </div>
        )}
        <div className={styles.slots}>
          <Card>
            <section aria-labelledby="slots" className={styles.panel}>
              <div className={styles.panelTop}>
                <h2 id="slots" className={styles.panelTitle}>
                  Draw schedule
                </h2>
                {fullSchedule}
              </div>
              <ShortSchedule items={items} />
            </section>
          </Card>
        </div>
      </div>
    </>
  );

  return (
    <Screen
      title={partner.terms.name}
      layout={isPhone ? 'form' : 'wide'}
      nav={{ current: 'partners', partnerCode: code }}
    >
      {isPhone ? phone : wide}
      {showing === 'more' && (
        <Sheet title={partner.terms.name} onClose={close}>
          <Card layout="rows">
            {hasStarted && (
              <ListRow
                icon="users"
                tone="sunken"
                title="Payment board"
                meta="Who has thrown this month"
                href={links.board(code)}
                chevron
              />
            )}
            <ListRow
              icon="activity"
              tone="sunken"
              title="Activity"
              meta="Everything that changed, in order"
              href={links.activity(code)}
              chevron
            />
            <ListRow
              icon="lock"
              tone="sunken"
              title="Terms"
              meta="Hand, dates and fee"
              onClick={() => {
                setShowing('terms');
              }}
              chevron
            />
            {canEditTerms(board) && (
              <ListRow
                icon="pencil"
                tone="sunken"
                title="Edit partner"
                meta="Name, days and draw order"
                href={links.edit(code)}
                chevron
              />
            )}
            {board.viewer.role === 'banker' && (
              <ListRow
                icon="key"
                tone="sunken"
                title="Codes & access"
                meta="Member codes and your banker key"
                href={links.codes(code)}
                chevron
              />
            )}
          </Card>
        </Sheet>
      )}
      {showing === 'schedule' && (
        <Sheet
          title="Draw schedule"
          description="Who draws when, if everyone throws."
          onClose={close}
        >
          <Schedule items={items} />
        </Sheet>
      )}
      {showing === 'terms' && (
        <Sheet
          title="Terms"
          description={`Set by ${firstName(bankerOf(partner)?.name ?? 'the banker')}. The hand, the fee and the number of hands can’t change once the partner starts. Any change to the days or the draw order shows in Activity.`}
          onClose={close}
        >
          <Terms board={board} today={today} />
        </Sheet>
      )}
    </Screen>
  );
}

export const PartnerPage = () => (
  <PartnerScreen>{(context) => <PartnerDetail {...context} />}</PartnerScreen>
);
