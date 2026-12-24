import { useState } from 'react';
import { links } from '../../shell/links';
import { Avatar, Button, ButtonLink, Card, Icon, IconButton, Steps } from '../atoms';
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
import { payoutToAnswer } from '../selectors/receipt';
import { mustAcceptTerms, openSwaps } from '../selectors/setup';
import { type PartnerContext, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import { WaitingThrows } from './WaitingThrows';
import styles from './PartnerPage.module.css';
import { KeyRequests } from './KeyRequests';
import { Schedule } from './Schedule';

const Terms = ({ board }: Pick<PartnerContext, 'board'>) => (
  <Card layout="rows">
    <dl style={{ margin: 0 }}>
      {termsRows(board.partner.terms).map((row) => (
        <KVRow key={row.label} {...row} />
      ))}
    </dl>
  </Card>
);

/** Asked once of someone the banker added by hand (FR-04). */
function AcceptTerms({ board, sender }: PartnerContext) {
  const me = viewerOf(board);
  if (!me) return null;
  return (
    <Section title="Do you accept these terms?">
      <Terms board={board} />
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

function Detail(context: PartnerContext) {
  const { board, code, today, sender } = context;
  const { partner } = board;
  const [showing, setShowing] = useState<'more' | 'schedule' | 'terms' | null>(null);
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

  return (
    <Screen title={partner.terms.name} nav={{ current: 'partners', partnerCode: code }}>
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
              <p className={styles.draws}>
                <Icon name="calendar" size={14} />
                {currentRow?.state === 'Drawn' ? 'Drawn by' : 'Draws to'}{' '}
                {currentRow?.names === 'You' ? 'you' : currentRow?.names} · {currentRow?.day}
              </p>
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

      <Section
        title="Draw schedule"
        end={
          <Button
            variant="link"
            size="small"
            onClick={() => {
              setShowing('schedule');
            }}
          >
            Full schedule
          </Button>
        }
      >
        <Schedule items={scheduleHighlights(items)} />
      </Section>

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
          description={`Set by ${firstName(bankerOf(partner)?.name ?? 'the banker')}. They can’t change once the partner starts.`}
          onClose={close}
        >
          <Terms board={board} />
        </Sheet>
      )}
    </Screen>
  );
}

export const PartnerPage = () => (
  <PartnerScreen>{(context) => <Detail {...context} />}</PartnerScreen>
);
