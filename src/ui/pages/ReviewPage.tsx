import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatBankerKey, formatPartnerCode } from '../../core/codes';
import { links } from '../../shell/links';
import { useSavedPartners } from '../../shell/services';
import { useCopy } from '../../shell/share';
import { Button, ButtonLink, Card, Icon, Tag } from '../atoms';
import { classes } from '../classes';
import { errorText } from '../copy/errors';
import { Amount, Hint, KVRow, Notice } from '../molecules';
import { Hero, HeroText, Sheet } from '../organisms';
import { scheduleItems, termsRows } from '../selectors/partner';
import { reviewOf } from '../selectors/setup';
import { type PartnerContext, MessageScreen, PartnerScreen } from '../templates/PartnerScreen';
import { Screen } from '../templates/Screen';
import { Section, TopBar } from '../templates/TopBar';
import { Schedule } from './Schedule';
import styles from './ReviewPage.module.css';

/** Shown once, right after the start. Without this key, losing the phone means losing the partner. */
function KeySheet({ board, code, onClose }: PartnerContext & { readonly onClose: () => void }) {
  const key = useSavedPartners().find((p) => p.partnerCode === code)?.bankerKey ?? '';
  const { said, copyText } = useCopy();
  return (
    <Sheet
      title="Save your banker key"
      description={`${board.partner.terms.name} has started. This key opens the banker view on a new phone. Keep it private, like a bank PIN.`}
      onClose={onClose}
    >
      <div data-print className={styles.key}>
        <p className={styles.keyLabel}>
          {board.partner.terms.name} · {formatPartnerCode(code)}
        </p>
        <p className={styles.keyValue}>{formatBankerKey(key)}</p>
      </div>
      <div className="side-by-side">
        <Button
          variant="secondary"
          size="medium"
          icon="copy"
          onClick={() => void copyText(formatBankerKey(key), 'Banker key')}
        >
          Copy
        </Button>
        <Button
          variant="secondary"
          size="medium"
          icon="printer"
          onClick={() => {
            window.print();
          }}
        >
          Print
        </Button>
      </div>
      <p role="status" className={styles.said}>
        {said}
      </p>
      <Button onClick={onClose}>I’ve saved it. Go to the board</Button>
      <Hint icon="smartphone">This phone remembers it too, under Codes &amp; access.</Hint>
    </Sheet>
  );
}

function Review(context: PartnerContext) {
  const { board, code, today, sender } = context;
  const navigate = useNavigate();
  const [hasStarted, setHasStarted] = useState(false);
  const { partner } = board;
  const { send, busy, error } = sender;
  const review = reviewOf(board);
  const isReady = review.problems.length === 0;
  const toBoard = () => void navigate(`/p/${code}/board`);

  if (partner.status !== 'draft' && !hasStarted)
    return (
      <MessageScreen
        title="Already started"
        text="This partner is running."
        href={links.board(code)}
        action="Go to the board"
      />
    );
  return (
    <Screen
      title="Review"
      footer={
        <>
          {isReady ? (
            <Button
              busy={busy}
              onClick={() =>
                void send({ type: 'start' }).then((sent) => {
                  if (sent) setHasStarted(true);
                })
              }
            >
              Start partner
            </Button>
          ) : (
            <ButtonLink href={links.setup(3, code)}>Go back and fix</ButtonLink>
          )}
          <Hint>The terms, members and draw order lock once it starts.</Hint>
        </>
      }
    >
      <TopBar
        title="Review"
        backHref={links.setup(3, code)}
        end={isReady ? 'Ready' : 'Not ready'}
      />
      <Hero align="start">
        <div className={styles.top}>
          <p className={styles.name}>{partner.terms.name}</p>
          {isReady ? (
            <Tag tone="paid">
              <Icon name="check" size={12} />
              Ready to start
            </Tag>
          ) : (
            <Tag>Not ready yet</Tag>
          )}
        </div>
        <div>
          <HeroText>Each draw</HeroText>
          <Amount minor={review.pot} size="display" tone="hero" />
          <HeroText>{review.runs}</HeroText>
        </div>
      </Hero>
      {!isReady && (
        <Notice title="Before you can start">
          {review.problems.map((problem) => (
            <span key={`${problem.field}-${problem.code}`} className={styles.problem}>
              {errorText(problem)}
            </span>
          ))}
        </Notice>
      )}
      {error && <Notice title="The partner didn’t start">{errorText(error)}</Notice>}
      <Card layout="rows">
        {review.checks.map((check) => (
          <div key={check.title} className={styles.check}>
            <span className={classes(styles.mark, check.isDone && styles.done)}>
              <Icon name={check.isDone ? 'check' : 'more'} size={14} />
              <span className="visually-hidden">{check.isDone ? 'Done:' : 'Still to do:'}</span>
            </span>
            <div>
              <p className={styles.title}>{check.title}</p>
              <p className={styles.text}>{check.text}</p>
            </div>
          </div>
        ))}
      </Card>
      <Card layout="rows">
        <dl style={{ margin: 0 }}>
          {termsRows(partner.terms).map((row) => (
            <KVRow key={row.label} {...row} />
          ))}
          <KVRow label="First draw" value={review.firstDraw} />
        </dl>
      </Card>
      <Section title="Who draws when">
        <Schedule items={scheduleItems(board, today)} />
      </Section>
      {hasStarted && <KeySheet {...context} onClose={toBoard} />}
    </Screen>
  );
}

export const ReviewPage = () => (
  <PartnerScreen bankerOnly>{(context) => <Review {...context} />}</PartnerScreen>
);
